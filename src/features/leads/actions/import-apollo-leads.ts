'use server';

import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@/lib/actions/action-result';
import { requireAuthWithMember } from '@/lib/auth/require-auth-with-member';
import { ERR_LEAD_LIMIT_EXCEEDED } from '@/lib/constants/error-codes';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { countOrgLeads } from '../services/org-lead-count';
import {
  IMPORT_BLOCKS_FAILED_MESSAGE,
  findImportBlock,
  loadImportBlockData,
  type ImportIgnoreReason,
} from '../services/import-blocks.service';
import { remainingSlots } from '@/lib/utils/plan-limits';

import { enrichPerson, apolloPhoneTipo, type ApolloPersonFull } from '../services/apollo.service';
import { applyFitScores } from '../services/apply-fit-score.service';
import { logLeadEventBulk } from './log-lead-event';
import { getApolloApiKey, buildApolloWebhookUrl } from '../services/apollo-key.service';

export interface ImportApolloResult {
  imported: number;
  duplicates: number;
  errors: number;
  /** Amostra de motivos dos erros (distintos), para a tela mostrar o "porquê"
   *  em vez de só o contador. Ex.: "Apollo sem créditos…". */
  errorSamples?: string[];
  /** Pessoas NÃO importadas de propósito (bloqueio de contato, e-mail descadastrado, blacklist). */
  ignored?: number;
  /** Contagem por motivo. Só os motivos que aconteceram. */
  ignoredByReason?: Partial<Record<ImportIgnoreReason, number>>;
}

/** Traduz a falha do Apollo (do enrichPerson) para uma mensagem acionável. */
function describeApolloError(reason: unknown): string {
  const msg = reason instanceof Error ? reason.message : String(reason);
  if (/Apollo API 402|payment|credit|insufficient/i.test(msg)) {
    return 'Apollo sem créditos disponíveis para revelar os dados (reveal consome crédito).';
  }
  if (/Apollo API 429|rate.?limit|too many/i.test(msg)) {
    return 'Apollo: limite de requisições atingido — tente novamente em alguns minutos.';
  }
  if (/Apollo API 40[13]|unauthorized|forbidden/i.test(msg)) {
    return 'Apollo: chave inválida ou sem permissão para reveal — verifique a conexão em Integrações.';
  }
  return msg.slice(0, 160);
}

interface ApolloPersonInput {
  id: string;
  firstName: string | null;
  lastName: string | null;
  organizationName: string | null;
  domain: string | null;
  linkedinUrl: string | null;
}

