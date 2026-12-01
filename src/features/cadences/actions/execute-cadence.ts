'use server';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { ActionResult } from '@/lib/actions/action-result';
import { handleQueryError } from '@/lib/actions/handle-error';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { from } from '@/lib/supabase/from';
import { brtDateKey, isBrHoliday } from '@/lib/utils/br-holidays';

import { AIService } from '@/features/ai/services/ai.service';
import { buildLeadContext } from '@/features/ai/utils/build-lead-context';
import { checkSendBlock } from '@/features/contact-holds/services/send-block';
import { EmailService } from '@/features/integrations/services/email.service';

import { createNotification } from '@/features/notifications/services/notification.service';
import { logLeadEvent } from '@/features/leads/actions/log-lead-event';

import { markLeadLostOnCadenceEnd } from '../services/cadence-end-loss.service';
import {
  isMixedAutoEmailCadence,
  mailboxAtDailyCap,
  mailboxDailyCap,
  orgAllowsMixedAutoEmail,
  readMixedAutoEmailScope,
  startOfBrtDay,
} from '../services/mixed-auto-email.service';
import { checkTestSend } from '../services/test-mode';
import {
  completeEnrollmentWithoutStep,
  shouldSkipEmailStepForNoLeadEmail,
  skipEmailStepForLeadWithoutEmail,
} from '../services/enrollment-skip.service';
import { loadMixedEmailBatch, loadStepsByCadence } from '../services/mixed-email-batch.service';
import { skipEmailStepsForBouncedLeads, skipWhatsAppStepsForInvalidLeads } from '../services/whatsapp-invalid-skip.service';
import { dispatchWebhookEvent } from '../services/webhook-dispatch.service';
import { buildLeadTemplateVariables } from '../utils/build-template-variables';
import { renderTemplate } from '../utils/render-template';
import type { CadenceStepRow, InteractionRow, MessageTemplateRow, ReplyType } from '../types';

const BATCH_SIZE = parseInt(process.env.CADENCE_BATCH_SIZE || '25', 10);
const MIXED_FULL_SELECT = '*, lead:leads!inner(*), cadence:cadences!inner(status, name, type, created_by, executor)';
const MAX_SEND_RETRIES = 3;
/** Delay between successful sends (ms) to avoid Gmail rate limits */
const SEND_DELAY_MS = parseInt(process.env.CADENCE_SEND_DELAY_MS || '2000', 10);

/** Patterns that indicate a permanent (non-retryable) email error */
const PERMANENT_EMAIL_ERRORS = [
  'invalid',
  'not found',
  'not exist',
  'disabled',
  'suspended',
  'blocked',
  'bounce',
  'spam',
  'abuse',
  'reconexão necessária',
];

function isPermanentError(error: string): boolean {
  const lower = error.toLowerCase();
  return PERMANENT_EMAIL_ERRORS.some((p) => lower.includes(p));
}

/** Count failed interactions for a specific enrollment + step (retry tracking) */
async function getFailedAttemptCount(
  supabase: SupabaseClient,
  cadenceId: string,
  leadId: string,
  stepId: string,
): Promise<number> {
  const { count } = (await from(supabase, 'interactions')
    .select('id', { count: 'exact', head: true })
    .eq('cadence_id', cadenceId)
    .eq('lead_id', leadId)
    .eq('step_id', stepId)
    .eq('type', 'failed')) as { count: number | null };
  return count ?? 0;
}

/** Auto-pause an enrollment, log the reason, and notify the SDR */
async function autoPauseEnrollment(
  supabase: SupabaseClient,
  enrollmentId: string,
  reason: string,
  notifyCtx?: {
    orgId: string;
    userId: string | null;
    leadName: string;
    leadId: string;
    cadenceName: string;
    cadenceId: string;
    channel: 'email' | 'whatsapp';
    /** Overrides the default "lead sem email/telefone" notification text. */
    notice?: { title: string; body: string };
  },
  extra: Record<string, unknown> = {},
): Promise<boolean> {
  const { error: pauseErr } = await from(supabase, 'cadence_enrollments')
    .update({ status: 'paused', ...extra } as Record<string, unknown>)
    .eq('id', enrollmentId);
  if (pauseErr) {
    // Sem pausa, não grava timeline nem avisa: diria algo que não aconteceu.
    console.error(`[cadence-engine] enrollment=${enrollmentId} status=auto_pause_failed reason=${reason}:`, pauseErr);
    return false;
  }
  console.error(`[cadence-engine] enrollment=${enrollmentId} status=auto_paused reason=${reason}`);

  if (notifyCtx) {
    // Rastro na timeline do lead — antes a auto-pausa era invisível (só
    // console + notificação), a maior fonte de "limbo de cadência" sem
    // explicação. performed_by=null porque quem pausou foi o motor.
    await logLeadEvent(supabase, {
      orgId: notifyCtx.orgId,
      leadId: notifyCtx.leadId,
      userId: null,
      event: 'cadence_paused',
      message: `Cadência ${notifyCtx.cadenceName} pausada automaticamente — ${reason}`,
      metadata: { reason, cadence_id: notifyCtx.cadenceId, enrollment_id: enrollmentId, auto: true },
    });

    dispatchWebhookEvent(supabase, notifyCtx.orgId, 'enrollment.paused', {
      lead_id: notifyCtx.leadId,
      cadence_id: notifyCtx.cadenceId,
      enrollment_id: enrollmentId,
      reason,
    });
  }

  // Notify SDR (assigned_to) or skip if no user assigned
  if (notifyCtx?.userId) {
    const channelLabel = notifyCtx.channel === 'email' ? 'sem email' : 'sem telefone válido';
    try {
      await createNotification({
        org_id: notifyCtx.orgId,
        user_id: notifyCtx.userId,
        type: 'integration_error',
        title: notifyCtx.notice?.title ?? `Cadência pausada — lead ${channelLabel}`,
        body:
          notifyCtx.notice?.body ??
          `"${notifyCtx.leadName}" foi pausado na cadência "${notifyCtx.cadenceName}" porque o lead está ${channelLabel}. Atualize o cadastro do lead para retomar.`,
        resource_type: 'lead',
        resource_id: notifyCtx.leadId,
        metadata: { reason, cadence_id: notifyCtx.cadenceId, enrollment_id: enrollmentId },
      });
    } catch (notifErr) {
      console.error(`[cadence-engine] Failed to create notification for enrollment=${enrollmentId}:`, notifErr);
    }
  }
  return true;
}

