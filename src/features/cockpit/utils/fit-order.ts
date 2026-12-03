import type { PendingActivity } from '@/features/activities/types';
import { isOverdue } from '@/features/activities/utils/overdue';

/** Faturamento maior primeiro; sem tier depois; "Não ICP" por último. */
const TIER_RANK: Record<string, number> = { Enterprise: 5, Large: 4, Medium: 3, Small: 2, Tiny: 1, 'Não ICP': -1 };

const isReturn = (a: PendingActivity) => a.scheduledKind != null || a.enrollmentId.startsWith('scheduled:');

/**
 * Ordena a fila por tier e, no empate, por fit. Lead com retorno/tarefa agendada, atraso ou inbound NÃO sai do lugar
 * (nem é ultrapassado por mudança de posição): os demais só trocam de lugar entre si. Os passos de um mesmo lead
 * continuam juntos na ordem original.
 */
export function orderByFit(activities: PendingActivity[], tierFieldId: string | null, now: Date): PendingActivity[] {
  const fixed = new Set(activities.filter((a) => isReturn(a) || a.lead.is_inbound || isOverdue(a.nextStepDue, now)).map((a) => a.lead.id));
  const groups = new Map<string, PendingActivity[]>();
  for (const a of activities) if (!fixed.has(a.lead.id)) groups.set(a.lead.id, [...(groups.get(a.lead.id) ?? []), a]);

  const rank = ([first]: PendingActivity[]) => ({
    tier: (tierFieldId ? TIER_RANK[first!.lead.custom_field_values?.[tierFieldId] ?? ''] : undefined) ?? 0,
    fit: first!.lead.fit_score ?? Number.NEGATIVE_INFINITY,
  });
  const sorted = [...groups.values()]
    .sort((a, b) => {
      const x = rank(a);
      const y = rank(b);
      if (x.tier !== y.tier) return y.tier - x.tier;
      return x.fit === y.fit ? 0 : x.fit > y.fit ? -1 : 1;
    })
    .flat();

  let next = 0;
  return activities.map((a) => (fixed.has(a.lead.id) ? a : sorted[next++]!));
}
