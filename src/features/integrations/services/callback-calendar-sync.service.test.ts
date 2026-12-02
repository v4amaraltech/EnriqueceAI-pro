import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cal = vi.hoisted(() => ({
  createCalendarEvent: vi.fn(),
  updateCalendarEvent: vi.fn(),
  deleteCalendarEvent: vi.fn(),
  getCalendarConnectionWith: vi.fn(),
}));
vi.mock('./calendar.service', async (importOriginal) => ({ ...(await importOriginal<typeof import('./calendar.service')>()), ...cal }));
vi.mock('@/lib/utils/app-url', () => ({ getAppUrl: () => 'https://app.exemplo.com' }));

import { CalendarConflictError, CalendarEventGoneError } from './calendar.service';
import { nextReturnEventId, removeReturnEvent, returnEventId, runCallbackCalendarSync, syncReturnEvent } from './callback-calendar-sync.service';

type Row = Record<string, unknown>;
const ACT = '11111111-2222-3333-4444-555555555555';
const NOW = new Date('2026-12-02T15:00:00Z');
const CONN = { id: 'conn-1', access_token_encrypted: 'x', refresh_token_encrypted: 'y', token_expires_at: '2099-01-01T00:00:00Z', calendar_email: 'sdr@exemplo.com' };

interface FakeState {
  activities: Row[];
  leads: Row[];
  updates: Array<{ id: unknown; values: Row }>;
  /** `org_id` usado como filtro em cada UPDATE (defesa em profundidade). */
  updateOrgs: unknown[];
  flags: Row[];
  connections: Row[];
  /** Erro devolvido pela leitura de `scheduled_activities` (ex.: coluna ausente). */
  readError: { code?: string; message: string } | null;
  failUpdate: boolean;
}
let state: FakeState;

function makeDb(): SupabaseClient {
  return {
    from: (table: string) => {
      const filters: Array<(r: Row) => boolean> = [];
      let patch: Row | null = null;
      let limit = Infinity;
      let order: { col: string; asc: boolean } | null = null;
      const eqCols: Row = {};
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = (c: string, v: unknown) => ((eqCols[c] = v), filters.push((r) => r[c] === v), b);
      b.is = (c: string, v: unknown) => (filters.push((r) => (v === null ? r[c] == null : r[c] === v)), b);
      b.not = (c: string, _op: string, v: unknown) => (filters.push((r) => (v === null ? r[c] != null : r[c] !== v)), b);
      b.gt = (c: string, v: string) => (filters.push((r) => String(r[c] ?? '') > v), b);
      b.gte = (c: string, v: string) => (filters.push((r) => String(r[c] ?? '') >= v), b);
      b.lte = (c: string, v: string) => (filters.push((r) => String(r[c] ?? '') <= v), b);
      b.in = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), b);
      b.order = (c: string, o?: { ascending?: boolean }) => ((order = { col: c, asc: o?.ascending ?? true }), b);
      b.limit = (n: number) => ((limit = n), b);
      b.update = (v: Row) => ((patch = v), b);
      const rows = () => {
        const src =
          table === 'scheduled_activities' ? state.activities : table === 'leads' ? state.leads : table === 'app_flags' ? state.flags : table === 'calendar_connections' ? state.connections : [];
        let out = src.filter((r) => filters.every((f) => f(r)));
        if (order) out = [...out].sort((x, y) => (String(x[order!.col] ?? '') < String(y[order!.col] ?? '') ? -1 : 1) * (order!.asc ? 1 : -1));
        return out.slice(0, limit);
      };
      const run = () => {
        if (patch) {
          if (state.failUpdate) return { data: null, error: { message: 'boom' } };
          for (const r of rows()) {
            state.updates.push({ id: r.id, values: patch });
            state.updateOrgs.push(eqCols.org_id);
            Object.assign(r, patch);
          }
          return { data: null, error: null };
        }
        if (table === 'scheduled_activities' && state.readError) return { data: null, error: state.readError };
        return { data: rows(), error: null };
      };
      b.maybeSingle = () => {
        const r = run();
        return Promise.resolve({ data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error });
      };
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, ko);
      return b;
    },
  } as unknown as SupabaseClient;
}

