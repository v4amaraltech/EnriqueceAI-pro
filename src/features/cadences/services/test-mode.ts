// Modo teste de cadência: quem pode receber envio automático e quem pode inscrever.
//
// Antes da migration a coluna `cadences.test_mode` não existe (erro 42703). Isso quer dizer
// que ninguém pôde ligar o modo, então tudo segue como antes. Qualquer OUTRO erro de
// leitura conta como "não sei": não envia e não inscreve.
import type { SupabaseClient } from '@supabase/supabase-js';

import { validateBrazilianPhone } from '@/features/integrations/services/whatsapp.service';
import { brPhoneVariants } from '@/features/lead-messages/phone-match';
import { resolveUserEmails } from '@/lib/auth/user-directory';
import { from } from '@/lib/supabase/from';

const UNDEFINED_COLUMN = '42703';

export const TEST_MODE_ENROLL_REFUSED =
  'Esta cadência está em modo teste: só o gestor pode inscrever leads nela.';
export const TEST_MODE_CHECK_FAILED =
  'Não foi possível conferir se a cadência está em modo teste. Tente de novo.';

type DbError = { message: string; code?: string } | null;
type Rows<T> = { data: T[] | null; error: DbError };

export interface TestCadences {
  ids: Set<string>;
  /** false = a coluna ainda não existe no banco. */
  available: boolean;
  error: string | null;
}

/** Quais cadências da org estão em modo teste (todas, ou só entre `cadenceIds`). */
export async function loadTestCadences(
  db: SupabaseClient,
  orgId: string,
  cadenceIds?: string[],
): Promise<TestCadences> {
  const none = (available: boolean, error: string | null = null): TestCadences => ({
    ids: new Set(),
    available,
    error,
  });
  try {
    let query = from(db, 'cadences').select('id, test_mode').eq('org_id', orgId);
    if (cadenceIds) query = query.in('id', cadenceIds);
    const { data, error } = (await query) as unknown as Rows<{ id: string; test_mode?: boolean }>;
    if (error?.code === UNDEFINED_COLUMN) return none(false);
    if (error) return none(true, error.message);
    const rows = Array.isArray(data) ? data : [];
    return {
      ids: new Set(rows.filter((r) => r.test_mode === true).map((r) => r.id)),
      available: true,
      error: null,
    };
  } catch (err) {
    return none(true, err instanceof Error ? err.message : String(err));
  }
}

/** Trava de inscrição: só gestor inscreve em cadência de teste. null = pode seguir. */
export async function refuseTestCadence(
  db: SupabaseClient,
  orgId: string,
  cadenceId: string,
  role: string | null | undefined,
): Promise<{ success: false; error: string; code: string } | null> {
  if (role === 'manager') return null;
  const test = await loadTestCadences(db, orgId, [cadenceId]);
  if (test.error) {
    console.error('[test-mode] Failed to check cadence:', test.error);
    return { success: false, error: TEST_MODE_CHECK_FAILED, code: 'TEST_MODE_CHECK_FAILED' };
  }
  if (!test.ids.has(cadenceId)) return null;
  return { success: false, error: TEST_MODE_ENROLL_REFUSED, code: 'FORBIDDEN' };
}

export type TestSend =
  | { status: 'allow' }
  /** Cadência em teste e destino fora da lista: não envia e pausa. */
  | { status: 'blocked' }
  /** Não deu para conferir: não envia e tenta na próxima rodada. */
  | { status: 'error'; error: string };

export interface TestSendInput {
  orgId: string;
  cadenceId: string;
  channel: 'email' | 'whatsapp';
  /** Exatamente o endereço para onde a mensagem iria. */
  destination: string | null | undefined;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Formas do número como a Evolution o enviaria; vazio = número que não sairia. */
function phoneForms(phone: string | null | undefined): string[] {
  const formatted = phone ? validateBrazilianPhone(phone) : null;
  return formatted ? brPhoneVariants(formatted) : [];
}

async function teamHasEmail(db: SupabaseClient, orgId: string, email: string): Promise<boolean> {
  const { data, error } = (await from(db, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('status', 'active')) as unknown as Rows<{ user_id: string }>;
  if (error || !data) throw new Error(error?.message ?? 'membros sem dados');

  const ids = data.map((m) => m.user_id);
  const emails = await resolveUserEmails(ids);
  if ([...emails.values()].some((e) => normalizeEmail(e) === normalizeEmail(email))) return true;
  // `resolveUserEmails` não lança: membro sem e-mail resolvido pode ser falha de leitura.
  if (ids.some((id) => !emails.has(id))) throw new Error('e-mail de membro não resolvido');
  return false;
}

async function teamHasPhone(db: SupabaseClient, orgId: string, phone: string): Promise<boolean> {
  const wanted = new Set(phoneForms(phone));
  if (wanted.size === 0) return false;
  const { data, error } = (await from(db, 'whatsapp_instances' as never)
    .select('phone')
    .eq('org_id', orgId)) as unknown as Rows<{ phone: string | null }>;
  if (error || !data) throw new Error(error?.message ?? 'instâncias sem dados');
  return data.some((i) => phoneForms(i.phone).some((form) => wanted.has(form)));
}

/** Pode enviar? Chamar imediatamente antes do envio, com um client service role. */
export async function checkTestSend(db: SupabaseClient, input: TestSendInput): Promise<TestSend> {
  try {
    const { data, error } = (await from(db, 'cadences')
      .select('test_mode')
      .eq('id', input.cadenceId)
      .eq('org_id', input.orgId)
      .maybeSingle()) as unknown as { data: { test_mode?: boolean } | null; error: DbError };
    if (error?.code === UNDEFINED_COLUMN) return { status: 'allow' };
    if (error || !data) return { status: 'error', error: error?.message ?? 'cadência não lida' };
    if (data.test_mode !== true) return { status: 'allow' };

    const destination = input.destination?.trim();
    if (!destination) return { status: 'blocked' };
    const allowed =
      input.channel === 'email'
        ? await teamHasEmail(db, input.orgId, destination)
        : await teamHasPhone(db, input.orgId, destination);
    return { status: allowed ? 'allow' : 'blocked' };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : String(err) };
  }
}
