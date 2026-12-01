'use server';

import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@/lib/actions/action-result';
import { handleQueryError } from '@/lib/actions/handle-error';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';

import { z } from 'zod';

import { SKIP_NOTE_MAX, SWITCH_REASON_VALUES } from '@/features/activities/constants/skip-reasons';
import { logLeadEvent, logLeadEventBulk } from '@/features/leads/actions/log-lead-event';

import { createCadenceSchema, createCadenceStepSchema, updateCadenceSchema } from '../cadence.schemas';
import { type AutoSendCadence, loadAutoSend, loadCadenceAutoSend } from '../services/auto-send';
import { TEST_MODE_CHECK_FAILED, loadTestCadences, refuseTestCadence } from '../services/test-mode';
import type { CadenceRow, CadenceStepRow } from '../types';
import {
  AUTO_SEND_NOT_CONFIRMED,
  MAX_AUTO_SEND_BATCH,
  autoSendLimitMessage,
} from '../utils/auto-send';
import { skippedEnrollError } from '../utils/enroll-skip-format';
import { TEST_MODE_QUESTION } from '../utils/test-mode';

export async function createCadence(
  input: Record<string, unknown>,
): Promise<ActionResult<CadenceRow>> {
  const parsed = createCadenceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos' };
  }

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, role, supabase } = auth.data;

  const { data, error } = (await from(supabase, 'cadences')
    .insert({
      org_id: orgId,
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      type: parsed.data.type,
      priority: parsed.data.priority,
      origin: parsed.data.origin,
      auto_loss_after_days: parsed.data.auto_loss_after_days ?? null,
      auto_loss_reason_id: parsed.data.auto_loss_reason_id ?? null,
      // Só manager decide para onde o SDR pode mover leads; SDR criando
      // cadência fica com o default (true) do banco.
      ...(role === 'manager' && parsed.data.sdr_switch_allowed !== undefined
        ? { sdr_switch_allowed: parsed.data.sdr_switch_allowed }
        : {}),
      status: 'draft',
      total_steps: 0,
      created_by: userId,
    } as Record<string, unknown>)
    .select('*')
    .single()) as { data: CadenceRow | null; error: { message: string } | null };

  const qErr = handleQueryError(error, 'Erro ao criar cadência', 'cadences');
  if (qErr) return qErr;

  return { success: true, data: data! };
}

export async function updateCadence(
  cadenceId: string,
  input: Record<string, unknown>,
): Promise<ActionResult<CadenceRow>> {
  const parsed = updateCadenceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos' };
  }

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, role, supabase } = auth.data;

  // `sdr_switch_allowed` é decisão do gestor: SDR editando a cadência não
  // consegue liberar a própria troca.
  const patch: Record<string, unknown> = { ...parsed.data };
  if (role !== 'manager') delete patch.sdr_switch_allowed;

  const { data, error } = (await from(supabase, 'cadences')
    .update(patch)
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .select('*')
    .single()) as { data: CadenceRow | null; error: { message: string } | null };

  const qErr2 = handleQueryError(error, 'Erro ao atualizar cadência', 'cadences');
  if (qErr2) return qErr2;

  return { success: true, data: data! };
}

export async function deleteCadence(
  cadenceId: string,
): Promise<ActionResult<{ deleted: boolean }>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, supabase } = auth.data;

  // Soft delete — select the updated row to confirm it was actually modified
  const { data: updated, error } = await from(supabase, 'cadences')
    .update({ deleted_at: new Date().toISOString() } as Record<string, unknown>)
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .select('id')
    .maybeSingle();

  const qErr3 = handleQueryError(error, 'Erro ao deletar cadência', 'deleteCadence');
  if (qErr3) return qErr3;

  if (!updated) {
    console.error('[deleteCadence] No rows affected for cadenceId:', cadenceId);
    return { success: false, error: 'Cadência não encontrada' };
  }

  revalidatePath('/cadences');
  return { success: true, data: { deleted: true } };
}

