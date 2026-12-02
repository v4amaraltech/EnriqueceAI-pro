import { beforeEach, describe, expect, it, vi } from 'vitest';

const events = vi.hoisted(() => ({ logLeadEvent: vi.fn(() => Promise.resolve()) }));
vi.mock('@/features/leads/actions/log-lead-event', () => events);
const flag = vi.hoisted(() => ({ isCallbackCalendarSyncEnabled: vi.fn() }));
const sync = vi.hoisted(() => ({ syncReturnEvent: vi.fn(), removeReturnEvent: vi.fn() }));
vi.mock('@/features/integrations/services/callback-calendar-flag', () => flag);
vi.mock('@/features/integrations/services/callback-calendar-sync.service', () => sync);

import { loadPendingReturns, scheduleCallbackActivity } from './schedule-callback.service';

type Op = { table: string; op: string; payload?: Record<string, unknown>; filters: Array<[string, string, unknown]> };

function fakeSupabase(
  updateResults: Array<Array<{ id: string; cadence_id: string }>>,
  inherit: {
    previous?: { contact_id: string };
    contact?: { id: string };
    fails?: boolean;
    previousReturns?: Array<{ id: string; calendar_event_id: string | null }>;
    previousReturnsError?: boolean;
  } = {},
) {
  const ops: Op[] = [];
  let enrollmentUpdates = 0;
  const client = {
    from(table: string) {
      const op: Op = { table, op: 'select', filters: [] };
      const chain: Record<string, unknown> = {};
      let selectedCols = '';
      const result = () => {
        if (table === 'scheduled_activities' && op.op === 'select' && selectedCols.includes('calendar_event_id')) {
          return inherit.previousReturnsError
            ? { data: null, error: { message: 'column scheduled_activities.calendar_event_id does not exist' } }
            : { data: inherit.previousReturns ?? [], error: null };
        }
        if (op.op === 'insert') return { data: { id: 'sa-1' }, error: null };
        if (table === 'cadence_enrollments' && op.op === 'update') return { data: updateResults[enrollmentUpdates++] ?? [], error: null };
        return { data: null, error: null };
      };
      for (const m of ['eq', 'neq', 'lt', 'not', 'order', 'limit']) {
        chain[m] = (col: string, val: unknown) => {
          op.filters.push([m, col, val]);
          return chain;
        };
      }
      chain.select = (cols?: string) => {
        selectedCols = cols ?? '';
        return chain;
      };
      chain.maybeSingle = () => {
        if (inherit.fails) return Promise.reject(new Error('boom'));
        return Promise.resolve({ data: (table === 'lead_contacts' ? inherit.contact : inherit.previous) ?? null, error: null });
      };
      chain.single = () => Promise.resolve(result());
      chain.insert = (payload: Record<string, unknown>) => {
        op.op = 'insert';
        op.payload = payload;
        ops.push(op);
        return chain;
      };
      chain.update = (payload: Record<string, unknown>) => {
        op.op = 'update';
        op.payload = payload;
        ops.push(op);
        return chain;
      };
      chain.then = (r: (v: unknown) => void) => r(result());
      return chain;
    },
  };
  return { client, ops };
}

const input = {
  orgId: 'org',
  leadId: 'lead-1',
  userId: 'u1',
  // sexta 06/11/2026 15:00 BRT → retoma segunda 09/11 9h BRT (12:00Z)
  scheduledAt: '2026-11-06T18:00:00.000Z',
};

describe('scheduleCallbackActivity — pausa a cadência até o retorno', () => {
  it('pausa as inscrições ativas até as 9h do dia útil seguinte ao retorno', async () => {
    events.logLeadEvent.mockClear();
    const { client, ops } = fakeSupabase([[{ id: 'e1', cadence_id: 'c1' }], []]);

    const r = await scheduleCallbackActivity(client as never, input);

    expect(r).toEqual({ id: 'sa-1', cadencePausedUntil: '2026-11-09T12:00:00.000Z' });
    const pause = ops.find((o) => o.table === 'cadence_enrollments' && o.payload?.status === 'paused');
    expect(pause?.payload).toEqual({ status: 'paused', scheduled_start_at: '2026-11-09T12:00:00.000Z' });
    expect(pause?.filters).toContainEqual(['eq', 'status', 'active']);
    expect(events.logLeadEvent).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ event: 'cadence_paused_for_return', leadId: 'lead-1' }),
    );
  });

  it('sem inscrição ativa nem pausada antes: não pausa nada', async () => {
    events.logLeadEvent.mockClear();
    const { client } = fakeSupabase([[], []]);

    const r = await scheduleCallbackActivity(client as never, input);

    expect(r).toEqual({ id: 'sa-1' });
    expect(events.logLeadEvent).not.toHaveBeenCalled();
  });
});

