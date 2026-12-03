import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fetchAttendanceRateRanking,
  fetchCallsRanking,
  fetchLeadsFinishedRanking,
  fetchLeadsOpenedRanking,
  fetchLeadsToOpenRanking,
  fetchHeldLeadsForRanking,
  fetchMeetingsHeldRanking,
  fetchRankingData,
  fetchSaoRanking,
  fetchSaoRateRanking,
  fetchScheduledLeadsForRanking,
  fetchMeetingsScheduledRanking,
  fetchNoShowsRanking,
  meetingStartFromEvent,
} from './ranking-metrics.service';
import type { RankingCardData } from '../types';
import { meetingsHeldWindowFilter } from '../utils/meetings-held-window';

// --- Chainable + thenable mock builder ---
function createChainMock(finalResult: unknown = { data: null }) {
  const chain: Record<string, unknown> = {};

  chain.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(finalResult).then(resolve);

  for (const method of ['select', 'eq', 'neq', 'is', 'not', 'or', 'in', 'gte', 'gt', 'lte', 'lt', 'order', 'limit']) {
    chain[method] = vi.fn(() => chain);
  }

  chain.maybeSingle = vi.fn(() => Promise.resolve(finalResult));
  chain.single = vi.fn(() => Promise.resolve(finalResult));

  return chain;
}

function createMockSupabase(
  fromImpl: (table: string) => Record<string, unknown>,
  rpcImpl: (fn: string) => Promise<unknown> = () => Promise.resolve({ data: [] }),
) {
  return { from: vi.fn(fromImpl), rpc: vi.fn(rpcImpl) } as unknown;
}

const ORG = 'org-1';
const baseFilters = { month: '2026-01', cadenceIds: [] as string[], userIds: [] as string[] };

describe('fetchLeadsFinishedRanking', () => {
  it('should return 0 when no enrollments', async () => {
    const enrollmentChain = createChainMock({ data: [] });
    const goalsChain = createChainMock({ data: null });

    const supabase = createMockSupabase((table) => {
      if (table === 'cadence_enrollments') return enrollmentChain;
      if (table === 'goals') return goalsChain;
      return createChainMock();
    });

    const result = await fetchLeadsFinishedRanking(supabase as never, ORG, baseFilters);

    expect(result.total).toBe(0);
    expect(result.sdrBreakdown).toHaveLength(0);
  });

  it('should count completed and replied as finished', async () => {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }, { user_id: 'u2' }] });
    const enrollmentChain = createChainMock({
      data: [
        { lead_id: 'l1', enrolled_by: 'u1', status: 'completed' },
        { lead_id: 'l2', enrolled_by: 'u1', status: 'replied' },
        { lead_id: 'l3', enrolled_by: 'u1', status: 'active' },
        { lead_id: 'l4', enrolled_by: 'u2', status: 'completed' },
        { lead_id: 'l5', enrolled_by: 'u2', status: 'bounced' },
      ],
    });
    const leadsChain = createChainMock({
      data: [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'u1' },
        { id: 'l3', assigned_to: 'u1' },
        { id: 'l4', assigned_to: 'u2' },
        { id: 'l5', assigned_to: 'u2' },
      ],
    });
    const goalsChain = createChainMock({ data: { leads_finished_target: 10 } });

    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'cadence_enrollments') return enrollmentChain;
      if (table === 'leads') return leadsChain;
      if (table === 'goals') return goalsChain;
      return createChainMock();
    });

    const result = await fetchLeadsFinishedRanking(supabase as never, ORG, baseFilters);

    expect(result.total).toBe(3); // 2 from u1 + 1 from u2
    expect(result.monthTarget).toBe(10);
    expect(result.sdrBreakdown).toHaveLength(2);

    const u1 = result.sdrBreakdown.find((s) => s.userId === 'u1');
    expect(u1?.value).toBe(2); // completed + replied
    expect(u1?.secondaryValue).toBe(1); // active = prospecting
  });

  it('ignora Recovery e e-mail automático', async () => {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }] });
    const cadencesChain = createChainMock({
      data: [
        { id: 'c-sdr', name: 'Inbound 2.0', type: 'standard' },
        { id: 'c-auto', name: 'Inbound — E-mail (auto)', type: 'auto_email' },
        { id: 'c-rec', name: 'Recovery', type: 'standard' },
      ],
    });
    const enrollmentChain = createChainMock({
      data: [
        { lead_id: 'l1', enrolled_by: 'u1', status: 'completed', cadence_id: 'c-sdr' },
        { lead_id: 'l1', enrolled_by: 'u1', status: 'completed', cadence_id: 'c-auto' },
        { lead_id: 'l2', enrolled_by: 'u1', status: 'completed', cadence_id: 'c-rec' },
        { lead_id: 'l3', enrolled_by: 'u1', status: 'active', cadence_id: 'c-rec' },
      ],
    });
    const leadsChain = createChainMock({ data: [{ id: 'l1', assigned_to: 'u1' }] });

    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'cadences') return cadencesChain;
      if (table === 'cadence_enrollments') return enrollmentChain;
      if (table === 'leads') return leadsChain;
      return createChainMock({ data: null });
    });

    const result = await fetchLeadsFinishedRanking(supabase as never, ORG, baseFilters);

    expect(result.total).toBe(1);
    expect(result.sdrBreakdown[0]?.secondaryValue).toBe(0);
  });

  it('should sort breakdown by value descending', async () => {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }, { user_id: 'u2' }] });
    const enrollmentChain = createChainMock({
      data: [
        { lead_id: 'l1', enrolled_by: 'u1', status: 'completed' },
        { lead_id: 'l2', enrolled_by: 'u2', status: 'completed' },
        { lead_id: 'l3', enrolled_by: 'u2', status: 'completed' },
      ],
    });
    const leadsChain = createChainMock({
      data: [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'u2' },
        { id: 'l3', assigned_to: 'u2' },
      ],
    });
    const goalsChain = createChainMock({ data: null });

    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'cadence_enrollments') return enrollmentChain;
      if (table === 'leads') return leadsChain;
      if (table === 'goals') return goalsChain;
      return createChainMock();
    });

    const result = await fetchLeadsFinishedRanking(supabase as never, ORG, baseFilters);

    expect(result.sdrBreakdown[0]?.userId).toBe('u2');
    expect(result.sdrBreakdown[0]?.value).toBe(2);
  });
});