export async function activateCadence(
  cadenceId: string,
  options: { testMode?: boolean } = {},
): Promise<ActionResult<CadenceRow>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, role, supabase } = auth.data;

  // Check minimum 2 steps
  const { count } = (await from(supabase, 'cadence_steps')
    .select('id', { count: 'exact', head: true })
    .eq('cadence_id', cadenceId)) as { count: number | null };

  if ((count ?? 0) < 2) {
    return { success: false, error: 'Cadência precisa de no mínimo 2 passos para ser ativada' };
  }

  // Gestor ativando cadência que envia sozinha responde se é teste. Antes da migration
  // (coluna ausente) não há pergunta e a ativação é a de sempre.
  const patch: Record<string, unknown> = { status: 'active' };
  if (role === 'manager') {
    const test = await loadTestCadences(supabase, orgId, [cadenceId]);
    if (test.error) return { success: false, error: TEST_MODE_CHECK_FAILED };
    // Já em teste: não pergunta nem aceita "não" por aqui. Desligar é só pelo menu, que
    // confirma.
    const asks = test.available && !test.ids.has(cadenceId);
    if (asks && typeof options?.testMode === 'boolean') {
      patch.test_mode = options.testMode;
    } else if (asks) {
      const sends = await loadCadenceAutoSend(supabase, orgId, cadenceId);
      if (sends.error) {
        return { success: false, error: 'Não foi possível conferir se a cadência envia sozinha. Tente de novo.' };
      }
      if (sends.autoSend) {
        return { success: false, error: 'Diga se a cadência é de teste', code: TEST_MODE_QUESTION };
      }
    }
  }

  const { data, error } = (await from(supabase, 'cadences')
    .update(patch)
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .select('*')
    .single()) as { data: CadenceRow | null; error: { message: string } | null };

  const qErr4 = handleQueryError(error, 'Erro ao ativar cadência', 'cadences');
  if (qErr4) return qErr4;

  return { success: true, data: data! };
}

export async function addCadenceStep(
  cadenceId: string,
  input: Record<string, unknown>,
): Promise<ActionResult<CadenceStepRow>> {
  const parsed = createCadenceStepSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos' };
  }

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, supabase } = auth.data;

  // Verify cadence belongs to org
  const { data: cadence } = (await from(supabase, 'cadences')
    .select('id, total_steps')
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .single()) as { data: { id: string; total_steps: number } | null };

  if (!cadence) {
    return { success: false, error: 'Cadência não encontrada' };
  }

  const { data: step, error } = (await from(supabase, 'cadence_steps')
    .insert({
      cadence_id: cadenceId,
      step_order: parsed.data.step_order,
      channel: parsed.data.channel,
      template_id: parsed.data.template_id ?? null,
      delay_days: parsed.data.delay_days,
      delay_hours: parsed.data.delay_hours,
      ai_personalization: parsed.data.ai_personalization,
    } as Record<string, unknown>)
    .select('*')
    .single()) as { data: CadenceStepRow | null; error: { message: string } | null };

  const qErr5 = handleQueryError(error, 'Erro ao adicionar passo', 'cadences');
  if (qErr5) return qErr5;

  // Update total_steps
  const { error: countErr } = await from(supabase, 'cadences')
    .update({ total_steps: cadence.total_steps + 1 } as Record<string, unknown>)
    .eq('id', cadenceId);
  if (countErr) console.error(`[addCadenceStep] Failed to update total_steps for cadence=${cadenceId}:`, countErr);

  return { success: true, data: step! };
}

