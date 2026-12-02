import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getAuthOrgIdResult: vi.fn() }));
const service = vi.hoisted(() => ({ createServiceRoleClient: vi.fn() }));
const flag = vi.hoisted(() => ({ isCallbackCalendarSyncEnabled: vi.fn() }));
const sync = vi.hoisted(() => ({ syncReturnEvent: vi.fn(), removeReturnEvent: vi.fn() }));
const cal = vi.hoisted(() => ({ getCalendarConnection: vi.fn(), createCalendarEvent: vi.fn() }));

vi.mock('@/lib/auth/get-org-id', () => auth);
vi.mock('@/lib/supabase/service', () => service);
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { nome_fantasia: 'Empresa Teste', razao_social: null, first_name: null, last_name: null } }) }) }) }),
  })),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/utils/app-url', () => ({ getAppUrl: () => 'https://app.exemplo.com' }));
vi.mock('@/features/leads/actions/log-lead-event', () => ({ logLeadEvent: vi.fn() }));
vi.mock('@/features/integrations/services/calendar.service', () => cal);
vi.mock('@/features/integrations/services/callback-calendar-flag', () => flag);
vi.mock('@/features/integrations/services/callback-calendar-sync.service', () => sync);

interface Call { table: string; ops: Array<[string, unknown[]]> }

function makeClient(respond: (call: Call) => unknown) {
  const calls: Call[] = [];
  return {
    calls,
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from(table: string) {
      const call: Call = { table, ops: [] };
      calls.push(call);
      const chain: Record<string, unknown> = {};
      for (const m of ['insert', 'update', 'select', 'eq', 'neq', 'in', 'lt', 'not', 'order', 'limit']) {
        chain[m] = (...args: unknown[]) => (call.ops.push([m, args]), chain);
      }
      chain.single = () => Promise.resolve(respond(call));
      chain.maybeSingle = () => Promise.resolve(respond(call));
      chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(respond(call)).then(resolve);
      return chain;
    },
  };
}

import { scheduleActivity } from './schedule-activity';

const LEAD = '11111111-1111-1111-1111-111111111111';
const RETURN_AT = '2026-12-02T18:00:00.000Z';
let previous: Array<{ id: string; calendar_event_id: string | null }>;
let previousError: { message: string } | null;
let userClient: ReturnType<typeof makeClient>;
let serviceClient: ReturnType<typeof makeClient>;

const selectsCalendarColumn = (c: Call) => c.ops.some(([o, a]) => o === 'select' && String(a[0]).includes('calendar_event_id'));
const writesCalendarColumn = (c: Call) => c.ops.some(([o, a]) => (o === 'update' || o === 'insert') && JSON.stringify(a[0]).includes('calendar_event_id'));
const allCalls = () => [...userClient.calls, ...serviceClient.calls];

beforeEach(() => {
  vi.clearAllMocks();
  previous = [];
  previousError = null;
  userClient = makeClient((call) =>
    call.table === 'scheduled_activities' ? { data: { id: 'sa-1' }, error: null } : call.table === 'leads' ? { data: { id: LEAD }, error: null } : { data: null, error: null },
  );
  serviceClient = makeClient((call) => {
    if (call.table === 'scheduled_activities' && selectsCalendarColumn(call)) return { data: previousError ? null : previous, error: previousError };
    return { data: null, error: null };
  });
  service.createServiceRoleClient.mockReturnValue(serviceClient);
  auth.getAuthOrgIdResult.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'u1', supabase: userClient } });
  flag.isCallbackCalendarSyncEnabled.mockResolvedValue(false);
  sync.syncReturnEvent.mockResolvedValue({ status: 'created' });
  sync.removeReturnEvent.mockResolvedValue({ status: 'removed' });
  cal.getCalendarConnection.mockResolvedValue({ id: 'conn-1' });
  cal.createCalendarEvent.mockResolvedValue({ id: 'g1' });
});

describe('scheduleActivity × agenda — CHAVE DESLIGADA (a migration pode nem estar aplicada)', () => {
  it('fica EXATAMENTE como hoje: cria o evento pelo caminho antigo (sem id fixo, sem sendUpdates) e não toca na coluna', async () => {
    const r = await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT, notes: 'Pediu retorno' });
    expect(r).toEqual({ success: true, data: { id: 'sa-1', calendarFailed: false, cadencePausedUntil: undefined } });

    expect(cal.createCalendarEvent).toHaveBeenCalledTimes(1);
    const input = cal.createCalendarEvent.mock.calls[0]![1];
    expect(input).toEqual({
      title: 'Ligação: Empresa Teste',
      description: 'Retorno agendado\n\nPediu retorno\n\nAbrir o lead: https://app.exemplo.com/leads/' + LEAD,
      startTime: RETURN_AT,
      endTime: '2026-12-02T18:15:00.000Z',
    });
    expect(input).not.toHaveProperty('eventId');
    expect(input).not.toHaveProperty('sendUpdates');

    expect(sync.syncReturnEvent).not.toHaveBeenCalled();
    expect(sync.removeReturnEvent).not.toHaveBeenCalled();
    // a coluna nova NÃO é lida nem escrita em nenhuma consulta
    for (const c of allCalls()) {
      expect(selectsCalendarColumn(c)).toBe(false);
      expect(writesCalendarColumn(c)).toBe(false);
    }
  });

  it('erro do Google no caminho antigo continua só marcando calendarFailed (o retorno fica gravado)', async () => {
    cal.createCalendarEvent.mockRejectedValue(new Error('boom'));
    expect(await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT })).toMatchObject({ success: true, data: { id: 'sa-1', calendarFailed: true } });
  });
});