describe('fetchCallsRanking', () => {
  /** `calls` devolve uma contagem diferente por SDR, na ordem das chamadas. */
  function createCallsSupabase(
    sdrs: string[],
    callCounts: number[],
    goals: Array<Record<string, unknown>>,
  ) {
    const callChains: Array<Record<string, unknown>> = [];
    let callIdx = 0;
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return createChainMock({ data: sdrs.map((user_id) => ({ user_id })) });
      if (table === 'goals_per_user') return createChainMock({ data: goals });
      if (table === 'calls') {
        const chain = createChainMock({ count: callCounts[callIdx++] ?? 0 });
        callChains.push(chain);
        return chain;
      }
      return createChainMock();
    });
    return { supabase, callChains };
  }

  it('conta ligações por SDR e soma as metas individuais como meta do time', async () => {
    const { supabase } = createCallsSupabase(
      ['u1', 'u2'],
      [860, 892],
      [
        { user_id: 'u1', calls_target: 2200 },
        { user_id: 'u2', calls_target: 2200 },
      ],
    );

    const result = await fetchCallsRanking(supabase as never, ORG, baseFilters);

    expect(result.total).toBe(1752);
    expect(result.monthTarget).toBe(4400);
    expect(result.sdrBreakdown.map((s) => [s.userId, s.value])).toEqual([
      ['u2', 892],
      ['u1', 860],
    ]);
  });

  it('conta só outbound do SDR no período, sem baixar linhas', async () => {
    const { supabase, callChains } = createCallsSupabase(['u1'], [10], []);

    await fetchCallsRanking(supabase as never, ORG, baseFilters);

    const chain = callChains[0]!;
    expect(chain.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1');
    expect(chain.eq).toHaveBeenCalledWith('type', 'outbound');
    expect(chain.gte).toHaveBeenCalledWith('started_at', '2026-01-01T03:00:00Z');
    expect(chain.lt).toHaveBeenCalledWith('started_at', '2026-01-31T23:59:59-03:00');
  });

  it('respeita o filtro de vendedor (SDR de fora não é consultado nem soma meta)', async () => {
    const { supabase, callChains } = createCallsSupabase(
      ['u1', 'u2'],
      [860],
      [
        { user_id: 'u1', calls_target: 2200 },
        { user_id: 'u2', calls_target: 2200 },
      ],
    );

    const result = await fetchCallsRanking(supabase as never, ORG, { ...baseFilters, userIds: ['u1'] });

    expect(callChains).toHaveLength(1);
    expect(result.total).toBe(860);
    expect(result.monthTarget).toBe(2200);
    expect(result.sdrBreakdown).toHaveLength(1);
  });

  it('sem meta individual → meta do time 0 e card neutro', async () => {
    const { supabase } = createCallsSupabase(['u1'], [10], []);
    const result = await fetchCallsRanking(supabase as never, ORG, baseFilters);
    expect(result.monthTarget).toBe(0);
    expect(result.total).toBe(10);
  });
});

describe('fetchAttendanceRateRanking', () => {
  const card = (
    total: number,
    monthTarget: number,
    sdrBreakdown: RankingCardData['sdrBreakdown'],
  ): RankingCardData => ({ total, monthTarget, percentOfTarget: 0, averagePerSdr: 0, sdrBreakdown });

  it('should return 0% when no meetings', () => {
    const result = fetchAttendanceRateRanking(card(0, 0, []), card(0, 0, []));
    expect(result.total).toBe(0);
    expect(result.sdrBreakdown).toHaveLength(0);
  });

  it('should compute attendance rate per SDR (realizadas ÷ marcadas)', () => {
    // Marcadas: u1=4, u2=2. Realizadas: u1=2, u2=2.
    const scheduled = card(6, 10, [
      { userId: 'u1', userName: '', value: 4 },
      { userId: 'u2', userName: '', value: 2 },
    ]);
    const held = card(4, 5, [
      { userId: 'u1', userName: '', value: 2 },
      { userId: 'u2', userName: '', value: 2 },
    ]);

    const result = fetchAttendanceRateRanking(scheduled, held);

    // Overall: 4 realizadas / 6 marcadas = 67%
    expect(result.total).toBe(67);
    // Meta derivada: held.monthTarget / scheduled.monthTarget = 5/10 = 50%
    expect(result.monthTarget).toBe(50);
    expect(result.sdrBreakdown).toHaveLength(2);

    // u1: 2/4 = 50% (secondaryValue = realizadas), u2: 2/2 = 100%
    const u1 = result.sdrBreakdown.find((s) => s.userId === 'u1');
    expect(u1?.value).toBe(50);
    expect(u1?.secondaryValue).toBe(2);
    const u2 = result.sdrBreakdown.find((s) => s.userId === 'u2');
    expect(u2?.value).toBe(100);
  });
});

