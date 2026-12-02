import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getAuthOrgIdResult: vi.fn() }));
const service = vi.hoisted(() => ({ createServiceRoleClient: vi.fn() }));
const flag = vi.hoisted(() => ({ isCallbackCalendarSyncEnabled: vi.fn() }));
const sync = vi.hoisted(() => ({ syncReturnEvent: vi.fn() }));

vi.mock('@/lib/auth/get-org-id', () => auth);
vi.mock('@/lib/supabase/service', () => service);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/features/leads/actions/log-lead-event', () => ({ logLeadEvent: vi.fn() }));
vi.mock('@/features/integrations/services/callback-calendar-flag', () => flag);
vi.mock('@/features/integrations/services/callback-calendar-sync.service', () => sync);

import { postponeScheduledActivity } from './complete-scheduled-activity';

const ID = '11111111-1111-4111-8111-111111111111';
const updates: Array<Record<string, unknown>> = [];
const serviceClient = { tag: 'service' };

function userClient(updateError: { message: string } | null = null) {
  return {
    from: () => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.update = (v: Record<string, unknown>) => (updates.push(v), b);
      b.maybeSingle = () => Promise.resolve({ data: { lead_id: 'lead-1', channel: 'phone' }, error: null });
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: null, error: updateError }).then(ok, ko);
      return b;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  updates.length = 0;
  service.createServiceRoleClient.mockReturnValue(serviceClient);
  auth.getAuthOrgIdResult.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'u1', supabase: userClient() } });
  flag.isCallbackCalendarSyncEnabled.mockResolvedValue(false);
  sync.syncReturnEvent.mockResolvedValue({ status: 'updated' });
});

describe('postponeScheduledActivity × agenda', () => {
  it('CHAVE DESLIGADA: adia como hoje e não toca na agenda nem na coluna', async () => {
    expect(await postponeScheduledActivity(ID)).toEqual({ success: true, data: undefined });
    expect(updates).toHaveLength(1);
    expect(Object.keys(updates[0]!)).toEqual(['scheduled_at']);
    expect(sync.syncReturnEvent).not.toHaveBeenCalled();
  });

  it('CHAVE LIGADA: depois do adiamento o evento vai para o horário novo (PATCH pelo serviço de sincronização)', async () => {
    flag.isCallbackCalendarSyncEnabled.mockResolvedValue(true);
    expect(await postponeScheduledActivity(ID)).toEqual({ success: true, data: undefined });
    expect(flag.isCallbackCalendarSyncEnabled).toHaveBeenCalledWith({ orgId: 'org-1', userId: 'u1' });
    expect(sync.syncReturnEvent).toHaveBeenCalledTimes(1);
    // com a org da SESSÃO: o UUID de um retorno de outra org não é ressincronizado
    expect(sync.syncReturnEvent).toHaveBeenCalledWith(serviceClient, ID, { orgId: 'org-1' });
  });

  it('o adiamento é gravado ANTES de sincronizar e falha do Google não desfaz nada', async () => {
    flag.isCallbackCalendarSyncEnabled.mockResolvedValue(true);
    sync.syncReturnEvent.mockResolvedValue({ status: 'failed' });
    expect(await postponeScheduledActivity(ID)).toEqual({ success: true, data: undefined });
    expect(updates).toHaveLength(1);
  });

  it('se o adiamento falhar no banco, a agenda nem é tocada', async () => {
    flag.isCallbackCalendarSyncEnabled.mockResolvedValue(true);
    auth.getAuthOrgIdResult.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'u1', supabase: userClient({ message: 'x' }) } });
    expect(await postponeScheduledActivity(ID)).toMatchObject({ success: false });
    expect(sync.syncReturnEvent).not.toHaveBeenCalled();
  });
});
