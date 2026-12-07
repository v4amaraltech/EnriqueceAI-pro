import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

interface Store {
  events: Row[];
  calls: Row[];
  connections: Row[];
  /** Cada `.in()` em `metadata->>api4com_call_id`: tamanho do pedaço. */
  primaryChunks: number[];
  /** Leituras de ligações com `alt_api4com_ids`. */
  altReads: number;
  /** Leituras de candidatos por origem + destino. */
  candidateReads: number;
  updates: Array<{ id: string; values: Row }>;
  failCandidateFor: string | null;
  failPrimaryRead: boolean;
  eventsSince: string | null;
}

const store: Store = {
  events: [],
  calls: [],
  connections: [],
  primaryChunks: [],
  altReads: 0,
  candidateReads: 0,
  updates: [],
  failCandidateFor: null,
  failPrimaryRead: false,
  eventsSince: null,
};

const merges: Array<{ id: string; patch: Row }> = [];

function primaryOf(row: Row): string | null {
  const m = row.metadata as Row | null;
  return typeof m?.api4com_call_id === 'string' ? (m.api4com_call_id as string) : null;
}

function altOf(row: Row): string[] | null {
  const m = row.metadata as Row | null;
  return Array.isArray(m?.alt_api4com_ids) ? (m!.alt_api4com_ids as string[]) : null;
}

function makeBuilder(table: string) {
  const f: {
    kind: 'default' | 'primary' | 'alt' | 'candidates';
    inValues: string[];
    origin?: string;
    suffix?: string;
    lo?: string;
    hi?: string;
    from?: number;
    to?: number;
    update?: Row;
    updateId?: string;
  } = { kind: 'default', inValues: [] };

  const run = () => {
    if (table === 'webhook_events') return { data: store.events, error: null };
    if (table === 'api4com_connections') return { data: store.connections, error: null };
    if (table !== 'calls') return { data: [], error: null };

    if (f.update) {
      store.updates.push({ id: f.updateId!, values: f.update });
      return { data: null, error: null };
    }
    if (f.kind === 'primary') {
      store.primaryChunks.push(f.inValues.length);
      if (store.failPrimaryRead) return { data: null, error: { message: 'boom' } };
      const wanted = new Set(f.inValues);
      return {
        data: store.calls
          .filter((r) => primaryOf(r) && wanted.has(primaryOf(r)!))
          .map((r) => ({ api4com_call_id: primaryOf(r) })),
        error: null,
      };
    }
    if (f.kind === 'alt') {
      store.altReads++;
      const rows = store.calls
        .filter((r) => altOf(r) && String(r.started_at) >= (f.lo ?? ''))
        .map((r) => ({ alt_ids: altOf(r) }));
      return { data: rows.slice(f.from ?? 0, (f.to ?? Infinity) + 1), error: null };
    }
    // candidatos por origem + destino + janela, só com id primário nulo
    store.candidateReads++;
    if (store.failCandidateFor && f.origin === store.failCandidateFor) {
      throw new Error('falha de rede simulada');
    }
    return {
      data: store.calls.filter(
        (r) =>
          primaryOf(r) === null &&
          r.origin === f.origin &&
          String(r.destination).endsWith(f.suffix ?? '') &&
          String(r.started_at) >= (f.lo ?? '') &&
          String(r.started_at) <= (f.hi ?? ''),
      ),
      error: null,
    };
  };

  const b: Record<string, unknown> = {};
  const chain = (name: string, fn?: (...a: unknown[]) => void) => {
    b[name] = (...a: unknown[]) => {
      fn?.(...a);
      return b;
    };
  };
  chain('select');
  chain('order');
  chain('limit');
  chain('gte', (col, v) => {
    if (table === 'calls') {
      f.lo = String(v);
    }
    if (table === 'webhook_events') {
      store.eventsSince = String(v);
    }
  });
  chain('lte', (_c, v) => {
    f.hi = String(v);
  });
  chain('eq', (col, v) => {
    if (col === 'origin') f.origin = String(v);
    if (col === 'id') f.updateId = String(v);
  });
  chain('like', (_c, v) => {
    f.suffix = String(v).replace(/^%/, '');
  });
  chain('is', () => {
    f.kind = 'candidates';
  });
  chain('not', (col) => {
    if (String(col).includes('alt_api4com_ids')) f.kind = 'alt';
  });
  b.in = (col: string, vals: string[]) => {
    if (col === 'metadata->>api4com_call_id') {
      f.kind = 'primary';
      f.inValues = vals;
    }
    return b;
  };
  b.range = (from: number, to: number) => {
    f.from = from;
    f.to = to;
    return Promise.resolve(run());
  };
  b.update = (values: Row) => {
    f.update = values;
    return b;
  };
  b.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
    try {
      return Promise.resolve(run()).then(resolve, reject);
    } catch (e) {
      return Promise.reject(e).then(resolve, reject);
    }
  };
  return b;
}

