import { describe, expect, it } from 'vitest';

import {
  applyPortfolio,
  parsePortfolioFilters,
  funnelCounts,
  portfolioRange,
  stageEnteredAt,
  stagePassedAt,
  type PortfolioItem,
  type StageDates,
} from './portfolio-period';

// 16/set/2026 23:30 BRT = 17/set 02:30 UTC. Em UTC já é o dia seguinte.
const lateNightBrt = new Date('2026-09-17T02:30:00.000Z');

const dates = (over: Partial<StageDates> = {}): StageDates => ({
  created_at: '2026-08-01T15:00:00.000Z',
  updated_at: '2026-09-16T18:00:00.000Z',
  lost_at: null,
  contacted_at: null,
  qualified_at: null,
  meeting_scheduled_at: null,
  meeting_no_show_at: null,
  meeting_held_at: null,
  won_at: null,
  ...over,
});

function item(
  over: Partial<Omit<PortfolioItem, 'dates'>> & Pick<PortfolioItem, 'id' | 'stage'> & { dates?: Partial<StageDates> },
): PortfolioItem {
  const { dates: dateOver, ...rest } = over;
  return {
    updatedAt: '2026-09-16T18:00:00.000Z',
    haystack: 'acme industria',
    phoneDigits: '11988887777',
    cnpj: '12345678000199',
    ...rest,
    dates: dates(dateOver),
  };
}

describe('período da carteira em America/Sao_Paulo', () => {
  it('lê período e etapa da URL e ignora valor inválido', () => {
    expect(parsePortfolioFilters({ period: '30d', stage: 'entrada', from: '2026-09-01', to: 'nope' })).toEqual({
      period: '30d',
      stage: 'entrada',
      from: '2026-09-01',
      to: null,
    });
    expect(parsePortfolioFilters({ period: 'ano', stage: 'xyz' })).toEqual({
      period: null,
      stage: null,
      from: null,
      to: null,
    });
  });

  it('Tudo não corta data', () => {
    expect(portfolioRange({ period: null, from: null, to: null, stage: null }, lateNightBrt)).toBeNull();
  });

  it('Hoje é o dia BRT, mesmo depois das 21h quando o UTC já virou', () => {
    expect(portfolioRange({ period: 'today', from: null, to: null, stage: null }, lateNightBrt)).toEqual({
      gte: '2026-09-16T03:00:00.000Z',
      lte: '2026-09-17T02:59:59.999Z',
    });
  });

  it('7 dias e 30 dias incluem hoje e os dias anteriores no calendário BRT', () => {
    expect(portfolioRange({ period: '7d', from: null, to: null, stage: null }, lateNightBrt)).toEqual({
      gte: '2026-09-10T03:00:00.000Z',
      lte: '2026-09-17T02:59:59.999Z',
    });
    expect(portfolioRange({ period: '30d', from: null, to: null, stage: null }, lateNightBrt)).toEqual({
      gte: '2026-08-18T03:00:00.000Z',
      lte: '2026-09-17T02:59:59.999Z',
    });
  });

  it('Este mês vai do dia 1 até o fim de hoje', () => {
    expect(portfolioRange({ period: 'month', from: null, to: null, stage: null }, lateNightBrt)).toEqual({
      gte: '2026-09-01T03:00:00.000Z',
      lte: '2026-09-17T02:59:59.999Z',
    });
  });

  it('Personalizado inclui os dois dias e aceita o intervalo invertido', () => {
    expect(portfolioRange({
      period: 'custom',
      from: '2026-09-05',
      to: '2026-09-01',
      stage: null,
    }, lateNightBrt)).toEqual({
      gte: '2026-09-01T03:00:00.000Z',
      lte: '2026-09-06T02:59:59.999Z',
    });
  });
});

describe('data de entrada na etapa', () => {
  it('usa a coluna da etapa e cai em updated_at quando ela falta', () => {
    const base = dates({
      lost_at: '2026-09-02T12:00:00.000Z',
      contacted_at: '2026-09-03T12:00:00.000Z',
      qualified_at: '2026-09-04T12:00:00.000Z',
      meeting_scheduled_at: '2026-09-05T12:00:00.000Z',
      meeting_no_show_at: '2026-09-06T12:00:00.000Z',
      meeting_held_at: '2026-09-07T12:00:00.000Z',
    });
    expect(stageEnteredAt('entrada', base)).toBe(base.created_at);
    expect(stageEnteredAt('desqualificado', base)).toBe(base.lost_at);
    expect(stageEnteredAt('tentativa', base)).toBe(base.contacted_at);
    expect(stageEnteredAt('conexao', base)).toBe(base.qualified_at);
    expect(stageEnteredAt('sql', base)).toBe(base.meeting_scheduled_at);
    expect(stageEnteredAt('no_show', base)).toBe(base.meeting_no_show_at);
    expect(stageEnteredAt('sal', base)).toBe(base.meeting_held_at);
    expect(stageEnteredAt('sal', dates({ won_at: '2026-09-08T12:00:00.000Z' }))).toBe('2026-09-08T12:00:00.000Z');
    expect(stageEnteredAt('conexao', dates())).toBe(dates().updated_at);
    expect(stageEnteredAt('desqualificado', dates())).toBe(dates().updated_at);
    expect(stageEnteredAt('entrada', dates())).toBe(dates().created_at);
  });
});

