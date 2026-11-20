import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CockpitViewer } from '../types';

import { makeAutoDialClient, type AutoDialDb, type Row } from './auto-dial.testkit';
import { pickAutoDialLead, rankAutoDialQueue } from './cockpit-auto-dial.service';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('./cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(), isCockpitAutoDialLive: vi.fn() }));

/** Sexta 13/11/2026 12:00 BRT. */
const NOW = new Date('2026-11-13T15:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const daysAgo = (d: number) => ago(d * 24 * 60);
const ORG = 'org-1';
const ME = 'user-1';
const viewer: CockpitViewer = { viewerId: ME, orgId: ORG, isManager: false, targetUserId: ME, targetName: 'U', sdrOptions: [] };

const rpcRow = (id: string, over: Row = {}): Row => ({
  lead_id: id, updated_at: '2026-11-06T00:00:00Z', maybe_hot: false, next_step_due: null, attempts_recent: 0, attempts_window: 0,
  calls_today: 0, last_call_at: null, over_attempts: false, cold_rank: null, ...over,
});
const recRow = (id: string, rank: number, over: Row = {}): Row => ({
  lead_id: id, lost_at: daysAgo(10), loss_reason_name: 'Sem interesse', updated_at: '2026-11-06T00:00:00Z', calls_today: 0, attempts_window: 0,
  last_call_at: null, conversation_today: false, callback_pending: false, recovery_rank: rank, ...over,
});
const lead = (id: string, over: Row = {}): Row => ({ id, org_id: ORG, assigned_to: ME, closer_id: null, deleted_at: null, status: 'contacted', telefone: '11999990000', ...over });
const callback = (leadId: string, minAgo: number): Row => ({ id: `sa-${leadId}`, org_id: ORG, lead_id: leadId, channel: 'phone', kind: 'return', status: 'pending', scheduled_at: ago(minAgo) });
const reply = (leadId: string): Row => ({ id: `i-${leadId}`, org_id: ORG, lead_id: leadId, channel: 'email', type: 'replied', created_at: ago(60) });
const talked = (leadId: string): Row => ({
  id: `c-${leadId}`, org_id: ORG, user_id: ME, lead_id: leadId, created_at: ago(300), started_at: ago(300), answered_at: ago(299),
  duration_seconds: 90, status: 'completed', sdr_disposition: 'relevant_conversation', metadata: {},
});

let db: AutoDialDb;
function setup(rpcData: Row[], tables: Record<string, Row[]> = {}, recovery: Row[] = []) {
  db = {
    tables: {
      calls: [], contact_holds: [], interactions: [], leads: [], custom_fields: [], decision_events: [], scheduled_activities: [], loss_reasons: [],
      ...tables,
    },
    failReads: new Set(),
    reads: [],
    writes: [],
    rpc: vi.fn(async (name: unknown) => ({ data: name === 'cockpit_recovery_candidates' ? recovery : rpcData, error: null })),
  };
  return makeAutoDialClient(db) as never;
}

const ids = async (client: never, over: Record<string, unknown> = {}) => {
  const r = await rankAutoDialQueue({ viewer, now: NOW, client, limit: 50, ...over });
  if (r.kind !== 'ok') throw new Error('rank com erro');
  return r;
};

beforeEach(() => vi.clearAllMocks());

describe('rankAutoDialQueue: ordem e equivalência com o pick', () => {
  const rows = () => [
    rpcRow('B2', { cold_rank: 2 }),
    rpcRow('B1', { cold_rank: 1 }),
    rpcRow('H', { maybe_hot: true, cold_rank: 9 }),
    rpcRow('C', { cold_rank: 7 }),
  ];
  const tables = () => ({
    leads: [lead('B1'), lead('B2'), lead('H'), lead('C')],
    interactions: [reply('H')],
    scheduled_activities: [callback('C', 90)],
  });

  it('retorno vencido, depois quente confirmado, depois a base por cold_rank', async () => {
    const r = await ids(setup(rows(), tables()));
    expect(r.ordered.map((e) => [e.leadId, e.tier])).toEqual([['C', 'callback'], ['H', 'hot'], ['B1', 'cold'], ['B2', 'cold']]);
    expect(r.ordered[1]?.reason).toBeTruthy(); // motivo do quente (primeira razão da prioridade)
  });

  it('ordered[0] === o lead que o pick escolhe, em cada cenário (retorno, quente, frio)', async () => {
    const scenarios: Array<[string, Row[], ReturnType<typeof tables>]> = [
      ['C', rows(), tables()],
      ['H', rows(), { ...tables(), scheduled_activities: [] }],
      ['B1', rows(), { ...tables(), scheduled_activities: [], interactions: [] }],
    ];
    for (const [expected, r, t] of scenarios) {
      const rank = await ids(setup(r, t));
      const pick = await pickAutoDialLead({ viewer, now: NOW, client: setup(r, t) });
      expect(rank.ordered[0]?.leadId, expected).toBe(expected);
      expect(pick, expected).toMatchObject({ kind: 'picked', leadId: expected });
    }
  });

  it('recuperação: ordem do SQL (recovery_rank) e o pick é o primeiro', async () => {
    const rec = [recRow('R2', 2), recRow('R1', 1), recRow('R3', 3)];
    const t = { leads: [lead('R1', { status: 'unqualified', lost_at: daysAgo(10) }), lead('R2', { status: 'unqualified', lost_at: daysAgo(10) }), lead('R3', { status: 'unqualified', lost_at: daysAgo(10) })] };
    const rank = await ids(setup([], t, rec), { queue: 'recovery' });
    expect(rank.ordered.map((e) => e.leadId)).toEqual(['R1', 'R2', 'R3']);
    const pick = await pickAutoDialLead({ viewer, now: NOW, queue: 'recovery', client: setup([], t, rec) });
    expect(pick).toMatchObject({ kind: 'picked', leadId: 'R1' });
  });

  it('retorno vencido na recuperação também vai ao topo', async () => {
    const rec = [recRow('R1', 1), recRow('R2', 2)];
    const t = { leads: [lead('R1'), lead('R2')], scheduled_activities: [callback('R2', 30)] };
    const rank = await ids(setup([], t, rec), { queue: 'recovery' });
    expect(rank.ordered[0]).toMatchObject({ leadId: 'R2', tier: 'callback' });
    expect(await pickAutoDialLead({ viewer, now: NOW, queue: 'recovery', client: setup([], t, rec) })).toMatchObject({ leadId: 'R2', callback: true });
  });

  it('limit corta a lista (e o padrão é 1)', async () => {
    const client = setup(rows(), tables());
    expect((await ids(client, { limit: 2 })).ordered).toHaveLength(2);
    const one = await rankAutoDialQueue({ viewer, now: NOW, client: setup(rows(), tables()) });
    expect(one.kind === 'ok' && one.ordered).toHaveLength(1);
  });
});

describe('rankAutoDialQueue: quem fica de fora', () => {
  it('conta tentativas, intervalo, conversa de hoje e bloqueio; devolve o próximo horário de liberação', async () => {
    const r = await ids(
      setup(
        [
          rpcRow('OK', { cold_rank: 1 }),
          rpcRow('ATT', { calls_today: 3, last_call_at: ago(200) }),
          rpcRow('GAP', { calls_today: 1, last_call_at: ago(30) }),
          rpcRow('TALK', { cold_rank: 2 }),
          rpcRow('HOLD', { cold_rank: 3 }),
        ],
        {
          leads: [lead('OK'), lead('ATT'), lead('GAP'), lead('TALK'), lead('HOLD')],
          calls: [talked('TALK')],
          contact_holds: [{ org_id: ORG, lead_id: 'HOLD', tipo: 'total' }],
        },
      ),
    );
    expect(r.ordered.map((e) => e.leadId)).toEqual(['OK']);
    expect(r.outside).toMatchObject({ attempts: 1, gap: 1, talkedToday: 1, hold: 1 });
    expect(r.outside.nextReleaseAt).toBe(Date.parse(ago(30)) + 60 * 60_000);
  });

  it('ganho e "não retomar" NUNCA aparecem na lista nem entram em contagem nenhuma (nem em tentativas)', async () => {
    const r = await ids(
      setup(
        [
          rpcRow('OK', { cold_rank: 1 }),
          rpcRow('WON', { cold_rank: 2 }),
          rpcRow('WON3', { calls_today: 3 }), // ganho que já tem 3 ligações: não pode contar como "tentativas"
          rpcRow('BL', { cold_rank: 3 }),
          rpcRow('WONGAP', { calls_today: 1, last_call_at: ago(10) }), // ganho em intervalo: não conta em "gap"
        ],
        {
          leads: [lead('OK'), lead('WON', { status: 'won' }), lead('WON3', { status: 'won' }), lead('BL', { loss_reason_id: 'r-bl' }), lead('WONGAP', { status: 'won' })],
          loss_reasons: [{ id: 'r-bl', org_id: ORG, name: 'Blocklist' }],
        },
      ),
    );
    expect(r.ordered.map((e) => e.leadId)).toEqual(['OK']);
    expect(r.outside).toEqual({ attempts: 0, gap: 0, nextReleaseAt: null, talkedToday: 0, hold: 0 });
  });

  it('só quem espera o intervalo: lista vazia e waitingUntil (o pick devolve waiting)', async () => {
    const t = { leads: [lead('GAP')] };
    const rowsGap = [rpcRow('GAP', { calls_today: 1, last_call_at: ago(30) })];
    const r = await ids(setup(rowsGap, t));
    expect(r.ordered).toEqual([]);
    expect(r.waitingUntil).toBe(Date.parse(ago(30)) + 60 * 60_000);
    expect(await pickAutoDialLead({ viewer, now: NOW, client: setup(rowsGap, t) })).toEqual({ kind: 'waiting', until: Date.parse(ago(30)) + 60 * 60_000 });
  });

  it('erro de leitura (leads, bloqueios): kind error (nunca lista parcial)', async () => {
    const a = setup([rpcRow('A', { cold_rank: 1 })], { leads: [lead('A')] });
    db.failReads.add('leads');
    expect(await rankAutoDialQueue({ viewer, now: NOW, client: a, limit: 5 })).toEqual({ kind: 'error' });
    const b = setup([rpcRow('A', { cold_rank: 1 })], { leads: [lead('A')] });
    db.failReads.add('contact_holds');
    expect(await rankAutoDialQueue({ viewer, now: NOW, client: b, limit: 5 })).toEqual({ kind: 'error' });
  });
});

/**
 * Caracterização: a ordem esperada está ESCRITA À MÃO (regra do comportamento antigo do pick: retorno vencido mais antigo
 * primeiro > quente confirmado > base por cold_rank, empate por leadId), sem depender do próprio rank.
 */
describe('rankAutoDialQueue: caracterização (golden escrito à mão)', () => {
  it('golden: retorno vencido + quente + base juntos, com limit > 1', async () => {
    const client = setup(
      [
        rpcRow('B2', { cold_rank: 3 }),
        rpcRow('C1', { cold_rank: 8 }),
        rpcRow('H1', { maybe_hot: true, cold_rank: 9 }),
        rpcRow('B1', { cold_rank: 2 }),
        rpcRow('C2', { cold_rank: 7 }),
      ],
      {
        leads: [lead('B1'), lead('B2'), lead('C1'), lead('C2'), lead('H1')],
        interactions: [reply('H1')],
        scheduled_activities: [callback('C1', 30), callback('C2', 90)],
      },
    );
    const r = await ids(client, { limit: 10 });
    expect(r.ordered.map((e) => `${e.leadId}:${e.tier}`)).toEqual(['C2:callback', 'C1:callback', 'H1:hot', 'B1:cold', 'B2:cold']);
  });

  it('dois retornos vencidos: o mais antigo primeiro (independe do cold_rank)', async () => {
    const client = setup([rpcRow('NEW', { cold_rank: 1 }), rpcRow('OLD', { cold_rank: 2 })], {
      leads: [lead('NEW'), lead('OLD')],
      scheduled_activities: [callback('NEW', 10), callback('OLD', 200)],
    });
    expect((await ids(client)).ordered.map((e) => e.leadId)).toEqual(['OLD', 'NEW']);
    const pick = await pickAutoDialLead({
      viewer,
      now: NOW,
      client: setup([rpcRow('NEW', { cold_rank: 1 }), rpcRow('OLD', { cold_rank: 2 })], {
        leads: [lead('NEW'), lead('OLD')],
        scheduled_activities: [callback('NEW', 10), callback('OLD', 200)],
      }),
    });
    expect(pick).toMatchObject({ leadId: 'OLD', callback: true });
  });

  it('empate de cold_rank: desempate por leadId crescente', async () => {
    const client = setup([rpcRow('Z', { cold_rank: 1 }), rpcRow('A', { cold_rank: 1 }), rpcRow('M', { cold_rank: 1 })], {
      leads: [lead('A'), lead('M'), lead('Z')],
    });
    expect((await ids(client)).ordered.map((e) => e.leadId)).toEqual(['A', 'M', 'Z']);
  });

  it('maybe_hot SEM interesse (interest 0) vai para a base na posição do cold_rank, carregando o result', async () => {
    const t = { leads: [lead('H0'), lead('B')] }; // sem interações: nenhum sinal
    const r = await ids(setup([rpcRow('B', { cold_rank: 2 }), rpcRow('H0', { maybe_hot: true, cold_rank: 1 })], t));
    expect(r.ordered.map((e) => `${e.leadId}:${e.tier}`)).toEqual(['H0:cold', 'B:cold']);
    expect(r.ordered[0]?.result).toMatchObject({ interest: 0 });
    const pick = await pickAutoDialLead({ viewer, now: NOW, client: setup([rpcRow('B', { cold_rank: 2 }), rpcRow('H0', { maybe_hot: true, cold_rank: 1 })], t) });
    expect(pick).toMatchObject({ kind: 'picked', leadId: 'H0', tier: 'cold', result: { interest: 0 } });
  });

  it('quente na RECUPERAÇÃO: a fila de perdidos não tem "quente"; mesmo com resposta recente fica na ordem do SQL', async () => {
    const t = {
      leads: [lead('R1', { status: 'unqualified', lost_at: daysAgo(10) }), lead('R2', { status: 'unqualified', lost_at: daysAgo(10) })],
      interactions: [reply('R2')],
    };
    const r = await ids(setup([], t, [recRow('R1', 1), recRow('R2', 2)]), { queue: 'recovery' });
    expect(r.ordered.map((e) => `${e.leadId}:${e.tier}`)).toEqual(['R1:cold', 'R2:cold']);
  });
});
