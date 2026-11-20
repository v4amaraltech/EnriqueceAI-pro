import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { logLeadEvent } from '@/features/leads/actions/log-lead-event';
import { buildApolloWebhookUrl, getApolloApiKeyWith } from '@/features/leads/services/apollo-key.service';
import { apolloPhonesOf, enrichPerson, type ApolloPhone } from '@/features/leads/services/apollo.service';
import type { LeadPhone } from '@/features/leads/types';

/**
 * Procura telefone no Apollo para leads de cadências do BDR de IA
 * (`cadences.executor = 'bdr_ai'`) que estão SEM NENHUM número e ainda têm
 * passo de ligação pela frente.
 *
 * Contexto (19/10/2026): 9 dos 16 leads da cadência v3 "Indústrias de
 * Alimentos" vieram da importação do Apollo sem `telefone` e com `phones = []`.
 * A importação pede o reveal assíncrono (webhook), mas o Apollo só manda o
 * webhook quando tem número direto da pessoa — para esses 9 nunca chegou nada.
 * O executor só descobria na hora de ligar e devolvia `telefone_invalido`.
 *
 * Este pré-passo roda no motor (`execute-cadence.ts`), dias antes da ligação
 * (o passo 1 é e-mail), e por lead:
 *   1. chama `/people/match` pelo `source_id` com `reveal_phone_number` — a
 *      resposta síncrona traz o telefone da SEDE da empresa (recepção) e, se o
 *      Apollo tiver, os números diretos; o webhook pode completar depois;
 *   2. grava o que achou no contato principal (`lead_contacts`) — o trigger
 *      `sync_primary_contact_to_lead` espelha em `leads.phones/telefone` —, com
 *      o número da sede como `fixo`, que é o que o `claim_due_steps` devolve em
 *      `lead_telefone_fixo` para o executor ligar pela recepção;
 *   3. registra a tentativa em `enrichment_attempts` (provider `apollo`) para
 *      não repetir a chamada por `BDR_PHONE_LOOKUP_RETRY_DAYS` dias.
 *
 * Custo: 1 chamada ao Apollo por lead (teto `BDR_PHONE_LOOKUP_BATCH` por
 * execução do motor). Tolerante a erro: loga e segue, nunca estoura o motor;
 * sem crédito (402) ou rate limit (429) interrompe a rodada.
 */

/** Teto de chamadas ao Apollo por execução do motor. */
export const BDR_PHONE_LOOKUP_BATCH = 10;

/** Quantas inscrições são lidas por execução (ordenadas pelo vencimento). */
export const BDR_PHONE_LOOKUP_SCAN_LIMIT = 200;

/** Não repete a busca de um lead já tentado neste intervalo. */
export const BDR_PHONE_LOOKUP_RETRY_DAYS = 30;

export interface PhoneStep {
  step_order: number;
  channel: string;
}

/** Lead tem algum número utilizável (escalar ou no array `phones`). */
export function leadHasNumber(lead: { telefone: string | null; phones: LeadPhone[] | null }): boolean {
  if (lead.telefone?.trim()) return true;
  return (lead.phones ?? []).some((p) => !!p?.numero?.trim());
}

/** Ainda existe passo de ligação no passo atual ou depois dele. */
export function hasPhoneStepAhead(steps: PhoneStep[], currentStep: number): boolean {
  return steps.some((s) => s.channel === 'phone' && s.step_order >= currentStep);
}

/** Erro do Apollo que não adianta insistir nesta rodada (crédito, rate limit, chave). */
export function isApolloStopError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /Apollo API (402|429|401|403)/.test(msg);
}

interface Candidate {
  id: string;
  cadence_id: string;
  lead_id: string;
  current_step: number;
  org_id: string;
  lead: { id: string; telefone: string | null; phones: LeadPhone[] | null; source_id: string | null };
}

export interface PhoneLookupResult {
  scanned: number;
  requested: number;
  found: number;
  failed: number;
}

/**
 * Grava os telefones no contato principal (o trigger espelha no lead). Lead
 * antigo sem contato: atualiza as colunas do lead direto. Mesma regra do
 * webhook do Apollo (`/api/webhooks/apollo`).
 */
