import type { SupabaseClient } from '@supabase/supabase-js';

import { chunkedIn } from '@/lib/supabase/chunked-in';
import { from } from '@/lib/supabase/from';

import { overdueCutoff } from '@/features/activities/utils/overdue';

import { isExcludedFromFinished } from '../utils/finished-cadence-filter';
import { expectedByBusinessDay, seriesTargetForDay } from '../utils/pacing';
import { currentDayOfMonthBrt } from '../utils/brt-now';
import { meetingsHeldWindowFilter } from '../utils/meetings-held-window';
import { fetchSaoByLead } from './sao-feedback.service';
import type {
  DailyDataPoint,
  DashboardFilters,
  RankingCardData,
  RankingData,
  SdrRankingEntry,
} from '../types';

import { countOpenedByPerformer, fetchLeadsOpenedRows, type LeadsOpenedRow } from './leads-opened.service';

export function getMonthRange(month: string): { start: string; end: string } {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  const lastDay = new Date(year, mon, 0).getDate();
  // Janela de CONTAGEM = mês inteiro → total, ranking por SDR e série contam até HOJE
  // (as datas de evento são sempre <= agora, nunca futuras). Número grande e último
  // ponto do gráfico batem entre si e com o Sales Hub. ⚠️ NÃO recuar para "ontem": o
  // PACING ("esperado"/%/ideal-dia) é que usa o dia fechado (`currentDayOfMonthBrt` =
  // ontem) — contagem e pacing são réguas DIFERENTES de propósito (nº hoje × meta ontem).
  return {
    start: `${year}-${String(mon).padStart(2, '0')}-01T03:00:00Z`,
    end: `${year}-${String(mon).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}T23:59:59-03:00`,
  };
}

function getDateRange(filters: DashboardFilters): { start: string; end: string } {
  if (filters.dateFrom && filters.dateTo) {
    return {
      start: `${filters.dateFrom}T03:00:00Z`,
      end: `${filters.dateTo}T23:59:59-03:00`,
    };
  }
  return getMonthRange(filters.month);
}

function getDaysInMonth(month: string): number {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  return new Date(year, mon, 0).getDate();
}

/** Dia do mês (1-31) de um instante ISO no calendário BRT (UTC-3 fixo). */
export function brtDayOf(iso: string): number {
  return new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000).getUTCDate();
}

function computePercentOfTarget(actual: number, target: number, _days: number, month: string): number {
  if (target <= 0) return 0;
  const [yr, mo] = month.split('-').map(Number) as [number, number];
  const currentDay = currentDayOfMonthBrt(month);
  const expectedByToday = expectedByBusinessDay(target, yr, mo, currentDay);
  if (expectedByToday <= 0) return 0;
  return Math.round(((actual - expectedByToday) / expectedByToday) * 100);
}

/**
 * Ideal por SDR acumulado até hoje: fatia da meta que cada SDR deveria ter
 * atingido no ritmo de dias úteis (sem feriados). Meta org ÷ nº de SDRs ativos,
 * paceada até o dia de hoje (BRT). `undefined` quando não há meta ou SDRs — aí
 * a coluna "ideal dia" não é exibida.
 */
function computeIdealToDate(
  monthTarget: number,
  activeSdrCount: number,
  month: string,
): number | undefined {
  if (monthTarget <= 0 || activeSdrCount <= 0) return undefined;
  const [yr, mo] = month.split('-').map(Number) as [number, number];
  const currentDay = currentDayOfMonthBrt(month);
  const perSdr = monthTarget / activeSdrCount;
  return Math.round(expectedByBusinessDay(perSdr, yr, mo, currentDay));
}

/**
 * Nº de SDRs no divisor do "ideal dia": SDRs ativos que TÊM meta individual
 * (`goals_per_user.opportunity_target > 0`) no mês. SDRs sem meta individual
 * (ex.: recém-adicionados, ainda sem alvo) não diluem a meta da org. Fallback:
 * se nenhum SDR ativo tem meta individual, usa o total de SDRs ativos — evita
 * dividir por zero e esconder a coluna em orgs que nunca definiram metas
 * individuais.
 */
async function countSdrsForIdeal(
  supabase: SupabaseClient,
  orgId: string,
  month: string,
  sdrIds: Set<string>,
): Promise<number> {
  const monthStart = `${month}-01`;
  const { data } = (await from(supabase, 'goals_per_user')
    .select('user_id, opportunity_target')
    .eq('org_id', orgId)
    .eq('month', monthStart)
    .gt('opportunity_target', 0)) as {
    data: Array<{ user_id: string; opportunity_target: number }> | null;
  };
  const withGoal = (data ?? []).filter(
    (g) => sdrIds.has(g.user_id) && g.opportunity_target > 0,
  ).length;
  return withGoal > 0 ? withGoal : sdrIds.size;
}

/**
 * Metas individuais por SDR no mês (leads abertos, reuniões marcadas ou
 * realizadas). Retorna apenas quem tem meta > 0 — SDR sem meta individual cai
 * no ideal compartilhado (fatia da meta org ÷ nº de SDRs).
 */
async function fetchIndividualTargets(
  supabase: SupabaseClient,
  orgId: string,
  month: string,
  column:
    | 'leads_opened_target'
    | 'meetings_scheduled_target'
    | 'meetings_held_target'
    | 'sao_target'
    | 'calls_target',
): Promise<Map<string, number>> {
  const monthStart = `${month}-01`;
  const { data } = (await from(supabase, 'goals_per_user')
    .select(`user_id, ${column}`)
    .eq('org_id', orgId)
    .eq('month', monthStart)
    .gt(column, 0)) as { data: Array<Record<string, unknown>> | null };
  const map = new Map<string, number>();
  for (const row of data ?? []) {
    const userId = row.user_id as string;
    const target = Number(row[column] ?? 0);
    if (userId && target > 0) map.set(userId, target);
  }
  return map;
}