const activity = (over: Row = {}): Row => ({
  id: ACT, org_id: 'org-1', lead_id: 'lead-1', user_id: 'sdr-1', channel: 'phone', call_provider: null,
  scheduled_at: '2026-12-02T18:00:00.000Z', notes: 'Pediu retorno', status: 'pending', kind: 'return', calendar_event_id: null,
  created_at: '2026-12-02T13:00:00Z', updated_at: '2026-12-02T13:00:00Z', ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  state = {
    flags: [{ key: 'callback_calendar_sync_v1', enabled: false, allow_org_ids: ['org-1'], note: 'since=2026-12-02T00:00:00Z' }],
    connections: [{ user_id: 'sdr-1', org_id: 'org-1', status: 'connected' }],
    activities: [activity()], leads: [{ id: 'lead-1', org_id: 'org-1', nome_fantasia: 'Empresa Teste', razao_social: null, first_name: null, last_name: null }], updates: [], updateOrgs: [], readError: null, failUpdate: false };
  cal.getCalendarConnectionWith.mockResolvedValue(CONN);
  cal.createCalendarEvent.mockResolvedValue({ id: 'x' });
  cal.updateCalendarEvent.mockResolvedValue({ id: 'x' });
  cal.deleteCalendarEvent.mockResolvedValue(undefined);
});

describe('ids determinísticos', () => {
  it('returnEventId: "ret" + id sem hífens, válido para o Google e para o CHECK da coluna', () => {
    expect(returnEventId(ACT)).toBe('ret11111111222233334444555555555555');
    expect(returnEventId(ACT)).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(returnEventId(ACT.toUpperCase())).toBe(returnEventId(ACT));
  });

  it('nextReturnEventId: recriação gera r1, r2… (nunca repete o id apagado) e continua válido', () => {
    const base = returnEventId(ACT);
    expect(nextReturnEventId(ACT, base)).toBe(`${base}r1`);
    expect(nextReturnEventId(ACT, `${base}r1`)).toBe(`${base}r2`);
    expect(nextReturnEventId(ACT, `${base}r9`)).toBe(`${base}r10`);
    expect(nextReturnEventId(ACT, null)).toBe(`${base}r1`);
    expect(nextReturnEventId(ACT, `${base}r2`)).toMatch(/^[a-v0-9]{5,1024}$/);
  });
});

