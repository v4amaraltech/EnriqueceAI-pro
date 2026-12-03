'use server';

import { revalidatePath } from 'next/cache';

import { z } from 'zod';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { ActionResult } from '@/lib/actions/action-result';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { EmailService } from '@/features/integrations/services/email.service';
import { htmlToText } from '@/features/lead-messages/body-text';
import { recordLeadMessage } from '@/features/lead-messages/record';
import { EvolutionWhatsAppService } from '@/features/integrations/services/whatsapp-evolution.service';
import { WhatsAppCreditService } from '@/features/integrations/services/whatsapp-credit.service';
import { WhatsAppService } from '@/features/integrations/services/whatsapp.service';
import type { InteractionRow } from '@/features/cadences/types';

import { toPlainText } from '@/lib/utils/html-to-plaintext';
import { withTimeout } from '@/lib/utils/with-timeout';

import { checkManualSend } from '@/features/contact-holds/services/manual-send-guard';
import { markLeadContacted } from '@/features/leads/actions/mark-contacted';
import { logLeadEvent } from '@/features/leads/actions/log-lead-event';
import { createNotification } from '@/features/notifications/services/notification.service';
import { markLeadLostOnCadenceEnd } from '@/features/cadences/services/cadence-end-loss.service';

import type { ExecuteActivityInput } from '../types';

const executeActivitySchema = z.object({
  enrollmentId: z.string().uuid(),
  cadenceId: z.string().uuid(),
  stepId: z.string().uuid(),
  leadId: z.string().uuid(),
  orgId: z.string().uuid(),
  cadenceCreatedBy: z.string().min(1),
  channel: z.string().min(1),
  to: z.string(),
  contactId: z.string().uuid().nullable().optional(),
  subject: z.string(),
  body: z.string(),
  aiGenerated: z.boolean(),
  templateId: z.string().uuid().nullable(),
  manualSend: z.boolean().optional(),
});