describe('fetchMeetingsHeldRanking — idealToDate (divisor por meta individual)', () => {
  it('divides the org target only by SDRs with an individual goal > 0', async () => {
    // Past month (2026-01) → pace is fully elapsed, so ideal = target / divisor.
    // 5 SDRs ativos, mas só 4 têm meta individual (u5 = 0) → divisor 4.
    const sdrsChain = createChainMock({
      data: [
        { user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }, { user_id: 'u4' }, { user_id: 'u5' },
      ],
    });
    const leadsChain = createChainMock({
      data: [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'u1' },
        { id: 'l3', assigned_to: 'u2' },
      ],
    });
    const goalsChain = createChainMock({ data: { meetings_held_target: 100 } });
    const goalsPerUserChain = createChainMock({
      data: [
        { user_id: 'u1', opportunity_target: 10 },
        { user_id: 'u2', opportunity_target: 10 },
        { user_id: 'u3', opportunity_target: 10 },
        { user_id: 'u4', opportunity_target: 10 },
        { user_id: 'u5', opportunity_target: 0 },
      ],
    });

    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'goals') return goalsChain;
      if (table === 'goals_per_user') return goalsPerUserChain;
      return createChainMock();
    });

    const result = await fetchMeetingsHeldRanking(supabase as never, ORG, baseFilters);

    expect(result.total).toBe(3);
    expect(result.monthTarget).toBe(100);
    // Divisor = 4 (u5 sem meta individual não conta) → 100 / 4 = 25 (mês passado = meta cheia).
    expect(result.idealToDate).toBe(25);
  });

  it('falls back to all active SDRs when none have an individual goal', async () => {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }, { user_id: 'u2' }] });
    const leadsChain = createChainMock({ data: [{ id: 'l1', assigned_to: 'u1' }] });
    const goalsChain = createChainMock({ data: { meetings_held_target: 100 } });
    const goalsPerUserChain = createChainMock({ data: [] }); // ninguém com meta individual

    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'goals') return goalsChain;
      if (table === 'goals_per_user') return goalsPerUserChain;
      return createChainMock();
    });

    const result = await fetchMeetingsHeldRanking(supabase as never, ORG, baseFilters);

    // Fallback: divisor = 2 SDRs ativos → 100 / 2 = 50.
    expect(result.idealToDate).toBe(50);
  });

  it('uses each SDR individual meetings target for per-SDR idealToDate (fallback to shared)', async () => {
    // Mês passado (2026-01) → pace cheio, ideal = meta (sem paceamento parcial).
    // u1 tem meta individual de reuniões (16) → ideal próprio = 16.
    // u2 tem meta individual = 0 → cai no ideal compartilhado (100 / 3 = 33).
    const sdrsChain = createChainMock({
      data: [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }],
    });
    const leadsChain = createChainMock({
      data: [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'u1' },
        { id: 'l3', assigned_to: 'u2' },
      ],
    });
    const goalsChain = createChainMock({ data: { meetings_held_target: 100 } });
    // Mesmo chain serve countSdrsForIdeal (opportunity_target) e
    // fetchIndividualMeetingTargets (meetings_held_target) — inclui ambos os campos.
    const goalsPerUserChain = createChainMock({
      data: [
        { user_id: 'u1', opportunity_target: 10, meetings_held_target: 16 },
        { user_id: 'u2', opportunity_target: 10, meetings_held_target: 0 },
        { user_id: 'u3', opportunity_target: 10, meetings_held_target: 30 },
      ],
    });

    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'goals') return goalsChain;
      if (table === 'goals_per_user') return goalsPerUserChain;
      return createChainMock();
    });

    const result = await fetchMeetingsHeldRanking(supabase as never, ORG, baseFilters);

    const u1 = result.sdrBreakdown.find((s) => s.userId === 'u1');
    const u2 = result.sdrBreakdown.find((s) => s.userId === 'u2');
    // u1: meta individual 16 (mês cheio) → ideal próprio 16, diferente dos demais.
    expect(u1?.idealToDate).toBe(16);
    // u2: sem meta individual → fallback compartilhado = 100 / 3 SDRs ≈ 33.
    expect(u2?.idealToDate).toBe(33);
    // u3 tem meta individual (30) mas 0 reuniões → não aparece no breakdown.
    expect(result.sdrBreakdown.find((s) => s.userId === 'u3')).toBeUndefined();
  });
});

describe('fetchMeetingsHeldRanking — mesma janela do KPI', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('usa a mesma janela de realizadas do KPI (fallback no carimbo + teto em agora)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-10T15:00:00.000Z'));
    const leadsChain = createChainMock({ data: [] });
    const supabase = createMockSupabase((table) => {
      if (table === 'leads') return leadsChain;
      return createChainMock({ data: [] });
    });

    await fetchMeetingsHeldRanking(supabase as never, ORG, baseFilters);

    expect(leadsChain.not).toHaveBeenCalledWith('meeting_held_at', 'is', null);
    expect(leadsChain.or).toHaveBeenCalledWith(
      meetingsHeldWindowFilter(
        '2026-01-01T03:00:00Z',
        '2026-01-31T23:59:59-03:00',
        '2026-01-10T15:00:00.000Z',
      ),
    );
  });
});