function buildRankingCardData(
  entries: SdrRankingEntry[],
  total: number,
  monthTarget: number,
  month: string,
  activeSdrCount?: number,
  individualTargets?: Map<string, number>,
): RankingCardData {
  const days = getDaysInMonth(month);
  const sdrCount = entries.length || 1;
  // Ideal compartilhado: fatia da meta org ÷ nº de SDRs (comportamento padrão
  // dos cards e fallback pra SDR sem meta individual de reuniões).
  const sharedIdeal =
    activeSdrCount != null ? computeIdealToDate(monthTarget, activeSdrCount, month) : undefined;

  const sorted = entries.sort((a, b) => b.value - a.value);
  let sdrBreakdown = sorted;
  if (individualTargets) {
    const [yr, mo] = month.split('-').map(Number) as [number, number];
    const currentDay = currentDayOfMonthBrt(month);
    sdrBreakdown = sorted.map((e) => {
      const indiv = individualTargets.get(e.userId);
      return {
        ...e,
        idealToDate:
          indiv && indiv > 0
            ? Math.round(expectedByBusinessDay(indiv, yr, mo, currentDay))
            : sharedIdeal,
      };
    });
  }

  return {
    total,
    monthTarget,
    percentOfTarget: computePercentOfTarget(total, monthTarget, days, month),
    averagePerSdr: Math.round(total / sdrCount),
    sdrBreakdown,
    idealToDate: sharedIdeal,
  };
}

/**
 * Card 1: Leads Finalizados — enrollments completed/replied, attributed to lead's assigned_to
 * Only counts users with role='sdr' — managers are excluded.
 * Recovery e e-mail automático ficam fora (isExcludedFromFinished).
 */
export async function fetchLeadsFinishedRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingCardData> {
  const { start, end } = getDateRange(filters);

  // Get list of SDRs in the org (exclude managers)
  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };
  const sdrIds = new Set((sdrs ?? []).map((s) => s.user_id));

  // Recovery e e-mail automático não contam (ver finished-cadence-filter.ts)
  const { data: cadences } = (await from(supabase, 'cadences')
    .select('id, name, type')
    .eq('org_id', orgId)) as { data: Array<{ id: string; name: string | null; type: string | null }> | null };
  const excludedCadenceIds = new Set((cadences ?? []).filter(isExcludedFromFinished).map((c) => c.id));

  // Query enrollments in the period with lead_id for attribution
  let query = from(supabase, 'cadence_enrollments')
    .select('lead_id, enrolled_by, status, cadence_id')
    .eq('org_id', orgId)
    .limit(10000);

  query = query.gte('enrolled_at', start).lt('enrolled_at', end);

  if (filters.cadenceIds.length > 0) {
    query = query.in('cadence_id', filters.cadenceIds);
  }

  const { data: enrollments } = (await query) as {
    data: Array<{ lead_id: string; enrolled_by: string; status: string; cadence_id?: string | null }> | null;
  };

  const rows = (enrollments ?? []).filter((e) => !e.cadence_id || !excludedCadenceIds.has(e.cadence_id));
  if (rows.length === 0) {
    const monthStart = `${filters.month}-01`;
    const { data: goal } = (await from(supabase, 'goals')
      .select('opportunity_target')
      .eq('org_id', orgId)
      .eq('month', monthStart)
      .maybeSingle()) as { data: { opportunity_target: number } | null };
    return buildRankingCardData([], 0, goal?.opportunity_target ?? 0, filters.month);
  }

  // Get lead assigned_to for attribution. Archived leads are skipped — they
  // were discarded and shouldn't count as "finalizados" or "prospectando".
  const leadIds = [...new Set(rows.map((r) => r.lead_id))];
  const leadData = await chunkedIn<{ id: string; assigned_to: string | null }>(leadIds, (chunk) =>
    from(supabase, 'leads')
      .select('id, assigned_to')
      .in('id', chunk)
      .is('deleted_at', null)
      .neq('status', 'archived') as unknown as PromiseLike<{
      data: Array<{ id: string; assigned_to: string | null }> | null;
      error: unknown;
    }>,
  );
  const leadAssignedTo = new Map(leadData.map((l) => [l.id, l.assigned_to]));

  // Group by SDR (use lead's assigned_to, fallback to enrolled_by only if SDR)
  const sdrMap = new Map<string, { finished: number; prospecting: number }>();
  for (const e of rows) {
    const assignedTo = leadAssignedTo.get(e.lead_id);
    // Prefer assigned_to if it's an SDR; fallback to enrolled_by only if it's an SDR
    let sdr: string | null = null;
    if (assignedTo && sdrIds.has(assignedTo)) sdr = assignedTo;
    else if (e.enrolled_by && sdrIds.has(e.enrolled_by)) sdr = e.enrolled_by;
    if (!sdr) continue;
    if (filters.userIds.length > 0 && !filters.userIds.includes(sdr)) continue;
    const entry = sdrMap.get(sdr) ?? { finished: 0, prospecting: 0 };
    if (e.status === 'completed' || e.status === 'replied') {
      entry.finished++;
    } else if (e.status === 'active') {
      entry.prospecting++;
    }
    sdrMap.set(sdr, entry);
  }

  const entries: SdrRankingEntry[] = [];
  let totalFinished = 0;
  for (const [userId, counts] of sdrMap) {
    totalFinished += counts.finished;
    entries.push({
      userId,
      userName: '',
      value: counts.finished,
      secondaryValue: counts.prospecting,
    });
  }

  // Get org goal for leads_finished_target
  const monthStart = `${filters.month}-01`;
  const { data: goal } = (await from(supabase, 'goals')
    .select('leads_finished_target')
    .eq('org_id', orgId)
    .eq('month', monthStart)
    .maybeSingle()) as { data: { leads_finished_target: number } | null };

  return buildRankingCardData(entries, totalFinished, goal?.leads_finished_target ?? 0, filters.month);
}