export async function executeActivity(
  input: ExecuteActivityInput,
): Promise<ActionResult<{ interactionId: string }>> {
  const parsed = executeActivitySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  // "Enviado manualmente": o SDR já mandou a mensagem por fora (WhatsApp
  // pessoal, Gmail direto). Registramos como enviada no canal do passo — conta
  // nos painéis como qualquer envio — mas sem disparar nada pela API.
  const manualSend = input.manualSend === true;

  // Channels that send external messages require a recipient
  const sendChannels = ['email', 'whatsapp'];
  if (!manualSend && sendChannels.includes(input.channel) && !input.to?.trim()) {
    return { success: false, error: 'Destinatário é obrigatório para este canal' };
  }

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { userId, supabase } = auth.data;
  // A org da SESSÃO (nunca a do input) é a que vale para conferir o bloqueio de contato.
  const sessionOrgId = auth.data.orgId;

  const {
    enrollmentId,
    cadenceId,
    stepId,
    leadId,
    orgId,
    cadenceCreatedBy: _cadenceCreatedBy,
    channel,
    to,
    contactId,
    subject,
    body,
    aiGenerated,
    templateId,
  } = input;

  // Idempotency check: a non-failed interaction already exists for this step.
  // Antes isso retornava erro e parava — mas se o avanço anterior tivesse
  // falhado APÓS gravar a interaction, o enrollment ficava preso pra sempre
  // (a fila esconde o step via get_executed_steps, então o SDR nunca reexecuta).
  // Agora reconcilia: garante o avanço atômico via RPC e retorna sucesso.
  // Ignora eventos `system` (step_skipped grava step_id mas não é execução) —
  // mesma regra de get_executed_steps.
  const { data: existingInteraction } = (await from(supabase, 'interactions')
    .select('id')
    .eq('cadence_id', cadenceId)
    .eq('step_id', stepId)
    .eq('lead_id', leadId)
    .neq('type', 'failed')
    .neq('channel', 'system')
    .limit(1)
    .maybeSingle()) as { data: { id: string } | null };

  if (existingInteraction) {
    await advanceEnrollment(supabase, { enrollmentId, cadenceId, stepId, userId, leadId, to: input.to, orgId });
    revalidatePath('/atividades');
    return { success: true, data: { interactionId: existingInteraction.id } };
  }

  // Envio manual respeita o bloqueio de contato, o descadastro de e-mail e o modo teste, como o envio automático.
  // Vale também para "Enviado manualmente" (é registro de envio frio). Antes de gravar QUALQUER interação.
  if (channel === 'email' || channel === 'whatsapp') {
    const guard = await checkManualSend({
      orgId: sessionOrgId,
      leadId,
      channel,
      destination: to,
      purpose: 'cadence',
      cadenceId,
      registerOnly: manualSend,
    });
    if (guard.status !== 'allow') {
      // Descadastro do e-mail: a inscrição é pausada sem data (sai da fila), como o motor faz. Bloqueio de contato: só pausa
      // quando é do PRÓPRIO lead; se for de OUTRO lead com o mesmo telefone/e-mail (central, contador), barra o envio mas
      // não pausa a inscrição de quem o SDR escolheu. Modo teste e falha de leitura não pausam: o passo segue pendente.
      const pause =
        guard.status === 'blocked' &&
        (guard.reason === 'email_suppressed' || ((guard.reason === 'contact_hold' || guard.reason === 'prospecting_hold') && guard.ownLead === true));
      if (guard.status === 'blocked' && pause) {
        await pauseEnrollmentForBlock({ enrollmentId, cadenceId, leadId, orgId: sessionOrgId, userId, reason: guard.reason });
      }
      return { success: false, error: guard.message, code: guard.code };
    }
  }

  // Para channel=phone, reaproveita a interaction `internal_api4com` que
  // initiateApi4ComCall já gravou nos últimos 30min (mesmo lead + SDR) —
  // anexando cadence_id/step_id. Antes, executeActivity sempre criava
  // uma row nova, fazendo 1 ligação real virar 3 interactions (initiate +
  // classify + execute). V4 Amaral acumulou 257 phone fantasmas hoje
  // (27/05/2026); Matheus reportou contador subindo +3 por ligação.
  let reusedInteractionId: string | null = null;
  if (channel === 'phone') {
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: candidate } = (await from(supabase, 'interactions')
      .select('id, cadence_id, step_id, metadata')
      .eq('lead_id', leadId)
      .eq('performed_by', userId)
      .eq('channel', 'phone')
      .is('cadence_id', null)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()) as { data: { id: string; cadence_id: string | null; step_id: string | null; metadata: Record<string, unknown> | null } | null };
    if (candidate) reusedInteractionId = candidate.id;
  }

  let interaction: Pick<InteractionRow, 'id'> | null;
  if (reusedInteractionId) {
    const { data: updated } = (await from(supabase, 'interactions')
      .update({
        cadence_id: cadenceId,
        step_id: stepId,
        ai_generated: aiGenerated,
        original_template_id: templateId,
        ...(body ? { message_content: toPlainText(body) } : {}),
      } as Record<string, unknown>)
      .eq('id', reusedInteractionId)
      .select('id')
      .single()) as { data: Pick<InteractionRow, 'id'> | null };
    interaction = updated;
  } else {
    const { data: inserted } = (await from(supabase, 'interactions')
      .insert({
        org_id: orgId,
        lead_id: leadId,
        contact_id: contactId ?? null,
        cadence_id: cadenceId,
        step_id: stepId,
        channel: channel || 'email',
        type: 'sent',
        message_content: body ? toPlainText(body) : null,
        metadata: {
          ...(subject ? { subject } : {}),
          ...(body ? { html_body: body } : {}),
          ...(manualSend ? { manual_send: true } : {}),
        },
        ai_generated: aiGenerated,
        original_template_id: templateId,
        performed_by: userId,
      } as Record<string, unknown>)
      .select('id')
      .single()) as { data: Pick<InteractionRow, 'id'> | null };
    interaction = inserted;
  }

  if (!interaction) {
    return { success: false, error: 'Falha ao registrar interação' };
  }

  // Send via appropriate channel (pulado quando foi enviado manualmente)
  if (manualSend) {
    // nada a disparar — interaction já registrada acima
  } else if (channel === 'whatsapp') {
    // Check and deduct credit (only for Meta API — Evolution doesn't use credits)
    const { data: hasMetaConnection } = (await from(supabase, 'whatsapp_connections')
      .select('id')
      .eq('org_id', orgId)
      .eq('status', 'connected')
      .limit(1)
      .maybeSingle()) as { data: { id: string } | null };

    // Deduct WhatsApp credit regardless of provider (Meta or Evolution).
    // Originally this was gated on `hasMetaConnection`, leaving Evolution sends
    // uncounted — orgs on limited plans could send unlimited WhatsApp for free
    // and the billing dashboard reported used_credits=0 even with hundreds of
    // sends. The credit row tracks plan-level usage, not provider-specific.
    const creditResult = await WhatsAppCreditService.checkAndDeductCredit(orgId, supabase);
    if (!creditResult.allowed) {
      await from(supabase, 'interactions')
        .update({ type: 'failed', metadata: { error: creditResult.error ?? 'no_credits' } } as Record<string, unknown>)
        .eq('id', interaction.id);
      return { success: false, error: creditResult.error ?? 'Sem créditos WhatsApp' };
    }

    // Try Meta WhatsApp API first, then Evolution API
    let waResult: { success: boolean; messageId?: string; error?: string };

    if (hasMetaConnection) {
      waResult = await WhatsAppService.sendMessage(orgId, { to, body }, supabase);
    } else {
      waResult = await EvolutionWhatsAppService.sendMessage(orgId, { to, body }, supabase, userId);
    }

    if (waResult.success && waResult.messageId) {
      await from(supabase, 'interactions')
        .update({ external_id: waResult.messageId } as Record<string, unknown>)
        .eq('id', interaction.id);
      await recordLeadMessage({
        orgId,
        leadId,
        channel: 'whatsapp',
        direction: 'outbound',
        provider: hasMetaConnection ? 'meta' : 'evolution',
        connectionId: hasMetaConnection?.id ?? null,
        leadAddress: to,
        bodyText: body,
        providerMessageId: waResult.messageId,
        sentBy: userId,
        status: 'sent',
      });
    } else {
      await from(supabase, 'interactions')
        .update({ type: 'failed', metadata: { error: waResult.error ?? 'whatsapp_send_error' } } as Record<string, unknown>)
        .eq('id', interaction.id);
      return { success: false, error: waResult.error ?? 'Falha ao enviar WhatsApp' };
    }
  } else if (channel === 'email') {
    // Email flow (30s timeout) — send from the SDR's own Gmail, not the cadence creator's
    const emailResult = await withTimeout(
      EmailService.sendEmail(
        userId,
        orgId,
        {
          to,
          subject: subject || '',
          htmlBody: body,
        },
        interaction.id,
        supabase,
      ),
      30_000,
      'Email send',
    );

    if (emailResult.success && emailResult.messageId) {
      // Store messageId, threadId and RFC Message-ID for reply tracking
      const updateData: Record<string, unknown> = { external_id: emailResult.messageId };
      const meta: Record<string, unknown> = {};
      if (subject) meta.subject = subject;
      if (body) meta.html_body = body;
      if (emailResult.threadId) meta.thread_id = emailResult.threadId;
      if (emailResult.rfcMessageId) meta.rfc_message_id = emailResult.rfcMessageId;
      if (Object.keys(meta).length > 0) updateData.metadata = meta;
      await from(supabase, 'interactions')
        .update(updateData)
        .eq('id', interaction.id);
      await recordLeadMessage({
        orgId,
        leadId,
        channel: 'email',
        direction: 'outbound',
        provider: 'gmail',
        leadAddress: to,
        bodyText: body ? htmlToText(body) || null : null,
        bodyHtml: body,
        subject: subject || null,
        providerMessageId: emailResult.messageId,
        threadId: emailResult.threadId ?? null,
        rfcMessageId: emailResult.rfcMessageId ?? null,
        sentBy: userId,
        status: 'sent',
      });
    } else {
      await from(supabase, 'interactions')
        .update({ type: 'failed', metadata: { error: emailResult.error ?? 'email_send_error' } } as Record<string, unknown>)
        .eq('id', interaction.id);
      return { success: false, error: emailResult.error ?? 'Falha ao enviar email' };
    }
  }
  // Manual channels (phone, linkedin, research) — interaction already recorded above, no external send needed

  // Mark lead as contacted on first activity
  markLeadContacted(supabase, leadId).catch(() => {});

  // Advance step (or complete) atomically. Single RPC, row-locked e idempotente
  // — substitui os ~5 round-trips que antes podiam estrangular o avanço e deixar
  // o enrollment preso num step já feito. O RPC também audita steps pulados.
  await advanceEnrollment(supabase, { enrollmentId, cadenceId, stepId, userId, leadId, to: input.to, orgId });

  revalidatePath('/atividades');

  return { success: true, data: { interactionId: interaction.id } };
}

