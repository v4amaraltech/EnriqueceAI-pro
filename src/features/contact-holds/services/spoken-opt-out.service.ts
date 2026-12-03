import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import type { OptOutChannel } from '@/features/calls/services/crm-auto-update/opt-out';
import { logLeadEvent } from '@/features/leads/actions/log-lead-event';
import { createNotification } from '@/features/notifications/services/notification.service';

import { SPOKEN_OPT_OUT_ORIGIN, spokenOptOutCopy } from '../utils/spoken-opt-out';
import { classifySpokenOptOut, type ReviewReason, type SpokenOptOutEvidence } from '../utils/spoken-opt-out-classifier';
import { isSpokenOptOutHoldEnabled } from './spoken-opt-out-flag';

export type SpokenOptOutResult = 'off' | 'blocked' | 'already' | 'review' | 'failed';

export interface SpokenOptOutInput extends SpokenOptOutEvidence {
  orgId: string;
  leadId: string;
  callId: string;
  channels: readonly OptOutChannel[];
}

type DbError = { code?: string; message?: string } | null;
type Rows<T> = { data: T[] | null; error: DbError };

function rowsOrThrow<T>({ data, error }: Rows<T>): T[] {
  if (error) throw new Error(error.message ?? 'consulta falhou');
  return data ?? [];
}

async function holdTotal(db: SupabaseClient, input: SpokenOptOutInput): Promise<boolean> {
  const inserted = rowsOrThrow(
    (await from(db, 'contact_holds')
      .upsert(
        { org_id: input.orgId, lead_id: input.leadId, tipo: 'total', origem: `${SPOKEN_OPT_OUT_ORIGIN}${input.callId}` } as Record<string, unknown>,
        { onConflict: 'lead_id,tipo', ignoreDuplicates: true },
      )
      .select('id')) as unknown as Rows<{ id: string }>,
  );
  return inserted.length > 0;
}

function logOnLead(db: SupabaseClient, input: SpokenOptOutInput, event: string, message: string, extra: Record<string, unknown>) {
  return logLeadEvent(db, { orgId: input.orgId, leadId: input.leadId, userId: null, event, message, metadata: { call_id: input.callId, channels: input.channels, ...extra } });
}

function notify(input: SpokenOptOutInput, userId: string, title: string, body: string) {
  return createNotification({ org_id: input.orgId, user_id: userId, type: 'activity_reminder', title, body, resource_type: 'lead', resource_id: input.leadId });
}

/** Bloqueio gravado: registra na ficha e avisa quem cuida do lead. */
async function warnOwner(db: SupabaseClient, input: SpokenOptOutInput): Promise<void> {
  await logOnLead(db, input, 'contact_hold_from_call', spokenOptOutCopy.notificationTitle, { scope: 'total' });
  const [lead] = rowsOrThrow(
    (await from(db, 'leads').select('assigned_to').eq('org_id', input.orgId).eq('id', input.leadId)) as unknown as Rows<{ assigned_to: string | null }>,
  );
  if (lead?.assigned_to) await notify(input, lead.assigned_to, spokenOptOutCopy.notificationTitle, spokenOptOutCopy.notificationBody);
}

/** Caso não claro: nada é bloqueado nem descadastrado; os gestores ativos decidem. */
async function askManagers(db: SupabaseClient, input: SpokenOptOutInput, reason: ReviewReason): Promise<void> {
  await logOnLead(db, input, 'spoken_opt_out_review', spokenOptOutCopy.reviewTitle, { reason });
  const managers = rowsOrThrow(
    (await from(db, 'organization_members').select('user_id').eq('org_id', input.orgId).eq('role', 'manager').eq('status', 'active')) as unknown as Rows<{ user_id: string }>,
  );
  // Um aviso que falha não segura os outros.
  const sent = await Promise.allSettled(managers.map((m) => notify(input, m.user_id, spokenOptOutCopy.reviewTitle, spokenOptOutCopy.reviewBody)));
  const failed = sent.filter((r) => r.status === 'rejected').length;
  if (managers.length === 0 || failed > 0) console.error(`[spoken-opt-out] revisão: ${failed} de ${managers.length} avisos falharam (ligação ${input.callId})`);
}

/**
 * Possível pedido de saída falado numa ligação. Caso claro: bloqueio `total`. Todo o resto: só aviso aos gestores
 * (ver `spoken-opt-out-classifier`). Nunca lança: roda dentro do processamento da ligação.
 */
export async function applySpokenOptOut(db: SupabaseClient, input: SpokenOptOutInput): Promise<SpokenOptOutResult> {
  try {
    if (!(await isSpokenOptOutHoldEnabled(input.orgId))) return 'off';
    const decision = classifySpokenOptOut(input);
    if (decision.verdict === 'review') {
      await askManagers(db, input, decision.reason);
      return 'review';
    }
    if (!(await holdTotal(db, input))) return 'already';
    // O bloqueio já está gravado: falha no aviso não muda o resultado.
    await warnOwner(db, input).catch((err: unknown) => console.error(`[spoken-opt-out] aviso não enviado (ligação ${input.callId}):`, err));
    return 'blocked';
  } catch (err) {
    console.error(`[spoken-opt-out] BLOQUEIO OU AVISO NÃO GRAVADO (ligação ${input.callId}):`, err instanceof Error ? err.message : err);
    return 'failed';
  }
}