export async function importApolloLeads(
  people: ApolloPersonInput[],
): Promise<ActionResult<ImportApolloResult>> {
  const { userId, orgId, role } = await requireAuthWithMember();

  // Use org-level key only (no global fallback for multi-tenant isolation)
  const apiKey = await getApolloApiKey(orgId);
  if (!apiKey) {
    return { success: false, error: 'Apollo não conectado. Configure em Settings > Integrações.' };
  }

  if (people.length === 0) {
    return { success: false, error: 'Nenhuma pessoa selecionada para importar' };
  }

  if (people.length > 100) {
    return { success: false, error: 'Máximo de 100 pessoas por importação' };
  }

  const supabase = await createServerSupabaseClient();

  // Check lead limit
  const { data: sub } = (await from(supabase, 'subscriptions')
    .select('plan_id')
    .eq('org_id', orgId)
    .maybeSingle()) as { data: { plan_id: string } | null };

  if (sub) {
    const { data: plan } = (await from(supabase, 'plans')
      .select('max_leads')
      .eq('id', sub.plan_id)
      .single()) as { data: { max_leads: number } | null };

    if (plan) {
      const leadCount = await countOrgLeads(orgId);

      const currentLeads = leadCount ?? 0;
      const availableSlots = remainingSlots(currentLeads, plan.max_leads);
      if (people.length > availableSlots) {
        return {
          success: false,
          error: `Você tem espaço para ${availableSlots} leads, mas selecionou ${people.length}. Reduza a seleção ou faça upgrade.`,
          code: ERR_LEAD_LIMIT_EXCEEDED,
        };
      }
    }
  }

  // Bloqueios da org lidos UMA vez, em lote, ANTES de gastar crédito do Apollo. Falha de leitura = FALHA FECHADA:
  // nada é revelado nem importado.
  const blockLoad = await loadImportBlockData(createServiceRoleClient(), orgId);
  if (blockLoad.status === 'error') {
    console.error('[apollo-import] bloqueios não puderam ser lidos:', blockLoad.error);
    return { success: false, error: IMPORT_BLOCKS_FAILED_MESSAGE };
  }
  const blockData = blockLoad.data;
  let ignored = 0;
  const ignoredByReason: Partial<Record<ImportIgnoreReason, number>> = {};

  const autoAssignTo = role === 'sdr' ? userId : null;
  let imported = 0;
  let duplicates = 0;
  let errors = 0;
  const errorMessages = new Set<string>();
  const apolloImportedIds: string[] = [];

  // Build webhook URL for async phone reveal (HMAC-bound to org_id)
  const webhookUrl = buildApolloWebhookUrl(orgId) ?? undefined;

  // Process in chunks of 10
  for (let i = 0; i < people.length; i += 10) {
    const chunk = people.slice(i, i + 10);

    const enrichedResults = await Promise.allSettled(
      chunk.map((person) =>
        enrichPerson(apiKey, {
          id: person.id,
          firstName: person.firstName ?? undefined,
          lastName: person.lastName ?? undefined,
          organizationName: person.organizationName ?? undefined,
          domain: person.domain ?? undefined,
          linkedinUrl: person.linkedinUrl ?? undefined,
        }, webhookUrl),
      ),
    );

    // Map enrichment results to leads
    const enrichedAll: Array<{ lead: ReturnType<typeof mapApolloToLead>; index: number }> = [];
    for (let j = 0; j < chunk.length; j++) {
      const enrichResult = enrichedResults[j]!;

      if (enrichResult.status === 'rejected') {
        console.error('[apollo-import] enrichPerson failed:', enrichResult.reason);
        errorMessages.add(describeApolloError(enrichResult.reason));
        errors++;
        continue;
      }

      const enriched = enrichResult.value.person;
      if (!enriched) {
        errorMessages.add('O Apollo não retornou dados desta pessoa (reveal indisponível — pode ser falta de crédito ou dados não disponíveis para este contato).');
        errors++;
        continue;
      }

      enrichedAll.push({
        lead: mapApolloToLead(enriched, orgId, userId, autoAssignTo, enriched.id, chunk[j]!.organizationName),
        index: j,
      });
    }

    // Bloqueio de contato, e-mail descadastrado ou domínio na blacklist: não entra (checado com o e-mail e os telefones
    // revelados, antes de qualquer dedupe ou INSERT).
    const enrichedLeads = enrichedAll.filter(({ lead }) => {
      const reason = findImportBlock(blockData, {
        emails: [lead.email],
        phones: [lead.telefone, ...lead.phones.map((p) => p.numero)],
      });
      if (!reason) return true;
      ignored++;
      ignoredByReason[reason] = (ignoredByReason[reason] ?? 0) + 1;
      return false;
    });

    // Batch duplicate check: source_id (Apollo ID), email, phone (last 8 digits), linkedin.
    // Lead EXCLUÍDO (deleted_at) que reaparece NÃO volta como lead novo: conta como ignorado ("já existe como
    // perdido/arquivado"), a menos que também exista um lead vivo com o mesmo dado (aí é duplicado, como sempre).
    const duplicateSet = new Set<number>(); // índices de duplicados (lead vivo)
    const excludedSet = new Set<number>(); // índices que só casam com lead excluído

    const markMatches = (idx: number, rows: Array<{ deleted_at: string | null }>) => {
      if (rows.length === 0) return;
      if (rows.some((r) => !r.deleted_at)) duplicateSet.add(idx);
      else excludedSet.add(idx);
    };
    const resolved = (idx: number) => duplicateSet.has(idx);

    // 1. Check by Apollo source_id (exact match — same person imported before)
    const chunkSourceIds = enrichedLeads
      .map((e) => e.lead.source_id)
      .filter((id): id is string => !!id);

    if (chunkSourceIds.length > 0) {
      const { data: existingBySource } = (await from(supabase, 'leads')
        .select('source_id, deleted_at')
        .eq('org_id', orgId)
        .in('source_id', chunkSourceIds)) as { data: { source_id: string; deleted_at: string | null }[] | null };

      for (let idx = 0; idx < enrichedLeads.length; idx++) {
        const sid = enrichedLeads[idx]!.lead.source_id;
        if (sid) markMatches(idx, (existingBySource ?? []).filter((e) => e.source_id === sid));
      }
    }

    // 2. Check by email (exact match)
    const chunkEmails = enrichedLeads
      .filter((_, idx) => !resolved(idx))
      .map((e) => e.lead.email)
      .filter((email): email is string => !!email);

    if (chunkEmails.length > 0) {
      const { data: existingByEmail } = (await from(supabase, 'leads')
        .select('email, deleted_at')
        .eq('org_id', orgId)
        .in('email', chunkEmails)) as { data: { email: string; deleted_at: string | null }[] | null };

      for (let idx = 0; idx < enrichedLeads.length; idx++) {
        if (resolved(idx)) continue;
        const email = enrichedLeads[idx]!.lead.email;
        if (email) markMatches(idx, (existingByEmail ?? []).filter((e) => e.email === email));
      }
    }

    // 3. Check by phone (last 8 digits match — covers different formats)
    const phoneCandidates: Array<{ idx: number; suffix: string }> = [];
    for (let idx = 0; idx < enrichedLeads.length; idx++) {
      if (resolved(idx)) continue;
      const phone = enrichedLeads[idx]!.lead.telefone;
      if (!phone) continue;
      const digits = phone.replace(/\D/g, '');
      if (digits.length >= 8) {
        phoneCandidates.push({ idx, suffix: digits.slice(-8) });
      }
    }

    if (phoneCandidates.length > 0) {
      // Query each phone suffix individually (LIKE patterns can't be batched with IN)
      for (const { idx, suffix } of phoneCandidates) {
        if (resolved(idx)) continue;
        const { data: rows } = (await from(supabase, 'leads')
          .select('deleted_at')
          .eq('org_id', orgId)
          .like('telefone', `%${suffix}`)
          .limit(20)) as { data: Array<{ deleted_at: string | null }> | null };
        markMatches(idx, rows ?? []);
      }
    }

    // 4. Check by LinkedIn URL (exact match on normalized URL)
    const linkedinCandidates: Array<{ idx: number; url: string }> = [];
    for (let idx = 0; idx < enrichedLeads.length; idx++) {
      if (resolved(idx)) continue;
      const linkedin = enrichedLeads[idx]!.lead.linkedin;
      if (linkedin) linkedinCandidates.push({ idx, url: linkedin });
    }

    if (linkedinCandidates.length > 0) {
      const urls = linkedinCandidates.map((c) => c.url);
      const { data: existingByLinkedin } = (await from(supabase, 'leads')
        .select('linkedin, deleted_at')
        .eq('org_id', orgId)
        .in('linkedin', urls)) as { data: { linkedin: string; deleted_at: string | null }[] | null };

      for (const { idx, url } of linkedinCandidates) {
        markMatches(idx, (existingByLinkedin ?? []).filter((e) => e.linkedin === url));
      }
    }

    for (let idx = 0; idx < enrichedLeads.length; idx++) {
      const { lead } = enrichedLeads[idx]!;

      if (duplicateSet.has(idx)) {
        duplicates++;
        continue;
      }

      if (excludedSet.has(idx)) {
        ignored++;
        ignoredByReason.lost_or_archived = (ignoredByReason.lost_or_archived ?? 0) + 1;
        continue;
      }

      const { data: insertedLead, error: insertError } = (await from(supabase, 'leads')
        .insert(lead as Record<string, unknown>)
        .select('id')
        .single()) as { data: { id: string } | null; error: { message?: string } | null };

      if (insertError) {
        const isDuplicate = insertError.message?.includes('unique') || insertError.message?.includes('duplicate');
        if (isDuplicate) {
          duplicates++;
        } else {
          errorMessages.add(`Erro ao salvar no banco: ${(insertError.message ?? 'desconhecido').slice(0, 140)}`);
          errors++;
        }
      } else {
        imported++;
        if (insertedLead) apolloImportedIds.push(insertedLead.id);
      }
    }
  }

  await applyFitScores(createServiceRoleClient(), orgId, apolloImportedIds);

  // Log import event for Apollo leads
  if (apolloImportedIds.length > 0) {
    logLeadEventBulk(supabase, {
      orgId,
      leadIds: apolloImportedIds,
      userId,
      event: 'lead_created',
      message: 'Lead importado via Apollo.io',
      metadata: { source: 'apollo_import' },
    });
  }

  revalidatePath('/leads');

  return {
    success: true,
    data: {
      imported,
      duplicates,
      errors,
      errorSamples: [...errorMessages].slice(0, 3),
      ...(ignored > 0 ? { ignored, ignoredByReason } : {}),
    },
  };
}