describe('cartão conta o funil, lista mostra os pendentes', () => {
  const today = portfolioRange({ period: 'today', from: null, to: null, stage: null }, lateNightBrt);
  const month = portfolioRange({ period: 'month', from: null, to: null, stage: null }, lateNightBrt);

  const leads: PortfolioItem[] = [
    item({ id: 'entrada-hoje', stage: 'entrada', dates: dates({ created_at: '2026-09-16T15:00:00.000Z' }) }),
    item({ id: 'entrada-antiga', stage: 'entrada', dates: dates({ created_at: '2026-08-01T15:00:00.000Z', updated_at: '2026-09-16T18:00:00.000Z' }) }),
    item({ id: 'sql-hoje', stage: 'sql', dates: dates({ meeting_scheduled_at: '2026-09-16T18:00:00.000Z' }), haystack: 'roberta viviane' }),
    item({ id: 'sql-ontem', stage: 'sql', dates: dates({ meeting_scheduled_at: '2026-09-15T18:00:00.000Z' }) }),
    item({ id: 'conexao-fallback', stage: 'conexao', dates: dates({ qualified_at: null, updated_at: '2026-09-16T20:00:00.000Z' }) }),
    item({ id: 'conexao-qualified-antigo', stage: 'conexao', dates: dates({ qualified_at: '2026-09-01T15:00:00.000Z', updated_at: '2026-09-16T20:00:00.000Z' }) }),
    item({ id: 'sal-won', stage: 'sal', dates: dates({ meeting_held_at: null, won_at: '2026-09-16T12:00:00.000Z' }) }),
    // Agendou e realizou no mês: conta em Reunião agendada E em Reunião realizada.
    item({
      id: 'sal-agendada-no-mes',
      stage: 'sal',
      dates: dates({
        contacted_at: '2026-09-03T12:00:00.000Z',
        qualified_at: '2026-09-04T12:00:00.000Z',
        meeting_scheduled_at: '2026-09-05T12:00:00.000Z',
        meeting_held_at: '2026-09-10T12:00:00.000Z',
      }),
    }),
  ];

  it('quem realizou a reunião também conta em Reunião agendada, Conexão e Tentativa', () => {
    const counts = funnelCounts(leads, month);
    expect(counts.sal).toBe(2);
    expect(counts.sql).toBe(4); // sql-hoje, sql-ontem, sal-agendada-no-mes, sal-won (sem carimbo → data do ganho)
    expect(counts.sql).toBeGreaterThanOrEqual(counts.sal);
    expect(counts.conexao).toBe(6);
    expect(counts.tentativa).toBe(6); // todos que já passaram de Tentativa
  });

  it('o cartão conta o funil e a lista da etapa mostra só quem está nela agora', () => {
    const { counts, matches } = applyPortfolio(leads, { range: month, stage: 'sql', search: '' });
    expect(counts.sql).toBe(4);
    expect(matches.map((lead) => lead.id).sort()).toEqual(['sql-hoje', 'sql-ontem']);
    expect(matches.every((lead) => lead.stage === 'sql')).toBe(true);
  });

  it('a lista sem etapa segue o corte pela etapa atual', () => {
    const { counts, matches } = applyPortfolio(leads, { range: today, stage: null, search: '' });
    expect(counts.entrada).toBe(1);
    expect(counts.sql).toBe(2); // sql-hoje + sal-won (passou pela agendada no dia do ganho)
    expect(counts.sal).toBe(1);
    expect(matches).toHaveLength(4);
  });

  it('a busca reduz a lista e não mexe na contagem do cartão', () => {
    const open = applyPortfolio(leads, { range: today, stage: 'sql', search: '' });
    const searched = applyPortfolio(leads, { range: today, stage: 'sql', search: 'roberta' });
    expect(searched.counts.sql).toBe(open.counts.sql);
    expect(searched.matches.map((lead) => lead.id)).toEqual(['sql-hoje']);
  });
});

describe('quando o lead passou pela etapa', () => {
  it('etapa de cima não pertence a quem ainda está embaixo', () => {
    const d = dates({ contacted_at: '2026-09-03T12:00:00.000Z' });
    expect(stagePassedAt('sql', 'tentativa', d)).toBeNull();
    expect(stagePassedAt('conexao', 'tentativa', d)).toBeNull();
    expect(stagePassedAt('sal', 'sql', d)).toBeNull();
    expect(stagePassedAt('tentativa', 'tentativa', d)).toBe(d.contacted_at);
  });

  it('No Show e Desqualificado só contam com carimbo próprio', () => {
    const noShowAntes = dates({ meeting_no_show_at: '2026-09-06T12:00:00.000Z', meeting_held_at: '2026-09-09T12:00:00.000Z' });
    expect(stagePassedAt('no_show', 'sal', noShowAntes)).toBe(noShowAntes.meeting_no_show_at);
    expect(stagePassedAt('no_show', 'sal', dates({ meeting_held_at: '2026-09-09T12:00:00.000Z' }))).toBeNull();
    const perdidoComReuniao = dates({ lost_at: '2026-09-12T12:00:00.000Z', meeting_scheduled_at: '2026-09-05T12:00:00.000Z' });
    expect(stagePassedAt('desqualificado', 'sql', perdidoComReuniao)).toBe(perdidoComReuniao.lost_at);
    expect(stagePassedAt('desqualificado', 'sql', dates())).toBeNull();
  });

  it('Desqualificado não ganha etapas do funil sem carimbo', () => {
    const d = dates({ lost_at: '2026-09-12T12:00:00.000Z' });
    expect(stagePassedAt('tentativa', 'desqualificado', d)).toBeNull();
    expect(stagePassedAt('conexao', 'desqualificado', d)).toBeNull();
    expect(stagePassedAt('entrada', 'desqualificado', d)).toBe(d.created_at);
  });
});
