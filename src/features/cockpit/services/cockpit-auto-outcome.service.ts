import type { SupabaseClient } from '@supabase/supabase-js';


import { mergeCallsMetadata } from '@/features/calls/services/merge-calls-metadata';

import type { AutoOutcomeRecordResult, AutoOutcomeUndoResult } from '../auto-dial.types';
import {
  AUTO_OUTCOME_CANCELLED_KEY,
  AUTO_OUTCOME_METADATA_KEY,
  AUTO_OUTCOME_LABELS,
  buildAutoOutcomeMarker,
  canUndoAutoOutcome,
  decideAutoOutcome,
  isAutoOutcomeCancelled,
  readAutoOutcomeMarker,
  readAutoOutcomeWritten,
} from '../utils/auto-outcome';
import { AUTO_DIAL_METADATA_KEY } from './cockpit-auto-dial.service';
import { loadMotorCall } from './cockpit-auto-dial-outcome.service';
import { revertMotorWrites } from './cockpit-auto-outcome-revert';

/**
 * "IA registrou: <resultado> — Desfazer" (call_outcome_auto_v1). Quem chama (a action) confere a flag ANTES.
 * Só ligação do PRÓPRIO usuário e do motor (`loadMotorCall`). O veredito é recalculado AQUI, com o que está na linha da
 * ligação: o navegador só manda o `callId`. Nunca grava `sdr_disposition` (quem grava é o motor, na 3ª tentativa do dia).
 */

function attemptNoOf(metadata: Record<string, unknown> | null): number | null {
  const marker = metadata?.[AUTO_DIAL_METADATA_KEY];
  const n = marker && typeof marker === 'object' ? (marker as { attempt_no?: unknown }).attempt_no : null;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/** Grava o marcador `calls.metadata.call_outcome_auto`. Idempotente: uma ligação nunca é registrada duas vezes. */
export async function recordMotorAutoOutcome(input: {
  supabase: SupabaseClient;
  orgId: string;
  userId: string;
  callId: string;
  now: Date;
}): Promise<AutoOutcomeRecordResult | { status: 'error' }> {
  const { supabase, orgId, userId, callId, now } = input;
  try {
    const call = await loadMotorCall(supabase, orgId, userId, callId);
    if (call === 'error') return { status: 'error' };
    if (!call || !call.lead_id) return { status: 'refused' };
    // Só ligação feita pelo motor (marcador `cockpit_auto_dial`): a tolerância de "ligação própria recente" do
    // `loadMotorCall` serve ao fluxo normal do motor, não a esta automação.
    if (call.metadata?.[AUTO_DIAL_METADATA_KEY] == null) return { status: 'refused' };
    // O hook já desistiu de mostrar este registro: nunca grava depois disso.
    if (isAutoOutcomeCancelled(call.metadata)) return { status: 'none' };

    // Já registrada (ou já desfeita): devolve o que existe, sem gravar de novo.
    const existing = readAutoOutcomeMarker(call.metadata);
    if (existing) {
      return existing.undone_at
        ? { status: 'already', undone: true }
        : { status: 'already', undone: false, label: AUTO_OUTCOME_LABELS[existing.prediction], source: existing.source };
    }

    const decision = decideAutoOutcome({ answeredAt: call.answered_at, durationSeconds: call.duration_seconds, metadata: call.metadata });
    if (!decision) return { status: 'none' };

    const marker = buildAutoOutcomeMarker(decision, { attemptNo: attemptNoOf(call.metadata), recordedAt: now });
    const merged = await mergeCallsMetadata(supabase, callId, { [AUTO_OUTCOME_METADATA_KEY]: marker }, { orgId });
    if (merged.error || !merged.updated) {
      console.error('[cockpit-auto-outcome] marcador:', merged.error ?? 'nenhuma linha atualizada');
      return { status: 'error' };
    }
    return { status: 'recorded', label: decision.label, source: decision.source };
  } catch (err) {
    console.error('[cockpit-auto-outcome] registrar:', err instanceof Error ? err.message : 'erro');
    return { status: 'error' };
  }
}

/**
 * Desfaz o registro da IA, até 30 min depois dele e uma única vez. Limpa `sdr_disposition` SÓ se ainda for o valor que a
 * IA/motor gravou (nunca apaga o que o SDR marcou) e marca `undone_at`/`undone_by` no marcador, para medir.
 */
export async function undoMotorAutoOutcome(input: {
  supabase: SupabaseClient;
  orgId: string;
  userId: string;
  callId: string;
  now: Date;
}): Promise<AutoOutcomeUndoResult | { status: 'error' }> {
  const { supabase, orgId, userId, callId, now } = input;
  try {
    const call = await loadMotorCall(supabase, orgId, userId, callId);
    if (call === 'error') return { status: 'error' };
    if (!call) return { status: 'refused' };

    const marker = readAutoOutcomeMarker(call.metadata);
    if (!marker) return { status: 'refused' };
    if (marker.undone_at) return { status: 'already_undone' };
    if (!canUndoAutoOutcome(marker, now)) return { status: 'expired' };

    // Registro que o hook desistiu de mostrar nunca vira "IA registrou" nem Desfazer.
    if (isAutoOutcomeCancelled(call.metadata)) return { status: 'refused' };

    // Reverte SÓ o que o motor gravou depois do registro (desfecho e nota padrão), e só se ainda for o valor dele.
    let cleared = false;
    const written = readAutoOutcomeWritten(call.metadata);
    if (written) {
      const r = await revertMotorWrites(supabase, { orgId, callId, leadId: call.lead_id, written });
      if (r.error) return { status: 'error' };
      cleared = r.clearedDisposition;
    }

    const undone = { ...marker, undone_at: now.toISOString(), undone_by: userId };
    const merged = await mergeCallsMetadata(supabase, callId, { [AUTO_OUTCOME_METADATA_KEY]: undone }, { orgId });
    if (merged.error) {
      console.error('[cockpit-auto-outcome] marcador do Desfazer:', merged.error);
      return { status: 'error' };
    }
    return { status: 'undone', cleared };
  } catch (err) {
    console.error('[cockpit-auto-outcome] desfazer:', err instanceof Error ? err.message : 'erro');
    return { status: 'error' };
  }
}

/**
 * O hook desistiu de mostrar o registro (demorou mais que o prazo, ou o fluxo mudou): marca a ligação como "não
 * mostrada" em chave PRÓPRIA. A medição não conta como "IA registrou" e o Desfazer não existe para ela. Se o registro
 * ainda não tinha chegado ao banco, ele passa a ser recusado (`none`). Não mexe em desfecho nenhum.
 */
export async function cancelMotorAutoOutcome(input: {
  supabase: SupabaseClient;
  orgId: string;
  userId: string;
  callId: string;
  now: Date;
}): Promise<{ status: 'cancelled' | 'refused' | 'error' }> {
  const { supabase, orgId, userId, callId, now } = input;
  try {
    const call = await loadMotorCall(supabase, orgId, userId, callId);
    if (call === 'error') return { status: 'error' };
    if (!call) return { status: 'refused' };
    if (isAutoOutcomeCancelled(call.metadata)) return { status: 'cancelled' };
    const merged = await mergeCallsMetadata(supabase, callId, { [AUTO_OUTCOME_CANCELLED_KEY]: { at: now.toISOString() } }, { orgId });
    if (merged.error) return { status: 'error' };
    return { status: 'cancelled' };
  } catch (err) {
    console.error('[cockpit-auto-outcome] cancelar:', err instanceof Error ? err.message : 'erro');
    return { status: 'error' };
  }
}
