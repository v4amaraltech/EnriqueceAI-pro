import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ verifyServiceRole: vi.fn(), verifyCronSecret: vi.fn() }));
const svc = vi.hoisted(() => ({ runCallbackCalendarSync: vi.fn() }));

vi.mock('@/lib/auth/verify-service-role', () => ({ verifyServiceRole: auth.verifyServiceRole }));
vi.mock('@/lib/auth/verify-cron-secret', () => ({ verifyCronSecret: auth.verifyCronSecret }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn(() => ({ tag: 'service' })) }));
vi.mock('@/features/integrations/services/callback-calendar-sync.service', () => svc);

import { GET, POST } from './route';

const req = () => new Request('http://localhost/api/workers/sync-callback-calendar', { method: 'POST' });
const summary = { created: 2, updated: 0, removed: 1, skipped_no_google: 3, failed: 0, column_missing: false };

beforeEach(() => {
  vi.clearAllMocks();
  auth.verifyServiceRole.mockReturnValue(false);
  auth.verifyCronSecret.mockReturnValue(false);
  svc.runCallbackCalendarSync.mockResolvedValue(summary);
});

describe('/api/workers/sync-callback-calendar', () => {
  it('401 sem segredo e sem service role: nada é executado', async () => {
    const res = await POST(req());
    expect(res.status).toBe(401);
    expect(svc.runCallbackCalendarSync).not.toHaveBeenCalled();
  });

  it('com o segredo do cron (ou service role): roda a rotina e responde só com as contagens', async () => {
    auth.verifyCronSecret.mockReturnValue(true);
    const res = await POST(req());
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ job: 'sync-callback-calendar', ...summary });
    expect(typeof body.checked_at).toBe('string');
    expect(svc.runCallbackCalendarSync).toHaveBeenCalledTimes(1);
    expect(svc.runCallbackCalendarSync.mock.calls[0]![0]).toEqual({ tag: 'service' });
    expect(svc.runCallbackCalendarSync.mock.calls[0]![1]).toBeInstanceOf(Date);

    auth.verifyCronSecret.mockReturnValue(false);
    auth.verifyServiceRole.mockReturnValue(true);
    expect((await GET(req())).status).toBe(200);
  });

  it('coluna ausente (migration não aplicada): responde 200 com column_missing e não derruba o job', async () => {
    auth.verifyCronSecret.mockReturnValue(true);
    svc.runCallbackCalendarSync.mockResolvedValue({ ...summary, created: 0, removed: 0, column_missing: true });
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ column_missing: true, created: 0 });
  });
});