describe('fetchLeadsOpenedRanking — idealToDate por meta individual de leads', () => {
  it('uses each SDR individual leads_opened_target for per-SDR idealToDate (fallback to shared)', async () => {
    // Mês passado (2026-01) → pace cheio, ideal = meta.
    // u1 tem meta individual de leads (16) → ideal próprio = 16.
    // u2 tem meta individual = 0 → cai no ideal compartilhado (100 / 3 ≈ 33).
    const sdrsChain = createChainMock({
      data: [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }],
    });
    const goalsChain = createChainMock({ data: { leads_opened_target: 100 } });
    // Mesmo chain serve countSdrsForIdeal (opportunity_target) e
    // fetchIndividualTargets (leads_opened_target) — inclui ambos os campos.
    const goalsPerUserChain = createChainMock({
      data: [
        { user_id: 'u1', opportunity_target: 10, leads_opened_target: 16 },
        { user_id: 'u2', opportunity_target: 10, leads_opened_target: 0 },
        { user_id: 'u3', opportunity_target: 10, leads_opened_target: 30 },
      ],
    });

    const supabase = createMockSupabase(
      (table) => {
        if (table === 'organization_members') return sdrsChain;
        if (table === 'goals') return goalsChain;
        if (table === 'goals_per_user') return goalsPerUserChain;
        return createChainMock();
      },
      (fn) =>
        // Uma linha por abertura (u1=2, u2=1): total por SDR e gráfico saem daqui.
        fn === 'count_leads_opened_by_sdr_daily'
          ? Promise.resolve({ data: [
              { performer_id: 'u1', opened_at: '2026-09-02T13:00:00Z' },
              { performer_id: 'u1', opened_at: '2026-09-03T13:00:00Z' },
              { performer_id: 'u2', opened_at: '2026-09-03T14:00:00Z' },
            ], error: null })
          : Promise.resolve({ data: [], error: null }),
    );

    const result = await fetchLeadsOpenedRanking(supabase as never, ORG, baseFilters);

    expect(result.total).toBe(3);
    expect(result.monthTarget).toBe(100);
    const u1 = result.sdrBreakdown.find((s) => s.userId === 'u1');
    const u2 = result.sdrBreakdown.find((s) => s.userId === 'u2');
    // u1: meta individual 16 (mês cheio) → ideal próprio 16.
    expect(u1?.idealToDate).toBe(16);
    // u2: sem meta individual → fallback compartilhado = 100 / 3 SDRs ≈ 33.
    expect(u2?.idealToDate).toBe(33);
    // u3 tem meta (30) mas 0 leads abertos → não aparece no breakdown.
    expect(result.sdrBreakdown.find((s) => s.userId === 'u3')).toBeUndefined();
  });
});

describe('fetchSaoRanking', () => {
  it('conta só realizadas com SAO=true, atribuídas a SDR ativo, e lê a meta sao_target', async () => {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }, { user_id: 'u2' }] });
    const leadsChain = createChainMock({
      data: [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'u1' },
        { id: 'l3', assigned_to: 'u2' },
        { id: 'l4', assigned_to: 'manager-x' }, // não é SDR
        { id: 'l5', assigned_to: null },
      ],
    });
    const feedbackChain = createChainMock({
      data: [
        { lead_id: 'l1', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' },
        { lead_id: 'l2', oportunidade_qualificada: false, responded_at: '2026-01-10T10:00:00Z' },
        { lead_id: 'l3', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' },
        { lead_id: 'l4', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' },
      ],
    });
    const goalsChain = createChainMock({ data: { sao_target: 50 } });
    const goalsPerUserChain = createChainMock({ data: [] });

    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'closer_feedback_requests') return feedbackChain;
      if (table === 'goals') return goalsChain;
      if (table === 'goals_per_user') return goalsPerUserChain;
      return createChainMock();
    });

    const result = await fetchSaoRanking(supabase as never, ORG, baseFilters);

    expect(result.total).toBe(2);
    expect(result.monthTarget).toBe(50);
    expect(result.sdrBreakdown.find((s) => s.userId === 'u1')?.value).toBe(1);
    expect(result.sdrBreakdown.find((s) => s.userId === 'u2')?.value).toBe(1);
    // só leads de SDR entram na consulta de feedback
    expect(feedbackChain.in).toHaveBeenCalledWith('lead_id', ['l1', 'l2', 'l3']);
    expect(goalsPerUserChain.select).toHaveBeenCalledWith('user_id, sao_target');
  });

  it('respeita o filtro de vendedor', async () => {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }, { user_id: 'u2' }] });
    const leadsChain = createChainMock({
      data: [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l3', assigned_to: 'u2' },
      ],
    });
    const feedbackChain = createChainMock({
      data: [
        { lead_id: 'l1', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' },
        { lead_id: 'l3', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' },
      ],
    });
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'closer_feedback_requests') return feedbackChain;
      return createChainMock({ data: null });
    });

    const result = await fetchSaoRanking(supabase as never, ORG, { ...baseFilters, userIds: ['u2'] });

    expect(result.total).toBe(1);
    expect(result.sdrBreakdown).toHaveLength(1);
    expect(result.sdrBreakdown[0]?.userId).toBe('u2');
  });

  it('usa a meta individual sao_target no ideal, com fallback compartilhado', async () => {
    // Mês passado (2026-01) → ritmo cheio: ideal individual = meta individual.
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }, { user_id: 'u2' }] });
    const leadsChain = createChainMock({ data: [{ id: 'l1', assigned_to: 'u1' }, { id: 'l2', assigned_to: 'u2' }] });
    const feedbackChain = createChainMock({
      data: [
        { lead_id: 'l1', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' },
        { lead_id: 'l2', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' },
      ],
    });
    const goalsChain = createChainMock({ data: { sao_target: 20 } });
    // Mesmo chain serve countSdrsForIdeal (opportunity_target) e fetchIndividualTargets (sao_target)
    const goalsPerUserChain = createChainMock({
      data: [
        { user_id: 'u1', opportunity_target: 10, sao_target: 12 },
        { user_id: 'u2', opportunity_target: 10, sao_target: 0 },
      ],
    });
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'closer_feedback_requests') return feedbackChain;
      if (table === 'goals') return goalsChain;
      if (table === 'goals_per_user') return goalsPerUserChain;
      return createChainMock();
    });

    const result = await fetchSaoRanking(supabase as never, ORG, baseFilters);

    const u1 = result.sdrBreakdown.find((s) => s.userId === 'u1');
    const u2 = result.sdrBreakdown.find((s) => s.userId === 'u2');
    expect(u1?.idealToDate).toBe(12); // meta individual
    expect(u2?.idealToDate).toBe(10); // cai no compartilhado (20 ÷ 2 = 10)
    expect(result.idealToDate).toBe(10);
  });

  it('reaproveita o universo de realizadas quando fornecido (leads consultada 1 vez para held + SAO)', async () => {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }] });
    const leadsChain = createChainMock({ data: [{ id: 'l1', assigned_to: 'u1' }, { id: 'l2', assigned_to: 'u1' }] });
    const feedbackChain = createChainMock({
      data: [{ lead_id: 'l1', oportunidade_qualificada: true, responded_at: '2026-01-10T10:00:00Z' }],
    });
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'closer_feedback_requests') return feedbackChain;
      return createChainMock({ data: null });
    });

    const held = fetchHeldLeadsForRanking(supabase as never, ORG, baseFilters);
    const [heldCard, saoCard] = await Promise.all([
      fetchMeetingsHeldRanking(supabase as never, ORG, baseFilters, held),
      fetchSaoRanking(supabase as never, ORG, baseFilters, held),
    ]);

    expect(heldCard.total).toBe(2);
    expect(saoCard.total).toBe(1);
    const fromMock = (supabase as { from: ReturnType<typeof vi.fn> }).from;
    expect(fromMock.mock.calls.filter((c) => c[0] === 'leads')).toHaveLength(1);
  });
});