export async function removeCadenceStep(
  cadenceId: string,
  stepId: string,
): Promise<ActionResult<{ removed: boolean }>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, supabase } = auth.data;

  // Verify cadence belongs to org
  const { data: cadence } = (await from(supabase, 'cadences')
    .select('id, total_steps')
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .single()) as { data: { id: string; total_steps: number } | null };

  if (!cadence) {
    return { success: false, error: 'Cadência não encontrada' };
  }

  const { error } = await from(supabase, 'cadence_steps')
    .delete()
    .eq('id', stepId)
    .eq('cadence_id', cadenceId);

  const qErr6 = handleQueryError(error, 'Erro ao remover passo', 'cadences');
  if (qErr6) return qErr6;

  // Update total_steps
  const newTotal = Math.max(0, cadence.total_steps - 1);
  const { error: countErr } = await from(supabase, 'cadences')
    .update({ total_steps: newTotal } as Record<string, unknown>)
    .eq('id', cadenceId);
  if (countErr) console.error(`[removeCadenceStep] Failed to update total_steps for cadence=${cadenceId}:`, countErr);

  return { success: true, data: { removed: true } };
}

export async function duplicateCadence(
  cadenceId: string,
): Promise<ActionResult<CadenceRow>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;

  // Fetch source cadence
  const { data: source, error: srcErr } = (await from(supabase, 'cadences')
    .select('*')
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .single()) as { data: CadenceRow | null; error: { message: string } | null };

  if (srcErr || !source) {
    return { success: false, error: 'Cadência não encontrada' };
  }

  // Fetch source steps
  const { data: steps } = (await from(supabase, 'cadence_steps')
    .select('*')
    .eq('cadence_id', cadenceId)
    .order('step_order', { ascending: true })) as { data: CadenceStepRow[] | null };

  // Create new cadence with all fields
  const { data: newCadence, error: createErr } = (await from(supabase, 'cadences')
    .insert({
      org_id: orgId,
      name: `${source.name.replace(/ \(cópia\)$/,'')} (cópia)`,
      description: source.description,
      type: source.type,
      priority: source.priority,
      origin: source.origin,
      auto_loss_after_days: source.auto_loss_after_days,
      auto_loss_reason_id: source.auto_loss_reason_id,
      // Cópia de cadência de teste continua de teste.
      ...(source.test_mode === true && { test_mode: true }),
      status: 'draft',
      total_steps: 0,
      created_by: userId,
    } as Record<string, unknown>)
    .select('*')
    .single()) as { data: CadenceRow | null; error: { message: string } | null };

  if (createErr || !newCadence) {
    return { success: false, error: 'Erro ao duplicar cadência' };
  }

  // Copy steps
  if (steps && steps.length > 0) {
    const stepInserts = steps.map((s) => ({
      cadence_id: newCadence.id,
      step_order: s.step_order,
      channel: s.channel,
      template_id: s.template_id,
      delay_days: s.delay_days,
      delay_hours: s.delay_hours,
      ai_personalization: s.ai_personalization,
      activity_name: s.activity_name,
      instructions: s.instructions,
      reply_type: s.reply_type,
      template_id_b: s.template_id_b,
      ab_enabled: s.ab_enabled,
      ab_distribution: s.ab_distribution,
      ab_winner_variant: null,
      ab_winner_at: null,
      ab_enabled_at: null,
    } as Record<string, unknown>));

    const { error: stepsErr } = await from(supabase, 'cadence_steps').insert(stepInserts);
    if (stepsErr) console.error(`[duplicateCadence] Failed to copy steps for cadence=${newCadence.id}:`, stepsErr);

    // Update total_steps
    const { error: countErr } = await from(supabase, 'cadences')
      .update({ total_steps: steps.length } as Record<string, unknown>)
      .eq('id', newCadence.id);
    if (countErr) console.error(`[duplicateCadence] Failed to update total_steps for cadence=${newCadence.id}:`, countErr);

    newCadence.total_steps = steps.length;
  }

  return { success: true, data: newCadence };
}

/** Cadências que rodam em paralelo a outra por desenho (E-mail auto, BDR IA). */
function runsInParallel(cadence: { type?: string | null; executor?: string | null } | null | undefined): boolean {
  return cadence?.type === 'auto_email' || cadence?.executor === 'bdr_ai';
}