/**
 * Card 2: Ligações Realizadas — ligações do discador + Callface por SDR
 * (`calls.user_id`, `type='outbound'`), mesma definição da seção "SDR
 * selecionado" e do Sales Hub. Contagem exata por SDR (`head: true`), sem
 * baixar linha nenhuma — a org faz 10–11 mil ligações/mês.
 *
 * A meta do mês é a SOMA das metas individuais (`goals_per_user.calls_target`)
 * dos SDRs considerados: não existe meta de ligações no nível da org, e assim
 * o card nunca desalinha da meta que cada SDR vê no seu card.
 *
 * O filtro de cadência não se aplica (ligação não pertence a uma cadência);
 * o filtro de vendedor sim.
 */
export async function fetchCallsRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingCardData> {
  const { start, end } = getDateRange(filters);

  // Get list of SDRs (exclude managers)
  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };
  const sdrIds = (sdrs ?? [])
    .map((s) => s.user_id)
    .filter((id) => filters.userIds.length === 0 || filters.userIds.includes(id));

  const counts = await Promise.all(
    sdrIds.map(async (userId) => {
      const { count } = (await from(supabase, 'calls')
        .select('id', { count: 'exact', head: true })
        .eq('org_id', orgId)
        .eq('user_id', userId)
        .eq('type', 'outbound')
        .gte('started_at', start)
        .lt('started_at', end)) as { count: number | null };
      return { userId, value: count ?? 0 };
    }),
  );

  const entries: SdrRankingEntry[] = [];
  let totalCalls = 0;
  for (const { userId, value } of counts) {
    totalCalls += value;
    entries.push({ userId, userName: '', value });
  }

  const individualTargets = await fetchIndividualTargets(
    supabase,
    orgId,
    filters.month,
    'calls_target',
  );
  // Meta do time = soma das metas dos SDRs que estão no card.
  let monthTarget = 0;
  for (const userId of sdrIds) monthTarget += individualTargets.get(userId) ?? 0;

  return buildRankingCardData(
    entries,
    totalCalls,
    monthTarget,
    filters.month,
    sdrIds.length,
    individualTargets,
  );
}

/**
 * Card 3: Taxa de Comparecimento (Marcada → Realizada). Numerador = reuniões
 * realizadas; denominador = reuniões marcadas no período, ambos por SDR. O
 * inverso desta taxa é o no-show. Calculada em memória a partir dos cards de
 * Reuniões Marcadas e Realizadas — mesmo padrão da Taxa SAO, sem RPC própria.
 *
 * Aproximação temporal (idêntica à da Taxa SAO): marcadas e realizadas são
 * contadas dentro da janela do filtro; não rastreamos se a reunião específica
 * marcada no período foi a mesma realizada. Por isso a taxa pode passar de
 * 100% quando há acúmulo de reuniões marcadas em meses anteriores sendo
 * realizadas agora.
 */
export function fetchAttendanceRateRanking(
  scheduled: RankingCardData,
  held: RankingCardData,
): RankingCardData {
  return buildRateRanking(held, scheduled);
}

/**
 * Card de TAXA derivado de dois cards de volume (numerador ÷ denominador por
 * SDR, em %). Corpo único da Taxa de Comparecimento e da Taxa
 * SAO — ambas aproximações temporais (numerador e denominador contados dentro
 * da janela, sem rastrear o mesmo lead nos dois), então podem passar de 100%.
 *
 * - `value` = taxa do SDR; `secondaryValue` = numerador do SDR.
 * - SDR presente só no denominador aparece com 0%; só no numerador, com 0%
 *   também (denominador 0) — mas continua listado.
 * - Meta derivada das metas dos dois cards (numerador.meta ÷ denominador.meta),
 *   evitando um número solto que não casa com os outros dois.
 */
function buildRateRanking(
  numerator: RankingCardData,
  denominator: RankingCardData,
): RankingCardData {
  const numByUser = new Map<string, number>();
  for (const e of numerator.sdrBreakdown) numByUser.set(e.userId, e.value);
  const denByUser = new Map<string, number>();
  for (const e of denominator.sdrBreakdown) denByUser.set(e.userId, e.value);

  const allUserIds = new Set<string>([...denByUser.keys(), ...numByUser.keys()]);
  const entries: SdrRankingEntry[] = [];
  let totalNum = 0;
  let totalDen = 0;
  for (const userId of allUserIds) {
    const den = denByUser.get(userId) ?? 0;
    const num = numByUser.get(userId) ?? 0;
    totalDen += den;
    totalNum += num;
    const rate = den > 0 ? Math.round((num / den) * 100) : 0;
    entries.push({ userId, userName: '', value: rate, secondaryValue: num });
  }

  const overallRate = totalDen > 0 ? Math.round((totalNum / totalDen) * 100) : 0;
  const sdrCount = entries.length || 1;

  const derivedTarget = denominator.monthTarget > 0 && numerator.monthTarget > 0
    ? Math.round((numerator.monthTarget / denominator.monthTarget) * 100)
    : 0;
  const percentOfTarget = derivedTarget > 0
    ? Math.round(((overallRate - derivedTarget) / derivedTarget) * 100)
    : 0;

  return {
    total: overallRate,
    monthTarget: derivedTarget,
    percentOfTarget,
    averagePerSdr: Math.round((entries.reduce((s, e) => s + e.value, 0) / sdrCount) * 10) / 10,
    sdrBreakdown: entries.sort((a, b) => b.value - a.value),
  };
}

/**
 * Card 4: Leads Abertos — lead opened or REOPENED, attributed to
 * the SDR who did it. Includes a daily cumulative breakdown for the chart.
 */