async function savePhones(supabase: SupabaseClient, lead: Candidate['lead'], phones: ApolloPhone[]): Promise<void> {
  const { data: primary } = (await from(supabase, 'lead_contacts')
    .select('id, phones')
    .eq('lead_id', lead.id)
    .eq('is_primary', true)
    .maybeSingle()) as { data: { id: string; phones: LeadPhone[] | null } | null };

  const seen = new Set<string>();
  const merged: Array<{ tipo: string; numero: string }> = [];
  for (const p of [...(primary?.phones ?? []), ...(lead.phones ?? []), ...phones]) {
    const digits = p.numero.replace(/\D/g, '');
    if (!digits || seen.has(digits)) continue;
    seen.add(digits);
    merged.push({ tipo: p.tipo, numero: p.numero });
  }

  if (primary) {
    const { error } = await from(supabase, 'lead_contacts')
      .update({ phones: merged } as Record<string, unknown>)
      .eq('id', primary.id);
    if (error) throw new Error(`lead_contacts: ${error.message}`);
    return;
  }
  const { error } = await from(supabase, 'leads')
    .update({ telefone: lead.telefone ?? merged[0]?.numero ?? null, phones: merged } as Record<string, unknown>)
    .eq('id', lead.id);
  if (error) throw new Error(`leads: ${error.message}`);
}

async function recordAttempt(
  supabase: SupabaseClient,
  leadId: string,
  status: 'enriched' | 'pending' | 'not_found' | 'enrichment_failed',
  detail: Record<string, unknown>,
  errorMessage: string | null,
  durationMs: number,
): Promise<void> {
  const { error } = await from(supabase, 'enrichment_attempts').insert({
    lead_id: leadId,
    provider: 'apollo',
    status,
    response_data: { source: 'bdr_phone_lookup', ...detail },
    error_message: errorMessage,
    duration_ms: durationMs,
  } as Record<string, unknown>);
  if (error) console.error(`[bdr-phone] lead=${leadId} falha ao registrar tentativa:`, error.message);
}