const mockSupabase = { from: (table: string) => makeBuilder(table) };

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: () => mockSupabase }));
vi.mock('@/lib/supabase/from', () => ({
  from: (client: { from: (t: string) => unknown }, table: string) => client.from(table),
}));
vi.mock('@/lib/auth/verify-service-role', () => ({ verifyServiceRole: vi.fn(() => true) }));
vi.mock('@/lib/auth/verify-cron-secret', () => ({ verifyCronSecret: vi.fn(() => false) }));
vi.mock('@/features/calls/services/merge-calls-metadata', () => ({
  mergeCallsMetadata: vi.fn(async (_s: unknown, id: string, patch: Row) => {
    merges.push({ id, patch });
    const row = store.calls.find((r) => r.id === id);
    if (row) row.metadata = { ...((row.metadata as Row) ?? {}), ...patch };
    return { updated: true, error: null };
  }),
}));

import { verifyServiceRole } from '@/lib/auth/verify-service-role';

import { BACK_ASSOCIATE_DEFAULT_SINCE_HOURS, POST } from './route';

const ORG = '11111111-1111-4111-8111-111111111111';
const DOMAIN = 'conta-teste.api4com.com';
const NOW = new Date('2026-12-01T15:00:00.000Z');

function event(id: string, over: Row = {}): Row {
  return {
    id: `ev-${id}`,
    event_id: id,
    payload: {
      id,
      domain: DOMAIN,
      caller: '1001',
      called: '5511900000000',
      startedAt: '2026-12-01T11:30:00.000Z', // hora de Brasília com "Z" (+3 h no parse = 14:30Z); independe do fuso da máquina
      duration: 60,
      hangupCause: 'NORMAL_CLEARING',
      answeredAt: '2026-12-01T11:30:05.000Z',
      ...over,
    },
  };
}

function call(id: string, over: Row = {}): Row {
  return {
    id,
    status: 'not_connected',
    recording_url: null,
    org_id: ORG,
    origin: '1001',
    destination: '+5511900000000',
    started_at: '2026-12-01T14:30:10.000Z',
    metadata: {},
    ...over,
  };
}

async function runRoute(body: Row = {}) {
  const res = await POST(
    new Request('http://localhost/api/workers/back-associate-api4com-webhooks', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );
  return (await res.json()) as Row;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  store.events = [];
  store.calls = [];
  store.connections = [{ org_id: ORG, user_id: 'u1', ramal: '1001', sip_domain: DOMAIN }];
  store.primaryChunks = [];
  store.altReads = 0;
  store.candidateReads = 0;
  store.updates = [];
  store.failCandidateFor = null;
  store.failPrimaryRead = false;
  store.eventsSince = null;
  merges.length = 0;
  vi.mocked(verifyServiceRole).mockReturnValue(true);
});