function mapApolloToLead(
  person: ApolloPersonFull,
  orgId: string,
  userId: string,
  assignTo: string | null,
  apolloPersonId?: string,
  searchOrgName?: string | null,
) {
  const phone = person.phone_numbers?.[0]?.raw_number ?? person.sanitized_phone ?? null;
  const org = person.organization;

  // All phones with explicit type → phones JSONB
  const allPhones: Array<{ tipo: string; numero: string }> = [];
  if (person.phone_numbers && person.phone_numbers.length > 0) {
    for (const pn of person.phone_numbers) {
      allPhones.push({ tipo: apolloPhoneTipo(pn.type), numero: pn.raw_number });
    }
  } else if (phone) {
    // Only sanitized_phone available — default to celular
    allPhones.push({ tipo: 'celular', numero: phone });
  }

  return {
    org_id: orgId,
    cnpj: null,
    status: 'new',
    // Apollo leads arrive already enriched — mark status + timestamp so the n8n/
    // APIFY automation skips them (it must NOT re-enrich what came pre-enriched).
    enrichment_status: 'enriched',
    enriched_at: new Date().toISOString(),
    first_name: person.first_name ?? null,
    last_name: person.last_name ?? null,
    razao_social: org?.name ?? searchOrgName ?? null,
    nome_fantasia: org?.name ?? searchOrgName ?? null,
    job_title: person.title ?? null,
    lead_source: 'Outbound',
    canal: 'Apollo',
    is_inbound: false,
    email: person.email ?? null,
    telefone: phone,
    phones: allPhones,
    linkedin: person.linkedin_url ?? null,
    website: org?.website_url ?? null,
    porte: org?.estimated_num_employees
      ? `${org.estimated_num_employees} funcionários`
      : null,
    source_id: apolloPersonId ?? null,
    created_by: userId,
    assigned_to: assignTo,
    notes: null,
  };
}