describe('fetchSaoRateRanking', () => {
  const card = (
    total: number,
    monthTarget: number,
    sdrBreakdown: RankingCardData['sdrBreakdown'],
  ): RankingCardData => ({ total, monthTarget, percentOfTarget: 0, averagePerSdr: 0, sdrBreakdown });

  it('0% sem reuniões', () => {
    const result = fetchSaoRateRanking(card(0, 0, []), card(0, 0, []));
    expect(result.total).toBe(0);
    expect(result.monthTarget).toBe(0);
    expect(result.sdrBreakdown).toHaveLength(0);
  });

  it('taxa por SDR = SAO ÷ realizadas; meta derivada = sao_target ÷ meetings_held_target', () => {
    // Realizadas: u1=4, u2=2. SAO: u1=2, u2=0 (u2 nem aparece no card de SAO).
    const held = card(6, 10, [
      { userId: 'u1', userName: '', value: 4 },
      { userId: 'u2', userName: '', value: 2 },
    ]);
    const sao = card(2, 5, [{ userId: 'u1', userName: '', value: 2 }]);

    const result = fetchSaoRateRanking(held, sao);

    expect(result.total).toBe(33); // 2/6
    expect(result.monthTarget).toBe(50); // 5/10
    expect(result.sdrBreakdown).toHaveLength(2);
    const u1 = result.sdrBreakdown.find((s) => s.userId === 'u1');
    expect(u1?.value).toBe(50);
    expect(u1?.secondaryValue).toBe(2);
    const u2 = result.sdrBreakdown.find((s) => s.userId === 'u2');
    expect(u2?.value).toBe(0);
    expect(u2?.secondaryValue).toBe(0);
    expect(result.sdrBreakdown[0]?.userId).toBe('u1'); // ordenado desc
  });
});

