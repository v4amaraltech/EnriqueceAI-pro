import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { checkSendBlock } from '@/features/contact-holds/services/send-block';

import { AUTO_DIAL_RULES, brtStartOfDay } from '@/features/contact-holds/utils/auto-dial-rules';
import { dialPhoneLabel, listDialablePhones, rankDialPhones, toDialDigits, type CallToNumber, type DialPhone } from '../utils/dial-phones';
import { loadActivePhoneFlags } from './lead-phone-flags.service';

/**
 * Qual número do lead o motor disca (Fase 5, PR 2; só com `dialer_phone_rotation_v1`). Um lugar só, usado pelo portão
 * (`checkDialGate`, decide de verdade), pelo cartão e pelo botão "Número errado".
 *
 * Ordem: principal → `leads.phones`. Contatos de outras pessoas (`lead_contacts`) NÃO entram nesta entrega
 * (`DIAL_ROTATION_INCLUDE_CONTACTS = false`; com `includeContacts: true` entram por ÚLTIMO). Número marcado como errado e
 * número que já tem 3 ligações hoje ficam de fora. Dentro do dia a sequência segue no mesmo número; entre dias começa pelo
 * menos tentado nos últimos 7 dias (só contam ligações com `lead_id` deste lead). O bloqueio de contato (`checkSendBlock`)
 * vale POR NÚMERO escolhido (pega bloqueio de outro lead que usa o mesmo número); bloqueado, passa ao próximo. O retorno
 * com contato indicado NÃO passa por aqui (o portão usa o número do indicado); `preferred` é só da infraestrutura de contatos.
 *
 * Falha de leitura NUNCA libera por engano: `error` com `stage` diz o que falhou ('flags' = não consegui ler as marcas,
 * 'data' = leads/ligações/contatos, 'block' = bloqueio de contato). Quem chama recusa (flags/block) ou, em 'data', confere a
 * marca do principal antes de discar.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Contatos de outras pessoas (`lead_contacts`) na rotação: DESLIGADO nesta entrega. Escolher o número de um contato exige
 * levar o `contactId` até o cartão (o servidor confere `expectContactId`) e mostrar o nome do contato no cartão; sem isso a
 * discagem volta como `card_changed` em laço. PR futuro. A infraestrutura (leitura, ordem "contatos por último", rótulo
 * "Contato") continua aqui e liga com `includeContacts: true` (testada); com a constante falsa a tabela nem é lida.
 */
export const DIAL_ROTATION_INCLUDE_CONTACTS = false;

export interface DialTarget {
  /** Como está guardado (vai para o discador e para o cartão). */
  phone: string;
  digits: string;
  /** "Principal", "Número 2 de 3" ou "Contato". */
  label: string;
  contactId?: string;
  /** Marcas ativas do lead (para o cartão avisar). */
  flaggedCount: number;
}

export type DialTargetResult =
  | { status: 'ok'; target: DialTarget }
  /** Nenhum número do lead pode ser discado agora (marcados, no teto do dia ou bloqueados). */
  | { status: 'none'; flaggedCount: number; /** O lead não tem nenhum número (nem bruto): é falta de telefone, não "marcados". */ empty?: boolean }
  /** `flags`: não consegui ler as marcas (com a chave ligada isso NUNCA libera a discagem). */
  | { status: 'error'; stage: 'data' | 'block' | 'flags' };

type Rows<T> = { data: T[] | null; error: { message: string } | null };