const ENROLL_CONFLICT_CHUNK = 200;

export interface AutoSendOptions {
  /** Obrigatório em cadência que envia sozinha: a pessoa viu o que sai e confirmou. */
  confirmAutoSend?: boolean;
}

/**
 * Trava de cadência com envio automático. Roda antes de qualquer escrita; devolve o motivo
 * da recusa, ou null para seguir.
 */
async function refuseAutoSend(
  supabase: Parameters<typeof loadAutoSend>[0],
  orgId: string,
  cadence: AutoSendCadence,
  leadIds: string[],
  confirmed: boolean,
): Promise<{ success: false; error: string; code: string } | null> {
  const { byId, error } = await loadAutoSend(supabase, orgId, [cadence]);
  if (error) {
    console.error('[enrollLeads] Failed to check auto send:', error);
    return {
      success: false,
      error: 'Não foi possível conferir se a cadência envia sozinha. Tente de novo.',
      code: 'AUTO_SEND_CHECK_FAILED',
    };
  }
  if (!byId.has(cadence.id)) return null;
  const count = new Set(leadIds).size;
  if (count > MAX_AUTO_SEND_BATCH) {
    return { success: false, error: autoSendLimitMessage(count), code: 'AUTO_SEND_LIMIT' };
  }
  if (!confirmed) {
    return { success: false, error: AUTO_SEND_NOT_CONFIRMED, code: 'AUTO_SEND_NOT_CONFIRMED' };
  }
  return null;
}

export async function enrollLeads(
  cadenceId: string,
  leadIds: string[],
  initialStatus: 'active' | 'paused' = 'active',
  options: AutoSendOptions & {
    /** Início agendado: a inscrição nasce pausada com a data e o motor a ativa a partir dela. */
    scheduledStartAt?: string;
  } = {},
): Promise<ActionResult<{ enrolled: number; errors: string[] }>> {
  return enrollLeadsInternal(cadenceId, leadIds, initialStatus, {
    confirmAutoSend: options?.confirmAutoSend === true,
    scheduledStartAt: options?.scheduledStartAt,
  });
}

/**
 * `fromSwitch` só é usado pelo "Trocar cadência", que já encerrou todas as inscrições
 * abertas do lead (sem conflito a checar) e já passou pela trava de envio automático.
 */
