import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import type { PendingActivity } from '@/features/activities/types';
import { isScopedFlagEnabled } from '@/features/contact-engine/services/flag-scope.service';

import { orderByFit } from '../utils/fit-order';

/** Linha ausente em `app_flags` = desligada. */
export const COCKPIT_FIT_ORDER_FLAG = 'cockpit_fit_order_v1';

/** Fila de tarefas do Cockpit por tier/fit. Desligada ou com falha: devolve a lista como veio. */
export async function applyCockpitFitOrder(activities: PendingActivity[], scope: { orgId: string; userId: string }, now: Date = new Date()): Promise<PendingActivity[]> {
  try {
    if (!(await isScopedFlagEnabled(COCKPIT_FIT_ORDER_FLAG, scope))) return activities;
    const { data, error } = (await from(createServiceRoleClient(), 'custom_fields')
      .select('id')
      .eq('org_id', scope.orgId)
      .eq('system_key', 'tier_output')
      .limit(1)) as { data: Array<{ id: string }> | null; error: { message: string } | null };
    if (error) throw new Error(error.message);
    return orderByFit(activities, data?.[0]?.id ?? null, now);
  } catch (err) {
    console.error('[cockpit-fit-order]', err instanceof Error ? err.message : 'erro');
    return activities;
  }
}