export async function resolveDialTarget(input: {
  client: SupabaseClient;
  orgId: string;
  leadId: string;
  now: Date;
  telefone: string | null | undefined;
  /** Contato do retorno vencido: vai primeiro, se discável. */
  preferred?: { phone: string | null; contactId: string } | null;
  maxPerNumberPerDay?: number;
  /** Padrão: `DIAL_ROTATION_INCLUDE_CONTACTS`. */
  includeContacts?: boolean;
}): Promise<DialTargetResult> {
  const { client, orgId, leadId, now } = input;
  try {
    const dayStartMs = brtStartOfDay(now);
    const weekStartMs = now.getTime() - WEEK_MS;

    const includeContacts = input.includeContacts ?? DIAL_ROTATION_INCLUDE_CONTACTS;
    const [leadRes, contactsRes, callsRes, marks] = await Promise.all([
      from(client, 'leads').select('phones').eq('id', leadId).eq('org_id', orgId).maybeSingle() as PromiseLike<{ data: { phones: unknown } | null; error: { message: string } | null }>,
      includeContacts
        ? (from(client, 'lead_contacts').select('id, phones').eq('org_id', orgId).eq('lead_id', leadId) as PromiseLike<Rows<{ id: string; phones: unknown }>>)
        : Promise.resolve<Rows<{ id: string; phones: unknown }>>({ data: [], error: null }),
      from(client, 'calls')
        .select('destination, created_at')
        .eq('org_id', orgId)
        .eq('lead_id', leadId)
        .gte('created_at', new Date(weekStartMs).toISOString()) as PromiseLike<Rows<{ destination: string | null; created_at: string }>>,
      loadActivePhoneFlags(client, orgId, leadId),
    ]);
    if (leadRes.error || !leadRes.data || contactsRes.error || !contactsRes.data || callsRes.error || !callsRes.data) {
      return { status: 'error', stage: 'data' };
    }
    // Sem ler as marcas não dá para saber quais números estão errados: recusa segura (quem chama decide a mensagem).
    if (marks.status !== 'ok') return { status: 'error', stage: 'flags' };
    const flags = marks.flags;
    const flagged = flags.map((f) => f.phone_digits);

    const list = listDialablePhones({ telefone: input.telefone, phones: leadRes.data.phones, contacts: contactsRes.data });
    const calls: CallToNumber[] = callsRes.data.map((c) => ({ destination: c.destination, createdAt: c.created_at }));
    const ranked = rankDialPhones({
      list,
      flagged,
      calls,
      dayStartMs,
      weekStartMs,
      maxPerNumberPerDay: input.maxPerNumberPerDay ?? AUTO_DIAL_RULES.maxAttemptsPerNumberPerDay,
    });

    // Contato do retorno vencido (indicado): primeiro, desde que discável (não marcado e abaixo do teto do dia por número).
    const candidates: DialPhone[] = [...ranked];
    // Nenhum número reconhecível (sem DDD, ramal, 0 de operadora, internacional...): mantém o principal bruto como o motor
    // sempre fez; a rotação não interfere. Só recusa quando há números reconhecíveis e todos estão fora.
    const rawPrincipal = input.telefone?.trim() ?? '';
    if (list.length === 0) {
      if (!rawPrincipal) return { status: 'none', flaggedCount: flags.length, empty: true };
      candidates.push({ digits: '', raw: rawPrincipal, kind: 'principal' });
    }
    const preferredDigits = toDialDigits(input.preferred?.phone);
    if (input.preferred?.phone && preferredDigits) {
      const inRanked = ranked.findIndex((p) => p.digits === preferredDigits);
      const preferred: DialPhone | undefined =
        inRanked >= 0
          ? { ...ranked[inRanked]!, contactId: input.preferred.contactId, kind: 'contact' }
          : rankDialPhones({
              list: [{ digits: preferredDigits, raw: input.preferred.phone.trim(), kind: 'contact', contactId: input.preferred.contactId }],
              flagged,
              calls,
              dayStartMs,
              weekStartMs,
              maxPerNumberPerDay: input.maxPerNumberPerDay ?? AUTO_DIAL_RULES.maxAttemptsPerNumberPerDay,
            })[0];
      if (preferred) {
        if (inRanked >= 0) candidates.splice(inRanked, 1);
        candidates.unshift(preferred);
      }
    }

    for (const candidate of candidates) {
      const block = await checkSendBlock(client, { orgId, leadId, phones: [candidate.raw] });
      if (block.status === 'error') return { status: 'error', stage: 'block' };
      if (block.status === 'blocked') continue;
      return {
        status: 'ok',
        target: {
          phone: candidate.raw,
          digits: candidate.digits,
          label: list.length === 0 ? 'Principal' : dialPhoneLabel(list, candidate),
          ...(candidate.contactId ? { contactId: candidate.contactId } : {}),
          flaggedCount: flags.length,
        },
      };
    }
    return { status: 'none', flaggedCount: flags.length };
  } catch (err) {
    console.error('[dial-target]', err instanceof Error ? err.message : 'erro');
    return { status: 'error', stage: 'data' };
  }
}