async function enrollLeadsInternal(
  cadenceId: string,
  leadIds: string[],
  initialStatus: 'active' | 'paused',
  {
    confirmAutoSend = false,
    fromSwitch = false,
    scheduledStartAt,
  }: { confirmAutoSend?: boolean; fromSwitch?: boolean; scheduledStartAt?: string },
): Promise<ActionResult<{ enrolled: number; errors: string[] }>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, role, supabase } = auth.data;

  // Verify cadence is active
  const { data: cadence } = (await from(supabase, 'cadences')
    .select('id, name, status, type, executor')
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .single()) as {
    data: { id: string; name: string; status: string; type?: string | null; executor?: string | null } | null;
  };

  if (!cadence) {
    return { success: false, error: 'Cadência não encontrada' };
  }

  if (cadence.status !== 'active') {
    return { success: false, error: 'Cadência precisa estar ativa para inscrever leads' };
  }

  if (!fromSwitch) {
    const refusal =
      (await refuseTestCadence(supabase, orgId, cadence.id, role)) ??
      (await refuseAutoSend(supabase, orgId, cadence, leadIds, confirmAutoSend));
    if (refusal) return refusal;
  }

  let enrolled = 0;
  const errors: string[] = [];

  // Pista 15: só inscreve leads da org da sessão (RLS de enrollments só olha org_id).
  const { data: ownLeads } = (await from(supabase, 'leads')
    .select('id')
    .eq('org_id', orgId)
    .in('id', leadIds)) as { data: { id: string }[] | null };
  const ownLeadIds = new Set((ownLeads ?? []).map((l) => l.id));

  // Lead já aberto em OUTRA cadência (active/paused) não entra numa segunda,
  // salvo se uma das duas roda em paralelo por desenho (auto_email / bdr_ai).
  const blockedBy = new Map<string, string>();
  if (!fromSwitch && !runsInParallel(cadence)) {
    const ids = leadIds.filter((id) => ownLeadIds.has(id));
    for (let i = 0; i < ids.length; i += ENROLL_CONFLICT_CHUNK) {
      const { data: open, error: openErr } = (await from(supabase, 'cadence_enrollments')
        .select('lead_id, cadence_id, cadence:cadences(name, type, executor, deleted_at)')
        .eq('org_id', orgId)
        .in('lead_id', ids.slice(i, i + ENROLL_CONFLICT_CHUNK))
        .in('status', ['active', 'paused'])) as {
        data: Array<{
          lead_id: string;
          cadence_id: string;
          cadence: { name: string; type?: string | null; executor?: string | null; deleted_at?: string | null } | null;
        }> | null;
        error: unknown;
      };
      if (openErr) {
        // Falha fechada: sem saber onde o lead está, não inscreve ninguém.
        console.error('[enrollLeads] Failed to check current enrollments:', openErr);
        return { success: false, error: 'Não foi possível checar as cadências atuais dos leads. Tente de novo.' };
      }
      for (const row of open ?? []) {
        if (row.cadence_id === cadenceId || !row.cadence || row.cadence.deleted_at || runsInParallel(row.cadence)) continue;
        if (!blockedBy.has(row.lead_id)) blockedBy.set(row.lead_id, row.cadence.name);
      }
    }
  }

  for (const leadId of leadIds) {
    if (!ownLeadIds.has(leadId)) {
      errors.push(`Lead ${leadId}: não encontrado`);
      continue;
    }
    const otherCadence = blockedBy.get(leadId);
    if (otherCadence) {
      errors.push(skippedEnrollError(leadId, otherCadence));
      continue;
    }
    // Complete any existing active/paused enrollment for this lead in this cadence
    const { error: completeErr } = await from(supabase, 'cadence_enrollments')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
      } as Record<string, unknown>)
      .eq('org_id', orgId)
      .eq('cadence_id', cadenceId)
      .eq('lead_id', leadId)
      .in('status', ['active', 'paused']);
    if (completeErr) console.error(`[enrollLeads] Failed to complete previous enrollment for lead=${leadId}:`, completeErr);

    const { error } = await from(supabase, 'cadence_enrollments')
      .insert({
        cadence_id: cadenceId,
        lead_id: leadId,
        org_id: orgId,
        current_step: 1,
        enrolled_by: userId,
        // Data e pausa no mesmo INSERT: não existe momento ativo antes da data. Gravar
        // `next_step_due` depois não serve (o gatilho o recalcula ao ativar).
        ...(scheduledStartAt
          ? { status: 'paused', scheduled_start_at: scheduledStartAt }
          : { status: initialStatus }),
      } as Record<string, unknown>);

    if (error) {
      errors.push(`Lead ${leadId}: ${error.message ?? 'já inscrito ou erro'}`);
    } else {
      enrolled++;
      // Awaited de propósito: como fire-and-forget o insert podia ser
      // descartado quando a Server Action retornava antes, e a inscrição
      // sumia do histórico do lead.
      await logLeadEvent(supabase, {
        orgId,
        leadId,
        userId,
        event: 'cadence_enrolled',
        message: `Inscrito na cadência: ${cadence.name}`,
        metadata: { cadence_id: cadenceId, cadence_name: cadence.name },
      });
    }
  }

  return { success: true, data: { enrolled, errors } };
}

/**
 * Switch leads from any active cadence to a new one.
 * Completes ALL active/paused enrollments across all cadences, then enrolls in the target.
 */
