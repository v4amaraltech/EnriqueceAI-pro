import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { calculateFitScore, type FitScoreRule, type LeadData } from './fit-score.service';

const CHUNK_SIZE = 100;
const FIELDS = 'id, email, telefone, razao_social, nome_fantasia, porte, cnae, situacao_cadastral, faturamento_estimado, notes, endereco';

type Many<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Calcula o fit dos leads recém-criados. Sem regra de fit na organização, não faz nada. Nunca lança: a nota é um
 * complemento e não pode derrubar o cadastro nem a importação.
 */
export async function applyFitScores(db: SupabaseClient, orgId: string, leadIds: readonly string[]): Promise<void> {
  if (leadIds.length === 0) return;
  try {
    const rules = (await from(db, 'fit_score_rules')
      .select('points, field, operator, value')
      .eq('org_id', orgId)
      .order('sort_order', { ascending: true })) as Many<FitScoreRule>;
    if (rules.error) throw new Error(rules.error.message);
    if (!rules.data?.length) return;

    for (let i = 0; i < leadIds.length; i += CHUNK_SIZE) {
      const ids = leadIds.slice(i, i + CHUNK_SIZE);
      const leads = (await from(db, 'leads').select(FIELDS).eq('org_id', orgId).in('id', ids)) as Many<Record<string, unknown>>;
      if (leads.error) throw new Error(leads.error.message);
      // Uma gravação por nota, não por lead.
      const byScore = new Map<number, string[]>();
      for (const { id, endereco, ...lead } of leads.data ?? []) {
        const uf = (endereco as { uf?: string } | null)?.uf ?? null;
        const score = calculateFitScore({ ...(lead as LeadData), uf }, rules.data);
        if (score !== null) byScore.set(score, [...(byScore.get(score) ?? []), id as string]);
      }
      for (const [score, group] of byScore) {
        const { error } = (await from(db, 'leads')
          .update({ fit_score: score } as Record<string, unknown>)
          .eq('org_id', orgId)
          .in('id', group)) as { error: { message: string } | null };
        if (error) throw new Error(error.message);
      }
    }
  } catch (err) {
    console.error('[fit-score] não calculado:', err instanceof Error ? err.message : 'erro');
  }
}