describe('fetchScheduledLeadsForRanking — fonte única do card "Reuniões Marcadas" e do painel por dia', () => {
  const events = [
    // lead a: marcou dia 5 (9h BRT), remarcou o horário no mesmo dia (14h BRT) → 1 marcação, fica a última
    { lead_id: 'a', created_at: '2026-01-05T12:00:00Z', metadata: { start_time: '2026-01-07T10:00:00' } },
    { lead_id: 'a', created_at: '2026-01-05T17:00:00Z', metadata: { start_time: '2026-01-07T11:00:00' } },
    // lead b: marcou dia 5, deu no-show e marcou de novo dia 9 → 2 marcações
    { lead_id: 'b', created_at: '2026-01-05T13:00:00Z', metadata: { start_time: '2026-01-06T15:00:00' } },
    { lead_id: 'b', created_at: '2026-01-09T13:00:00Z', metadata: {} },
    { lead_id: 'c', created_at: '2026-01-06T13:00:00Z', metadata: null },
    { lead_id: 'd', created_at: '2026-01-06T13:00:00Z', metadata: null },
    { lead_id: 'e', created_at: '2026-01-06T14:00:00Z', metadata: null },
    { lead_id: null, created_at: '2026-01-06T15:00:00Z', metadata: null },
  ];
  const leads = [
    { id: 'a', razao_social: 'Acme', nome_fantasia: 'A', assigned_to: 'sdr-1', meeting_starts_at: '2026-01-07T14:00:00Z' },
    { id: 'b', razao_social: 'Beta', nome_fantasia: null, assigned_to: 'sdr-2', meeting_starts_at: '2026-01-12T14:00:00Z' },
    { id: 'c', razao_social: 'Gestor', nome_fantasia: null, assigned_to: 'mgr-1', meeting_starts_at: null },
    { id: 'd', razao_social: 'Sem dono', nome_fantasia: null, assigned_to: null, meeting_starts_at: null },
    // 'e' não volta do banco (arquivado/deletado) → fora
  ];

  function build() {
    const membersChain = createChainMock({ data: [{ user_id: 'sdr-1' }, { user_id: 'sdr-2' }] });
    const eventsChain = createChainMock({ data: events });
    const leadsChain = createChainMock({ data: leads });
    const goalsChain = createChainMock({ data: { meetings_scheduled_target: 10 } });
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return membersChain;
      if (table === 'interactions') return eventsChain;
      if (table === 'leads') return leadsChain;
      if (table === 'goals') return goalsChain;
      return createChainMock({ data: [] });
    });
    return { supabase, eventsChain, leadsChain };
  }

  it('conta cada marcação da timeline (1 por lead por dia), só de SDRs ativos e com dono', async () => {
    const { supabase, eventsChain, leadsChain } = build();
    const result = await fetchScheduledLeadsForRanking(supabase as never, ORG, baseFilters);

    expect(result.sdrIds).toEqual(new Set(['sdr-1', 'sdr-2']));
    // b (dia 5, 10h BRT), a (dia 5, 14h BRT — última do dia), b de novo (dia 9), em ordem
    // cronológica; c=gestor, d=sem dono, e=arquivado ficam fora
    expect(result.leads.map((l) => [l.id, l.meeting_scheduled_at])).toEqual([
      ['b', '2026-01-05T13:00:00Z'],
      ['a', '2026-01-05T17:00:00Z'],
      ['b', '2026-01-09T13:00:00Z'],
    ]);
    // horário da reunião vem do evento (parede BRT → UTC); sem start_time, cai no do lead
    expect(result.leads[1]).toEqual({
      id: 'a',
      razao_social: 'Acme',
      nome_fantasia: 'A',
      assigned_to: 'sdr-1',
      meeting_scheduled_at: '2026-01-05T17:00:00Z',
      meeting_starts_at: '2026-01-07T14:00:00.000Z',
    });
    expect(result.leads[0]?.meeting_starts_at).toBe('2026-01-06T18:00:00.000Z');
    expect(result.leads[2]?.meeting_starts_at).toBe('2026-01-12T14:00:00Z');

    expect(eventsChain.eq).toHaveBeenCalledWith('type', 'meeting_scheduled');
    expect(eventsChain.gte).toHaveBeenCalledWith('created_at', '2026-01-01T03:00:00Z');
    expect(eventsChain.lt).toHaveBeenCalledWith('created_at', '2026-01-31T23:59:59-03:00');
    expect(leadsChain.select).toHaveBeenCalledWith('id, razao_social, nome_fantasia, assigned_to, meeting_starts_at');
    expect(leadsChain.neq).toHaveBeenCalledWith('status', 'archived');
    expect(leadsChain.is).toHaveBeenCalledWith('deleted_at', null);
    expect(leadsChain.in).toHaveBeenCalledWith('id', ['a', 'b', 'c', 'd', 'e']);
  });

  it('respeita o filtro de vendedor', async () => {
    const { supabase } = build();
    const result = await fetchScheduledLeadsForRanking(supabase as never, ORG, { ...baseFilters, userIds: ['sdr-2'] });
    expect(result.leads.map((l) => l.id)).toEqual(['b', 'b']);
  });

  it('dedup usa o dia em BRT: 23h e 01h UTC do mesmo dia BRT são uma marcação só', async () => {
    const membersChain = createChainMock({ data: [{ user_id: 'sdr-1' }] });
    const eventsChain = createChainMock({
      data: [
        { lead_id: 'x', created_at: '2026-01-02T23:30:00Z', metadata: null }, // 20:30 BRT dia 2
        { lead_id: 'x', created_at: '2026-01-03T01:30:00Z', metadata: null }, // 22:30 BRT dia 2
      ],
    });
    const leadsChain = createChainMock({ data: [{ id: 'x', razao_social: 'X', nome_fantasia: null, assigned_to: 'sdr-1', meeting_starts_at: null }] });
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return membersChain;
      if (table === 'interactions') return eventsChain;
      if (table === 'leads') return leadsChain;
      return createChainMock({ data: [] });
    });
    const result = await fetchScheduledLeadsForRanking(supabase as never, ORG, baseFilters);
    expect(result.leads).toHaveLength(1);
    expect(result.leads[0]?.meeting_scheduled_at).toBe('2026-01-03T01:30:00Z');
  });

  it('sem marcações não consulta leads', async () => {
    const membersChain = createChainMock({ data: [{ user_id: 'sdr-1' }] });
    const eventsChain = createChainMock({ data: [] });
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return membersChain;
      if (table === 'interactions') return eventsChain;
      return createChainMock({ data: [] });
    });
    const result = await fetchScheduledLeadsForRanking(supabase as never, ORG, baseFilters);
    expect(result.leads).toEqual([]);
    const fromMock = (supabase as { from: ReturnType<typeof vi.fn> }).from;
    expect(fromMock.mock.calls.some((c) => c[0] === 'leads')).toBe(false);
  });

  it('o card conta exatamente o universo desta função (total, por SDR e por dia)', async () => {
    const { supabase } = build();
    const card = await fetchMeetingsScheduledRanking(supabase as never, ORG, baseFilters);
    expect(card.total).toBe(3);
    expect(card.sdrBreakdown.map((e) => [e.userId, e.value])).toEqual(
      expect.arrayContaining([['sdr-1', 1], ['sdr-2', 2]]),
    );
    // dia 5 em BRT: 2 marcadas; dia 9: a remarcação do lead b → acumulado 3
    expect(card.dailyData?.[3]?.actual).toBe(0);
    expect(card.dailyData?.[4]?.actual).toBe(2);
    expect(card.dailyData?.[7]?.actual).toBe(2);
    expect(card.dailyData?.[8]?.actual).toBe(3);
  });
});