describe('syncReturnEvent — criar', () => {
  it('cria UM evento com id determinístico, sem convidados, sem aviso, 15 min, sem telefone/e-mail, e grava a coluna', async () => {
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'created' });
    expect(cal.createCalendarEvent).toHaveBeenCalledTimes(1);
    const [conn, input] = cal.createCalendarEvent.mock.calls[0]!;
    expect(conn).toBe(CONN);
    expect(input).toMatchObject({
      title: 'Ligação: Empresa Teste',
      startTime: '2026-12-02T18:00:00.000Z',
      endTime: '2026-12-02T18:15:00.000Z',
      eventId: returnEventId(ACT),
      sendUpdates: 'none',
      extendedProperties: { scheduled_activity_id: ACT, source: 'enriqueceai_return' },
    });
    expect(input.attendeeEmails).toBeUndefined();
    expect(input.description).toBe('Retorno agendado\n\nPediu retorno\n\nAbrir o lead: https://app.exemplo.com/leads/lead-1');
    expect(`${input.title} ${input.description}`).not.toMatch(/@|\d{8}/); // nada de telefone nem e-mail do lead
    expect(JSON.stringify(input)).not.toContain('@');
    expect(state.updates).toEqual([{ id: ACT, values: { calendar_event_id: returnEventId(ACT) } }]);
  });

  it('título por canal (WhatsApp, Ligação (WhatsApp), E-mail…) e lead sem nome vira "Lead"', async () => {
    state.activities = [activity({ channel: 'phone', call_provider: 'whatsapp' })];
    state.leads = [{ id: 'lead-1', org_id: 'org-1', nome_fantasia: null, razao_social: null, first_name: null, last_name: null }];
    await syncReturnEvent(makeDb(), ACT);
    expect(cal.createCalendarEvent.mock.calls[0]![1].title).toBe('Ligação (WhatsApp): Lead');
  });

  it('409 (o evento deste retorno já existe): conta como existente, guarda o id e não lança', async () => {
    cal.createCalendarEvent.mockRejectedValue(new CalendarConflictError(returnEventId(ACT)));
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'exists' });
    expect(state.activities[0]!.calendar_event_id).toBe(returnEventId(ACT));
  });

  it('chamar duas vezes NÃO cria dois eventos (a 2ª só ajusta o existente)', async () => {
    const db = makeDb();
    await syncReturnEvent(db, ACT);
    expect(await syncReturnEvent(db, ACT)).toEqual({ status: 'updated' });
    expect(cal.createCalendarEvent).toHaveBeenCalledTimes(1);
    expect(cal.updateCalendarEvent).toHaveBeenCalledTimes(1);
  });

  it('erro do Google: failed, NÃO lança, a coluna continua nula (a rotina tenta de novo)', async () => {
    cal.createCalendarEvent.mockRejectedValue(new Error('Erro ao criar evento: 500'));
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'failed' });
    expect(state.activities[0]!.calendar_event_id).toBeNull();
    expect(state.updates).toHaveLength(0);
    expect(state.activities[0]!.status).toBe('pending'); // o retorno em si nunca é desfeito
  });

  it('SDR sem Google conectado: skipped_no_google, nada criado', async () => {
    cal.getCalendarConnectionWith.mockResolvedValue(null);
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped_no_google' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
  });

  it.each([{ status: 'completed' }, { status: 'cancelled' }, { status: 'expired' }, { kind: 'limbo_followup' }])('retorno %j não ganha evento', async (over) => {
    state.activities = [activity(over)];
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
  });

  it('COLUNA AUSENTE (42703, migration não aplicada): column_missing, log, nada criado, não lança', async () => {
    state.readError = { code: '42703', message: 'column scheduled_activities.calendar_event_id does not exist' };
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'column_missing' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
    expect(cal.getCalendarConnectionWith).not.toHaveBeenCalled();
  });

  it('falha ao gravar a coluna não derruba (o 409 da próxima rodada reconcilia)', async () => {
    state.failUpdate = true;
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'created' });
  });

  it('retorno inexistente ou erro de leitura: failed, sem lançar', async () => {
    state.activities = [];
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'failed' });
    state.readError = { message: 'timeout' };
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'failed' });
  });
});

describe('syncReturnEvent — adiar (PATCH)', () => {
  it('com id guardado faz PATCH no horário novo, sem aviso a ninguém', async () => {
    state.activities = [activity({ calendar_event_id: returnEventId(ACT), scheduled_at: '2026-12-02T20:00:00.000Z' })];
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'updated' });
    const [, id, input] = cal.updateCalendarEvent.mock.calls[0]!;
    expect(id).toBe(returnEventId(ACT));
    expect(input).toMatchObject({ startTime: '2026-12-02T20:00:00.000Z', endTime: '2026-12-02T20:15:00.000Z', sendUpdates: 'none' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
  });

  it('evento apagado no Google (404/410/cancelado): recria com o id seguinte e guarda', async () => {
    state.activities = [activity({ calendar_event_id: returnEventId(ACT) })];
    cal.updateCalendarEvent.mockRejectedValue(new CalendarEventGoneError(returnEventId(ACT)));
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'recreated' });
    expect(cal.createCalendarEvent.mock.calls[0]![1]).toMatchObject({ eventId: `${returnEventId(ACT)}r1`, sendUpdates: 'none' });
    expect(state.activities[0]!.calendar_event_id).toBe(`${returnEventId(ACT)}r1`);
  });

  it('erro no PATCH que não é "apagado": failed e a coluna fica como estava', async () => {
    state.activities = [activity({ calendar_event_id: returnEventId(ACT) })];
    cal.updateCalendarEvent.mockRejectedValue(new Error('Erro ao atualizar evento: 500'));
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'failed' });
    expect(state.activities[0]!.calendar_event_id).toBe(returnEventId(ACT));
  });
});