/**
 * Envio manual barrado por bloqueio de contato ou descadastro: pausa a inscrição SEM data de retomada (sairia da fila e
 * não seria reativada sozinha) e deixa o motivo na linha do tempo do lead. Falha aqui só é registrada em log: nada foi
 * enviado nem gravado de qualquer forma.
 */
async function pauseEnrollmentForBlock(args: {
  enrollmentId: string;
  cadenceId: string;
  leadId: string;
  orgId: string;
  userId: string;
  reason: string;
}): Promise<void> {
  try {
    const service = createServiceRoleClient();
    const { error } = (await from(service, 'cadence_enrollments')
      .update({ status: 'paused', scheduled_start_at: null } as Record<string, unknown>)
      .eq('id', args.enrollmentId)
      .eq('lead_id', args.leadId)
      .eq('cadence_id', args.cadenceId)
      .eq('org_id', args.orgId)
      .eq('status', 'active')) as { error: { message: string } | null };
    if (error) {
      console.error(`[execute-activity] enrollment=${args.enrollmentId} pausa por bloqueio falhou:`, error.message);
      return;
    }
    await logLeadEvent(service, {
      orgId: args.orgId,
      leadId: args.leadId,
      userId: args.userId,
      event: 'cadence_paused',
      message: 'Cadência pausada — envio manual bloqueado (contato bloqueado ou e-mail descadastrado)',
      metadata: { reason: args.reason, cadence_id: args.cadenceId, enrollment_id: args.enrollmentId, manual: true },
    });
  } catch (err) {
    console.error('[execute-activity] pausa por bloqueio:', err instanceof Error ? err.message : err);
  }
}