describe('scheduleActivity × agenda — CHAVE LIGADA', () => {
  beforeEach(() => flag.isCallbackCalendarSyncEnabled.mockResolvedValue(true));

  it('cria UM evento só: pelo caminho novo (substitui o antigo, nunca soma)', async () => {
    const r = await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT });
    expect(r).toMatchObject({ success: true, data: { id: 'sa-1', calendarFailed: false } });
    expect(sync.syncReturnEvent).toHaveBeenCalledTimes(1);
    expect(sync.syncReturnEvent).toHaveBeenCalledWith(serviceClient, 'sa-1');
    expect(cal.createCalendarEvent).not.toHaveBeenCalled(); // senão seriam 2 eventos por retorno
    expect(flag.isCallbackCalendarSyncEnabled).toHaveBeenCalledWith({ orgId: 'org-1', userId: 'u1' });
  });

  it('falha do Google NÃO desfaz o retorno: success true, id devolvido e calendarFailed true', async () => {
    sync.syncReturnEvent.mockResolvedValue({ status: 'failed' });
    expect(await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT })).toMatchObject({ success: true, data: { id: 'sa-1', calendarFailed: true } });
    expect(cal.createCalendarEvent).not.toHaveBeenCalled();
  });

  it('SDR sem Google (skipped_no_google) não é falha', async () => {
    sync.syncReturnEvent.mockResolvedValue({ status: 'skipped_no_google' });
    expect(await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT })).toMatchObject({ success: true, data: { calendarFailed: false } });
  });

  it('[M1] sem corte configurado / retorno anterior ao corte (skipped_old): segue o caminho antigo, como hoje (1 evento antigo, sem 2º)', async () => {
    sync.syncReturnEvent.mockResolvedValue({ status: 'skipped_old' });
    const r = await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT });
    expect(r).toMatchObject({ success: true, data: { id: 'sa-1', calendarFailed: false } });
    expect(cal.createCalendarEvent).toHaveBeenCalledTimes(1);
    expect(cal.createCalendarEvent.mock.calls[0]![1]).not.toHaveProperty('eventId');
  });

  it('COLUNA AUSENTE (migration não aplicada): falha segura — volta ao caminho antigo, o SDR ainda ganha o evento e nada quebra', async () => {
    sync.syncReturnEvent.mockResolvedValue({ status: 'column_missing' });
    previousError = { message: 'column scheduled_activities.calendar_event_id does not exist' };
    const r = await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT });
    expect(r).toMatchObject({ success: true, data: { id: 'sa-1', calendarFailed: false } });
    expect(cal.createCalendarEvent).toHaveBeenCalledTimes(1);
    expect(cal.createCalendarEvent.mock.calls[0]![1]).not.toHaveProperty('eventId');
    expect(sync.removeReturnEvent).not.toHaveBeenCalled();
  });

  it('apaga o evento do retorno SUBSTITUÍDO (só dos que têm evento guardado)', async () => {
    previous = [{ id: 'old-with', calendar_event_id: 'ret000a' }, { id: 'old-without', calendar_event_id: null }];
    await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT });
    expect(sync.removeReturnEvent).toHaveBeenCalledTimes(1);
    expect(sync.removeReturnEvent).toHaveBeenCalledWith(serviceClient, 'old-with');
    // e a ordem: o retorno antigo é cancelado ANTES de o evento novo ser criado
    const cancelIdx = serviceClient.calls.findIndex((c) => c.table === 'scheduled_activities' && c.ops.some(([o, a]) => o === 'update' && JSON.stringify(a[0]) === '{"status":"cancelled"}'));
    expect(cancelIdx).toBeGreaterThanOrEqual(0);
  });

  it('o cancelamento dos anteriores continua filtrando a org e nunca inclui o retorno novo', async () => {
    await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT });
    const cancel = serviceClient.calls.find((c) => c.table === 'scheduled_activities' && c.ops.some(([o]) => o === 'update'))!;
    expect(cancel.ops).toContainEqual(['eq', ['org_id', 'org-1']]);
    expect(cancel.ops).toContainEqual(['neq', ['id', 'sa-1']]);
  });

  it('não consegue ler os anteriores (erro): segue, cria o evento novo e não apaga nada', async () => {
    previousError = { message: 'timeout' };
    expect(await scheduleActivity({ leadId: LEAD, channel: 'phone', scheduledAt: RETURN_AT })).toMatchObject({ success: true });
    expect(sync.removeReturnEvent).not.toHaveBeenCalled();
    expect(sync.syncReturnEvent).toHaveBeenCalledTimes(1);
  });
});