export async function lookupPhonesForBdrLeads(supabase: SupabaseClient): Promise<PhoneLookupResult> {
  const none: PhoneLookupResult = { scanned: 0, requested: 0, found: 0, failed: 0 };
  try {
    const { data: candidates } = (await from(supabase, 'cadence_enrollments')
      .select(
        'id, cadence_id, lead_id, current_step, org_id, ' +
          'lead:leads!inner(id, telefone, phones, source_id, deleted_at), cadence:cadences!inner(executor)',
      )
      .eq('status', 'active')
      .eq('cadence.executor', 'bdr_ai')
      .is('lead.telefone', null)
      .is('lead.deleted_at', null)
      .not('lead.source_id', 'is', null)
      .order('next_step_due', { ascending: true })
      .limit(BDR_PHONE_LOOKUP_SCAN_LIMIT)) as { data: Candidate[] | null };

    if (!candidates?.length) return none;

    const cadenceIds = [...new Set(candidates.map((c) => c.cadence_id))];
    const { data: stepRows } = (await from(supabase, 'cadence_steps')
      .select('cadence_id, step_order, channel')
      .in('cadence_id', cadenceIds)) as { data: Array<{ cadence_id: string } & PhoneStep> | null };
    const stepsByCadence = new Map<string, PhoneStep[]>();
    for (const s of stepRows ?? []) {
      const list = stepsByCadence.get(s.cadence_id) ?? [];
      list.push({ step_order: s.step_order, channel: s.channel });
      stepsByCadence.set(s.cadence_id, list);
    }

    const since = new Date(Date.now() - BDR_PHONE_LOOKUP_RETRY_DAYS * 86_400_000).toISOString();
    const { data: attempts } = (await from(supabase, 'enrichment_attempts')
      .select('lead_id')
      .eq('provider', 'apollo')
      .in('lead_id', [...new Set(candidates.map((c) => c.lead_id))])
      .gte('created_at', since)) as { data: Array<{ lead_id: string }> | null };
    const triedRecently = new Set((attempts ?? []).map((a) => a.lead_id));

    const apiKeyByOrg = new Map<string, string | null>();
    const doneLeads = new Set<string>();
    const result: PhoneLookupResult = { scanned: candidates.length, requested: 0, found: 0, failed: 0 };

    for (const c of candidates) {
      if (result.requested >= BDR_PHONE_LOOKUP_BATCH) break;
      if (doneLeads.has(c.lead_id) || triedRecently.has(c.lead_id)) continue;
      if (!c.lead?.source_id || leadHasNumber(c.lead)) continue;
      if (!hasPhoneStepAhead(stepsByCadence.get(c.cadence_id) ?? [], c.current_step)) continue;

      if (!apiKeyByOrg.has(c.org_id)) apiKeyByOrg.set(c.org_id, await getApolloApiKeyWith(supabase, c.org_id));
      const apiKey = apiKeyByOrg.get(c.org_id);
      if (!apiKey) continue;

      doneLeads.add(c.lead_id);
      result.requested++;
      const startedAt = Date.now();
      try {
        const { person } = await enrichPerson(apiKey, { id: c.lead.source_id }, buildApolloWebhookUrl(c.org_id) ?? undefined);
        const phones = person ? apolloPhonesOf(person) : [];
        const durationMs = Date.now() - startedAt;

        if (phones.length === 0) {
          await recordAttempt(
            supabase,
            c.lead_id,
            person ? 'pending' : 'not_found',
            { person_id: c.lead.source_id, phones: 0, enrollment_id: c.id },
            person ? 'Apollo sem telefone na resposta síncrona; aguardando reveal pelo webhook' : 'Pessoa não encontrada no Apollo',
            durationMs,
          );
          await logLeadEvent(supabase, {
            orgId: c.org_id,
            leadId: c.lead_id,
            userId: null,
            event: 'bdr_phone_lookup_sem_numero',
            message: person
              ? 'Busca de telefone no Apollo antes da ligação: nenhum número na resposta (o reveal pelo webhook ainda pode chegar)'
              : 'Busca de telefone no Apollo antes da ligação: pessoa não encontrada',
            metadata: { cadence_id: c.cadence_id, enrollment_id: c.id, source_id: c.lead.source_id },
          });
          continue;
        }

        await savePhones(supabase, c.lead, phones);
        await recordAttempt(
          supabase,
          c.lead_id,
          'enriched',
          { person_id: c.lead.source_id, phones: phones.length, tipos: phones.map((p) => p.tipo), enrollment_id: c.id },
          null,
          durationMs,
        );
        const soFixo = phones.every((p) => p.tipo === 'fixo');
        await logLeadEvent(supabase, {
          orgId: c.org_id,
          leadId: c.lead_id,
          userId: null,
          event: 'bdr_phone_found',
          message: soFixo
            ? `Telefone encontrado no Apollo antes da ligação: só o da empresa (recepção) — ${phones[0]!.numero}`
            : `Telefone encontrado no Apollo antes da ligação (${phones.map((p) => `${p.tipo} ${p.numero}`).join(', ')})`,
          metadata: { cadence_id: c.cadence_id, enrollment_id: c.id, phones, so_fixo: soFixo },
        });
        result.found++;
      } catch (err) {
        result.failed++;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[bdr-phone] lead=${c.lead_id} falha na busca:`, msg);
        await recordAttempt(supabase, c.lead_id, 'enrichment_failed', { person_id: c.lead.source_id, enrollment_id: c.id }, msg.slice(0, 300), Date.now() - startedAt);
        if (isApolloStopError(err)) {
          console.warn('[bdr-phone] Apollo recusou (crédito/limite/chave) — rodada interrompida');
          break;
        }
      }
    }

    if (result.requested > 0) {
      console.warn(`[bdr-phone] ${result.requested} busca(s) no Apollo: ${result.found} com telefone, ${result.failed} falha(s)`);
    }
    return result;
  } catch (err) {
    console.error('[bdr-phone] falha inesperada (motor segue):', err);
    return none;
  }
}