/** Mark an interaction as failed with error metadata */
async function markInteractionFailed(
  supabase: SupabaseClient,
  interactionId: string,
  errorReason: string,
): Promise<void> {
  await from(supabase, 'interactions')
    .update({
      type: 'failed',
      metadata: { error: errorReason },
    } as Record<string, unknown>)
    .eq('id', interactionId);
}

/** Remove any leftover {{variable}} placeholders from rendered content */
function stripUnresolvedVars(text: string): string {
  return text.replace(/\{\{[^}]+\}\}/g, '').replace(/\s{2,}/g, ' ').trim();
}

interface EnrollmentWithLead {
  id: string;
  cadence_id: string;
  lead_id: string;
  current_step: number;
  status: string;
  next_step_due: string | null;
  lead: {
    id: string;
    org_id: string;
    nome_fantasia: string | null;
    razao_social: string | null;
    cnpj: string;
    email: string | null;
    telefone: string | null;
    municipio: string | null;
    uf: string | null;
    porte: string | null;
    first_name: string | null;
    assigned_to: string | null;
    email_bounced_at: string | null;
    socios: Array<{ nome: string; qualificacao?: string }> | null;
  };
  cadence: {
    status: string;
    name: string;
    type: string;
    created_by: string | null;
    executor?: string | null;
  };
}

export interface ExecutionResult {
  processed: number;
  sent: number;
  failed: number;
  completed: number;
  skipped: number;
  errors: string[];
}

/** Check if current time is within business hours (8h-18h São Paulo, Mon-Fri, fora de feriado nacional) */
function isBusinessHours(): boolean {
  const now = new Date();
  const brFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    hour: 'numeric',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = brFormatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';
  return !isWeekend && !isBrHoliday(brtDateKey(now)) && hour >= 8 && hour < 18;
}

/**
 * Core execution logic — processes pending cadence enrollments.
 * Accepts any Supabase client (cookie-based or service-role).
 */