describe('meetingStartFromEvent', () => {
  it('converte o relógio de parede BRT do evento para UTC; aceita offset explícito; nulo se faltar', () => {
    expect(meetingStartFromEvent({ start_time: '2026-10-20T09:00:00' })).toBe('2026-10-20T12:00:00.000Z');
    expect(meetingStartFromEvent({ start_time: '2026-10-20T09:00:00-03:00' })).toBe('2026-10-20T12:00:00.000Z');
    expect(meetingStartFromEvent({ start_time: '2026-10-20T12:00:00Z' })).toBe('2026-10-20T12:00:00.000Z');
    expect(meetingStartFromEvent({ start_time: 'quando der' })).toBeNull();
    expect(meetingStartFromEvent({})).toBeNull();
    expect(meetingStartFromEvent(null)).toBeNull();
  });
});

describe('fetchRankingData', () => {
  it('should return all 3 cards', async () => {
    // Minimal mocks — all return empty data
    const emptyChain = createChainMock({ data: [] });
    const goalsChain = createChainMock({ data: null });

    const supabase = createMockSupabase((table) => {
      if (table === 'goals') return goalsChain;
      return emptyChain;
    });

    const result = await fetchRankingData(supabase as never, ORG, baseFilters);

    expect(result).toHaveProperty('leadsFinished');
    expect(result).toHaveProperty('callsDone');
    expect(result).toHaveProperty('attendanceRate');
    expect(result).toHaveProperty('sao');
    expect(result).toHaveProperty('saoRate');
    expect(result).toHaveProperty('noShows');
    expect(result).not.toHaveProperty('hitRate');
    expect(result.leadsFinished.total).toBe(0);
    expect(result.sao.total).toBe(0);
    expect(result.saoRate.total).toBe(0);
    // Realizadas buscadas UMA vez para os cards "Reuniões Realizadas" e "SAO"
    const fromMock = (supabase as { from: ReturnType<typeof vi.fn> }).from;
    const leadsCalls = fromMock.mock.calls.filter((c) => c[0] === 'leads').length;
    // Só held (compartilhado por Realizadas e SAO) = 1; sem o compartilhamento
    // seriam 2. (leadsFinished não consulta leads sem enrollments; marcadas e
    // noShows sem eventos não consultam leads — chunkedIn com lista vazia.)
    expect(leadsCalls).toBe(1);
  });
});

describe('fetchNoShowsRanking — todo no-show registrado conta, 1 por lead por dia', () => {
  const SDRS = { data: [{ user_id: 'u1' }, { user_id: 'u2' }] };

  function setup(
    events: Array<{ lead_id: string | null; created_at: string }>,
    leads: Array<{ id: string; assigned_to: string | null }>,
  ) {
    const sdrsChain = createChainMock(SDRS);
    const eventsChain = createChainMock({ data: events });
    const leadsChain = createChainMock({ data: leads });
    const supabase = createMockSupabase((table) => {
      if (table === 'organization_members') return sdrsChain;
      if (table === 'interactions') return eventsChain;
      if (table === 'leads') return leadsChain;
      return createChainMock();
    });
    return { supabase, eventsChain, leadsChain };
  }

  it('conta por SDR e no total, sem meta', async () => {
    const { supabase, eventsChain } = setup(
      [
        { lead_id: 'l1', created_at: '2026-10-02T14:00:00Z' },
        { lead_id: 'l2', created_at: '2026-10-05T14:00:00Z' },
        { lead_id: 'l3', created_at: '2026-10-07T14:00:00Z' },
      ],
      [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'u1' },
        { id: 'l3', assigned_to: 'u2' },
      ],
    );

    const result = await fetchNoShowsRanking(supabase as never, ORG, { ...baseFilters, month: '2026-10' });

    expect(result.total).toBe(3);
    expect(result.monthTarget).toBe(0);
    expect(result.percentOfTarget).toBe(0);
    expect(result.averagePerSdr).toBe(2); // round(3 / 2)
    expect(result.sdrBreakdown).toEqual([
      { userId: 'u1', userName: '', value: 2 },
      { userId: 'u2', userName: '', value: 1 },
    ]);
    // Só os dois eventos de no-show (SDR e closer), dentro da janela do mês.
    expect(eventsChain.in).toHaveBeenCalledWith('metadata->>system_event', [
      'meeting_no_show_manual',
      'meeting_unconfirmed',
    ]);
    expect(eventsChain.gte).toHaveBeenCalledWith('created_at', '2026-10-01T03:00:00Z');
    expect(eventsChain.lt).toHaveBeenCalledWith('created_at', '2026-10-31T23:59:59-03:00');
  });

  it('SDR e closer marcando o mesmo lead no mesmo dia contam uma vez; em dias diferentes, duas', async () => {
    const { supabase } = setup(
      [
        // mesma reunião: SDR às 13h BRT, closer às 18h BRT
        { lead_id: 'l1', created_at: '2026-10-02T16:00:00Z' },
        { lead_id: 'l1', created_at: '2026-10-02T21:00:00Z' },
        // remarcou e deu no-show de novo noutro dia
        { lead_id: 'l1', created_at: '2026-10-09T16:00:00Z' },
      ],
      [{ id: 'l1', assigned_to: 'u1' }],
    );

    const result = await fetchNoShowsRanking(supabase as never, ORG, { ...baseFilters, month: '2026-10' });

    expect(result.total).toBe(2);
    expect(result.sdrBreakdown).toEqual([{ userId: 'u1', userName: '', value: 2 }]);
  });

  it('dedup usa o dia em BRT: 23h e 01h UTC do mesmo dia BRT são um só', async () => {
    const { supabase } = setup(
      [
        { lead_id: 'l1', created_at: '2026-10-02T23:30:00Z' }, // 20:30 BRT dia 2
        { lead_id: 'l1', created_at: '2026-10-03T01:30:00Z' }, // 22:30 BRT dia 2
      ],
      [{ id: 'l1', assigned_to: 'u1' }],
    );

    const result = await fetchNoShowsRanking(supabase as never, ORG, { ...baseFilters, month: '2026-10' });

    expect(result.total).toBe(1);
  });

  it('ignora lead de quem não é SDR ativo, sem dono ou sem lead_id', async () => {
    const { supabase } = setup(
      [
        { lead_id: 'l1', created_at: '2026-10-02T14:00:00Z' },
        { lead_id: 'l2', created_at: '2026-10-03T14:00:00Z' },
        { lead_id: 'l3', created_at: '2026-10-04T14:00:00Z' },
        { lead_id: null, created_at: '2026-10-05T14:00:00Z' },
      ],
      [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'manager-1' },
        { id: 'l3', assigned_to: null },
      ],
    );

    const result = await fetchNoShowsRanking(supabase as never, ORG, { ...baseFilters, month: '2026-10' });

    expect(result.total).toBe(1);
    expect(result.sdrBreakdown).toEqual([{ userId: 'u1', userName: '', value: 1 }]);
  });

  it('respeita o filtro de vendedor (userIds)', async () => {
    const { supabase } = setup(
      [
        { lead_id: 'l1', created_at: '2026-10-02T14:00:00Z' },
        { lead_id: 'l2', created_at: '2026-10-03T14:00:00Z' },
      ],
      [
        { id: 'l1', assigned_to: 'u1' },
        { id: 'l2', assigned_to: 'u2' },
      ],
    );

    const result = await fetchNoShowsRanking(supabase as never, ORG, {
      ...baseFilters,
      month: '2026-10',
      userIds: ['u2'],
    });

    expect(result.total).toBe(1);
    expect(result.sdrBreakdown).toEqual([{ userId: 'u2', userName: '', value: 1 }]);
  });

  it('sem eventos: zero, lista vazia e não consulta leads', async () => {
    const { supabase, leadsChain } = setup([], []);

    const result = await fetchNoShowsRanking(supabase as never, ORG, { ...baseFilters, month: '2026-10' });

    expect(result.total).toBe(0);
    expect(result.averagePerSdr).toBe(0);
    expect(result.sdrBreakdown).toEqual([]);
    expect(leadsChain.select).not.toHaveBeenCalled();
  });
});

