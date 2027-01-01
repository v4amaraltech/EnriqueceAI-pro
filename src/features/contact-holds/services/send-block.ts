// "Pode contatar?" no momento do envio automático (e-mail e WhatsApp de cadência).
//
// Bloqueiam os mesmos tipos de `contact_holds` do discador (`AUTO_DIAL_RULES.blockedHoldTypes`:
// `total` e `prospeccao`; `conversa` não). `contact_holds` só tem `lead_id`, então o bloqueio
// vale por telefone e e-mail olhando também os outros leads da org com o mesmo destino.
//
// Use um client service role: as duas RPCs de telefone só têm EXECUTE para ele.
import type { SupabaseClient } from '@supabase/supabase-js';

import { AUTO_DIAL_RULES } from '@/features/contact-holds/utils/auto-dial-rules';
import { brPhoneVariants } from '@/features/lead-messages/phone-match';
import { from } from '@/lib/supabase/from';

export interface SendBlockInput {
  orgId: string;
  leadId: string;
  phones?: Array<string | null | undefined>;
  emails?: Array<string | null | undefined>;
}

export type SendBlock =
  | { status: 'clear' }
  | { status: 'blocked'; tipo: string }
  /** Não deu para ler: quem chama NÃO envia e deixa o item para a próxima rodada. */
  | { status: 'error'; error: string };

type Rows<T> = { data: T[] | null; error: { message: string } | null };
type Rpc = <T>(fn: string, args: Record<string, unknown>) => PromiseLike<Rows<T>>;

function rowsOrThrow<T>(res: Rows<T>): T[] {
  if (res.error || !res.data) throw new Error(res.error?.message ?? 'consulta sem dados');
  return res.data;
}

async function leadIdsByPhone(db: SupabaseClient, orgId: string, phone: string): Promise<string[]> {
  const variants = brPhoneVariants(phone);
  if (variants.length === 0) return [];
  const rpc = (db.rpc as unknown as Rpc).bind(db);
  const [byLead, byContact] = await Promise.all([
    Promise.all(
      variants
        .filter((v) => v.length <= 11)
        .map(async (v) => rowsOrThrow(await rpc<string>('find_lead_ids_by_phone', { p_org_id: orgId, p_phone_digits: v }))),
    ),
    rpc<{ lead_id: string }>('match_lead_contacts_by_phone', { p_org_id: orgId, p_variants: variants }),
  ]);
  return [...byLead.flat(), ...rowsOrThrow(byContact).map((r) => r.lead_id)];
}

// Páginas e lotes: o PostgREST corta em 1000 linhas e a URL do `.in()` tem limite.
const PAGE = 1000;
const CHUNK = 100;

export type Hold = { lead_id: string; tipo: string };

export async function loadBlockingHolds(db: SupabaseClient, orgId: string): Promise<Hold[]> {
  const holds: Hold[] = [];
  for (let start = 0; ; start += PAGE) {
    const page = rowsOrThrow(
      (await from(db, 'contact_holds')
        .select('lead_id, tipo')
        .eq('org_id', orgId)
        .in('tipo', [...AUTO_DIAL_RULES.blockedHoldTypes])
        .order('id', { ascending: true })
        .range(start, start + PAGE - 1)) as unknown as Rows<Hold>,
    );
    holds.push(...page);
    if (page.length < PAGE) return holds;
  }
}

/** `emails` é `[{tipo, email}]`; há linhas antigas com texto solto. */
function emailList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === 'string' ? item : (item as { email?: unknown } | null)?.email)).filter((e): e is string => typeof e === 'string');
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * Quais dos leads bloqueados usam um destes e-mails, sem diferenciar maiúsculas. A busca vai dos
 * bloqueados para o e-mail porque o filtro em `emails` (jsonb) do banco diferencia a caixa.
 */
async function heldLeadsWithEmail(db: SupabaseClient, orgId: string, heldIds: string[], wanted: ReadonlySet<string>): Promise<Set<string>> {
  const found = new Set<string>();
  const matches = (emails: Array<string | null | undefined>) => emails.some((e) => !!e && wanted.has(normalizeEmail(e)));
  for (let i = 0; i < heldIds.length; i += CHUNK) {
    const part = heldIds.slice(i, i + CHUNK);
    const [leads, contacts] = await Promise.all([
      from(db, 'leads').select('id, email, emails').eq('org_id', orgId).in('id', part) as unknown as PromiseLike<
        Rows<{ id: string; email: string | null; emails: unknown }>
      >,
      from(db, 'lead_contacts').select('lead_id, emails').eq('org_id', orgId).in('lead_id', part) as unknown as PromiseLike<
        Rows<{ lead_id: string; emails: unknown }>
      >,
    ]);
    for (const lead of rowsOrThrow(leads)) if (matches([lead.email, ...emailList(lead.emails)])) found.add(lead.id);
    for (const contact of rowsOrThrow(contacts)) if (matches(emailList(contact.emails))) found.add(contact.lead_id);
  }
  return found;
}

const clean = (values: SendBlockInput['phones']) => [...new Set((values ?? []).map((v) => v?.trim() ?? '').filter(Boolean))];

export async function checkSendBlock(db: SupabaseClient, input: SendBlockInput): Promise<SendBlock> {
  try {
    const holds = await loadBlockingHolds(db, input.orgId);
    if (holds.length === 0) return { status: 'clear' };

    const byPhone = await Promise.all(clean(input.phones).map((phone) => leadIdsByPhone(db, input.orgId, phone)));
    const leadIds = new Set([input.leadId, ...byPhone.flat()]);
    let hits = holds.filter((h) => leadIds.has(h.lead_id));

    const wanted = new Set(clean(input.emails).map(normalizeEmail));
    if (hits.length === 0 && wanted.size > 0) {
      const heldIds = [...new Set(holds.map((h) => h.lead_id))];
      const sameEmail = await heldLeadsWithEmail(db, input.orgId, heldIds, wanted);
      hits = holds.filter((h) => sameEmail.has(h.lead_id));
    }

    if (hits.length === 0) return { status: 'clear' };
    return { status: 'blocked', tipo: hits.some((h) => h.tipo === 'total') ? 'total' : hits[0]!.tipo };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : String(err) };
  }
}