describe('removeReturnEvent', () => {
  it('apaga sem avisar ninguém (404 = sucesso) e zera a coluna', async () => {
    state.activities = [activity({ status: 'cancelled', calendar_event_id: returnEventId(ACT) })];
    expect(await removeReturnEvent(makeDb(), ACT)).toEqual({ status: 'removed' });
    expect(cal.deleteCalendarEvent).toHaveBeenCalledWith(CONN, returnEventId(ACT), { sendUpdates: 'none', notFoundOk: true });
    expect(state.activities[0]!.calendar_event_id).toBeNull();
  });

  it('sem evento guardado: nada a remover', async () => {
    expect(await removeReturnEvent(makeDb(), ACT)).toEqual({ status: 'nothing_to_remove' });
    expect(cal.deleteCalendarEvent).not.toHaveBeenCalled();
  });

  it('sem Google agora: mantém a coluna (a rotina tenta depois); erro do Google: failed e mantém a coluna; coluna ausente: column_missing', async () => {
    state.activities = [activity({ status: 'cancelled', calendar_event_id: returnEventId(ACT) })];
    cal.getCalendarConnectionWith.mockResolvedValue(null);
    expect(await removeReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped_no_google' });
    cal.getCalendarConnectionWith.mockResolvedValue(CONN);
    cal.deleteCalendarEvent.mockRejectedValue(new Error('Erro ao excluir evento: 500'));
    expect(await removeReturnEvent(makeDb(), ACT)).toEqual({ status: 'failed' });
    expect(state.activities[0]!.calendar_event_id).toBe(returnEventId(ACT));
    state.readError = { code: '42703', message: 'x' };
    expect(await removeReturnEvent(makeDb(), ACT)).toEqual({ status: 'column_missing' });
  });
});

describe('syncReturnEvent — corte por data (retorno antigo já tem evento antigo)', () => {
  it('retorno criado ANTES do corte não ganha 2º evento (criar) nem mexe no evento antigo ao adiar', async () => {
    state.activities = [activity({ created_at: '2026-12-01T10:00:00Z' })];
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped_old' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
    expect(cal.updateCalendarEvent).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
  });

  it('data de criação ilegível (NaN) PULA (falha segura), não passa', async () => {
    state.activities = [activity({ created_at: 'lixo' })];
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped_old' });
    state.activities = [activity({ created_at: null })];
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped_old' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
  });

  it('retorno criado a partir do corte ganha evento (e o adiar faz PATCH)', async () => {
    state.activities = [activity({ created_at: '2026-12-02T00:00:00Z' })]; // exatamente no corte
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'created' });
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'updated' });
  });

  it('SEM corte configurado (nota vazia, inválida ou linha ausente) nenhum retorno é sincronizado (falha segura)', async () => {
    // inclui formatos que o `new Date()` livre aceitaria e deixaria o corte no passado
    for (const note of [null, '', 'sem data', 'since=lixo', 'since=1', 'since=2026', 'since=03/12/2026', 'since=2026-12-03T12:00:00']) {
      state.flags = [{ key: 'callback_calendar_sync_v1', enabled: false, allow_org_ids: ['org-1'], note }];
      expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped_old' });
    }
    state.flags = [];
    expect(await syncReturnEvent(makeDb(), ACT)).toEqual({ status: 'skipped_old' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
  });
});

describe('syncReturnEvent — org da sessão (B1)', () => {
  it('com a org da sessão: só mexe em retorno DA org; UUID de outra org não é ressincronizado', async () => {
    expect(await syncReturnEvent(makeDb(), ACT, { orgId: 'org-outra' })).toEqual({ status: 'failed' });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
    expect(cal.getCalendarConnectionWith).not.toHaveBeenCalled();
    expect(await syncReturnEvent(makeDb(), ACT, { orgId: 'org-1' })).toEqual({ status: 'created' });
  });
});