export async function fetchLeadsOpenedRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingCardData> {
  const { start, end } = getDateRange(filters);

  // Get list of SDRs (exclude managers)
  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };
  const sdrIds = new Set((sdrs ?? []).map((s) => s.user_id));

  // OPENINGS in [start, end): a lead's first-ever human-channel touch. Reopenings
  // (first touch after a new cadence enrollment) stopped counting on 15/11/2026 —
  // see 20261115033217_leads_opened_only_new_leads.sql. One row per opening —
  // the per-SDR total and the daily chart both come from these rows (one RPC
  // instead of count + daily in series; shared with the SDR pace panel).
  const { data: openedRows } = await fetchLeadsOpenedRows(
    supabase,
    orgId,
    start,
    end,
    filters.cadenceIds.length > 0 ? filters.cadenceIds : null,
  );
  const rows = [...countOpenedByPerformer(openedRows ?? [])].map(([performer_id, cnt]) => ({ performer_id, cnt }));

  const monthStart = `${filters.month}-01`;
  const { data: goal } = (await from(supabase, 'goals')
    .select('leads_opened_target')
    .eq('org_id', orgId)
    .eq('month', monthStart)
    .maybeSingle()) as { data: { leads_opened_target: number } | null };
  const monthTarget = goal?.leads_opened_target ?? 0;

  const entries: SdrRankingEntry[] = [];
  let totalOpened = 0;
  for (const row of rows ?? []) {
    if (!sdrIds.has(row.performer_id)) continue;
    if (filters.userIds.length > 0 && !filters.userIds.includes(row.performer_id)) continue;
    totalOpened += row.cnt;
    entries.push({ userId: row.performer_id, userName: '', value: row.cnt });
  }

  // Daily cumulative chart: the same opening rows, bucketed by BRT day.
  const dailyData = buildLeadsOpenedDaily(openedRows ?? [], filters, sdrIds, monthTarget);

  const idealSdrCount = await countSdrsForIdeal(supabase, orgId, filters.month, sdrIds);
  const individualTargets = await fetchIndividualTargets(
    supabase,
    orgId,
    filters.month,
    'leads_opened_target',
  );
  const card = buildRankingCardData(
    entries,
    totalOpened,
    monthTarget,
    filters.month,
    idealSdrCount,
    individualTargets,
  );
  return { ...card, dailyData };
}

/**
 * Per-day cumulative count of openings (first-ever touch per lead). Built from the
 * same rows as the ranking total, so the chart matches it exactly.
 */