describe('scheduleCallbackActivity — herança do contato (IA)', () => {
  const CONTACT = '44444444-4444-4444-4444-444444444444';
  const inserted = (ops: Op[]) => ops.find((o) => o.table === 'scheduled_activities' && o.op === 'insert')!.payload!;

  it('herda o contato do retorno pendente substituído', async () => {
    const { client, ops } = fakeSupabase([[], []], { previous: { contact_id: CONTACT }, contact: { id: CONTACT } });
    await scheduleCallbackActivity(client as never, input);
    expect(inserted(ops)).toMatchObject({ contact_id: CONTACT });
  });

  it('sem anterior, contato inválido ou erro: agenda igual, sem contact_id', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const inherit of [{}, { previous: { contact_id: CONTACT } }, { fails: true }]) {
      const { client, ops } = fakeSupabase([[], []], inherit);
      expect(await scheduleCallbackActivity(client as never, input)).toEqual({ id: 'sa-1' });
      expect(inserted(ops)).not.toHaveProperty('contact_id');
    }
  });
});

describe('loadPendingReturns', () => {
  const fake = (result: unknown) => {
    const filters: Array<[string, unknown]> = [];
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = (col: string, val: unknown) => {
      filters.push([col, val]);
      return chain;
    };
    chain.then = (r: (v: unknown) => void) => r(result);
    return { client: { from: () => chain } as never, filters };
  };

  it('lê só retornos de ligação pendentes do lead e da org', async () => {
    const { client, filters } = fake({ data: [], error: null });
    expect(await loadPendingReturns(client, 'org', 'lead-1')).toEqual([]);
    expect(filters).toEqual([['org_id', 'org'], ['lead_id', 'lead-1'], ['status', 'pending'], ['channel', 'phone'], ['kind', 'return']]);
  });

  it('erro de leitura devolve null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await loadPendingReturns(fake({ data: null, error: { message: 'x' } }).client, 'org', 'lead-1')).toBeNull();
  });
});

describe('scheduleCallbackActivity × agenda (retorno da IA)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flag.isCallbackCalendarSyncEnabled.mockResolvedValue(false);
    sync.syncReturnEvent.mockResolvedValue({ status: 'created' });
    sync.removeReturnEvent.mockResolvedValue({ status: 'removed' });
  });

  const cancelOp = (ops: Op[]) => ops.find((o) => o.table === 'scheduled_activities' && o.op === 'update' && o.payload?.status === 'cancelled');

  it('o cancelamento dos retornos anteriores agora filtra a org (antes só filtrava o lead)', async () => {
    const { client, ops } = fakeSupabase([[], []]);
    await scheduleCallbackActivity(client as never, input);
    const cancel = cancelOp(ops)!;
    expect(cancel.filters).toContainEqual(['eq', 'org_id', 'org']);
    expect(cancel.filters).toContainEqual(['eq', 'lead_id', 'lead-1']);
    expect(cancel.filters).toContainEqual(['neq', 'id', 'sa-1']);
  });

  it('CHAVE DESLIGADA: igual a antes — nem lê a coluna nova nem fala com a agenda', async () => {
    const { client, ops } = fakeSupabase([[], []]);
    await scheduleCallbackActivity(client as never, input);
    expect(sync.syncReturnEvent).not.toHaveBeenCalled();
    expect(sync.removeReturnEvent).not.toHaveBeenCalled();
    expect(JSON.stringify(ops)).not.toContain('calendar_event_id');
  });

  it('CHAVE LIGADA: cria o evento do retorno da IA (id do retorno novo) e apaga o dos substituídos que tinham evento', async () => {
    flag.isCallbackCalendarSyncEnabled.mockResolvedValue(true);
    const { client } = fakeSupabase([[], []], { previousReturns: [{ id: 'old-1', calendar_event_id: 'ret000a' }, { id: 'old-2', calendar_event_id: null }] });
    const r = await scheduleCallbackActivity(client as never, input);
    expect(r.id).toBe('sa-1');
    expect(flag.isCallbackCalendarSyncEnabled).toHaveBeenCalledWith({ orgId: 'org', userId: 'u1' });
    expect(sync.removeReturnEvent).toHaveBeenCalledTimes(1);
    expect(sync.removeReturnEvent).toHaveBeenCalledWith(client, 'old-1');
    expect(sync.syncReturnEvent).toHaveBeenCalledTimes(1);
    expect(sync.syncReturnEvent).toHaveBeenCalledWith(client, 'sa-1');
  });

  it('falha ao ler os anteriores (coluna ausente): o retorno é criado, o evento novo tenta, nada é apagado e não lança', async () => {
    flag.isCallbackCalendarSyncEnabled.mockResolvedValue(true);
    const { client } = fakeSupabase([[], []], { previousReturnsError: true });
    await expect(scheduleCallbackActivity(client as never, input)).resolves.toMatchObject({ id: 'sa-1' });
    expect(sync.removeReturnEvent).not.toHaveBeenCalled();
    expect(sync.syncReturnEvent).toHaveBeenCalledTimes(1);
  });

  it('a pausa da cadência e a timeline não dependem da agenda (o serviço da agenda nunca lança, e o retorno já está gravado)', async () => {
    flag.isCallbackCalendarSyncEnabled.mockResolvedValue(true);
    sync.syncReturnEvent.mockResolvedValue({ status: 'failed' });
    const { client } = fakeSupabase([[{ id: 'e1', cadence_id: 'c1' }], []]);
    const r = await scheduleCallbackActivity(client as never, input);
    expect(r).toEqual({ id: 'sa-1', cadencePausedUntil: '2026-11-09T12:00:00.000Z' });
  });
});