interface AdvanceArgs {
  enrollmentId: string;
  cadenceId: string;
  stepId: string;
  userId: string;
  leadId: string;
  to: string;
  orgId: string;
}

/**
 * Avança o enrollment após um step executado, atomicamente, via RPC
 * `advance_enrollment_after_step` (row-locked + idempotente). Reexecuções,
 * retries e duplos cliques não duplicam nem regridem o cursor. Dispara a
 * notificação de cadência concluída quando o RPC sinaliza `completed`.
 *
 * Tolerante a erro: loga e retorna sem estourar a action — o estado fica
 * reconciliável por uma nova execução (o RPC é idempotente).
 */
async function advanceEnrollment(
  supabase: SupabaseClient,
  { enrollmentId, cadenceId, stepId, userId, leadId, to, orgId }: AdvanceArgs,
): Promise<void> {
  const { data, error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{
    data: Array<{ advanced: boolean; completed: boolean; new_step: number | null }> | null;
    error: { message: string } | null;
  }>)('advance_enrollment_after_step', {
    p_enrollment_id: enrollmentId,
    p_executed_step_id: stepId,
    p_performed_by: userId,
  });

  if (error) {
    console.error('[execute-activity] advance_enrollment_after_step falhou:', error.message);
    return;
  }

  if (data?.[0]?.completed) {
    // Rastro na timeline: fim natural da cadência (rodou todos os passos).
    await logLeadEvent(supabase, {
      orgId,
      leadId,
      userId,
      event: 'cadence_completed',
      message: 'Cadência concluída — todos os passos foram executados',
      metadata: { cadence_id: cadenceId, enrollment_id: enrollmentId },
    });

    // Fim da cadência sem resposta → Perdido "Nunca respondeu" na hora.
    await markLeadLostOnCadenceEnd({ orgId, leadId, cadenceId, enrollmentId });

    const leadDisplay = to || leadId.slice(0, 8);
    createNotification({
      org_id: orgId,
      user_id: userId,
      type: 'cadence_completed',
      title: 'Cadência concluída',
      body: `Todos os steps foram executados para ${leadDisplay}`,
      resource_type: 'lead',
      resource_id: leadId,
    }).catch((err) => console.error('[notification] cadence_completed failed:', err));
  }
}
