import type { SupabaseClient } from '@supabase/supabase-js';

import { loadBlockingHolds } from '@/features/contact-holds/services/send-block';
import { brPhoneVariants } from '@/features/lead-messages/phone-match';
import { chunkedIn } from '@/lib/supabase/chunked-in';
import { from } from '@/lib/supabase/from';

import { isFreeEmailProviderDomain } from '../utils/free-email-providers';
import type { ImportIgnoreReason } from '../utils/import-ignore';

export { IMPORT_IGNORE_MESSAGES } from '../utils/import-ignore';
export type { ImportIgnoreReason } from '../utils/import-ignore';

/**
 * "Pode entrar na base?" da importação (CSV e Apollo). Carrega os bloqueios da ORG UMA vez, em lote, e confere cada
 * linha em memória (nenhuma chamada por linha):
 *  - bloqueio de contato ativo (`contact_holds` total ou prospeccao): casa por CNPJ, telefone ou e-mail com o próprio
 *    lead bloqueado OU com qualquer outro lead/contato da org que tenha o mesmo CNPJ, telefone ou e-mail;
 *  - e-mail descadastrado (`email_suppressions`);
 *  - domínio do e-mail na blacklist da org (`email_blacklist`).
 * Falha de leitura NÃO libera nada: devolve `error` e quem importa aborta antes de criar qualquer coisa.
 */

export type ImportBlockReason = Extract<ImportIgnoreReason, 'contact_blocked' | 'email_suppressed' | 'email_blacklisted'>;

export interface ImportBlockData {
  cnpjs: Set<string>;
  phones: Set<string>;
  emails: Set<string>;
  suppressed: Set<string>;
  blacklistedDomains: Set<string>;
}

export type ImportBlockLoad = { status: 'ok'; data: ImportBlockData } | { status: 'error'; error: string };

export interface ImportCandidate {
  cnpj?: string | null;
  phones?: Array<string | null | undefined>;
  emails?: Array<string | null | undefined>;
}

type Rows<T> = { data: T[] | null; error: { message: string } | null };

const PAGE = 1000;
const normalizeEmail = (email: string) => email.trim().toLowerCase();

function rowsOrThrow<T>(res: Rows<T>): T[] {
  if (res.error || !res.data) throw new Error(res.error?.message ?? 'consulta sem dados');
  return res.data;
}

/** `emails`/`phones` em jsonb: `[{email}]`, `[{numero}]` ou texto solto. */
function listOf(value: unknown, key: 'email' | 'numero'): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item : (item as Record<string, unknown> | null)?.[key]))
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '');
}

async function loadAllPages<T>(table: string, orgId: string, columns: string, db: SupabaseClient): Promise<T[]> {
  const out: T[] = [];
  for (let start = 0; ; start += PAGE) {
    const page = rowsOrThrow(
      (await from(db, table)
        .select(columns)
        .eq('org_id', orgId)
        .order('id', { ascending: true })
        .range(start, start + PAGE - 1)) as unknown as Rows<T>,
    );
    out.push(...page);
    if (page.length < PAGE) return out;
  }
}

export async function loadImportBlockData(db: SupabaseClient, orgId: string): Promise<ImportBlockLoad> {
  try {
    const data: ImportBlockData = { cnpjs: new Set(), phones: new Set(), emails: new Set(), suppressed: new Set(), blacklistedDomains: new Set() };

    // 1) Leads com bloqueio ativo → CNPJ, telefones e e-mails deles e dos contatos deles.
    const holds = await loadBlockingHolds(db, orgId);
    const heldIds = [...new Set(holds.map((h) => h.lead_id))];
    if (heldIds.length > 0) {
      const throwing = <T,>(res: Rows<T>) => {
        rowsOrThrow(res); // erro vira exceção (o chunkedIn sozinho engoliria e liberaria o lead)
        return res;
      };
      const leads = await chunkedIn<{ cnpj: string | null; telefone: string | null; phones: unknown; email: string | null; emails: unknown }>(
        heldIds,
        async (chunk) =>
          throwing(
            (await from(db, 'leads')
              .select('cnpj, telefone, phones, email, emails')
              .eq('org_id', orgId)
              .in('id', chunk)) as unknown as Rows<{ cnpj: string | null; telefone: string | null; phones: unknown; email: string | null; emails: unknown }>,
          ),
        100,
      );
      const contacts = await chunkedIn<{ phones: unknown; emails: unknown }>(
        heldIds,
        async (chunk) =>
          throwing(
            (await from(db, 'lead_contacts').select('phones, emails').eq('org_id', orgId).in('lead_id', chunk)) as unknown as Rows<{ phones: unknown; emails: unknown }>,
          ),
        100,
      );
      for (const l of leads) {
        if (l.cnpj) data.cnpjs.add(l.cnpj.replace(/\D/g, ''));
        for (const p of [l.telefone, ...listOf(l.phones, 'numero')]) if (p) for (const v of brPhoneVariants(p)) data.phones.add(v);
        for (const e of [l.email, ...listOf(l.emails, 'email')]) if (e) data.emails.add(normalizeEmail(e));
      }
      for (const c of contacts) {
        for (const p of listOf(c.phones, 'numero')) for (const v of brPhoneVariants(p)) data.phones.add(v);
        for (const e of listOf(c.emails, 'email')) data.emails.add(normalizeEmail(e));
      }
    }

    // 2) E-mails descadastrados e domínios da blacklist da org (tabelas pequenas, lidas inteiras e comparadas sem caixa).
    for (const s of await loadAllPages<{ email: string }>('email_suppressions', orgId, 'email', db)) data.suppressed.add(normalizeEmail(s.email));
    // Provedor gratuito (gmail.com etc.) na blacklist (ex.: por bounce automático) NÃO vale como bloqueio por domínio:
    // derrubaria toda a importação de e-mails pessoais. O descadastro do endereço exato continua valendo.
    for (const b of await loadAllPages<{ domain: string }>('email_blacklist', orgId, 'domain', db)) {
      const domain = b.domain.trim().toLowerCase();
      if (!isFreeEmailProviderDomain(domain)) data.blacklistedDomains.add(domain);
    }

    return { status: 'ok', data };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : String(err) };
  }
}

/** Motivo do bloqueio da linha, ou `null` se pode entrar. Ordem: contato bloqueado, descadastro, blacklist. */
export function findImportBlock(data: ImportBlockData, candidate: ImportCandidate): ImportBlockReason | null {
  const emails = (candidate.emails ?? []).filter((e): e is string => !!e && e.trim() !== '').map(normalizeEmail);
  const phones = (candidate.phones ?? []).filter((p): p is string => !!p && p.trim() !== '');
  const cnpj = candidate.cnpj?.replace(/\D/g, '');

  if (cnpj && data.cnpjs.has(cnpj)) return 'contact_blocked';
  if (emails.some((e) => data.emails.has(e))) return 'contact_blocked';
  if (phones.some((p) => brPhoneVariants(p).some((v) => data.phones.has(v)))) return 'contact_blocked';
  if (emails.some((e) => data.suppressed.has(e))) return 'email_suppressed';
  if (emails.some((e) => data.blacklistedDomains.has(e.split('@')[1] ?? '\u0000'))) return 'email_blacklisted';
  return null;
}

export const IMPORT_BLOCKS_FAILED_MESSAGE =
  'Não foi possível conferir os bloqueios de contato da organização. Nada foi importado. Tente de novo em instantes.';
