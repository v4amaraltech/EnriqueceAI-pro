import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { middleware } from './middleware';

const APP_URL = 'http://localhost:3000';
const CANONICAL = 'https://enriqueceai.v4companyamaral.com';
const LEGACY = 'https://app.enriqueceai.com.br';
const SERVICE_KEY = 'test-service-role-key-123';
const CRON = 'cron-token-aaa,cron-token-bbb';

function req(path: string, init?: { method?: string; headers?: Record<string, string> }): NextRequest {
  return new NextRequest(new URL(path, APP_URL), init);
}

function reqOnHost(
  path: string,
  host: string,
  init?: { method?: string; headers?: Record<string, string>; nextUrlHost?: string },
): NextRequest {
  const publicUrl = new URL(path, `https://${host}`);
  // Simulate Coolify/proxy: nextUrl may be an internal bind address while
  // x-forwarded-host carries the public hostname.
  const internalBase = init?.nextUrlHost
    ? `http://${init.nextUrlHost}`
    : publicUrl.origin;
  const internalUrl = new URL(`${publicUrl.pathname}${publicUrl.search}`, internalBase);
  return new NextRequest(internalUrl, {
    method: init?.method,
    headers: {
      host: init?.nextUrlHost ?? host,
      'x-forwarded-host': host,
      'x-forwarded-proto': 'https',
      ...init?.headers,
    },
  });
}

describe('middleware — privileged API default-deny (D1)', () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_APP_URL = APP_URL;
    process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
    process.env.CRON_SECRET = CRON;
  });
  afterAll(() => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.CRON_SECRET;
  });

  it('rejects /api/admin without a Bearer (401)', async () => {
    const res = await middleware(req('/api/admin/check-api4com-config', { method: 'POST' }));
    expect(res.status).toBe(401);
  });

  it('rejects /api/workers with a wrong Bearer (401)', async () => {
    const res = await middleware(
      req('/api/workers/persist-recording', { method: 'POST', headers: { authorization: 'Bearer nope' } }),
    );
    expect(res.status).toBe(401);
  });

  it('allows /api/admin with the service-role Bearer', async () => {
    const res = await middleware(
      req('/api/admin/check-api4com-config', { method: 'POST', headers: { authorization: `Bearer ${SERVICE_KEY}` } }),
    );
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('allows /api/workers with a rotated cron-secret Bearer', async () => {
    const res = await middleware(
      req('/api/workers/transcribe-call', { method: 'POST', headers: { authorization: 'Bearer cron-token-bbb' } }),
    );
    expect(res.status).not.toBe(401);
  });
});

describe('middleware — CSRF hardening (D2)', () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_APP_URL = APP_URL;
  });

  it('allows a cron POST without Origin (Bearer route, skips CSRF)', async () => {
    const res = await middleware(req('/api/cron/meeting-reminders', { method: 'POST' }));
    expect(res.status).not.toBe(403);
  });

  it('blocks a state-changing app request with a foreign Origin (403)', async () => {
    const res = await middleware(
      req('/dashboard', { method: 'POST', headers: { origin: 'https://evil.example.com' } }),
    );
    expect(res.status).toBe(403);
  });

  it('blocks a state-changing app request with NO Origin and NO Referer (403)', async () => {
    const res = await middleware(req('/dashboard', { method: 'POST' }));
    expect(res.status).toBe(403);
  });

  it('accepts a state-changing app request whose Referer is same-origin (Origin absent)', async () => {
    // No Origin, but Referer is the app itself → allowed (falls through to session
    // handling, so not a 403).
    const res = await middleware(
      req('/dashboard', { method: 'POST', headers: { referer: `${APP_URL}/dashboard` } }),
    );
    expect(res.status).not.toBe(403);
  });

  it('accepts the old production Origin during the host cutover', async () => {
    const res = await middleware(
      req('/dashboard', {
        method: 'POST',
        headers: { origin: 'https://app.enriqueceai.com.br' },
      }),
    );
    expect(res.status).not.toBe(403);
  });

  it('accepts the new production Origin during the host cutover', async () => {
    const res = await middleware(
      req('/dashboard', {
        method: 'POST',
        headers: { origin: 'https://enriqueceai.v4companyamaral.com' },
      }),
    );
    expect(res.status).not.toBe(403);
  });
});

describe('middleware — legacy host page redirect', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** Auth redirects are also 307 — assert the Location is the host cutover. */
  function isHostCutoverRedirect(res: Response, pathWithQuery: string): boolean {
    return res.status === 307 && res.headers.get('location') === `${CANONICAL}${pathWithQuery}`;
  }

  it('307s GET page visits from app.enriqueceai.com.br to the same path on the new host', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', CANONICAL);
    const res = await middleware(reqOnHost('/dashboard?tab=hoje', 'app.enriqueceai.com.br'));
    expect(isHostCutoverRedirect(res, '/dashboard?tab=hoje')).toBe(true);
  });

  it('uses x-forwarded-host when nextUrl is an internal Coolify bind address', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', CANONICAL);
    const res = await middleware(
      reqOnHost('/leads/abc', 'app.enriqueceai.com.br', { nextUrlHost: '0.0.0.0:80' }),
    );
    expect(isHostCutoverRedirect(res, '/leads/abc')).toBe(true);
  });

  it('does not host-redirect /api routes (case-insensitive, incl. /API/v2/callback)', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', CANONICAL);
    for (const path of [
      '/api/webhooks/stripe',
      '/api/cron/meeting-reminders',
      '/api/auth/callback/kommo',
      '/api/auth/confirm',
      '/api/health',
      '/api/version',
      '/api/track/open',
      '/API/v2/callback',
    ]) {
      const res = await middleware(reqOnHost(path, 'app.enriqueceai.com.br'));
      const loc = res.headers.get('location');
      expect(loc === null || !loc.startsWith(CANONICAL)).toBe(true);
    }
  });

  it('does not host-redirect non-GET/HEAD requests', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', CANONICAL);
    const res = await middleware(
      reqOnHost('/dashboard', 'app.enriqueceai.com.br', {
        method: 'POST',
        headers: { origin: LEGACY },
      }),
    );
    expect(isHostCutoverRedirect(res, '/dashboard')).toBe(false);
  });

  it('does not host-redirect when already on the canonical host', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', CANONICAL);
    const res = await middleware(reqOnHost('/dashboard', 'enriqueceai.v4companyamaral.com'));
    expect(isHostCutoverRedirect(res, '/dashboard')).toBe(false);
  });

  it('does not host-redirect when NEXT_PUBLIC_APP_URL is not the new host', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', LEGACY);
    const res = await middleware(reqOnHost('/dashboard', 'app.enriqueceai.com.br'));
    expect(isHostCutoverRedirect(res, '/dashboard')).toBe(false);
  });

  it('rejects an unknown Host (no open redirect to canonical)', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', CANONICAL);
    const res = await middleware(reqOnHost('/dashboard', 'evil.example.com'));
    expect(isHostCutoverRedirect(res, '/dashboard')).toBe(false);
  });

  it('also redirects enriqueceai.com.br apex page visits', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', CANONICAL);
    const res = await middleware(reqOnHost('/login', 'enriqueceai.com.br'));
    expect(isHostCutoverRedirect(res, '/login')).toBe(true);
  });
});
