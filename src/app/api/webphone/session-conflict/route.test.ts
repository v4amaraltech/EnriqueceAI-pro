import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  auth: vi.fn(),
  logAudit: vi.fn(),
  filters: [] as Array<[string, unknown]>,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: mocks.auth }));
vi.mock('@/lib/audit/audit-log', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: () => ({}) }));
vi.mock('@/lib/supabase/from', () => ({
  from: () => {
    const chain = {
      select: () => chain,
      eq: (k: string, v: unknown) => {
        mocks.filters.push([k, v]);
        return chain;
      },
      maybeSingle: async () => ({ data: { ramal: '1001' } }),
    };
    return chain;
  },
}));

import { POST } from './route';

const CALL_ID = '6f1c2a3e-0000-4000-8000-000000000031';
const post = (body: unknown) =>
  POST(new Request('http://localhost/api/webphone/session-conflict', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));

describe('POST /api/webphone/session-conflict', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.filters.length = 0;
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mocks.auth.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'user-1' } });
  });

  it('sem sessão: 401 e nada gravado', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });

    expect((await post({ event: 'ack' })).status).toBe(401);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it('grava o conflito com org, usuário e ramal da sessão, ignorando o que vier no corpo', async () => {
    const res = await post({
      event: 'conflict',
      kind: 'extension_answered',
      callId: CALL_ID,
      orgId: 'org-de-outro',
      userId: 'outro',
      ramal: '9999',
      phone: '11999990000',
    });

    expect(res.status).toBe(204);
    expect(mocks.filters).toEqual([['org_id', 'org-1'], ['user_id', 'user-1']]);
    expect(mocks.logAudit).toHaveBeenCalledWith({
      orgId: 'org-1',
      userId: 'user-1',
      action: 'webphone.session_conflict',
      resourceType: 'webphone',
      resourceId: CALL_ID,
      metadata: { kind: 'extension_answered', ramal: '1001', callId: CALL_ID },
    });
  });

  it('grava o "Já desativei" com a ação de ack', async () => {
    expect((await post({ event: 'ack' })).status).toBe(204);
    expect(mocks.logAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'webphone.session_conflict_ack', metadata: { ramal: '1001' } }),
    );
  });

  it.each([
    ['json quebrado', '{'],
    ['tipo desconhecido', { event: 'conflict', kind: 'other_tab' }],
    ['id que não é uuid', { event: 'ack', callId: '11999990000' }],
    ['sem event', {}],
  ])('corpo inválido (%s): 400', async (_name, body) => {
    expect((await post(body)).status).toBe(400);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it('usuário sem organização ativa: 403', async () => {
    mocks.auth.mockResolvedValue({ success: false, error: 'Organização não encontrada' });

    expect((await post({ event: 'ack' })).status).toBe(403);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
