'use server';

import { loadMotorHolidays } from '@/features/cockpit/services/cockpit-auto-dial.service';
import { createNotificationsForOrgMembers } from '@/features/notifications/services/notification.service';
import type { ActionResult } from '@/lib/actions/action-result';
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { SYSTEM_CHANNEL } from '@/lib/utils/real-send';

import {
  STALE_ACTIVITY_BUSINESS_DAYS,
  STALE_OVERDUE_BUSINESS_DAYS,
  type StaleCadenceVerdict,
  evaluateStaleCadence,
  isBusinessDate,
} from '../services/stale-cadence.logic';

interface ActiveCadence {
  id: string;
  name: string;
  org_id: string;
  status: string;
}

function staleBody(name: string, { overdueCount, withoutDateCount }: StaleCadenceVerdict): string {
  const subject =
    overdueCount === 1 ? '1 inscrição atrasada' : `${overdueCount} inscrições atrasadas`;
  const noDate = withoutDateCount > 0 ? ` (${withoutDateCount} sem data do próximo passo)` : '';
  return `A cadência "${name}" tem ${subject} há ${STALE_OVERDUE_BUSINESS_DAYS} dias úteis ou mais${noDate} e nenhuma atividade nos últimos ${STALE_ACTIVITY_BUSINESS_DAYS} dias úteis. Verifique a fila de atividades ou a configuração da cadência.`;
}

/**
 * Procura cadências ativas paradas (regra em `stale-cadence.logic.ts`) e avisa os
 * gestores da org, no máximo uma vez por cadência por dia.
 */
export async function checkStaleCadences(): Promise<
  ActionResult<{ checked: number; alerted: number }>
> {
  const supabase = createServiceRoleClient();

  // Fetch all active cadences
  const { data: cadences, error: cadenceError } = (await from(supabase, 'cadences')
    .select('id, name, org_id, status')
    .eq('status', 'active')
    // Excluir cadência só grava `deleted_at` (o status continua `active`).
    .is('deleted_at', null)) as { data: ActiveCadence[] | null; error: { message: string } | null };

  if (cadenceError) {
    console.error('[stale-cadence] Failed to fetch cadences:', cadenceError.message);
    return { success: false, error: cadenceError.message };
  }

  if (!cadences?.length) {
    return { success: true, data: { checked: 0, alerted: 0 } };
  }

  const now = new Date();
  const holidays = await loadMotorHolidays(supabase);

  // Fim de semana e feriado: ninguém está trabalhando para agir, então não avisa.
  if (!isBusinessDate(now, holidays)) {
    console.warn('[stale-cadence] Skipped: not a business day');
    return { success: true, data: { checked: 0, alerted: 0 } };
  }

  // Dedup: check today's date for notification deduplication (DST-safe)
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  let alerted = 0;

  for (const cadence of cadences) {
    try {
      // Última atividade real: qualquer tipo (falha também é movimento). Evento de sistema não conta.
      const { data: lastActivity, error: activityError } = (await from(supabase, 'interactions')
        .select('created_at')
        .eq('cadence_id', cadence.id)
        .neq('channel', SYSTEM_CHANNEL)
        .order('created_at', { ascending: false })
        .limit(1)) as {
        data: Array<{ created_at: string }> | null;
        error: { message: string } | null;
      };

      // Sem saber da atividade não dá para afirmar que parou.
      if (activityError) throw new Error(activityError.message);

      const { rows: enrollments } = await fetchAllRows<{ next_step_due: string | null }>(() =>
        from(supabase, 'cadence_enrollments')
          .select('id, next_step_due')
          .eq('cadence_id', cadence.id)
          .eq('status', 'active')
          .order('id'),
      );

      const verdict = evaluateStaleCadence({
        dueDates: enrollments.map((e) => e.next_step_due),
        lastActivityAt: lastActivity?.[0]?.created_at ?? null,
        now,
        holidays,
      });

      if (!verdict.stale) continue;

      // Dedup: check if we already sent this alert today for this cadence
      const { count: existingAlert } = (await from(supabase, 'notifications')
        .select('id', { count: 'exact', head: true })
        .eq('type', 'integration_error')
        .gte('created_at', `${today}T03:00:00.000Z`)
        .contains('metadata', { alert_type: 'stale_cadence', cadence_id: cadence.id })) as {
        count: number | null;
      };

      if ((existingAlert ?? 0) > 0) continue;

      // Send notification to managers
      await createNotificationsForOrgMembers({
        orgId: cadence.org_id,
        type: 'integration_error',
        title: `Cadência parada — "${cadence.name}"`,
        body: staleBody(cadence.name, verdict),
        resourceType: 'cadence',
        resourceId: cadence.id,
        metadata: { alert_type: 'stale_cadence', cadence_id: cadence.id },
        roleFilter: 'manager',
      });

      alerted++;
      console.warn(
        `[stale-cadence] Alert sent: cadence=${cadence.id} name="${cadence.name}" org=${cadence.org_id} active_enrollments=${enrollments.length} overdue=${verdict.overdueCount}`,
      );
    } catch (err) {
      console.error(`[stale-cadence] Error checking cadence=${cadence.id}:`, err);
    }
  }

  console.warn(`[stale-cadence] Complete: checked=${cadences.length} alerted=${alerted}`);
  return { success: true, data: { checked: cadences.length, alerted } };
}
