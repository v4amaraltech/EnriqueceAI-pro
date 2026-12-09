'use server';

import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@/lib/actions/action-result';
import { handleQueryError } from '@/lib/actions/handle-error';
import { logAudit } from '@/lib/audit/audit-log';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { refuseTestCadence } from '@/features/cadences/services/test-mode';
import { from } from '@/lib/supabase/from';

import type { LossReasonRow } from '@/features/settings-prospecting/actions/loss-reasons-crud';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { logLeadEvent } from './log-lead-event';
import { dispatchWebhookEvent } from '@/features/cadences/services/webhook-dispatch.service';
import { createNotificationsForOrgMembers } from '@/features/notifications/services/notification.service';
import { scheduleInboundRecovery } from '../services/inbound-recovery.service';
import { isLeadDeleteGuardOn } from '../services/lead-delete-guard-flag';
import { DELETE_GUARD_DB_MESSAGE, DELETE_GUARD_MESSAGE } from '../constants/lead-delete-guard';

/** Complete all active/paused enrollments for a lead (uses service role to bypass RLS) */
async function completeEnrollmentsForLead(leadId: string, orgId: string) {
  const serviceClient = createServiceRoleClient();
  await from(serviceClient, 'cadence_enrollments')
    .update({ status: 'completed', completed_at: new Date().toISOString() } as Record<string, unknown>)
    .eq('lead_id', leadId)
    .eq('org_id', orgId)
    .in('status', ['active', 'paused']);
}

/** O RAISE do trigger desfaz o próprio log, então a tentativa barrada é registrada aqui. Só ids, sem dado pessoal. */
function logDeleteBlocked(orgId: string, userId: string, leadId: string, layer: 'app' | 'db'): void {
  logAudit({
    orgId,
    userId,
    action: 'lead.delete_blocked',
    resourceType: 'lead',
    resourceId: leadId,
    metadata: { fields: ['deleted_at'], layer },
  });
}

export async function archiveLead(
  leadId: string,
): Promise<ActionResult<void>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, supabase } = auth.data;

  // Só o gestor exclui lead. A chave app_flags.lead_delete_guard (enabled=false) libera app e banco;
  // erro ao ler a chave = travado. O trigger zz_lead_deleted_at_guard é a trava de verdade.
  if (auth.data.role !== 'manager' && (await isLeadDeleteGuardOn())) {
    logDeleteBlocked(orgId, auth.data.userId, leadId, 'app');
    return { success: false, error: DELETE_GUARD_MESSAGE };
  }

  // The "Archive lead" button was silently broken: it tried to set
  // status='archived' but lead_status enum only has new/contacted/qualified/won/
  // unqualified. The UPDATE returned a 22P02 every time, the button always
  // failed. Unify with bulkDeleteLeads: archive == soft-delete via deleted_at.
  const { data: archived, error } = (await from(supabase, 'leads')
    .update({ deleted_at: new Date().toISOString() } as Record<string, unknown>)
    .eq('id', leadId)
    .eq('org_id', orgId)
    .select('id')) as { data: { id: string }[] | null; error: unknown };

  // 42501 também é violação de RLS: só vale como trava se a mensagem for a do trigger.
  if ((error as { code?: string } | null)?.code === '42501' && (error as { message?: string }).message?.includes(DELETE_GUARD_DB_MESSAGE)) {
    logDeleteBlocked(orgId, auth.data.userId, leadId, 'db');
    return { success: false, error: DELETE_GUARD_MESSAGE };
  }

  const qErr = handleQueryError(error, 'Erro ao arquivar lead', 'lead-lifecycle');
  if (qErr) return qErr;

  // Pista 11: o UPDATE sob RLS atinge 0 linhas para lead de outra org. Sem esta
  // checagem o service-role abaixo encerraria cadências do outro tenant.
  if (!archived || archived.length === 0) {
    return { success: false, error: 'Lead não encontrado' };
  }

  await completeEnrollmentsForLead(leadId, orgId);

  logLeadEvent(supabase, {
    orgId,
    leadId,
    userId: auth.data.userId,
    event: 'lead_archived',
    message: 'Lead arquivado',
    metadata: { system_event: 'lead_archived' },
  });

  revalidatePath('/leads');
  revalidatePath(`/leads/${leadId}`);
  revalidatePath('/atividades');

  return { success: true, data: undefined };
}