describe('back-associate-api4com-webhooks', () => {
  it('janela padrão é de 3 h (constante nomeada), com teto de eventos por rodada', async () => {
    expect(BACK_ASSOCIATE_DEFAULT_SINCE_HOURS).toBe(3);
    store.events = [event('e1')];
    const out = await runRoute();
    expect(out.sinceHours).toBe(3);
    // a leitura dos eventos começa 3 h antes de agora
    expect(store.eventsSince).toBe(new Date(NOW.getTime() - 3 * 60 * 60 * 1000).toISOString());
  });

  it('o corpo ainda pode pedir outra janela (backfill manual)', async () => {
    store.events = [event('e1')];
    const out = await runRoute({ sinceHours: 48 });
    expect(out.sinceHours).toBe(48);
  });

  it('evento já ligado pelo id principal não é reprocessado', async () => {
    store.events = [event('e1')];
    store.calls = [call('c1', { metadata: { api4com_call_id: 'e1' } })];
    const out = await runRoute();
    expect(out).toMatchObject({ processed: 1, matched: 0, already_linked: 1 });
    expect(store.candidateReads).toBe(0);
    expect(store.updates).toHaveLength(0);
  });

  it('evento já ligado por id alternativo não é reprocessado', async () => {
    store.events = [event('e-alt')];
    store.calls = [call('c1', { metadata: { api4com_call_id: 'outro-id', alt_api4com_ids: ['e-alt'] } })];
    const out = await runRoute();
    expect(out).toMatchObject({ processed: 1, matched: 0, already_linked: 1 });
    expect(store.candidateReads).toBe(0);
    expect(store.updates).toHaveLength(0);
    expect(merges).toHaveLength(0);
  });

  it('evento solto casa com a ligação e grava o id (comportamento mantido)', async () => {
    store.events = [event('e1')];
    store.calls = [call('c1')];
    const out = await runRoute();
    expect(out).toMatchObject({ processed: 1, matched: 1, ambiguous: 0, unmatched: 0, status_updated: 1, errors: 0 });
    expect(store.updates).toEqual([{ id: 'c1', values: expect.objectContaining({ duration_seconds: 60, status: 'significant' }) }]);
    expect(merges).toEqual([{ id: 'c1', patch: expect.objectContaining({ api4com_call_id: 'e1' }) }]);
  });

  it('só casa ligações com id nulo e não duplica a associação ao rodar de novo', async () => {
    store.events = [event('e1')];
    store.calls = [call('c1')];
    await runRoute();
    store.updates = [];
    merges.length = 0;
    const second = await runRoute();
    expect(second).toMatchObject({ matched: 0, already_linked: 1 });
    expect(store.updates).toHaveLength(0);
    expect(merges).toHaveLength(0);
  });

  it('dois eventos com o mesmo id na rodada associam uma vez só', async () => {
    store.events = [event('e1'), event('e1')];
    store.calls = [call('c1')];
    const out = await runRoute();
    expect(out).toMatchObject({ processed: 2, matched: 1, already_linked: 1 });
    expect(merges).toHaveLength(1);
  });

  it('duas ligações candidatas: ambíguo, não adivinha', async () => {
    store.events = [event('e1')];
    store.calls = [call('c1'), call('c2')];
    const out = await runRoute();
    expect(out).toMatchObject({ matched: 0, ambiguous: 1 });
    expect(store.updates).toHaveLength(0);
  });

  it('confere os ids em lote: poucos pedaços, nunca um por evento nem um .in() gigante', async () => {
    store.events = Array.from({ length: 130 }, (_, i) => event(`e${i}`));
    store.calls = []; // nenhum ligado: todos seguem para a busca de candidatos
    await runRoute();
    // 130 ids em pedaços de 50 → 3 consultas (e não 130), cada uma ≤ 50 ids
    expect(store.primaryChunks).toEqual([50, 50, 30]);
    expect(Math.max(...store.primaryChunks)).toBeLessThanOrEqual(50);
    // os ids alternativos vêm numa leitura só da janela
    expect(store.altReads).toBe(1);
  });

  it('com tudo já ligado, o trabalho no banco independe do número de eventos', async () => {
    store.events = Array.from({ length: 120 }, (_, i) => event(`e${i}`));
    store.calls = store.events.map((e, i) =>
      call(`c${i}`, { metadata: { api4com_call_id: `x${i}`, alt_api4com_ids: [(e.payload as Row).id] } }),
    );
    const out = await runRoute();
    expect(out).toMatchObject({ processed: 120, already_linked: 120 });
    expect(store.candidateReads).toBe(0);
    expect(store.primaryChunks).toHaveLength(3);
  });

  it('erro num evento não derruba os outros', async () => {
    store.events = [event('e1', { caller: '9999' }), event('e2')];
    store.calls = [call('c1', { origin: '9999' }), call('c2')];
    store.failCandidateFor = '9999';
    const out = await runRoute();
    expect(out).toMatchObject({ processed: 2, matched: 1, errors: 1 });
    expect(merges.map((m) => m.id)).toEqual(['c2']);
  });

  it('falha na leitura em lote cai no caminho antigo (busca de candidatos) sem derrubar', async () => {
    store.events = [event('e1')];
    store.calls = [call('c1')];
    store.failPrimaryRead = true;
    const out = await runRoute();
    expect(out).toMatchObject({ matched: 1, errors: 0 });
  });

  it('dryRun não grava nada', async () => {
    store.events = [event('e1')];
    store.calls = [call('c1')];
    const out = await runRoute({ dryRun: true });
    expect(out).toMatchObject({ matched: 1, dryRun: true });
    expect(store.updates).toHaveLength(0);
    expect(merges).toHaveLength(0);
  });

  it('sem autorização responde 401', async () => {
    vi.mocked(verifyServiceRole).mockReturnValue(false);
    const res = await POST(new Request('http://localhost/x', { method: 'POST', body: '{}' }));
    expect(res.status).toBe(401);
  });

  it('sem eventos na janela devolve processed 0', async () => {
    const out = await runRoute();
    expect(out).toMatchObject({ processed: 0 });
  });
});
