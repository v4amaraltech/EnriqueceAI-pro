import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  logAudit: vi.fn(),
  guardOn: vi.fn(),
  result: { data: [{ id: 'lead-1' }] as unknown, error: null as unknown },
  updates: [] as Array<{ table: string; values: unknown }>,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: mocks.auth }));
vi.mock('@/lib/audit/audit-log', () => ({ logAudit: mocks.logAudit }));
vi.mock('./log-lead-event', () => ({ logLeadEvent: vi.fn() }));
vi.mock('../services/lead-delete-guard-flag', () => ({ isLeadDeleteGuardOn: mocks.guardOn }));
vi.mock('../services/inbound-recovery.service', () => ({ scheduleInboundRecovery: vi.fn() }));
vi.mock('@/features/cadences/services/webhook-dispatch.service', () => ({ dispatchWebhookEvent: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({ createNotificationsForOrgMembers: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: () => ({ __svc: true }) }));
vi.mock('@/lib/supabase/from', () => ({
  from: (client: { __svc?: boolean }, table: string) => {
    const chain: Record<string, unknown> = {};
    chain.update = (values: unknown) => {
      mocks.updates.push({ table, values });
      return chain;
    };
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.in = () => chain;
    chain.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve(client.__svc ? { data: null, error: null } : mocks.result).then(resolve);
    return chain;
  },
}));

import { archiveLead } from './lead-lifecycle';

const MESSAGE = 'Somente o gestor pode excluir leads.';
const as = (role: 'manager' | 'sdr') =>
  mocks.auth.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'user-1', role, supabase: { __svc: false } } });
const leadUpdates = () => mocks.updates.filter((u) => u.table === 'leads');

describe('archiveLead — só o gestor exclui lead', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updates.length = 0;
    mocks.result = { data: [{ id: 'lead-1' }], error: null };
    mocks.guardOn.mockResolvedValue(true);
  });

  it('SDR: recusa antes de gravar e registra a tentativa só com ids', async () => {
    as('sdr');

    const result = await archiveLead('lead-1');

    expect(result).toEqual({ success: false, error: MESSAGE });
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.logAudit).toHaveBeenCalledWith({
      orgId: 'org-1',
      userId: 'user-1',
      action: 'lead.delete_blocked',
      resourceType: 'lead',
      resourceId: 'lead-1',
      metadata: { fields: ['deleted_at'], layer: 'app' },
    });
  });

  it('gestor: exclui e não consulta a chave', async () => {
    as('manager');

    const result = await archiveLead('lead-1');

    expect(result).toEqual({ success: true, data: undefined });
    expect(leadUpdates()).toHaveLength(1);
    expect(mocks.guardOn).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it('chave lead_delete_guard desligada libera o SDR no app', async () => {
    as('sdr');
    mocks.guardOn.mockResolvedValue(false);

    const result = await archiveLead('lead-1');

    expect(result.success).toBe(true);
    expect(leadUpdates()).toHaveLength(1);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it('falha ao ler a chave (guardOn = true) mantém travado', async () => {
    as('sdr');
    mocks.guardOn.mockResolvedValue(true);

    expect(await archiveLead('lead-1')).toEqual({ success: false, error: MESSAGE });
    expect(mocks.updates).toHaveLength(0);
  });

  it('erro 42501 do trigger vira a mensagem amigável e é registrado', async () => {
    as('manager');
    mocks.result = { data: null, error: { code: '42501', message: 'Somente o gestor pode excluir ou restaurar leads' } };

    const result = await archiveLead('lead-1');

    expect(result).toEqual({ success: false, error: MESSAGE });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'lead.delete_blocked', metadata: { fields: ['deleted_at'], layer: 'db' } }));
  });

  it('42501 de outra causa (RLS) não vira a mensagem da trava', async () => {
    as('manager');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.result = { data: null, error: { code: '42501', message: 'new row violates row-level security policy for table "leads"' } };

    const result = await archiveLead('lead-1');

    expect(result).toEqual({ success: false, error: 'Erro ao arquivar lead' });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