export async function fetchLossReasons(): Promise<ActionResult<LossReasonRow[]>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, supabase } = auth.data;

  const { data, error } = (await from(supabase, 'loss_reasons')
    .select('*')
    .eq('org_id', orgId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })) as { data: LossReasonRow[] | null; error: unknown };

  const qErr2 = handleQueryError(error, 'Erro ao listar motivos de perda', 'lead-lifecycle');
  if (qErr2) return qErr2;
  return { success: true, data: data ?? [] };
}

export async function markLeadAsLost(
  leadId: string,
  lossReasonId: string,
  lossNotes?: string,
): Promise<ActionResult<void>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, supabase } = auth.data;

  // 1. Record the loss on the timeline FIRST, before flipping the lead status.
  // The interaction insert error must NEVER be swallowed: a lead marked
  // 'unqualified' with no timeline entry is invisible to the SDR (KUBA
  // SMARTHOME, 12/06/2026 — the loss persisted at 17:17 but this insert dropped
  // silently and the timeline stayed blank, 1 lead in 1270). Same ordering
  // rationale as expire-inactive-leads: the audit trail outlives the status flip.
  const { data: reason } = (await from(supabase, 'loss_reasons')
    .select('name')
    .eq('id', lossReasonId)
    .single()) as { data: { name: string } | null };

  const lossMessage = `Lead marcado como perdido — Motivo: ${reason?.name ?? 'Desconhecido'}${lossNotes ? ` | Obs: ${lossNotes}` : ''}`;
  const lossInteraction = {
    org_id: orgId,
    lead_id: leadId,
    channel: 'system',
    type: 'sent',
    message_content: lossMessage,
    performed_by: auth.data.userId,
    metadata: { system_event: 'lead_lost', loss_reason_id: lossReasonId, loss_reason_name: reason?.name },
  } as Record<string, unknown>;

  // Insert with one retry. The error is checked (never ignored) so a transient
  // failure is logged loudly instead of silently dropping the timeline event.
  let { error: interactionError } = await from(supabase, 'interactions').insert(lossInteraction);
  if (interactionError) {
    console.error(`[markLeadAsLost] lead=${leadId} interaction insert failed, retrying:`, interactionError.message);
    ({ error: interactionError } = await from(supabase, 'interactions').insert(lossInteraction));
    if (interactionError) {
      console.error(`[markLeadAsLost] lead=${leadId} interaction insert failed after retry:`, interactionError.message);
    }
  }

  // 2. Flip lead status to unqualified + persist the loss reason on the lead
  // (canonical source — the loss reason belongs to the lead, not a cadence;
  // the enrollment copy below is only stamped for active/paused enrollments).
  const { data: lostRows, error: leadError } = (await from(supabase, 'leads')
    .update({
      status: 'unqualified',
      loss_reason_id: lossReasonId,
      loss_notes: lossNotes ?? null,
    } as Record<string, unknown>)
    .eq('id', leadId)
    .eq('org_id', orgId)
    .select('id')) as { data: { id: string }[] | null; error: unknown };

  const qErr3 = handleQueryError(leadError, 'Erro ao marcar lead como perdido', 'lead-lifecycle');
  if (qErr3) return qErr3;

  // Pista 11: lead de outra org atinge 0 linhas; não seguir para o service-role.
  if (!lostRows || lostRows.length === 0) {
    return { success: false, error: 'Lead não encontrado' };
  }

  // Dispatch lead.unqualified webhook
  dispatchWebhookEvent(supabase, orgId, 'lead.unqualified', {
    lead_id: leadId,
    loss_reason_id: lossReasonId,
    loss_notes: lossNotes ?? null,
  }).catch((err) => console.error('[webhook] lead.unqualified dispatch failed:', err));

  // 3. Complete active/paused enrollments with loss reason (service role to bypass RLS)
  const enrollmentUpdate: Record<string, unknown> = {
    status: 'completed',
    loss_reason_id: lossReasonId,
    completed_at: new Date().toISOString(),
  };
  if (lossNotes) {
    enrollmentUpdate.loss_notes = lossNotes;
  }
  const serviceClient = createServiceRoleClient();
  await from(serviceClient, 'cadence_enrollments')
    .update(enrollmentUpdate)
    .eq('lead_id', leadId)
    .eq('org_id', orgId)
    .in('status', ['active', 'paused']);

  // 3b. Cancel pending scheduled return-activities for this lead. Without this,
  // a return scheduled before the loss decision keeps showing up in the SDR's
  // queue and they can "execute" the cadence on a lost lead — exactly what
  // happened on M&A distribuidora (lost on May 5, the SDR ran another call
  // from a stale scheduled activity on May 6).
  await from(serviceClient, 'scheduled_activities' as never)
    .update({ status: 'cancelled' } as Record<string, unknown>)
    .eq('lead_id', leadId)
    .eq('org_id', orgId)
    .eq('status', 'pending');

  // 3c. Recuperação automática de inbound: perda com motivo reativável
  // redistribui o lead entre os SDRs de outbound e agenda a cadência Recovery
  // (no-op se a org não tem regra, flag desligado ou lead não é inbound).
  await scheduleInboundRecovery({
    orgId,
    leadIds: [leadId],
    lossReasonName: reason?.name,
    userId: auth.data.userId,
  });

  // Notify managers that a lead was lost
  const leadName = (await from(supabase, 'leads').select('nome_fantasia, razao_social').eq('id', leadId).single() as { data: { nome_fantasia: string | null; razao_social: string | null } | null }).data;
  const displayName = leadName?.nome_fantasia ?? leadName?.razao_social ?? 'Lead';
  createNotificationsForOrgMembers({
    orgId,
    type: 'lead_lost',
    title: `Lead perdido: ${displayName}`,
    body: `Motivo: ${reason?.name ?? 'Desconhecido'}`,
    resourceType: 'lead',
    resourceId: leadId,
    roleFilter: 'manager',
    excludeUserId: auth.data.userId,
  }).catch((err) => console.error('[notification] lead_lost failed:', err));

  revalidatePath('/leads');
  revalidatePath(`/leads/${leadId}`);
  revalidatePath('/atividades');

  return { success: true, data: undefined };
}