async function executeStepsCore(supabase: SupabaseClient): Promise<ActionResult<ExecutionResult>> {
  // Guard: only send during business hours (8h-18h BRT, Mon-Fri)
  if (!isBusinessHours()) {
    return { success: true, data: { processed: 0, sent: 0, failed: 0, completed: 0, skipped: 0, errors: [] } };
  }

  const startTime = Date.now();

  // Pre-step: activate scheduled prospections whose date has arrived
  const { data: scheduledEnrollments } = (await from(supabase, 'cadence_enrollments')
    .select('id, lead_id, cadence_id, pending_assigned_to, lead:leads!inner(org_id)')
    .eq('status', 'paused')
    .not('scheduled_start_at', 'is', null)
    .lte('scheduled_start_at', new Date().toISOString())
    .limit(50)) as {
    data: Array<{ id: string; lead_id: string; cadence_id: string; pending_assigned_to: string | null; lead: { org_id: string } }> | null;
  };

  for (const scheduled of scheduledEnrollments ?? []) {
    // Reactivate lead if still unqualified. A troca de dono pendente
    // (recuperação de inbound) é aplicada aqui — só se o lead ainda estiver
    // perdido: se alguém o reviveu nesse meio-tempo, o dono atual prevalece.
    const reactivatePatch: Record<string, unknown> = { status: 'new' };
    if (scheduled.pending_assigned_to) {
      reactivatePatch.assigned_to = scheduled.pending_assigned_to;
    }
    const { error: reactivateErr } = await from(supabase, 'leads')
      .update(reactivatePatch)
      .eq('id', scheduled.lead_id)
      .eq('status', 'unqualified');
    if (reactivateErr) console.error(`[cadence-engine] Failed to reactivate lead=${scheduled.lead_id}:`, reactivateErr);

    // Activate enrollment — DB trigger recalculates next_step_due
    const { error: activateErr } = await from(supabase, 'cadence_enrollments')
      .update({ status: 'active', scheduled_start_at: null, pending_assigned_to: null } as Record<string, unknown>)
      .eq('id', scheduled.id);
    if (activateErr) console.error(`[cadence-engine] Failed to activate enrollment=${scheduled.id}:`, activateErr);

    // Timeline trace: this is a cron-driven reactivation (no user), so insert a
    // system interaction directly. Without it, a previously-lost lead silently
    // reappears as `new` in active cadence with no explanation for the SDR.
    if (scheduled.lead?.org_id) {
      await from(supabase, 'interactions').insert({
        org_id: scheduled.lead.org_id,
        lead_id: scheduled.lead_id,
        cadence_id: scheduled.cadence_id,
        channel: 'system',
        type: 'sent',
        message_content: 'Prospecção agendada reativada — lead voltou automaticamente para a cadência',
        metadata: { system_event: 'prospection_reactivated', cadence_id: scheduled.cadence_id },
        performed_by: null,
      } as Record<string, unknown>);
    }

    console.warn(`[cadence-engine] scheduled enrollment=${scheduled.id} activated, lead=${scheduled.lead_id} reactivated`);
  }

  // Pré-passo: destrava quem ficou parado num passo de WhatsApp de lead sem
  // WhatsApp (a fila esconde esses passos, então o lead não aparecia pra
  // ninguém). Só avança; sem passo de outro canal, fica como está.
  await skipWhatsAppStepsForInvalidLeads(supabase);
  // Idem para e-mail com bounce nas cadências de SDR: o bounce não pausa mais
  // as outras cadências do lead; aqui os passos de e-mail delas são pulados.
  await skipEmailStepsForBouncedLeads(supabase);

  // Fetch active enrollments that are due — join cadences to ensure cadence is active too
  const { data: autoEmailEnrollments, error: enrollError } = (await from(supabase, 'cadence_enrollments')
    .select('*, lead:leads(*), cadence:cadences!inner(status, name, type, created_by)')
    .eq('status', 'active')
    .eq('cadence.status', 'active')
    .eq('cadence.type', 'auto_email')
    .not('next_step_due', 'is', null)
    .lte('next_step_due', new Date().toISOString())
    // Oldest-due first: unordered, the same stuck rows could keep winning the
    // 25 slots while healthy enrollments waited.
    .order('next_step_due', { ascending: true })
    .limit(BATCH_SIZE)) as { data: EnrollmentWithLead[] | null; error: { message: string } | null };

  const qErr = handleQueryError(enrollError, 'Erro ao buscar enrollments pendentes', 'cadence-engine');
  if (qErr) return qErr;

  // Cadência standard (mista): o e-mail automático só entra com a flag da org.
  // Com a flag desligada, este bloco não busca nada e o motor fica idêntico.
  const { scope: mixedScope } = await readMixedAutoEmailScope(supabase);

  let mixedCandidates: EnrollmentWithLead[] = [];
  if (mixedScope.kind !== 'none') {
    // Busca leve + filtro em memória + só então as linhas completas: as mais
    // antigas de ligação/WhatsApp não ocupam mais os BATCH_SIZE lugares.
    const mixedBatch = await loadMixedEmailBatch<EnrollmentWithLead>(supabase, {
      scope: mixedScope,
      nowIso: new Date().toISOString(),
      batchSize: BATCH_SIZE,
      fullSelect: MIXED_FULL_SELECT,
    });
    if (mixedBatch.error) {
      console.error('[cadence-engine] Failed to fetch mixed auto-email enrollments:', mixedBatch.error);
    } else {
      mixedCandidates = mixedBatch.rows;
    }
  }

  const result: ExecutionResult = {
    processed: 0,
    sent: 0,
    failed: 0,
    completed: 0,
    skipped: 0,
    errors: [],
  };

  const pendingCandidates = [...(autoEmailEnrollments ?? []), ...mixedCandidates];

  // Load blacklisted email domains for all orgs in this batch
  const orgIds = [...new Set(pendingCandidates.map((e) => e.lead.org_id))];
  const blacklistedDomains = new Set<string>();
  const suppressedEmails = new Set<string>(); // M9: `${org_id}:${lower(email)}` unsubscribed

  // Pre-fetch every cadence step for the batch's cadences in one query.
  // Avoids the N+1 of fetching the current step per enrollment inside the loop.
  const cadenceIdsInBatch = [...new Set(pendingCandidates.map((e) => e.cadence_id))];
  let stepsByCadence = new Map<string, Map<number, CadenceStepRow>>();
  if (cadenceIdsInBatch.length > 0) {
    // Erro aqui NUNCA segue com mapa vazio: as inscrições cairiam em "sem passo"
    // e seriam concluídas em silêncio. Encerra o lote; o próximo ciclo tenta de novo.
    const loaded = await loadStepsByCadence<CadenceStepRow>(supabase, cadenceIdsInBatch);
    const stepsErr = handleQueryError(
      loaded.error ? { message: loaded.error } : null,
      'Erro ao buscar passos das cadências',
      'cadence-engine',
    );
    if (stepsErr) return stepsErr;
    stepsByCadence = loaded.steps;
  }

  // Já filtradas por loadMixedEmailBatch (passo de e-mail ou passo inexistente).
  const mixedEnrollments = mixedCandidates;
  const seenEnrollmentIds = new Set((autoEmailEnrollments ?? []).map((e) => e.id));
  const enrollments: EnrollmentWithLead[] = [...(autoEmailEnrollments ?? [])];
  for (const row of mixedEnrollments) {
    if (seenEnrollmentIds.has(row.id)) continue;
    seenEnrollmentIds.add(row.id);
    enrollments.push(row);
  }
  console.warn(`[cadence-engine] Found ${enrollments.length} due enrollments`);

  if (orgIds.length > 0) {
    const { data: blacklistRows } = (await from(supabase, 'email_blacklist')
      .select('domain, org_id')
      .in('org_id', orgIds)) as { data: Array<{ domain: string; org_id: string }> | null };
    for (const row of blacklistRows ?? []) {
      blacklistedDomains.add(`${row.org_id}:${row.domain}`);
    }

    // M9: pre-load suppressed (unsubscribed) e-mails for these orgs.
    const { data: suppressionRows } = (await from(supabase, 'email_suppressions')
      .select('org_id, email')
      .in('org_id', orgIds)) as { data: Array<{ org_id: string; email: string }> | null };
    for (const row of suppressionRows ?? []) {
      suppressedEmails.add(`${row.org_id}:${row.email.toLowerCase()}`);
    }
  }

  // Remetente do e-mail automático: o SDR dono do lead (assigned_to) quando ele
  // tem Gmail conectado; senão, cai no criador da cadência. Assim o lead recebe
  // do seu próprio SDR e as RESPOSTAS voltam pra caixa dele — não pra do criador.
  // Pré-carrega os Gmails conectados dos orgs do lote (evita N+1 no loop).
  const connectedGmailKeys = new Set<string>(); // `${org_id}:${user_id}`
  const mailboxByKey = new Map<string, { daily_cap: number | null; paused_reason: string | null; created_at: string | null }>();
  const mailboxSentToday = new Map<string, number>();
  if (orgIds.length > 0) {
    const { data: gmailRows } = (await from(supabase, 'gmail_connections')
      .select('org_id, user_id, daily_cap, paused_reason, created_at')
      .eq('status', 'connected')
      .in('org_id', orgIds)) as {
        data: Array<{
          org_id: string;
          user_id: string;
          daily_cap: number | null;
          paused_reason: string | null;
          created_at: string;
        }> | null;
      };
    for (const g of gmailRows ?? []) {
      const key = `${g.org_id}:${g.user_id}`;
      connectedGmailKeys.add(key);
      mailboxByKey.set(key, {
        daily_cap: g.daily_cap,
        paused_reason: g.paused_reason,
        created_at: g.created_at,
      });
    }

    // Teto diário só entra no caminho da cadência mista, para não mudar o auto_email.
    if (mixedEnrollments.length > 0) {
      const since = startOfBrtDay().toISOString();
      const { data: sentRows } = (await from(supabase, 'interactions')
        .select('org_id, performed_by, metadata')
        .in('org_id', orgIds)
        .eq('channel', 'email')
        .eq('type', 'sent')
        .neq('channel', 'system')
        .gte('created_at', since)) as {
          data: Array<{ org_id: string; performed_by: string | null; metadata: Record<string, unknown> | null }> | null;
        };
      for (const row of sentRows ?? []) {
        const sender = (typeof row.metadata?.sender_user_id === 'string' && row.metadata.sender_user_id)
          ? row.metadata.sender_user_id
          : row.performed_by;
        if (!sender) continue;
        const key = `${row.org_id}:${sender}`;
        mailboxSentToday.set(key, (mailboxSentToday.get(key) ?? 0) + 1);
      }
    }
  }

  for (const enrollment of enrollments ?? []) {
    const stepStart = Date.now();
    result.processed++;

    // C1: track the optimistic 'sent' interaction so a *thrown* exception (e.g. a
    // network error inside EmailService.sendEmail, or a token decrypt failure)
    // marks it 'failed' in the catch below — instead of leaving a phantom 'sent'
    // that makes the idempotency guard advance the enrollment WITHOUT ever sending.
    let pendingInteractionId: string | null = null;
    let emailDispatched = false;

    try {
      // Fetch current step from the pre-loaded map (avoids per-enrollment query)
      const step = stepsByCadence.get(enrollment.cadence_id)?.get(enrollment.current_step) ?? null;

      if (!step) {
        // Só conclui se os passos DESTA cadência foram carregados (e ela tem passos)
        // e o current_step não existe neles; depois segue o fim normal (Perdido).
        const outcome = await completeEnrollmentWithoutStep(
          supabase,
          {
            id: enrollment.id,
            cadence_id: enrollment.cadence_id,
            lead_id: enrollment.lead_id,
            org_id: enrollment.lead.org_id,
            current_step: enrollment.current_step,
          },
          [...(stepsByCadence.get(enrollment.cadence_id)?.keys() ?? [])],
        );
        if (outcome === 'completed') {
          result.completed++;
          console.warn(`[cadence-engine] enrollment=${enrollment.id} status=completed reason=no_step duration_ms=${Date.now() - stepStart}`);
        } else if (outcome === 'skipped_unloaded') {
          result.skipped++;
          console.warn(`[cadence-engine] enrollment=${enrollment.id} status=skipped reason=no_steps_loaded`);
        } else if (outcome === 'step_gap') {
          result.skipped++;
          console.warn(`[cadence-engine] enrollment=${enrollment.id} status=skipped reason=step_gap current_step=${enrollment.current_step}`);
        } else if (outcome === 'skipped') {
          result.skipped++;
          console.warn(`[cadence-engine] enrollment=${enrollment.id} status=skipped reason=no_step_already_changed`);
        }
        continue;
      }

      // Only auto-execute email steps — all other channels (whatsapp, phone, linkedin, etc.)
      // are handled manually by SDRs through the activities queue
      if (step.channel !== 'email') {
        result.skipped++;
        continue;
      }

      // Idempotency check: skip if a *successful* interaction already exists for this enrollment + step
      // Only checks for 'sent' type so that failed interactions can be retried on the next batch.
      // Ignora eventos `system` (ex.: step_skipped grava step_id mas não é envio).
      const { data: existingInteraction } = (await from(supabase, 'interactions')
        .select('id')
        .eq('cadence_id', enrollment.cadence_id)
        .eq('step_id', step.id)
        .eq('lead_id', enrollment.lead_id)
        .eq('type', 'sent')
        .neq('channel', 'system')
        .limit(1)
        .maybeSingle()) as { data: { id: string } | null };

      if (existingInteraction) {
        // Already executed this step — advance to next so enrollment doesn't get stuck
        const cadenceSteps = stepsByCadence.get(enrollment.cadence_id);
        const nextIdempStep = cadenceSteps
          ? [...cadenceSteps.values()]
              .filter((s) => s.step_order > enrollment.current_step)
              .sort((a, b) => a.step_order - b.step_order)[0] ?? null
          : null;

        if (nextIdempStep) {
          const { error: advErr } = await from(supabase, 'cadence_enrollments')
            .update({ current_step: nextIdempStep.step_order } as Record<string, unknown>)
            .eq('id', enrollment.id);
          if (advErr) console.error(`[cadence-engine] Failed to advance enrollment=${enrollment.id}:`, advErr);
        } else {
          const { error: compErr } = await from(supabase, 'cadence_enrollments')
            .update({ status: 'completed', completed_at: new Date().toISOString() } as Record<string, unknown>)
            .eq('id', enrollment.id);
          if (compErr) console.error(`[cadence-engine] Failed to complete enrollment=${enrollment.id}:`, compErr);
          result.completed++;
        }
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} step=${step.step_order} status=skipped_and_advanced reason=idempotent duration_ms=${Date.now() - stepStart}`);
        continue;
      }

      // Auto-stop: check if lead already replied to this cadence
      const { data: replyInteraction } = (await from(supabase, 'interactions')
        .select('id')
        .eq('cadence_id', enrollment.cadence_id)
        .eq('lead_id', enrollment.lead_id)
        .eq('type', 'replied')
        .limit(1)
        .maybeSingle()) as { data: { id: string } | null };

      if (replyInteraction) {
        const { error: replyErr } = await from(supabase, 'cadence_enrollments')
          .update({ status: 'replied', completed_at: new Date().toISOString() } as Record<string, unknown>)
          .eq('id', enrollment.id);
        if (replyErr) console.error(`[cadence-engine] Failed to mark enrollment=${enrollment.id} as replied:`, replyErr);
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} status=replied reason=auto_stop duration_ms=${Date.now() - stepStart}`);
        continue;
      }

      // Auto-stop: check if lead's email bounced in this cadence
      const { data: bounceInteraction } = (await from(supabase, 'interactions')
        .select('id')
        .eq('cadence_id', enrollment.cadence_id)
        .eq('lead_id', enrollment.lead_id)
        .eq('type', 'bounced')
        .limit(1)
        .maybeSingle()) as { data: { id: string } | null };

      if (bounceInteraction) {
        const { error: bounceErr } = await from(supabase, 'cadence_enrollments')
          .update({ status: 'bounced' } as Record<string, unknown>)
          .eq('id', enrollment.id);
        if (bounceErr) console.error(`[cadence-engine] Failed to mark enrollment=${enrollment.id} as bounced:`, bounceErr);
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} status=bounced reason=auto_stop duration_ms=${Date.now() - stepStart}`);
        continue;
      }

      // Auto-stop: lead unsubscribed (M9). Suppression is per org + e-mail, so it
      // also stops other leads that share a suppressed address. Checked before any
      // 'sent' interaction is recorded — we must not e-mail an opted-out address.
      const suppressedEmail = enrollment.lead.email?.toLowerCase();
      if (suppressedEmail && suppressedEmails.has(`${enrollment.lead.org_id}:${suppressedEmail}`)) {
        const { error: unsubErr } = await from(supabase, 'cadence_enrollments')
          .update({ status: 'unsubscribed', completed_at: new Date().toISOString() } as Record<string, unknown>)
          .eq('id', enrollment.id);
        if (unsubErr) console.error(`[cadence-engine] Failed to mark enrollment=${enrollment.id} as unsubscribed:`, unsubErr);
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} status=unsubscribed reason=auto_stop duration_ms=${Date.now() - stepStart}`);
        continue;
      }

      // Cadência mista + passo de e-mail + lead SEM e-mail: pula só o e-mail e segue
      // (não pausa, não envia, não grava 'sent'). auto_email/bdr_ai mantêm o
      // comportamento antigo (pausar mais abaixo).
      if (
        shouldSkipEmailStepForNoLeadEmail({
          stepChannel: step.channel,
          leadEmail: enrollment.lead.email,
          cadence: enrollment.cadence,
          scope: mixedScope,
          orgId: enrollment.lead.org_id,
        })
      ) {
        const skip = await skipEmailStepForLeadWithoutEmail(
          supabase,
          {
            id: enrollment.id,
            cadence_id: enrollment.cadence_id,
            lead_id: enrollment.lead_id,
            org_id: enrollment.lead.org_id,
            current_step: enrollment.current_step,
          },
          [...(stepsByCadence.get(enrollment.cadence_id)?.values() ?? [])],
        );
        if (skip === 'ended') result.completed++;
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} step=${step.step_order} status=${skip} reason=no_lead_email duration_ms=${Date.now() - stepStart}`);
        continue;
      }

      // Bloqueio de contato: antes de montar o texto (e gastar IA) e de gravar qualquer 'sent'. Este
      // motor só envia e-mail (os outros canais saem pela fila do SDR ou pela do WhatsApp automático).
      const block = await checkSendBlock(createServiceRoleClient(), {
        orgId: enrollment.lead.org_id,
        leadId: enrollment.lead_id,
        emails: [enrollment.lead.email],
        phones: [enrollment.lead.telefone],
      });
      if (block.status === 'error') {
        // Nada é gravado: a inscrição segue vencida e a próxima rodada tenta de novo.
        result.skipped++;
        result.errors.push(`enrollment=${enrollment.id}: não deu para ler o bloqueio de contato`);
        console.error(`[cadence-engine] enrollment=${enrollment.id} status=skipped reason=hold_check_failed error="${block.error}"`);
        continue;
      }
      if (block.status === 'blocked') {
        const leadLabel = enrollment.lead.nome_fantasia || enrollment.lead.razao_social || enrollment.lead.cnpj;
        const paused = await autoPauseEnrollment(
          supabase,
          enrollment.id,
          `contact_hold (${block.tipo})`,
          {
            orgId: enrollment.lead.org_id,
            userId: enrollment.lead.assigned_to,
            leadName: leadLabel,
            leadId: enrollment.lead_id,
            cadenceName: enrollment.cadence.name,
            cadenceId: enrollment.cadence_id,
            channel: 'email',
            notice: {
              title: 'Cadência pausada — contato bloqueado',
              body: `"${leadLabel}" foi pausado na cadência "${enrollment.cadence.name}": há um bloqueio de contato. Nada foi enviado.`,
            },
          },
          // Pausa com data de retomada seria reativada sozinha no próximo ciclo.
          { scheduled_start_at: null },
        );
        if (!paused) result.errors.push(`enrollment=${enrollment.id}: contato bloqueado, mas a pausa falhou`);
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} status=${paused ? 'paused' : 'pause_failed'} reason=contact_hold tipo=${block.tipo}`);
        continue;
      }

      // Modo teste: antes de montar o texto e de gravar qualquer 'sent', com o mesmo
      // endereço que seria usado no envio.
      const testSend = await checkTestSend(createServiceRoleClient(), {
        orgId: enrollment.lead.org_id,
        cadenceId: enrollment.cadence_id,
        channel: 'email',
        destination: enrollment.lead.email,
      });
      if (testSend.status === 'error') {
        result.skipped++;
        result.errors.push(`enrollment=${enrollment.id}: não deu para conferir o modo teste`);
        console.error(`[cadence-engine] enrollment=${enrollment.id} status=skipped reason=test_mode_check_failed error="${testSend.error}"`);
        continue;
      }
      if (testSend.status === 'blocked') {
        const leadLabel = enrollment.lead.nome_fantasia || enrollment.lead.razao_social || enrollment.lead.cnpj;
        const paused = await autoPauseEnrollment(
          supabase,
          enrollment.id,
          'modo teste: destino fora da lista da equipe',
          {
            orgId: enrollment.lead.org_id,
            userId: enrollment.lead.assigned_to,
            leadName: leadLabel,
            leadId: enrollment.lead_id,
            cadenceName: enrollment.cadence.name,
            cadenceId: enrollment.cadence_id,
            channel: 'email',
            notice: {
              title: 'Cadência pausada — modo teste',
              body: `"${leadLabel}" foi pausado na cadência "${enrollment.cadence.name}": ela está em modo teste e este e-mail não é da equipe. Nada foi enviado.`,
            },
          },
          { scheduled_start_at: null },
        );
        if (!paused) result.errors.push(`enrollment=${enrollment.id}: modo teste, mas a pausa falhou`);
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} status=${paused ? 'paused' : 'pause_failed'} reason=test_mode`);
        continue;
      }

      let messageContent = '';
      let subject: string | null = null;
      let aiGenerated = false;
      let cadenceCreatedBy: string | null = null;

      // A/B variant selection (winner override takes priority)
      let selectedTemplateId = step.template_id;
      let abVariant: 'A' | 'B' | null = null;
      if (step.ab_winner_variant) {
        abVariant = step.ab_winner_variant as 'A' | 'B';
        selectedTemplateId = abVariant === 'A' ? step.template_id : step.template_id_b;
      } else if (step.ab_enabled && step.template_id_b) {
        abVariant = Math.random() * 100 < step.ab_distribution ? 'A' : 'B';
        selectedTemplateId = abVariant === 'A' ? step.template_id : step.template_id_b;
      }

      if (selectedTemplateId) {
        const { data: template } = (await from(supabase, 'message_templates')
          .select('*')
          .eq('id', selectedTemplateId)
          .single()) as { data: MessageTemplateRow | null };

        if (template) {
          // Build variables: lead data + vendor data
          const variables: Record<string, string | null> = {
            ...buildLeadTemplateVariables(
              enrollment.lead,
              enrollment.lead.first_name ?? enrollment.lead.socios?.[0]?.nome,
            ),
            nome_vendedor: null,
            email_vendedor: null,
          };
          try {
            const { data: cadenceForVendor } = (await from(supabase, 'cadences')
              .select('created_by')
              .eq('id', enrollment.cadence_id)
              .single()) as { data: { created_by: string | null } | null };

            cadenceCreatedBy = cadenceForVendor?.created_by ?? null;

            if (cadenceCreatedBy) {
              const adminClient = createAdminSupabaseClient();
              const { data: vendorUser } = await adminClient.auth.admin.getUserById(cadenceCreatedBy);
              if (vendorUser?.user) {
                const meta = vendorUser.user.user_metadata as { full_name?: string } | undefined;
                variables.nome_vendedor = meta?.full_name ?? null;
                variables.email_vendedor = vendorUser.user.email ?? null;
              }
            }
          } catch (vendorErr) {
            console.error(`[cadence-engine] enrollment=${enrollment.id} failed to fetch vendor data:`, vendorErr);
          }

          // M2: escape variable values in the HTML body (lead data from CSV/API can
          // contain '<', '&', tags). The subject is plain text — no HTML escaping.
          messageContent = stripUnresolvedVars(renderTemplate(template.body, variables, { escapeHtml: true }));
          if (template.subject) {
            subject = stripUnresolvedVars(renderTemplate(template.subject, variables));
          }

          // AI personalization when enabled
          if (step.ai_personalization && messageContent) {
            try {
              const leadContext = buildLeadContext(enrollment.lead);
              const aiResult = await AIService.personalizeMessage(
                step.channel as 'email' | 'whatsapp',
                messageContent,
                leadContext,
                enrollment.lead.org_id,
              );
              messageContent = aiResult.body;
              aiGenerated = true;
            } catch (aiError) {
              console.error(`[cadence-engine] enrollment=${enrollment.id} AI personalization failed, using template fallback:`, aiError);
            }
          }
        }
      }

      // Remetente: SDR dono do lead se tiver Gmail conectado; senão o criador
      // da cadência. Calculado antes do insert para o teto diário da cadência
      // mista não gravar uma interação sent sem enviar.
      if (!cadenceCreatedBy) cadenceCreatedBy = enrollment.cadence.created_by ?? null;
      if (!cadenceCreatedBy) {
        const { data: cadenceFallback } = (await from(supabase, 'cadences')
          .select('created_by')
          .eq('id', enrollment.cadence_id)
          .single()) as { data: { created_by: string | null } | null };
        cadenceCreatedBy = cadenceFallback?.created_by ?? null;
      }
      const assignedTo = enrollment.lead.assigned_to;
      const senderId =
        assignedTo && connectedGmailKeys.has(`${enrollment.lead.org_id}:${assignedTo}`)
          ? assignedTo
          : cadenceCreatedBy;

      if (
        isMixedAutoEmailCadence(enrollment.cadence)
        && orgAllowsMixedAutoEmail(mixedScope, enrollment.lead.org_id)
      ) {
        if (!senderId) {
          result.skipped++;
          console.warn(`[cadence-engine] enrollment=${enrollment.id} status=skipped reason=mixed_no_sender`);
          continue;
        }
        const mailboxKey = `${enrollment.lead.org_id}:${senderId}`;
        const mailbox = mailboxByKey.get(mailboxKey);
        const cap = mailboxDailyCap({
          dailyCap: mailbox?.daily_cap ?? null,
          connectedAt: mailbox?.created_at ?? null,
          pausedReason: mailbox?.paused_reason ?? null,
        });
        const sentToday = mailboxSentToday.get(mailboxKey) ?? 0;
        if (mailboxAtDailyCap(sentToday, cap)) {
          result.skipped++;
          console.warn(`[cadence-engine] enrollment=${enrollment.id} status=skipped reason=mailbox_daily_cap sent=${sentToday} cap=${cap}`);
          continue;
        }
      }

      // Record interaction
      const interactionMeta: Record<string, unknown> = {};
      if (subject) interactionMeta.subject = subject;
      if (abVariant) interactionMeta.ab_variant = abVariant;

      const { data: interaction, error: insertErr } = (await from(supabase, 'interactions')
        .insert({
          org_id: enrollment.lead.org_id,
          lead_id: enrollment.lead_id,
          cadence_id: enrollment.cadence_id,
          step_id: step.id,
          channel: step.channel,
          type: 'sent',
          message_content: messageContent || null,
          metadata: Object.keys(interactionMeta).length > 0 ? interactionMeta : null,
          ai_generated: aiGenerated,
          original_template_id: selectedTemplateId,
          // Stamp the cadence creator as performed_by so check-email-replies
          // can find the right Gmail token to inspect the thread. Without this,
          // every auto_email interaction came in with performed_by=NULL and
          // the reply-detection cron skipped 100% of them.
          performed_by: enrollment.cadence.created_by ?? cadenceCreatedBy ?? null,
        } as Record<string, unknown>)
        .select('id')
        .single()) as { data: Pick<InteractionRow, 'id'> | null; error: { code?: string } | null };

      // H3: the unique partial index uq_interactions_sent_step_lead_real (channel <> system) makes a
      // concurrent run's duplicate insert fail with 23505. Treat it as idempotent —
      // the other run already recorded (and sent) this step — so advance via the
      // row-locked RPC and skip, instead of double-sending the email.
      if (insertErr?.code === '23505') {
        await (supabase.rpc as unknown as (
          fn: string,
          args: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message: string } | null }>)('advance_enrollment_after_step', {
          p_enrollment_id: enrollment.id,
          p_executed_step_id: step.id,
          p_performed_by: enrollment.cadence.created_by ?? cadenceCreatedBy ?? null,
        });
        result.skipped++;
        console.warn(`[cadence-engine] enrollment=${enrollment.id} step=${step.step_order} status=skipped reason=duplicate_sent_unique_violation duration_ms=${Date.now() - stepStart}`);
        continue;
      }

      if (!interaction) {
        result.failed++;
        result.errors.push(`Falha ao registrar interação para lead ${enrollment.lead_id}`);
        console.error(`[cadence-engine] enrollment=${enrollment.id} step=${step.step_order} channel=${step.channel} status=failed reason=insert_error duration_ms=${Date.now() - stepStart}`);
        continue;
      }

      // C1: from here on, a thrown exception must demote this interaction to 'failed'.
      pendingInteractionId = interaction.id;

      // Send via the appropriate channel
      let sendSuccess = false;

      // Build notification context once per enrollment (reused by all auto-pause calls)
      const leadName = enrollment.lead.nome_fantasia || enrollment.lead.razao_social || enrollment.lead.cnpj;
      const pauseNotifyCtx = {
        orgId: enrollment.lead.org_id,
        userId: enrollment.lead.assigned_to,
        leadName,
        leadId: enrollment.lead_id,
        cadenceName: enrollment.cadence.name,
        cadenceId: enrollment.cadence_id,
      };

      if (step.channel === 'email') {
        if (!enrollment.lead.email) {
          await markInteractionFailed(supabase, interaction.id, 'no_lead_email');
          await autoPauseEnrollment(supabase, enrollment.id, 'no_lead_email', { ...pauseNotifyCtx, channel: 'email' });
          result.failed++;
          result.errors.push(`Lead ${enrollment.lead_id} sem email — enrollment pausado automaticamente`);
          continue;
        }

        // Skip leads with bounced email
        if (enrollment.lead.email_bounced_at) {
          await markInteractionFailed(supabase, interaction.id, 'email_bounced');
          await autoPauseEnrollment(supabase, enrollment.id, 'email_bounced', { ...pauseNotifyCtx, channel: 'email' });
          result.failed++;
          result.errors.push(`Lead ${enrollment.lead_id} com email bounce — enrollment pausado`);
          continue;
        }

        // Skip leads whose email domain is blacklisted
        const emailDomain = enrollment.lead.email.split('@')[1]?.toLowerCase();
        if (emailDomain && blacklistedDomains.has(`${enrollment.lead.org_id}:${emailDomain}`)) {
          await markInteractionFailed(supabase, interaction.id, 'domain_blacklisted');
          await autoPauseEnrollment(supabase, enrollment.id, 'domain_blacklisted', { ...pauseNotifyCtx, channel: 'email' });
          result.failed++;
          result.errors.push(`Lead ${enrollment.lead_id} com domínio bloqueado (${emailDomain}) — enrollment pausado`);
          console.warn(`[cadence-engine] enrollment=${enrollment.id} status=paused reason=domain_blacklisted domain=${emailDomain}`);
          continue;
        }

        // Use cached cadenceCreatedBy (fetched earlier for vendor vars)
        if (!cadenceCreatedBy) {
          // Fallback: fetch if template block was skipped
          const { data: cadenceFallback } = (await from(supabase, 'cadences')
            .select('created_by')
            .eq('id', enrollment.cadence_id)
            .single()) as { data: { created_by: string | null } | null };
          cadenceCreatedBy = cadenceFallback?.created_by ?? null;
        }

        if (!senderId) {
          // Pause + notify. Left active, the enrollment was retried (and failed)
          // every 5 minutes forever — and with an unordered batch, a pile of
          // these could take all slots and starve healthy enrollments.
          await markInteractionFailed(supabase, interaction.id, 'no_sender');
          await autoPauseEnrollment(supabase, enrollment.id, 'no_sender', {
            ...pauseNotifyCtx,
            channel: 'email',
            notice: {
              title: 'Cadência pausada — sem Gmail para enviar',
              body: `"${leadName}" foi pausado na cadência "${enrollment.cadence.name}": não há Gmail para enviar o e-mail — o seu não está conectado e a cadência não tem criador. Conecte seu Gmail em Configurações > Integrações e retome a cadência.`,
            },
          });
          result.failed++;
          result.errors.push(`Cadência ${enrollment.cadence_id}: sem remetente (SDR sem Gmail e cadência sem criador)`);
          console.error(`[cadence-engine] enrollment=${enrollment.id} status=failed reason=no_sender duration_ms=${Date.now() - stepStart}`);
          continue;
        }

        // Reply threading: fetch previous thread info when reply_type is 'reply'
        let replyThreadId: string | undefined;
        let inReplyToMessageId: string | undefined;
        const stepReplyType = (step as CadenceStepRow & { reply_type?: ReplyType }).reply_type;
        if (stepReplyType === 'reply') {
          const { data: prevInteraction } = (await from(supabase, 'interactions')
            .select('metadata, external_id')
            .eq('cadence_id', enrollment.cadence_id)
            .eq('lead_id', enrollment.lead_id)
            .eq('type', 'sent')
            .eq('channel', 'email')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()) as { data: { metadata: Record<string, unknown> | null; external_id: string | null } | null };

          if (prevInteraction?.metadata) {
            const prevThreadId = prevInteraction.metadata.thread_id as string | undefined;
            const prevSubject = prevInteraction.metadata.subject as string | undefined;
            const prevRfcId = prevInteraction.metadata.rfc_message_id as string | undefined;
            if (prevThreadId) {
              replyThreadId = prevThreadId;
            }
            if (prevRfcId) {
              inReplyToMessageId = prevRfcId;
            }
            if (prevSubject && subject) {
              subject = subject.startsWith('Re:') ? subject : `Re: ${prevSubject}`;
            } else if (prevSubject) {
              subject = `Re: ${prevSubject}`;
            }
          }
          // Fallback: if no previous interaction found, send as new conversation
        }

        const emailResult = await EmailService.sendEmail(
          senderId,
          enrollment.lead.org_id,
          {
            to: enrollment.lead.email,
            subject: subject ?? '',
            htmlBody: messageContent,
            threadId: replyThreadId,
            inReplyToMessageId,
            leadId: enrollment.lead_id, // M9: drives the List-Unsubscribe header + footer
          },
          interaction.id,
          supabase,
        );

        if (emailResult.success && emailResult.messageId) {
          // C1: email is confirmed sent — mark it now (before the metadata update) so
          // any exception below the send cannot demote a real send to 'failed' and
          // trigger a re-send. The unique index then guards against duplicate inserts.
          emailDispatched = true;
          // Save messageId, threadId, RFC Message-ID and subject for reply tracking
          const updateData: Record<string, unknown> = { external_id: emailResult.messageId };
          // sender_user_id = whose Gmail actually holds the thread. performed_by
          // stays the cadence creator (statistics attribute by it), so the
          // reply-check cron reads the mailbox from here instead.
          const metaUpdate: Record<string, unknown> = { sender_user_id: senderId };
          if (subject) metaUpdate.subject = subject;
          if (emailResult.threadId) metaUpdate.thread_id = emailResult.threadId;
          if (emailResult.rfcMessageId) metaUpdate.rfc_message_id = emailResult.rfcMessageId;
          if (abVariant) metaUpdate.ab_variant = abVariant;
          updateData.metadata = metaUpdate;
          await from(supabase, 'interactions')
            .update(updateData)
            .eq('id', interaction.id);
          sendSuccess = true;
          if (isMixedAutoEmailCadence(enrollment.cadence)) {
            const sentKey = `${enrollment.lead.org_id}:${senderId}`;
            mailboxSentToday.set(sentKey, (mailboxSentToday.get(sentKey) ?? 0) + 1);
          }
          dispatchWebhookEvent(supabase, enrollment.lead.org_id, 'email.sent', {
            lead_id: enrollment.lead_id,
            cadence_id: enrollment.cadence_id,
            step_order: step.step_order,
            email: enrollment.lead.email,
            subject: subject ?? '',
            message_id: emailResult.messageId,
          });
          console.warn(`[cadence-engine] enrollment=${enrollment.id} email sent messageId=${emailResult.messageId} threadId=${emailResult.threadId ?? 'n/a'}`);
        } else {
          const emailError = emailResult.error ?? 'unknown_email_error';
          await markInteractionFailed(supabase, interaction.id, emailError);
          result.failed++;
          result.errors.push(`Email falhou para lead ${enrollment.lead_id}: ${emailError}`);

          // Classify error: permanent → pause immediately, transient → pause after MAX_SEND_RETRIES
          if (isPermanentError(emailError)) {
            await autoPauseEnrollment(supabase, enrollment.id, `permanent_email_error: ${emailError}`, { ...pauseNotifyCtx, channel: 'email' });
            result.errors.push(`Lead ${enrollment.lead_id} — enrollment pausado (erro permanente)`);
          } else {
            const attempts = await getFailedAttemptCount(supabase, enrollment.cadence_id, enrollment.lead_id, step.id);
            if (attempts >= MAX_SEND_RETRIES) {
              await autoPauseEnrollment(supabase, enrollment.id, `max_retries_email (${attempts}/${MAX_SEND_RETRIES})`, { ...pauseNotifyCtx, channel: 'email' });
              result.errors.push(`Lead ${enrollment.lead_id} — enrollment pausado após ${attempts} tentativas`);
            } else {
              console.warn(`[cadence-engine] enrollment=${enrollment.id} email transient error, attempt ${attempts}/${MAX_SEND_RETRIES} — will retry`);
            }
          }
          console.error(`[cadence-engine] enrollment=${enrollment.id} step=${step.step_order} status=failed reason=email_send_error error="${emailError}" duration_ms=${Date.now() - stepStart}`);
          continue;
        }
      }

      // H4: advance the enrollment atomically via the same row-locked, idempotent
      // RPC the manual activity path uses (advance_enrollment_after_step). Replaces
      // the previous non-atomic JS UPDATE that could leave the enrollment desynced
      // (old current_step + next_step_due in the past) if it failed after the email
      // was already sent. For auto-email the executed step IS current_step, so the
      // RPC's skipped-step audit range is empty (no spurious 'system' rows).
      const { data: advanceData, error: advanceErr } = await (supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{
        data: Array<{ advanced: boolean; completed: boolean; new_step: number | null }> | null;
        error: { message: string } | null;
      }>)('advance_enrollment_after_step', {
        p_enrollment_id: enrollment.id,
        p_executed_step_id: step.id,
        p_performed_by: cadenceCreatedBy ?? enrollment.cadence.created_by ?? null,
      });

      if (advanceErr) {
        console.error(`[cadence-engine] Failed to advance enrollment=${enrollment.id}:`, advanceErr.message);
      } else if (advanceData?.[0]?.completed) {
        result.completed++;
        // Rastro na timeline: fim natural da cadência (rodou todos os passos).
        // Antes só havia webhook/notificação — o motivo "cadência concluída"
        // ficava invisível no histórico do lead. performed_by=null (motor).
        await logLeadEvent(supabase, {
          orgId: enrollment.lead.org_id,
          leadId: enrollment.lead_id,
          userId: null,
          event: 'cadence_completed',
          message: 'Cadência concluída — todos os passos foram executados',
          metadata: { cadence_id: enrollment.cadence_id, enrollment_id: enrollment.id },
        });
        // Fim da cadência sem resposta → Perdido "Nunca respondeu" na hora.
        await markLeadLostOnCadenceEnd({
          orgId: enrollment.lead.org_id,
          leadId: enrollment.lead_id,
          cadenceId: enrollment.cadence_id,
          enrollmentId: enrollment.id,
        });
        dispatchWebhookEvent(supabase, enrollment.lead.org_id, 'enrollment.completed', {
          lead_id: enrollment.lead_id,
          cadence_id: enrollment.cadence_id,
          enrollment_id: enrollment.id,
        });
      }

      result.sent++;

      // Mark lead as contacted on first activity
      const { markLeadContacted } = await import('@/features/leads/actions/mark-contacted');
      markLeadContacted(supabase, enrollment.lead_id).catch((err) => console.error('[cadence-engine] Failed to mark lead contacted:', err));

      console.warn(`[cadence-engine] enrollment=${enrollment.id} step=${step.step_order} channel=${step.channel} status=sent ai=${aiGenerated} send_success=${sendSuccess} duration_ms=${Date.now() - stepStart}`);

      // Rate limit: wait between sends to avoid Gmail/WhatsApp API throttling
      if (SEND_DELAY_MS > 0) {
        await new Promise((resolve) => setTimeout(resolve, SEND_DELAY_MS));
      }
    } catch (err) {
      result.failed++;
      const message = err instanceof Error ? err.message : String(err);
      result.errors.push(`enrollment=${enrollment.id}: ${message}`);
      console.error(`[cadence-engine] enrollment=${enrollment.id} status=error error="${message}" duration_ms=${Date.now() - stepStart}`);
      // C1: if an interaction was optimistically recorded as 'sent' but the send was
      // never confirmed (exception thrown mid-send), demote it to 'failed' so the
      // idempotency guard retries next tick instead of advancing without sending.
      if (pendingInteractionId && !emailDispatched) {
        await markInteractionFailed(supabase, pendingInteractionId, `unexpected_error: ${message}`).catch(
          (markErr) => console.error(`[cadence-engine] Failed to demote interaction after exception:`, markErr),
        );
      }
    }
  }

  console.warn(`[cadence-engine] Batch complete: processed=${result.processed} sent=${result.sent} failed=${result.failed} completed=${result.completed} skipped=${result.skipped} total_ms=${Date.now() - startTime}`);

  return { success: true, data: result };
}

/**
 * Executes pending cadence steps using cookie-based auth.
 * For manual invocation from the UI (Server Action).
 */
export async function executePendingSteps(): Promise<ActionResult<ExecutionResult>> {
  const supabase = await createServerSupabaseClient();
  return executeStepsCore(supabase);
}

/**
 * Executes pending cadence steps using service role (bypasses RLS).
 * For cron/API route invocation — no cookies needed.
 */
export async function executePendingStepsCron(): Promise<ActionResult<ExecutionResult>> {
  const supabase = createServiceRoleClient();
  return executeStepsCore(supabase);
}