function buildLeadsOpenedDaily(
  rpcRows: ReadonlyArray<LeadsOpenedRow>,
  filters: DashboardFilters,
  sdrIds: Set<string>,
  target: number,
): DailyDataPoint[] {
  const days = getDaysInMonth(filters.month);
  const [year, mon] = filters.month.split('-').map(Number) as [number, number];
  // Série vai até HOJE (dia corrente), mesma régua da janela de contagem — último
  // ponto = número grande. Dias futuros ficam null. (Pacing usa régua separada: ontem.)
  const nowBrt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const isCurrentMonth = nowBrt.getUTCFullYear() === year && nowBrt.getUTCMonth() + 1 === mon;
  const maxDay = isCurrentMonth ? nowBrt.getUTCDate() : days;

  const countByDay = new Map<number, number>();
  for (const row of rpcRows) {
    if (!sdrIds.has(row.performer_id)) continue;
    if (filters.userIds.length > 0 && !filters.userIds.includes(row.performer_id)) continue;
    const brt = new Date(new Date(row.opened_at).getTime() - 3 * 60 * 60 * 1000);
    const day = brt.getUTCDate();
    countByDay.set(day, (countByDay.get(day) ?? 0) + 1);
  }

  const result: DailyDataPoint[] = [];
  let cumulative = 0;
  for (let day = 1; day <= days; day++) {
    cumulative += countByDay.get(day) ?? 0;
    result.push({
      date: `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      day,
      actual: day <= maxDay ? cumulative : null,
      // Meta do ponto: no dia de hoje usa a régua do dia fechado (ontem), igual ao
      // "esperado até hoje" do card — o tooltip de hoje mostra a mesma meta.
      target: seriesTargetForDay(target, year, mon, day, filters.month),
    });
  }
  return result;
}

export interface ScheduledLead {
  /** Lead da marcação — repete quando o mesmo lead foi marcado mais de uma vez no período. */
  id: string;
  razao_social: string | null;
  nome_fantasia: string | null;
  assigned_to: string;
  /** Instante em que o SDR marcou (evento `meeting_scheduled` da timeline). */
  meeting_scheduled_at: string;
  /** Horário da reunião daquela marcação (pode ser nulo em registros antigos). */
  meeting_starts_at: string | null;
}

export interface ScheduledLeadsForRanking {
  /** SDRs ativos/invited da org — divisor do "ideal dia" e filtro de atribuição. */
  sdrIds: Set<string>;
  /** Marcações na janela, já filtradas por SDR/vendedor, em ordem cronológica. */
  leads: ScheduledLead[];
}

/**
 * Horário da reunião gravado no evento `meeting_scheduled` (`metadata.start_time`,
 * relógio de parede de São Paulo sem offset, ex. "2026-10-20T09:00:00") → ISO UTC.
 * Mesma conversão do trigger `sync_lead_meeting_starts_at`. Nulo se ausente/inválido.
 */
export function meetingStartFromEvent(metadata: unknown): string | null {
  const raw = (metadata as { start_time?: unknown } | null)?.start_time;
  if (typeof raw !== 'string' || raw.length === 0) return null;
  const hasOffset = /[zZ]$|[+-]\d{2}:\d{2}$/.test(raw);
  const date = new Date(hasOffset ? raw : `${raw}-03:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Universo de "reuniões marcadas" do Dashboard na janela do filtro: cada
 * MARCAÇÃO registrada na timeline (`interactions.type = 'meeting_scheduled'`),
 * não 1 por lead. Lead que deu no-show e foi marcado de novo no mês conta
 * duas vezes — decisão do gestor em 28/out/2026 (antes a fonte era
 * `leads.meeting_scheduled_at`, que a nova marcação sobrescreve, e a primeira
 * sumia do card). Dedup 1 por lead por dia BRT: mexer no horário no mesmo
 * dia não é reunião nova (fica a última do dia).
 *
 * Atribuição pelo responsável ATUAL do lead (`leads.assigned_to`, que precisa
 * ser SDR ativo/invited); arquivados e deletados ficam de fora. Fonte ÚNICA
 * do card/ranking "Reuniões Marcadas", do KPI do topo, da seção "SDR
 * selecionado" e do painel de leads por dia do gráfico RM/RR — todos batem.
 * Não filtra por cadência (o card nunca filtrou).
 */
export async function fetchScheduledLeadsForRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<ScheduledLeadsForRanking> {
  const { start, end } = getDateRange(filters);

  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };
  const sdrIds = new Set((sdrs ?? []).map((s) => s.user_id));

  const { data: events } = (await from(supabase, 'interactions')
    .select('lead_id, created_at, metadata')
    .eq('org_id', orgId)
    .eq('type', 'meeting_scheduled')
    .gte('created_at', start)
    .lt('created_at', end)
    .order('created_at', { ascending: true })
    .limit(10000)) as {
    data: Array<{ lead_id: string | null; created_at: string; metadata: unknown }> | null;
  };

  // 1 marcação por lead por dia BRT — fica a última do dia (horário mais atual).
  type Episode = { leadId: string; at: string; startsAt: string | null };
  const episodes = new Map<string, Episode>(); // `${lead}|${dia}`
  for (const ev of events ?? []) {
    if (!ev.lead_id) continue;
    const key = `${ev.lead_id}|${brtDay(ev.created_at)}`;
    const prev = episodes.get(key);
    if (prev && new Date(prev.at).getTime() > new Date(ev.created_at).getTime()) continue;
    episodes.set(key, { leadId: ev.lead_id, at: ev.created_at, startsAt: meetingStartFromEvent(ev.metadata) });
  }

  type LeadRow = {
    id: string;
    razao_social: string | null;
    nome_fantasia: string | null;
    assigned_to: string | null;
    meeting_starts_at: string | null;
  };
  const leadIds = [...new Set([...episodes.values()].map((e) => e.leadId))];
  const leadRows = await chunkedIn(leadIds, (chunk) =>
    from(supabase, 'leads')
      .select('id, razao_social, nome_fantasia, assigned_to, meeting_starts_at')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .neq('status', 'archived')
      .in('id', chunk) as unknown as PromiseLike<{ data: LeadRow[] | null; error: unknown }>,
  );
  const leadById = new Map<string, LeadRow>();
  for (const l of leadRows) leadById.set(l.id, l);

  const leads: ScheduledLead[] = [];
  for (const ep of episodes.values()) {
    const lead = leadById.get(ep.leadId);
    if (!lead) continue;
    const sdr = lead.assigned_to;
    if (!sdr || !sdrIds.has(sdr)) continue;
    if (filters.userIds.length > 0 && !filters.userIds.includes(sdr)) continue;
    leads.push({
      id: lead.id,
      razao_social: lead.razao_social ?? null,
      nome_fantasia: lead.nome_fantasia ?? null,
      assigned_to: sdr,
      meeting_scheduled_at: ep.at,
      // Evento antigo sem start_time: cai no horário atual do lead.
      meeting_starts_at: ep.startsAt ?? lead.meeting_starts_at ?? null,
    });
  }
  leads.sort((a, b) => new Date(a.meeting_scheduled_at).getTime() - new Date(b.meeting_scheduled_at).getTime());

  return { sdrIds, leads };
}

/**
 * Card 5: Reuniões Marcadas — contagem de MARCAÇÕES por SDR e por dia sobre o
 * universo de fetchScheduledLeadsForRanking (o mesmo lead pode contar mais de
 * uma vez no mês). Retorna também dailyData pra alimentar o KPI
 * card no topo do dashboard.
 */
export async function fetchMeetingsScheduledRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingCardData> {
  const days = getDaysInMonth(filters.month);
  const { sdrIds, leads } = await fetchScheduledLeadsForRanking(supabase, orgId, filters);

  const counts = new Map<string, number>();
  const countByDay = new Map<number, number>();
  let total = 0;
  for (const lead of leads) {
    counts.set(lead.assigned_to, (counts.get(lead.assigned_to) ?? 0) + 1);
    total++;
    const day = brtDayOf(lead.meeting_scheduled_at);
    countByDay.set(day, (countByDay.get(day) ?? 0) + 1);
  }

  const monthStart = `${filters.month}-01`;
  const { data: goal } = (await from(supabase, 'goals')
    .select('meetings_scheduled_target')
    .eq('org_id', orgId)
    .eq('month', monthStart)
    .maybeSingle()) as { data: { meetings_scheduled_target: number | null } | null };
  const monthTarget = goal?.meetings_scheduled_target ?? 0;

  const entries: SdrRankingEntry[] = [];
  for (const [userId, value] of counts) {
    entries.push({ userId, userName: '', value });
  }
  const idealSdrCount = await countSdrsForIdeal(supabase, orgId, filters.month, sdrIds);
  const individualTargets = await fetchIndividualTargets(
    supabase,
    orgId,
    filters.month,
    'meetings_scheduled_target',
  );
  const card = buildRankingCardData(
    entries,
    total,
    monthTarget,
    filters.month,
    idealSdrCount,
    individualTargets,
  );

  // Daily cumulative for the KPI chart — série vai até HOJE (dia corrente), mesma
  // régua da janela de contagem, pra o último ponto = número grande. (Pacing = ontem.)
  const [year, mon] = filters.month.split('-').map(Number) as [number, number];
  const nowBrt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const isCurrent = nowBrt.getUTCFullYear() === year && nowBrt.getUTCMonth() + 1 === mon;
  const maxDay = isCurrent ? nowBrt.getUTCDate() : days;
  const dailyData = [] as Array<{ date: string; day: number; actual: number | null; target: number }>;
  let cumulative = 0;
  for (let d = 1; d <= days; d++) {
    cumulative += countByDay.get(d) ?? 0;
    dailyData.push({
      date: `${year}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      day: d,
      actual: d <= maxDay ? cumulative : null,
      // Meta do ponto: no dia de hoje usa a régua do dia fechado (ontem), igual ao
      // "esperado até hoje" do card — o tooltip de hoje mostra a mesma meta.
      target: seriesTargetForDay(monthTarget, year, mon, d, filters.month),
    });
  }
  return { ...card, dailyData };
}

/**
 * Card 6: Reuniões Realizadas — reuniões que ACONTECERAM no período, contadas
 * pelo horário do evento (ou pelo carimbo, quando não há evento registrado) e
 * provadas pelo carimbo (`meeting_held_at` não nulo). Mesma janela do KPI —
 * ver meetingsHeldWindowFilter. Sem filtro de status: reunião que aconteceu e
 * depois foi desqualificada continua contando pro SDR.
 * Atribuição via leads.assigned_to (SDR responsável) — mesma regra do KPI.
 */
export interface HeldLeadsForRanking {
  /** SDRs ativos/invited da org — divisor do "ideal dia" e filtro de atribuição. */
  sdrIds: Set<string>;
  /** Reuniões realizadas na janela, já atribuídas a um SDR (e ao filtro de vendedor). */
  leads: Array<{ id: string; sdr: string }>;
}

/**
 * Universo de reuniões realizadas do ranking (sem filtro de cadência — o
 * ranking nunca aplicou; o KPI aplica). Fonte única dos cards "Reuniões
 * Realizadas" e "SAO": `fetchRankingData` cria a promise uma vez e passa às
 * duas funções.
 */
export async function fetchHeldLeadsForRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<HeldLeadsForRanking> {
  const { start, end } = getDateRange(filters);

  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };
  const sdrIds = new Set((sdrs ?? []).map((s) => s.user_id));

  const { data: rows } = (await from(supabase, 'leads')
    .select('id, assigned_to')
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .not('meeting_held_at', 'is', null)
    .or(meetingsHeldWindowFilter(start, end, new Date().toISOString()))
    .limit(10000)) as { data: Array<{ id: string; assigned_to: string | null }> | null };

  const leads: Array<{ id: string; sdr: string }> = [];
  for (const lead of rows ?? []) {
    const sdr = lead.assigned_to;
    if (!sdr || !sdrIds.has(sdr)) continue;
    if (filters.userIds.length > 0 && !filters.userIds.includes(sdr)) continue;
    leads.push({ id: lead.id, sdr });
  }

  return { sdrIds, leads };
}

function countBySdr(leads: ReadonlyArray<{ sdr: string }>): { entries: SdrRankingEntry[]; total: number } {
  const counts = new Map<string, number>();
  for (const lead of leads) counts.set(lead.sdr, (counts.get(lead.sdr) ?? 0) + 1);
  const entries: SdrRankingEntry[] = [];
  for (const [userId, value] of counts) entries.push({ userId, userName: '', value });
  return { entries, total: leads.length };
}

export async function fetchMeetingsHeldRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
  held?: PromiseLike<HeldLeadsForRanking>,
): Promise<RankingCardData> {
  const { sdrIds, leads } = await (held ?? fetchHeldLeadsForRanking(supabase, orgId, filters));
  const { entries, total } = countBySdr(leads);

  const monthStart = `${filters.month}-01`;
  const { data: goal } = (await from(supabase, 'goals')
    .select('meetings_held_target')
    .eq('org_id', orgId)
    .eq('month', monthStart)
    .maybeSingle()) as { data: { meetings_held_target: number } | null };

  const idealSdrCount = await countSdrsForIdeal(supabase, orgId, filters.month, sdrIds);
  const individualTargets = await fetchIndividualTargets(
    supabase,
    orgId,
    filters.month,
    'meetings_held_target',
  );
  return buildRankingCardData(
    entries,
    total,
    goal?.meetings_held_target ?? 0,
    filters.month,
    idealSdrCount,
    individualTargets,
  );
}

/**
 * Card "SAO" (Oportunidade Aceita por Vendas): das reuniões realizadas do
 * card 6 (mesmo universo), quantas o closer aceitou como oportunidade
 * qualificada no feedback (resposta mais recente com a pergunta preenchida —
 * fetchSaoByLead). Atribuição via leads.assigned_to, como as realizadas.
 * Meta: goals.sao_target (org) e goals_per_user.sao_target (ideal por SDR).
 */
export async function fetchSaoRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
  held?: PromiseLike<HeldLeadsForRanking>,
): Promise<RankingCardData> {
  const { sdrIds, leads } = await (held ?? fetchHeldLeadsForRanking(supabase, orgId, filters));
  const saoByLead = await fetchSaoByLead(supabase, orgId, leads.map((l) => l.id));
  const { entries, total } = countBySdr(leads.filter((l) => saoByLead.get(l.id) === true));

  const monthStart = `${filters.month}-01`;
  const { data: goal } = (await from(supabase, 'goals')
    .select('sao_target')
    .eq('org_id', orgId)
    .eq('month', monthStart)
    .maybeSingle()) as { data: { sao_target: number | null } | null };

  const idealSdrCount = await countSdrsForIdeal(supabase, orgId, filters.month, sdrIds);
  const individualTargets = await fetchIndividualTargets(supabase, orgId, filters.month, 'sao_target');
  return buildRankingCardData(
    entries,
    total,
    goal?.sao_target ?? 0,
    filters.month,
    idealSdrCount,
    individualTargets,
  );
}

/**
 * Card "Taxa SAO" (Realizada → SAO): numerador = SAO; denominador = reuniões
 * realizadas, ambos por leads.assigned_to. Meta derivada = sao_target ÷
 * meetings_held_target.
 */
export function fetchSaoRateRanking(
  held: RankingCardData,
  sao: RankingCardData,
): RankingCardData {
  return buildRateRanking(sao, held);
}

/** Eventos da timeline que registram um no-show (SDR e closer, respectivamente). */
export const NO_SHOW_SYSTEM_EVENTS = ['meeting_no_show_manual', 'meeting_unconfirmed'] as const;

/** Dia civil em BRT (UTC-3) de um instante ISO — chave da deduplicação por dia. */
function brtDay(iso: string): string {
  return new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Card 7: No-show — quantas reuniões não aconteceram no período, por SDR.
 *
 * Fonte: eventos da timeline (`interactions.metadata.system_event`), não o
 * carimbo `leads.meeting_no_show_at`. O carimbo é ESTADO ATUAL: a remarcação
 * (trigger sync_lead_meeting_starts_at), o `meeting_done` do closer e o Ganho
 * limpam o campo, então um no-show seguido de remarcação sumiria do card e o
 * número encolheria ao longo do mês. Decisão do gestor em 27/out/2026: todo
 * no-show registrado conta, remarcar depois não apaga.
 *
 * - `meeting_no_show_manual`: SDR clicou "Reunião não aconteceu" (markMeetingNoShow).
 * - `meeting_unconfirmed`: closer respondeu "Não compareceu" no link de feedback.
 * - Janela pela data do REGISTRO (`created_at`); o evento não guarda a hora da
 *   reunião, e `meeting_starts_at` do lead já pode ser a da remarcação.
 * - Dedup 1 por lead por dia (BRT): SDR e closer marcando a mesma reunião
 *   perdida não viram 2 no-shows.
 * - Atribuição via leads.assigned_to, só SDRs ativos/invited (como os demais
 *   cards). Sem meta: `monthTarget: 0` esconde a linha "do previsto".
 */
export async function fetchNoShowsRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingCardData> {
  const { start, end } = getDateRange(filters);

  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };
  const sdrIds = new Set((sdrs ?? []).map((s) => s.user_id));

  const { data: events } = (await from(supabase, 'interactions')
    .select('lead_id, created_at')
    .eq('org_id', orgId)
    .in('metadata->>system_event', [...NO_SHOW_SYSTEM_EVENTS])
    .gte('created_at', start)
    .lt('created_at', end)
    .limit(10000)) as { data: Array<{ lead_id: string | null; created_at: string }> | null };

  // 1 no-show por lead por dia — SDR e closer podem registrar a mesma reunião.
  const episodes = new Map<string, string>(); // `${lead}|${dia}` → lead_id
  for (const ev of events ?? []) {
    if (!ev.lead_id) continue;
    episodes.set(`${ev.lead_id}|${brtDay(ev.created_at)}`, ev.lead_id);
  }

  const leadIds = [...new Set(episodes.values())];
  const leadRows = await chunkedIn(leadIds, (chunk) =>
    from(supabase, 'leads')
      .select('id, assigned_to')
      .eq('org_id', orgId)
      .is('deleted_at', null)
      .in('id', chunk) as unknown as PromiseLike<{
      data: Array<{ id: string; assigned_to: string | null }> | null;
      error: unknown;
    }>,
  );
  const ownerByLead = new Map<string, string | null>();
  for (const l of leadRows) ownerByLead.set(l.id, l.assigned_to);

  const counted: Array<{ sdr: string }> = [];
  for (const leadId of episodes.values()) {
    const sdr = ownerByLead.get(leadId);
    if (!sdr || !sdrIds.has(sdr)) continue;
    if (filters.userIds.length > 0 && !filters.userIds.includes(sdr)) continue;
    counted.push({ sdr });
  }

  const { entries, total } = countBySdr(counted);
  const sdrCount = entries.length || 1;
  return {
    total,
    monthTarget: 0,
    percentOfTarget: 0,
    averagePerSdr: Math.round(total / sdrCount),
    sdrBreakdown: entries.sort((a, b) => b.value - a.value),
  };
}

/**
 * Card 8: Leads para Abrir — snapshot da fila de cada SDR. Conta leads
 * status='new' (não deletados) atribuídos ao SDR que NÃO estão em cadência
 * agora (sem enrollment ativo nem pausado). Entra também o lead que já passou
 * por uma cadência e voltou para "Novo" (Recovery, redistribuição) — o SDR
 * precisa abri-lo de novo.
 *
 * Fonte única: a view `leads_no_active_enrollment`, a MESMA do filtro
 * "Sem cadência" da tela de Leads e da RPC get_sdr_leads_para_abrir_v2
 * (Sales Hub). Os três números batem. Decisão do gestor em 10/set/2026
 * (antes contava só lead que NUNCA teve cadência).
 *
 * Uma contagem `head` por SDR: número exato, sem baixar linhas nem esbarrar
 * no teto de linhas do PostgREST. Não tem meta.
 */
export async function fetchLeadsToOpenRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingCardData> {
  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };

  const sdrIds = (sdrs ?? [])
    .map((s) => s.user_id)
    .filter((id) => filters.userIds.length === 0 || filters.userIds.includes(id));

  const counts = await Promise.all(
    sdrIds.map(async (userId) => {
      const { count, error } = (await from(supabase, 'leads_no_active_enrollment')
        .select('id', { count: 'exact', head: true })
        .eq('org_id', orgId)
        .eq('assigned_to', userId)
        .eq('status', 'new')
        .is('deleted_at', null)) as { count: number | null; error: { message: string } | null };
      // Não derruba os outros 8 cards (rodam no mesmo Promise.all): registra e segue.
      if (error) console.error(`fetchLeadsToOpenRanking(${userId}):`, error.message);
      return { userId, value: count ?? 0 };
    }),
  );

  const entries: SdrRankingEntry[] = counts
    .filter((c) => c.value > 0)
    .map((c) => ({ userId: c.userId, userName: '', value: c.value }));
  const total = entries.reduce((s, e) => s + e.value, 0);

  // Sem meta — é snapshot da fila atual. percentOfTarget = 0.
  const sdrCount = entries.length || 1;
  return {
    total,
    monthTarget: 0,
    percentOfTarget: 0,
    averagePerSdr: Math.round(total / sdrCount),
    sdrBreakdown: entries.sort((a, b) => b.value - a.value),
  };
}

/**
 * Snapshot: TAREFAS (passos de cadência) atrasadas por SDR, contando uma linha
 * por passo vencido — a MESMA unidade da fila de Execução (/atividades),
 * "Atividades das Cadências (N)" com o filtro "Atrasada". Deriva do RPC
 * list_overdue_activities_brt, que espelha fetch-pending-activities (expansão
 * dos passos na janela de 24h + supressões) e aplica o corte compartilhado
 * (`overdueCutoff`: atrasada a partir das 9h BRT do dia útil seguinte ao
 * vencimento, via effective_due_brt). Um lead com
 * 3 passos vencidos conta 3 aqui — o card bate 1:1 com a tela do SDR. Sem meta
 * (snapshot atual).
 *
 * Trigger `skip_weekend_brt` no `calculate_next_step_due` empurra sáb/dom
 * pra segunda 9h BRT, então sex 18h não vira atrasada na seg 8h.
 */
export async function fetchOverdueActivitiesRanking(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingCardData> {
  const { data: sdrs } = (await from(supabase, 'organization_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'sdr')
    .in('status', ['active', 'invited'])) as { data: Array<{ user_id: string }> | null };
  const sdrIds = new Set((sdrs ?? []).map((s) => s.user_id));

  const cutoffIso = overdueCutoff().toISOString();

  // Count overdue TASKS (cadence steps), not leads — matching what the SDR sees
  // on the execution screen ("Atividades das Cadências (N)" com filtro "Atrasada").
  // list_overdue_activities_brt mirrors fetch-pending-activities: it expands each
  // active enrollment into every step within the 24h window and flags each step
  // overdue when its effective due date is before the cutoff (effective_due_brt < cutoff),
  // applying the same suppressions (auto_email, WhatsApp/Ligação-WhatsApp inválido,
  // passo já executado). A lead with 3 overdue steps counts 3 here — one row per
  // task — so the card reconciles 1:1 with the SDR queue. The RPC already returns
  // assigned_to, so no second lead query is needed.
  const { data: rows } = (await (supabase.rpc as never as (fn: string, args: object) => Promise<{
    data: Array<{ assigned_to: string | null }> | null;
    error: { message: string } | null;
  }>)('list_overdue_activities_brt', {
    p_org_id: orgId,
    p_cutoff: cutoffIso,
  }));

  // Tally tasks per SDR (role='sdr' active/invited only, matching the queue's
  // per-SDR filter). No dedupe — the unit is the task/step.
  const tasksBySdr = new Map<string, number>();
  for (const r of rows ?? []) {
    const owner = r.assigned_to;
    if (!owner || !sdrIds.has(owner)) continue;
    if (filters.userIds.length > 0 && !filters.userIds.includes(owner)) continue;
    tasksBySdr.set(owner, (tasksBySdr.get(owner) ?? 0) + 1);
  }

  let total = 0;
  const entries: SdrRankingEntry[] = [];
  for (const [userId, count] of tasksBySdr) {
    entries.push({ userId, userName: '', value: count });
    total += count;
  }

  const sdrCount = entries.length || 1;
  return {
    total,
    monthTarget: 0,
    percentOfTarget: 0,
    averagePerSdr: Math.round(total / sdrCount),
    sdrBreakdown: entries.sort((a, b) => b.value - a.value),
  };
}

/**
 * Fetch all 11 ranking cards in parallel
 */
export async function fetchRankingData(
  supabase: SupabaseClient,
  orgId: string,
  filters: DashboardFilters,
): Promise<RankingData> {
  // Reuniões realizadas são buscadas UMA vez e compartilhadas pelos cards
  // "Reuniões Realizadas" e "SAO" (subconjunto).
  const heldLeads = fetchHeldLeadsForRanking(supabase, orgId, filters);
  const [leadsFinished, callsDone, leadsOpened, meetingsScheduled, meetingsHeld, sao, noShows, leadsToOpen, overdueActivities] = await Promise.all([
    fetchLeadsFinishedRanking(supabase, orgId, filters),
    fetchCallsRanking(supabase, orgId, filters),
    fetchLeadsOpenedRanking(supabase, orgId, filters),
    fetchMeetingsScheduledRanking(supabase, orgId, filters),
    fetchMeetingsHeldRanking(supabase, orgId, filters, heldLeads),
    fetchSaoRanking(supabase, orgId, filters, heldLeads),
    fetchNoShowsRanking(supabase, orgId, filters),
    fetchLeadsToOpenRanking(supabase, orgId, filters),
    fetchOverdueActivitiesRanking(supabase, orgId, filters),
  ]);

  // Derived in-memory from the cards above (no extra round-trip).
  const attendanceRate = fetchAttendanceRateRanking(meetingsScheduled, meetingsHeld);
  const saoRate = fetchSaoRateRanking(meetingsHeld, sao);

  return { leadsFinished, callsDone, attendanceRate, leadsOpened, meetingsScheduled, meetingsHeld, noShows, sao, saoRate, leadsToOpen, overdueActivities };
}