export async function scheduleNewProspection(
  leadId: string,
  cadenceId: string,
  startDate: string,
): Promise<ActionResult<void>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, role, supabase } = auth.data;

  // Validate cadence is active and belongs to org
  const { data: cadence } = (await from(supabase, 'cadences')
    .select('id, status')
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .single()) as { data: { id: string; status: string } | null };

  if (!cadence) {
    return { success: false, error: 'Cadência não encontrada' };
  }

  if (cadence.status !== 'active') {
    return { success: false, error: 'Cadência precisa estar ativa' };
  }

  const refusal = await refuseTestCadence(supabase, orgId, cadence.id, role);
  if (refusal) return refusal;

  // Complete any existing active/paused enrollment for this lead in this cadence
  await from(supabase, 'cadence_enrollments')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
    } as Record<string, unknown>)
    .eq('cadence_id', cadenceId)
    .eq('lead_id', leadId)
    .in('status', ['active', 'paused']);

  // Create paused enrollment with scheduled_start_at
  const { data: enrollment, error: insertError } = (await from(supabase, 'cadence_enrollments')
    .insert({
      cadence_id: cadenceId,
      lead_id: leadId,
      org_id: orgId,
      current_step: 1,
      status: 'paused',
      enrolled_by: userId,
      scheduled_start_at: startDate,
    } as Record<string, unknown>)
    .select('id')
    .single()) as { data: { id: string } | null; error: { message: string } | null };

  const qErr4 = handleQueryError(insertError, 'Erro ao agendar prospecção', 'lead-lifecycle');
  if (qErr4 || !enrollment) return qErr4 ?? { success: false, error: 'Erro ao agendar prospecção' };

  // Set next_step_due to scheduled date (trigger won't fire — not updating status or current_step)
  await from(supabase, 'cadence_enrollments')
    .update({ next_step_due: startDate } as Record<string, unknown>)
    .eq('id', enrollment.id);

  const scheduledLabel = new Date(startDate).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
  await logLeadEvent(supabase, {
    orgId,
    leadId,
    userId,
    event: 'prospection_scheduled',
    message: `Nova prospecção agendada para ${scheduledLabel}`,
    metadata: { cadence_id: cadenceId, scheduled_start_at: startDate },
  });

  return { success: true, data: undefined };
}