describe('runCallbackCalendarSync — a rotina', () => {
  const OLD_UPDATE = '2026-12-02T13:00:00Z'; // bem antes dos 10 min de espera
  const pendingN = (n: number, over: Row = {}, prefix = 'a') =>
    Array.from({ length: n }, (_, i) =>
      activity({ id: `${prefix}${String(i).padStart(3, '0')}`, scheduled_at: new Date(NOW.getTime() + (i + 1) * 60_000).toISOString(), updated_at: OLD_UPDATE, ...over }),
    );
  const empty = { created: 0, updated: 0, removed: 0, skipped_no_google: 0, failed: 0, column_missing: false };

  it('cria o evento do retorno pendente sem evento e apaga o do cancelado', async () => {
    state.activities = [
      activity({ id: 'new1' }),
      activity({ id: 'old1', status: 'cancelled', calendar_event_id: 'ret0001' }),
      activity({ id: 'done1', status: 'completed', calendar_event_id: 'ret0002' }), // concluído: o evento FICA
    ];
    expect(await runCallbackCalendarSync(makeDb(), NOW)).toEqual({ ...empty, created: 1, removed: 1 });
    expect(cal.deleteCalendarEvent).toHaveBeenCalledTimes(1);
    expect(state.activities.find((a) => a.id === 'old1')!.calendar_event_id).toBeNull();
    expect(state.activities.find((a) => a.id === 'done1')!.calendar_event_id).toBe('ret0002');
  });

  it('CHAVE DESLIGADA (linha ausente, sem orgs, ou erro de leitura): não faz nada e nem consulta a fila', async () => {
    state.activities = [activity({ id: 'new1' }), activity({ id: 'old1', status: 'cancelled', calendar_event_id: 'ret0001' })];
    for (const flags of [[], [{ key: 'callback_calendar_sync_v1', enabled: false, allow_org_ids: [], note: 'since=2026-12-02T00:00:00Z' }]]) {
      state.flags = flags;
      expect(await runCallbackCalendarSync(makeDb(), NOW)).toEqual(empty);
    }
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
    expect(cal.deleteCalendarEvent).not.toHaveBeenCalled();
  });

  it('chave ligada para TODOS (enabled=true) vale para qualquer org', async () => {
    state.flags = [{ key: 'callback_calendar_sync_v1', enabled: true, allow_org_ids: [], note: 'since=2026-12-02T00:00:00Z' }];
    state.connections = [{ user_id: 'sdr-1', org_id: 'org-9', status: 'connected' }];
    state.activities = [activity({ id: 'a1', org_id: 'org-9' })];
    expect((await runCallbackCalendarSync(makeDb(), NOW)).created).toBe(1);
  });

  it('[M2] itens de org SEM a chave não ocupam a janela: os de trás são processados', async () => {
    state.connections = [{ user_id: 'sdr-1', org_id: 'org-1', status: 'connected' }, { user_id: 'sdr-off', org_id: 'org-off', status: 'connected' }];
    state.activities = [
      ...pendingN(150, { org_id: 'org-off', user_id: 'sdr-off', scheduled_at: new Date(NOW.getTime() + 60_000).toISOString() }, 'off'), // vêm ANTES na fila
      ...pendingN(3, {}, 'ok'),
    ];
    const summary = await runCallbackCalendarSync(makeDb(), NOW);
    expect(summary.created).toBe(3);
    expect(state.activities.filter((a) => String(a.id).startsWith('off') && a.calendar_event_id).length).toBe(0);
  });

  it('[M2] SDR SEM Google conectado não ocupa a janela (nem conta como operação): os de trás são processados', async () => {
    state.activities = [
      ...pendingN(150, { user_id: 'sdr-sem', scheduled_at: new Date(NOW.getTime() + 60_000).toISOString() }, 'sem'),
      ...pendingN(3, {}, 'ok'),
    ];
    const summary = await runCallbackCalendarSync(makeDb(), NOW);
    expect(summary.created).toBe(3);
    expect(summary.skipped_no_google).toBe(0); // nem chegou a ser olhado
  });

  it('[M2] cancelado de SDR desconectado não ocupa a janela e mantém a coluna; o de SDR conectado é apagado', async () => {
    state.activities = [
      ...Array.from({ length: 150 }, (_, i) => activity({ id: `dx${i}`, user_id: 'sdr-sem', status: 'cancelled', calendar_event_id: `ret${i}x`, updated_at: '2026-12-02T12:00:00Z' })),
      activity({ id: 'rm1', status: 'cancelled', calendar_event_id: 'ret0001', updated_at: '2026-12-02T14:00:00Z' }),
    ];
    const summary = await runCallbackCalendarSync(makeDb(), NOW);
    expect(summary.removed).toBe(1);
    expect(state.activities.find((a) => a.id === 'dx0')!.calendar_event_id).toBe('ret0x');
  });

  it('[M2] erro PERSISTENTE do Google não trava a fila: o item que falha espera 10 min e os de trás andam', async () => {
    cal.getCalendarConnectionWith.mockImplementation(async (_db: unknown, userId: string) => (userId === 'sdr-bad' ? { ...CONN, id: 'bad' } : CONN));
    cal.createCalendarEvent.mockImplementation(async (conn: { id: string }) => {
      if (conn.id === 'bad') throw new Error('Erro ao criar evento: 500');
      return { id: 'x' };
    });
    state.connections = [{ user_id: 'sdr-1', org_id: 'org-1', status: 'connected' }, { user_id: 'sdr-bad', org_id: 'org-1', status: 'connected' }];
    state.activities = [...pendingN(12, { user_id: 'sdr-bad' }, 'bad'), ...pendingN(3, { scheduled_at: new Date(NOW.getTime() + 3 * 3_600_000).toISOString() }, 'ok')];

    const run1 = await runCallbackCalendarSync(makeDb(), NOW);
    expect(run1).toMatchObject({ failed: 10, created: 0 }); // teto: as 10 primeiras falharam
    const run2 = await runCallbackCalendarSync(makeDb(), NOW);
    expect(run2.created).toBe(3); // as 2 que sobravam falham, e os bons passam
    expect(run2.failed).toBe(2);
    const run3 = await runCallbackCalendarSync(makeDb(), NOW);
    expect(run3).toEqual(empty); // todos os que falharam esperam 10 min
    const later = new Date(NOW.getTime() + 11 * 60_000);
    const run4 = await runCallbackCalendarSync(makeDb(), later);
    expect(run4.failed).toBe(10); // passados 10 min, voltam à fila
  });

  it('[baixo] conexão "connected" mas sem token utilizável (skipped_no_google): o item espera 10 min e NÃO trava os de trás', async () => {
    cal.getCalendarConnectionWith.mockImplementation(async (_db: unknown, userId: string) => (userId === 'sdr-semtoken' ? null : CONN));
    state.connections = [{ user_id: 'sdr-1', org_id: 'org-1', status: 'connected' }, { user_id: 'sdr-semtoken', org_id: 'org-1', status: 'connected' }];
    state.activities = [...pendingN(150, { user_id: 'sdr-semtoken' }, 'st'), ...pendingN(3, { scheduled_at: new Date(NOW.getTime() + 5 * 3_600_000).toISOString() }, 'ok')];
    const run1 = await runCallbackCalendarSync(makeDb(), NOW);
    expect(run1.skipped_no_google).toBeGreaterThan(0);
    expect(run1.created).toBe(0); // os 100 da janela esgotaram a rodada em "sem token" (nenhum gasta operação)
    const run2 = await runCallbackCalendarSync(makeDb(), NOW);
    expect(run2.created).toBe(3); // os 100 já esperam: os de trás são processados
    expect(run2.skipped_no_google).toBeLessThanOrEqual(50);
    // renovou o updated_at e voltam depois dos 10 min
    expect(state.activities.find((a) => a.id === 'st000')!.updated_at).toBe(NOW.toISOString());
    expect((await runCallbackCalendarSync(makeDb(), new Date(NOW.getTime() + 11 * 60_000))).skipped_no_google).toBeGreaterThan(0);
  });

  it('[baixo] a espera (renovar updated_at) filtra também o org_id do item', async () => {
    cal.createCalendarEvent.mockRejectedValue(new Error('500'));
    state.activities = [activity({ id: 'a1' })];
    await runCallbackCalendarSync(makeDb(), NOW);
    expect(state.updateOrgs).toEqual(['org-1']);
    expect(state.updates).toEqual([{ id: 'a1', values: { updated_at: NOW.toISOString() } }]);
  });

  it('[M1] só retorno criado a partir do corte entra na fila (o antigo segue com o evento antigo)', async () => {
    state.activities = [activity({ id: 'antigo', created_at: '2026-12-01T10:00:00Z' }), activity({ id: 'novo', created_at: '2026-12-02T01:00:00Z' })];
    const summary = await runCallbackCalendarSync(makeDb(), NOW);
    expect(summary.created).toBe(1);
    expect(state.activities.find((a) => a.id === 'antigo')!.calendar_event_id).toBeNull();
    expect(cal.createCalendarEvent).toHaveBeenCalledTimes(1);
  });

  it('[M1] SEM corte configurado a rotina não cria nada (mas ainda apaga o evento dos cancelados)', async () => {
    state.flags = [{ key: 'callback_calendar_sync_v1', enabled: false, allow_org_ids: ['org-1'], note: null }];
    state.activities = [activity({ id: 'novo' }), activity({ id: 'old1', status: 'cancelled', calendar_event_id: 'ret0001' })];
    expect(await runCallbackCalendarSync(makeDb(), NOW)).toEqual({ ...empty, removed: 1 });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
  });

  it('TETO de 10 operações por rodada', async () => {
    state.activities = pendingN(15);
    expect((await runCallbackCalendarSync(makeDb(), NOW)).created).toBe(10);
    expect(cal.createCalendarEvent).toHaveBeenCalledTimes(10);
    expect((await runCallbackCalendarSync(makeDb(), NOW)).created).toBe(5);
  });

  it('o teto vale para remoção + criação juntas', async () => {
    state.activities = [...pendingN(8), ...Array.from({ length: 6 }, (_, i) => activity({ id: `c${i}`, status: 'cancelled', calendar_event_id: `ret000${i}` }))];
    const summary = await runCallbackCalendarSync(makeDb(), NOW);
    expect(summary.removed + summary.created).toBe(10);
    expect(summary.removed).toBe(6);
  });

  it('retorno vencido há mais de 1 h não ganha evento novo; o de 30 min atrás ainda ganha; só kind "return"', async () => {
    state.activities = [
      activity({ id: 'velho', scheduled_at: new Date(NOW.getTime() - 61 * 60_000).toISOString() }),
      activity({ id: 'recente', scheduled_at: new Date(NOW.getTime() - 30 * 60_000).toISOString() }),
      activity({ id: 'robo', kind: 'limbo_followup' }),
    ];
    expect((await runCallbackCalendarSync(makeDb(), NOW)).created).toBe(1);
    expect(state.activities.find((a) => a.id === 'velho')!.calendar_event_id).toBeNull();
    expect(state.activities.find((a) => a.id === 'robo')!.calendar_event_id).toBeNull();
  });

  it('COLUNA AUSENTE: rodada vazia com column_missing, sem chamar o Google', async () => {
    state.readError = { code: '42703', message: 'column scheduled_activities.calendar_event_id does not exist' };
    expect(await runCallbackCalendarSync(makeDb(), NOW)).toEqual({ ...empty, column_missing: true });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
    expect(cal.deleteCalendarEvent).not.toHaveBeenCalled();
  });
});
