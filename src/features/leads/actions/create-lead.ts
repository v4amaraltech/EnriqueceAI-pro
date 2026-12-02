'use server';

import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@/lib/actions/action-result';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { ERR_LEAD_LIMIT_REACHED } from '@/lib/constants/error-codes';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { from } from '@/lib/supabase/from';
import { applyFitScores } from '../services/apply-fit-score.service';
import { countOrgLeads } from '../services/org-lead-count';
import { exceedsLimit, isUnlimited } from '@/lib/utils/plan-limits';

import { enrollLeads } from '@/features/cadences/actions/manage-cadences';
import { loadCadenceAutoSend } from '@/features/cadences/services/auto-send';
import { refuseTestCadence } from '@/features/cadences/services/test-mode';
import { AUTO_SEND_NOT_CONFIRMED } from '@/features/cadences/utils/auto-send';
import { dispatchWebhookEvent } from '@/features/cadences/services/webhook-dispatch.service';
import { createNotificationsForOrgMembers } from '@/features/notifications/services/notification.service';

import { RESOURCE_ALERT_THRESHOLD } from '@/lib/constants/limits';

import { createLeadSchema, normalizeOriginFields } from '../schemas/lead.schemas';
import { logLeadEvent } from './log-lead-event';

export async function createLead(
  rawData: Record<string, unknown>,
): Promise<ActionResult<{ id: string; warning?: string }>> {
  const parsed = createLeadSchema.safeParse(rawData);
  if (!parsed.success) {
    const firstError = parsed.error.errors[0];
    return { success: false, error: firstError?.message ?? 'Dados inválidos' };
  }

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, role, supabase } = auth.data;

  // As checagens de duplicata (email/telefone) DEVEM enxergar a organização
  // inteira — igual ao índice único org-wide `leads_org_id_email_active_key`.
  // Com `lead_visibility_mode='own'`, o `supabase` (RLS) só vê os leads do
  // próprio usuário; um lead duplicado de OUTRO responsável passava despercebido
  // na checagem e só era barrado pelo índice no INSERT, virando o erro genérico
  // "Erro ao criar lead". O service role alinha a checagem ao índice.
  const dupCheckClient = createServiceRoleClient();

  // Check lead limit
  let currentLeads = 0;
  let maxLeads = 0;
  let hasLimitInfo = false;

  const { data: sub } = (await from(supabase, 'subscriptions')
    .select('plan_id')
    .eq('org_id', orgId)
    .maybeSingle()) as { data: { plan_id: string } | null };

  if (sub) {
    const { data: plan } = (await from(supabase, 'plans')
      .select('max_leads')
      .eq('id', sub.plan_id)
      .single()) as { data: { max_leads: number } | null };

    if (plan) {
      maxLeads = plan.max_leads;
      const leadCount = await countOrgLeads(orgId);

      currentLeads = leadCount ?? 0;
      hasLimitInfo = true;

      if (exceedsLimit(currentLeads, 1, maxLeads)) {
        return {
          success: false,
          error: `Limite de leads atingido (${currentLeads}/${maxLeads}). Faça upgrade para adicionar mais.`,
          code: ERR_LEAD_LIMIT_REACHED,
        };
      }
    }
  }

  // Validate assigned_to belongs to same org
  const { data: assignee } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('user_id', parsed.data.assigned_to)
    .eq('org_id', orgId)
    .eq('status', 'active')
    .single()) as { data: { user_id: string } | null };

  if (!assignee) {
    return { success: false, error: 'Responsável não pertence à organização' };
  }

  // Check duplicate by email within same org (case-insensitive — providers
  // treat email as case-insensitive and we have legacy rows with mixed case)
  if (parsed.data.email) {
    const { data: existingByEmail } = await from(dupCheckClient, 'leads')
      .select('id, email, first_name, last_name')
      .eq('org_id', orgId)
      .ilike('email', parsed.data.email)
      .is('deleted_at', null)
      .maybeSingle();

    if (existingByEmail) {
      const name = [existingByEmail.first_name, existingByEmail.last_name].filter(Boolean).join(' ');
      return {
        success: false,
        error: `Já existe um lead com o email ${parsed.data.email}${name ? ` (${name})` : ''}`,
      };
    }
  }

  // Check duplicate by phone within same org
  if (parsed.data.telefone) {
    const cleanPhone = parsed.data.telefone.replace(/\D/g, '');
    if (cleanPhone.length >= 8) {
      const phoneSuffix = cleanPhone.slice(-8);
      // Puxa os telefones da org (service role — vê todos os responsáveis) e
      // compara pelos DÍGITOS em JS. O telefone é salvo com formatação variável
      // ("+55 69 99221-6392", "(69) 99221-6392"), então casar por LIKE no banco
      // falhava com hífens/espaços — e o PostgREST não transforma a coluna no filtro.
      const { data: orgPhones } = (await from(dupCheckClient, 'leads')
        .select('id, telefone, first_name, last_name')
        .eq('org_id', orgId)
        .is('deleted_at', null)
        .not('telefone', 'is', null)) as { data: Array<{ id: string; telefone: string | null; first_name: string | null; last_name: string | null }> | null };

      const existingByPhone = (orgPhones ?? []).filter(
        (l) => (l.telefone ?? '').replace(/\D/g, '').endsWith(phoneSuffix),
      );

      if (existingByPhone && existingByPhone.length > 0) {
        const dup = existingByPhone[0]!;
        const name = [dup.first_name, dup.last_name].filter(Boolean).join(' ');
        return {
          success: false,
          error: `Já existe um lead com o telefone ${parsed.data.telefone}${name ? ` (${name})` : ''}`,
        };
      }
    }
  }

  const isScheduled = !!parsed.data.cadence_id && parsed.data.enrollment_mode === 'scheduled';
  if (isScheduled && !parsed.data.scheduled_start) {
    return { success: false, error: 'Informe a data de início agendado. O lead não foi criado.' };
  }

  if (parsed.data.cadence_id) {
    const refusal = await refuseTestCadence(supabase, orgId, parsed.data.cadence_id, role);
    if (refusal) return { ...refusal, error: `${refusal.error} O lead não foi criado.` };
  }

  // Antes de criar: a falha na inscrição não derruba o cadastro, então recusar depois
  // deixaria o lead criado fora da cadência sem ninguém saber.
  if (parsed.data.cadence_id && parsed.data.confirm_auto_send !== true) {
    const check = await loadCadenceAutoSend(supabase, orgId, parsed.data.cadence_id);
    if (check.error) {
      console.error('[leads] Failed to check auto send:', check.error);
      return {
        success: false,
        error: 'Não foi possível conferir se a cadência envia sozinha. O lead não foi criado; tente de novo.',
      };
    }
    if (check.autoSend) {
      return { success: false, error: `${AUTO_SEND_NOT_CONFIRMED} O lead não foi criado.` };
    }
  }

  const normalized = normalizeOriginFields(parsed.data.lead_source, parsed.data.canal || null);

  // 1. Create the lead
  const { data: lead, error } = await from(supabase, 'leads')
    .insert({
      org_id: orgId,
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      nome_fantasia: parsed.data.empresa,
      email: parsed.data.email,
      telefone: parsed.data.telefone,
      job_title: parsed.data.job_title,
      segmento: parsed.data.segmento,
      lead_source: normalized.lead_source,
      canal: normalized.canal,
      is_inbound: parsed.data.is_inbound,
      assigned_to: parsed.data.assigned_to,
      created_by: userId,
    } as Record<string, unknown>)
    .select('id')
    .single();

  if (error || !lead) {
    // Rede de segurança: o índice único de email (`leads_org_id_email_active_key`)
    // é org-wide. Uma corrida entre a checagem acima e o INSERT — ou qualquer dup
    // residual — é barrada aqui pelo 23505; traduz para mensagem clara em vez do
    // genérico "Erro ao criar lead".
    if ((error as { code?: string } | null)?.code === '23505') {
      return { success: false, error: 'Já existe um lead com este email nesta organização.' };
    }
    return { success: false, error: 'Erro ao criar lead' };
  }

  const leadId = (lead as { id: string }).id;
  await applyFitScores(createServiceRoleClient(), orgId, [leadId]);

  // Log lead creation to timeline
  logLeadEvent(supabase, {
    orgId,
    leadId,
    userId,
    event: 'lead_created',
    message: `Lead criado manualmente por SDR`,
    metadata: { source: 'manual', canal: parsed.data.canal ?? null, lead_source: parsed.data.lead_source ?? null },
  });

  // Dispatch lead.created webhook
  dispatchWebhookEvent(supabase, orgId, 'lead.created', {
    lead_id: leadId,
    email: parsed.data.email ?? null,
    first_name: parsed.data.first_name,
    last_name: parsed.data.last_name ?? null,
  }).catch((err) => console.error('[webhook] lead.created dispatch failed:', err));

  // Notify assigned SDR if different from creator (manager assigned lead to SDR)
  const assignedTo = parsed.data.assigned_to;
  if (assignedTo && assignedTo !== userId) {
    import('@/features/notifications/services/notification.service').then(({ createNotification }) => {
      const leadName = parsed.data.empresa || [parsed.data.first_name, parsed.data.last_name].filter(Boolean).join(' ') || 'Lead';
      const isInbound = parsed.data.is_inbound === true;
      createNotification({
        org_id: orgId,
        user_id: assignedTo,
        type: isInbound ? 'lead_inbound' : 'activity_reminder',
        title: isInbound ? `Novo lead inbound: ${leadName}` : `Novo lead atribuído: ${leadName}`,
        body: [parsed.data.lead_source, parsed.data.canal].filter(Boolean).join(' / ') || 'Criado manualmente',
        resource_type: 'lead',
        resource_id: leadId,
      }).catch((err: unknown) => console.error('[notification] lead_assigned failed:', err));
    });
  }

  // 2. Enroll in cadence if selected (non-blocking for lead creation)
  const cadenceId = parsed.data.cadence_id;
  let warning: string | undefined;
  if (cadenceId) {
    const confirmAutoSend = parsed.data.confirm_auto_send === true;
    const scheduledStartAt = isScheduled ? parsed.data.scheduled_start : undefined;
    let enrolled = false;
    let reason = '';
    try {
      const result = scheduledStartAt
        ? await enrollLeads(cadenceId, [leadId], 'paused', { confirmAutoSend, scheduledStartAt })
        : await enrollLeads(cadenceId, [leadId], 'active', { confirmAutoSend });
      enrolled = result.success && result.data.enrolled > 0;
      if (!result.success) reason = ` Motivo: ${result.error}`;
    } catch (err) {
      // Enrollment failure should not fail lead creation
      console.error('[leads] Failed to enroll new lead:', err);
    }
    if (scheduledStartAt && !enrolled) {
      warning = `O lead foi criado, mas o início na cadência não foi agendado.${reason} Confira a ficha do lead antes de inscrever de novo: pela ficha a cadência começa na hora.`;
    }
  }

  // Enrichment via CNPJ is only triggered for CSV imports, not manual creation

  // 3. Fire 80% lead threshold alert (fire-and-forget). Skipped for unlimited
  // plans — there's no meaningful threshold to alert on.
  if (hasLimitInfo && maxLeads > 0 && !isUnlimited(maxLeads)) {
    const newCount = currentLeads + 1;
    const threshold = Math.floor(maxLeads * RESOURCE_ALERT_THRESHOLD);
    if (currentLeads < threshold && newCount >= threshold) {
      fireLeadThresholdAlert(orgId, newCount, maxLeads).catch((err) =>
        console.error('[leads] Failed to send threshold alert:', err),
      );
    }
  }

  revalidatePath('/leads');

  return { success: true, data: { id: leadId, ...(warning && { warning }) } };
}

async function fireLeadThresholdAlert(orgId: string, used: number, limit: number): Promise<void> {
  // Deduplicate: check if alert already sent today
  const supabase = createServiceRoleClient();
  const today = new Date().toISOString().split('T')[0]!;

  const { data: existing } = (await from(supabase, 'notifications')
    .select('id')
    .eq('org_id', orgId)
    .eq('type', 'usage_limit_alert')
    .gte('created_at', `${today}T00:00:00`)
    .lt('created_at', `${today}T23:59:59.999`)
    .contains('metadata', { channel: 'leads' } as unknown as Record<string, unknown>)
    .limit(1)
    .maybeSingle()) as { data: { id: string } | null };

  if (existing) return;

  const pct = Math.round((used / limit) * 100);
  await createNotificationsForOrgMembers({
    orgId,
    type: 'usage_limit_alert',
    title: `Leads: ${pct}% do limite utilizado`,
    body: `Sua organização já tem ${used} de ${limit} leads. Considere fazer upgrade do plano.`,
    metadata: { channel: 'leads', used, limit, percentage: pct },
    roleFilter: 'manager',
  });
}
