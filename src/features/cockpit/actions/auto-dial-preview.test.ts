import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { makeAutoDialClient, type AutoDialDb, type Row } from '../services/auto-dial.testkit';
import { isCockpitAutoDialEnabled } from '../services/cockpit-auto-dial-flag';

import { previewAutoDialQueueAction } from './auto-dial-preview';
import { pickAutoDialLead } from '../services/cockpit-auto-dial.service';

vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('../services/cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(), isCockpitAutoDialLive: vi.fn() }));

const ORG = 'org-1';
const ME = '11111111-1111-4111-8111-111111111111';
/** Sexta 13/11/2026 12:00 BRT. */
const NOW = new Date('2026-11-13T15:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();

const rpcRow = (id: string, over: Row = {}): Row => ({
  lead_id: id, updated_at: '2026-11-06T00:00:00Z', maybe_hot: false, next_step_due: null, attempts_recent: 0, attempts_window: 0,
  calls_today: 0, last_call_at: null, over_attempts: false, cold_rank: null, ...over,
});
const recRow = (id: string, rank: number): Row => ({
  lead_id: id, lost_at: ago(10 * 24 * 60), loss_reason_name: 'Sem interesse', updated_at: '2026-11-06T00:00:00Z', calls_today: 0, attempts_window: 0,
  last_call_at: null, conversation_today: false, callback_pending: false, recovery_rank: rank,
});
const lead = (id: string, over: Row = {}): Row => ({
  id, org_id: ORG, assigned_to: ME, closer_id: null, deleted_at: null, status: 'contacted', telefone: '11999990000',
  nome_fantasia: `Empresa ${id}`, razao_social: null, cnpj: null, first_name: 'Ana', last_name: id, ...over,
});

let db: AutoDialDb;
function setup(rpcData: Row[], tables: Record<string, Row[]> = {}, recovery: Row[] = [], role = 'sdr') {
  db = {
    tables: { calls: [], contact_holds: [], interactions: [], leads: [], custom_fields: [], decision_events: [], scheduled_activities: [], loss_reasons: [], ...tables },
    failReads: new Set(),
    reads: [],
    writes: [],
    // O banco real aplica `p_exclude_lead_ids`; o fake também, para a prévia e o pick verem o mesmo.
    rpc: vi.fn(async (name: unknown, args?: unknown) => {
      const excluded = ((args as { p_exclude_lead_ids?: string[] } | undefined)?.p_exclude_lead_ids ?? []) as string[];
      const rows = name === 'cockpit_recovery_candidates' ? recovery : rpcData;
      return { data: rows.filter((r) => !excluded.includes(String(r.lead_id))), error: null };
    }),
  };
  const client = makeAutoDialClient(db) as never;
  vi.mocked(getAuthOrgIdResult).mockResolvedValue({ success: true, data: { orgId: ORG, userId: ME, role, supabase: client } } as never);
  vi.mocked(createServiceRoleClient).mockReturnValue(client);
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(true);
});

describe('previewAutoDialQueueAction', () => {
  it('lista na ordem do motor com tag e motivo: retorno vencido, quente, base; ordered[0] = o pick', async () => {
    const client = setup(
      [rpcRow('B1', { cold_rank: 1 }), rpcRow('H', { maybe_hot: true, cold_rank: 5 }), rpcRow('C', { cold_rank: 9, calls_today: 1, last_call_at: ago(120) })],
      {
        leads: [lead('B1'), lead('H'), lead('C')],
        interactions: [{ id: 'i1', org_id: ORG, lead_id: 'H', channel: 'email', type: 'replied', created_at: ago(60) }],
        scheduled_activities: [{ id: 'sa', org_id: ORG, lead_id: 'C', channel: 'phone', kind: 'return', status: 'pending', scheduled_at: ago(30) }],
      },
    );
    const r = await previewAutoDialQueueAction({});
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.ordered.map((i) => [i.leadId, i.tag, i.motivo === '' ? 'vazio' : 'ok'])).toEqual([
      ['C', 'callback', 'ok'],
      ['H', 'hot', 'ok'],
      ['B1', 'base', 'ok'],
    ]);
    expect(r.data.ordered[0]).toMatchObject({ motivo: 'Retorno vencido', empresa: 'Empresa C', contato: 'Ana C', tentativasHoje: 1 });
    expect(r.data.ordered[2]).toMatchObject({ motivo: 'Ordem da base', tentativasHoje: 0 });
    const pick = await pickAutoDialLead({ viewer: { viewerId: ME, orgId: ORG, isManager: false, targetUserId: ME, targetName: '', sdrOptions: [] }, now: NOW, client });
    expect(pick).toMatchObject({ kind: 'picked', leadId: r.data.ordered[0]?.leadId });
  });

  it('fila de recuperação: tag recovery, ordem do SQL e ordered[0] = o pick da recuperação', async () => {
    const client = setup([], { leads: [lead('R1', { status: 'unqualified', lost_at: ago(10 * 24 * 60) }), lead('R2', { status: 'unqualified', lost_at: ago(10 * 24 * 60) })] }, [recRow('R2', 2), recRow('R1', 1)]);
    const r = await previewAutoDialQueueAction({ queue: 'recovery' });
    expect(r.success && r.data.ordered.map((i) => [i.leadId, i.tag, i.motivo])).toEqual([
      ['R1', 'recovery', 'Recuperação'],
      ['R2', 'recovery', 'Recuperação'],
    ]);
    const pick = await pickAutoDialLead({ viewer: { viewerId: ME, orgId: ORG, isManager: false, targetUserId: ME, targetName: '', sdrOptions: [] }, now: NOW, queue: 'recovery', client });
    expect(pick).toMatchObject({ leadId: 'R1' });
  });

  it('limite: no máximo 20 (25 elegíveis => 20); 21 ou 0 são recusados; padrão 20', async () => {
    const rows = Array.from({ length: 25 }, (_, i) => rpcRow(`L${String(i).padStart(2, '0')}`, { cold_rank: i + 1 }));
    setup(rows, { leads: rows.map((r) => lead(String(r.lead_id))) });
    const all = await previewAutoDialQueueAction({});
    expect(all.success && all.data.ordered).toHaveLength(20);
    const five = await previewAutoDialQueueAction({ limit: 5 });
    expect(five.success && five.data.ordered).toHaveLength(5);
    expect(await previewAutoDialQueueAction({ limit: 21 })).toEqual({ success: false, error: 'Dados inválidos' });
    expect(await previewAutoDialQueueAction({ limit: 0 })).toEqual({ success: false, error: 'Dados inválidos' });
    expect(await previewAutoDialQueueAction({ queue: 'x' })).toEqual({ success: false, error: 'Dados inválidos' });
  });

  it('outside: só contagens e o próximo horário de liberação em ISO; ganho e NO_RESUME nunca entram', async () => {
    setup(
      [
        rpcRow('OK', { cold_rank: 1 }),
        rpcRow('ATT', { calls_today: 3, last_call_at: ago(200) }),
        rpcRow('GAP', { calls_today: 1, last_call_at: ago(30) }),
        rpcRow('WON', { cold_rank: 2 }),
        rpcRow('WON3', { calls_today: 3 }),
        rpcRow('SP', { cold_rank: 3 }),
      ],
      {
        leads: [lead('OK'), lead('ATT'), lead('GAP'), lead('WON', { status: 'won' }), lead('WON3', { status: 'won' }), lead('SP', { loss_reason_id: 'r-sp' })],
        loss_reasons: [{ id: 'r-sp', org_id: ORG, name: 'SPAM' }],
      },
    );
    const r = await previewAutoDialQueueAction({});
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.ordered.map((i) => i.leadId)).toEqual(['OK']);
    expect(r.data.outside).toEqual({ attempts: 1, gap: 1, talkedToday: 0, hold: 0, nextReleaseAt: new Date(Date.parse(ago(30)) + 3_600_000).toISOString() });
    expect(JSON.stringify(r.data)).not.toMatch(/WON|SP"/);
  });

  it('alvo SEMPRE o usuário autenticado (gestor também) e nada é gravado', async () => {
    setup([rpcRow('A', { cold_rank: 1 })], { leads: [lead('A')] }, [], 'manager');
    await previewAutoDialQueueAction({});
    expect(db.rpc).toHaveBeenCalledWith('cockpit_next_call_candidates', expect.objectContaining({ p_org_id: ORG, p_target_user_id: ME }));
    expect(db.writes).toEqual([]);
  });

  it('erro de leitura dos nomes = erro (nunca lista parcial); erro na fila = erro; motor desligado = erro', async () => {
    setup([rpcRow('A', { cold_rank: 1 })], { leads: [lead('A')] });
    // 1ª leitura de leads é a do filtro (ganho/não retomar); falhando, o rank já devolve erro.
    db.failReads.add('leads');
    expect(await previewAutoDialQueueAction({})).toEqual({ success: false, error: 'Falha ao montar a fila' });

    // Nome de um lead sumiu entre a fila e a leitura dos nomes: não devolve lista parcial.
    setup([rpcRow('A', { cold_rank: 1 }), rpcRow('B', { cold_rank: 2 })], { leads: [lead('A'), lead('B')] });
    const original = db.tables.leads;
    let namesRead = false;
    Object.defineProperty(db.tables, 'leads', {
      configurable: true,
      get: () => {
        return namesRead ? original?.filter((l) => l.id === 'A') : original;
      },
    });
    db.rpc = vi.fn(async () => {
      namesRead = true; // depois da RPC os selects de leads em diante já veem só o lead A
      return { data: [rpcRow('A', { cold_rank: 1 }), rpcRow('B', { cold_rank: 2 })], error: null };
    });
    const miss = await previewAutoDialQueueAction({});
    expect(miss).toEqual({ success: false, error: 'Falha ao ler os nomes da fila' });

    vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(false);
    setup([rpcRow('A', { cold_rank: 1 })], { leads: [lead('A')] });
    expect(await previewAutoDialQueueAction({})).toEqual({ success: false, error: 'Discagem automática desligada' });
  });

  describe('mesma sessão do discador: excludeLeadIds e simulatedAttempts', () => {
    const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const base = () => [rpcRow(A, { cold_rank: 1 }), rpcRow(B, { cold_rank: 2 }), rpcRow(C, { cold_rank: 3 })];
    const tables = () => ({ leads: [lead(A), lead(B), lead(C)] });
    const viewer = { viewerId: ME, orgId: ORG, isManager: false, targetUserId: ME, targetName: '', sdrOptions: [] };

    it('lead pulado na sessão (excludeLeadIds) some da prévia e ordered[0] é o MESMO do pick com os mesmos excluídos', async () => {
      const client = setup(base(), tables());
      const r = await previewAutoDialQueueAction({ excludeLeadIds: [A] });
      expect(r.success && r.data.ordered.map((i) => i.leadId)).toEqual([B, C]);
      const pick = await pickAutoDialLead({ viewer, now: NOW, excludeLeadIds: [A], client });
      expect(pick).toMatchObject({ kind: 'picked', leadId: r.success ? r.data.ordered[0]?.leadId : '' });
      expect(db.rpc).toHaveBeenCalledWith('cockpit_next_call_candidates', expect.objectContaining({ p_exclude_lead_ids: [A] }));
    });

    it('simulado: ligações simuladas contam (3 = fora por tentativas; 1 recente = fora por intervalo) e batem com o pick', async () => {
      const sim = { [A]: [ago(200), ago(150), ago(100)], [B]: [ago(10)] };
      const client = setup(base(), tables());
      const r = await previewAutoDialQueueAction({ simulatedAttempts: sim });
      expect(r.success).toBe(true);
      if (!r.success) return;
      expect(r.data.ordered.map((i) => i.leadId)).toEqual([C]);
      expect(r.data.outside).toMatchObject({ attempts: 1, gap: 1 });
      const pick = await pickAutoDialLead({ viewer, now: NOW, simulatedAttempts: sim, client });
      expect(pick).toMatchObject({ kind: 'picked', leadId: C });
    });

    it('sem os campos: padrão vazio (nada excluído); campos inválidos são recusados', async () => {
      setup(base(), tables());
      const r = await previewAutoDialQueueAction({});
      expect(r.success && r.data.ordered).toHaveLength(3);
      expect(await previewAutoDialQueueAction({ excludeLeadIds: ['nao-uuid'] })).toEqual({ success: false, error: 'Dados inválidos' });
      expect(await previewAutoDialQueueAction({ simulatedAttempts: { [A]: ['ontem'] } })).toEqual({ success: false, error: 'Dados inválidos' });
    });
  });

  describe('blocked: as mesmas travas que o pick confere antes de escolher', () => {
    const rows = () => [rpcRow('A', { cold_rank: 1 })];
    const tables = () => ({ leads: [lead('A')] });

    it('dentro do horário e abaixo do teto: blocked null', async () => {
      setup(rows(), tables());
      const r = await previewAutoDialQueueAction({});
      expect(r.success && r.data.blocked).toBeNull();
    });

    it('fim de semana, feriado (nacional e de business_holidays) e fora do expediente: ordem continua, blocked avisa', async () => {
      for (const [iso, code] of [
        ['2026-11-14T15:00:00Z', 'outside_hours'], // sábado
        ['2026-11-20T15:00:00Z', 'holiday'], // Consciência Negra
        ['2026-11-13T23:00:00Z', 'outside_hours'], // 20:00 BRT
      ] as const) {
        vi.setSystemTime(new Date(iso));
        setup(rows(), tables());
        const r = await previewAutoDialQueueAction({});
        expect(r.success && r.data.blocked, iso).toBe(code);
        expect(r.success && r.data.ordered.map((i) => i.leadId), iso).toEqual(['A']);
      }
      vi.setSystemTime(NOW);
      setup(rows(), { ...tables(), business_holidays: [{ holiday_date: '2026-11-13' }] });
      const r = await previewAutoDialQueueAction({});
      expect(r.success && r.data.blocked).toBe('holiday');
    });

    it('teto do dia batido (400 ligações do motor): blocked daily_cap e a lista segue', async () => {
      const motor = Array.from({ length: 400 }, (_, i) => ({
        id: `m${i}`, org_id: ORG, user_id: ME, lead_id: 'X', created_at: ago(30), started_at: ago(30), answered_at: null, metadata: { cockpit_auto_dial: {} },
      }));
      setup(rows(), { ...tables(), calls: motor });
      const r = await previewAutoDialQueueAction({});
      expect(r.success && r.data.blocked).toBe('daily_cap');
      expect(r.success && r.data.ordered.map((i) => i.leadId)).toEqual(['A']);
    });

    it('erro ao contar o teto: erro (não finge liberado)', async () => {
      setup(rows(), tables());
      db.failReads.add('calls');
      expect(await previewAutoDialQueueAction({})).toEqual({ success: false, error: 'Falha ao conferir o teto do dia' });
    });

    it('fila vazia também devolve blocked', async () => {
      vi.setSystemTime(new Date('2026-11-14T15:00:00Z'));
      setup([], {});
      const r = await previewAutoDialQueueAction({});
      expect(r.success && r.data).toMatchObject({ ordered: [], blocked: 'outside_hours' });
    });
  });

  it('nomes: string vazia/espaços caem no próximo campo (||, não ??) e o contato pula partes vazias', async () => {
    setup([rpcRow('A', { cold_rank: 1 }), rpcRow('B', { cold_rank: 2 }), rpcRow('C', { cold_rank: 3 })], {
      leads: [
        lead('A', { nome_fantasia: '', razao_social: '  ', cnpj: '12345678000199', first_name: '  ', last_name: 'Silva' }),
        lead('B', { nome_fantasia: '   ', razao_social: 'Razão B', cnpj: null, first_name: '', last_name: '' }),
        lead('C', { nome_fantasia: '', razao_social: '', cnpj: '', first_name: null, last_name: null }),
      ],
    });
    const r = await previewAutoDialQueueAction({});
    expect(r.success && r.data.ordered.map((i) => [i.empresa, i.contato])).toEqual([
      ['12345678000199', 'Silva'],
      ['Razão B', null],
      ['Lead sem nome', null],
    ]);
  });

  it('nenhuma frase visível ao SDR cita "motor"', async () => {
    setup([rpcRow('A', { cold_rank: 1 })], { leads: [lead('A')] });
    vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(false);
    const off = await previewAutoDialQueueAction({});
    expect(JSON.stringify(off)).not.toMatch(/motor/i);
    vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(true);
    const on = await previewAutoDialQueueAction({});
    expect(JSON.stringify(on)).not.toMatch(/motor/i);
  });
});
