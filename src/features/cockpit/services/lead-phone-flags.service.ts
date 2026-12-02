import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { toDialDigits } from '../utils/dial-phones';

/**
 * Marcas de número ruim (`lead_phone_flags`). Tudo é FALHA SEGURA: tabela inexistente (migration ainda não aplicada), erro
 * de leitura ou de gravação viram `error` e NUNCA lançam; quem chama trata `error` como "sem marcas" (o motor segue como
 * antes, sem marcar nem bloquear número).
 */

export type PhoneFlagStatus = 'invalid' | 'wrong_person';
export type PhoneFlagSource = 'operator_422' | 'operator_hangup' | 'amd_confirmed' | 'sdr';

export interface ActivePhoneFlag {
  id: string;
  phone_digits: string;
  status: PhoneFlagStatus;
  source: PhoneFlagSource;
}

const UNIQUE_VIOLATION = '23505';

export async function loadActivePhoneFlags(
  db: SupabaseClient,
  orgId: string,
  leadId: string,
): Promise<{ status: 'ok'; flags: ActivePhoneFlag[] } | { status: 'error' }> {
  try {
    const { data, error } = (await from(db, 'lead_phone_flags')
      .select('id, phone_digits, status, source')
      .eq('org_id', orgId)
      .eq('lead_id', leadId)
      .is('cleared_at', null)) as { data: ActivePhoneFlag[] | null; error: { message: string } | null };
    if (error || !data) return { status: 'error' };
    return { status: 'ok', flags: data };
  } catch {
    return { status: 'error' };
  }
}

export type FlagLeadPhoneResult = { status: 'flagged'; flagId: string } | { status: 'exists' } | { status: 'invalid_phone' } | { status: 'error' };

/** Marca o número do lead. Uma marca ativa por (lead, número): repetir devolve `exists`. */
export async function flagLeadPhone(
  db: SupabaseClient,
  input: { orgId: string; leadId: string; phone: string | null | undefined; status: PhoneFlagStatus; source: PhoneFlagSource; callId?: string | null; userId?: string | null; reason?: string | null },
): Promise<FlagLeadPhoneResult> {
  const digits = toDialDigits(input.phone);
  if (!digits) return { status: 'invalid_phone' };
  try {
    const { data, error } = (await from(db, 'lead_phone_flags')
      .insert({
        org_id: input.orgId,
        lead_id: input.leadId,
        phone_digits: digits,
        status: input.status,
        source: input.source,
        call_id: input.callId ?? null,
        reason: input.reason ?? null,
        created_by: input.userId ?? null,
      } as Record<string, unknown>)
      .select('id')
      .maybeSingle()) as { data: { id: string } | null; error: { code?: string; message: string } | null };
    if (error) return error.code === UNIQUE_VIOLATION ? { status: 'exists' } : { status: 'error' };
    return data ? { status: 'flagged', flagId: data.id } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

/** Desmarca (preenche `cleared_at`; a linha fica para auditoria). Só a marca da própria org e ainda ativa. */
export async function clearLeadPhoneFlag(
  db: SupabaseClient,
  input: { orgId: string; flagId: string; userId: string; now?: Date },
): Promise<{ status: 'cleared' } | { status: 'not_found' } | { status: 'error' }> {
  try {
    const { data, error } = (await from(db, 'lead_phone_flags')
      .update({ cleared_at: (input.now ?? new Date()).toISOString(), cleared_by: input.userId } as Record<string, unknown>)
      .eq('id', input.flagId)
      .eq('org_id', input.orgId)
      .is('cleared_at', null)
      .select('id')) as { data: Array<{ id: string }> | null; error: { message: string } | null };
    if (error || !data) return { status: 'error' };
    return data.length > 0 ? { status: 'cleared' } : { status: 'not_found' };
  } catch {
    return { status: 'error' };
  }
}