export interface SwitchCadenceOptions {
  /** Motivo de 1 clique (obrigatório na UI da fila; opcional em fluxos legados/bulk). */
  reason?: string;
  note?: string;
}

// Motivo restrito à lista fixa e observação com teto — o valor vai para
// message_content/metadata, então não pode ser string livre (QA SEC-001).
const switchOptionsSchema = z.object({
  reason: z.enum(SWITCH_REASON_VALUES).optional(),
  note: z.string().trim().max(SKIP_NOTE_MAX).optional(),
});

export async function switchLeadsCadence(
  targetCadenceId: string,
  leadIds: string[],
  options: SwitchCadenceOptions & AutoSendOptions = {},
): Promise<ActionResult<{ enrolled: number; errors: string[] }>> {
  const parsedOptions = switchOptionsSchema.safeParse(options);
  if (!parsedOptions.success) {
    return { success: false, error: parsedOptions.error.issues[0]?.message ?? 'Motivo inválido' };
  }

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, role, supabase } = auth.data;

  // Verify target cadence is active
  const { data: cadence } = (await from(supabase, 'cadences')
    .select('id, status, name, sdr_switch_allowed, type, executor')
    .eq('id', targetCadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .single()) as {
    data: {
      id: string;
      status: string;
      name: string;
      sdr_switch_allowed: boolean | null;
      type?: string | null;
      executor?: string | null;
    } | null;
  };

  if (!cadence) return { success: false, error: 'Cadência não encontrada' };
  if (cadence.status !== 'active') return { success: false, error: 'Cadência precisa estar ativa' };

  // Gestor decide para onde o SDR pode mover leads. O diálogo já esconde as
  // cadências bloqueadas; aqui é a trava de verdade (chamada direta).
  if (role !== 'manager' && cadence.sdr_switch_allowed === false) {
    return {
      success: false,
      error: 'Só o gestor pode mover leads para esta cadência',
      code: 'FORBIDDEN',
    };
  }

  // Antes de encerrar a cadência atual: recusar depois deixaria o lead sem nenhuma.
  const refusal =
    (await refuseTestCadence(supabase, orgId, cadence.id, role)) ??
    (await refuseAutoSend(supabase, orgId, cadence, leadIds, options?.confirmAutoSend === true));
  if (refusal) return refusal;

  const reason = parsedOptions.data.reason ?? null;
  const note = parsedOptions.data.note || null;

  // Capture which leads currently have active/paused enrollments BEFORE closing
  // them, so the switch-out leaves a timeline trace. Without this, the lead's
  // exit from its prior cadence(s) was invisible (enrollLeads only logs the
  // new enrollment).
  const { data: priorEnrollments } = (await from(supabase, 'cadence_enrollments')
    .select('lead_id')
    .in('lead_id', leadIds)
    .eq('org_id', orgId)
    .in('status', ['active', 'paused'])) as { data: Array<{ lead_id: string }> | null };
  const switchedLeadIds = [...new Set((priorEnrollments ?? []).map((e) => e.lead_id))];

  // Complete ALL active/paused enrollments for these leads (any cadence)
  for (const leadId of leadIds) {
    await from(supabase, 'cadence_enrollments')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
      } as Record<string, unknown>)
      .eq('lead_id', leadId)
      .eq('org_id', orgId)
      .in('status', ['active', 'paused']);
  }

  if (switchedLeadIds.length > 0) {
    await logLeadEventBulk(supabase, {
      orgId,
      leadIds: switchedLeadIds,
      userId,
      event: 'cadence_switched',
      message: `Cadência anterior encerrada — lead movido para "${cadence.name}"${reason ? ` | Motivo: ${reason}` : ''}${note ? ` | Obs: ${note}` : ''}`,
      metadata: { cadence_id: targetCadenceId, switch_reason: reason, switch_note: note },
    });
  }

  // Now enroll in the target cadence
  return enrollLeadsInternal(targetCadenceId, leadIds, 'active', { fromSwitch: true });
}