describe('fetchLeadsToOpenRanking — mesma fonte do filtro "Sem cadência" de /leads', () => {
  // Chain que responde { count } conforme o SDR passado em .eq('assigned_to', X).
  function createCountChain(countBySdr: Record<string, number>) {
    let sdr = '';
    const chain: Record<string, unknown> = {};
    chain.select = vi.fn(() => chain);
    chain.is = vi.fn(() => chain);
    chain.eq = vi.fn((col: string, val: string) => {
      if (col === 'assigned_to') sdr = val;
      return chain;
    });
    chain.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ count: countBySdr[sdr] ?? 0, error: null }).then(resolve);
    return chain;
  }

  function setup(countBySdr: Record<string, number>) {
    const sdrsChain = createChainMock({ data: [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }] });
    const tables: string[] = [];
    const countChains: Array<Record<string, unknown>> = [];
    const supabase = createMockSupabase((table) => {
      tables.push(table);
      if (table === 'organization_members') return sdrsChain;
      const c = createCountChain(countBySdr);
      countChains.push(c);
      return c;
    });
    return { supabase, tables, countChains };
  }

  it('conta por SDR na view leads_no_active_enrollment (status new, não deletado)', async () => {
    const { supabase, tables, countChains } = setup({ u1: 350, u2: 12, u3: 0 });

    const result = await fetchLeadsToOpenRanking(supabase as never, ORG, baseFilters);

    expect(tables.filter((t) => t !== 'organization_members')).toEqual([
      'leads_no_active_enrollment',
      'leads_no_active_enrollment',
      'leads_no_active_enrollment',
    ]);
    const first = countChains[0]!;
    expect(first.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
    expect(first.eq).toHaveBeenCalledWith('org_id', ORG);
    expect(first.eq).toHaveBeenCalledWith('status', 'new');
    expect(first.is).toHaveBeenCalledWith('deleted_at', null);

    expect(result.total).toBe(362);
    // SDR com fila zerada não aparece na lista.
    expect(result.sdrBreakdown.map((e) => [e.userId, e.value])).toEqual([
      ['u1', 350],
      ['u2', 12],
    ]);
    expect(result.averagePerSdr).toBe(181);
    expect(result.monthTarget).toBe(0);
  });

  it('respeita o filtro de SDR do dashboard', async () => {
    const { supabase, countChains } = setup({ u1: 350, u2: 12, u3: 5 });

    const result = await fetchLeadsToOpenRanking(supabase as never, ORG, { ...baseFilters, userIds: ['u2'] });

    expect(countChains).toHaveLength(1);
    expect(result.total).toBe(12);
    expect(result.sdrBreakdown).toEqual([{ userId: 'u2', userName: '', value: 12 }]);
  });
});
