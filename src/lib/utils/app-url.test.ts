import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  APP_TRANSITION_HOSTS,
  CANONICAL_APP_HOST,
  DEFAULT_APP_URL,
  getAllowedAppOrigins,
  getAppUrl,
  getRequestPublicHost,
  isAllowedAppHost,
  isLegacyPageHost,
  LEGACY_PAGE_HOSTS,
} from './app-url';

describe('getAppUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefers NEXT_PUBLIC_APP_URL', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://custom.example');
    expect(getAppUrl()).toBe('https://custom.example');
  });

  it('defaults to the new production host when NODE_ENV=production', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(getAppUrl()).toBe(DEFAULT_APP_URL);
    expect(DEFAULT_APP_URL).toBe('https://enriqueceai.v4companyamaral.com');
  });

  it('defaults to localhost outside production', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '');
    vi.stubEnv('NODE_ENV', 'test');
    expect(getAppUrl()).toBe('http://localhost:3000');
  });
});

describe('transition host allowlist', () => {
  it('includes old and new hosts only (no wildcards)', () => {
    expect(APP_TRANSITION_HOSTS).toContain('enriqueceai.v4companyamaral.com');
    expect(APP_TRANSITION_HOSTS).toContain('app.enriqueceai.com.br');
    expect(isAllowedAppHost('evil.example.com')).toBe(false);
    expect(isAllowedAppHost('enriqueceai.v4companyamaral.com')).toBe(true);
  });

  it('exposes https origins for CSRF checks', () => {
    const origins = getAllowedAppOrigins();
    expect(origins.has('https://enriqueceai.v4companyamaral.com')).toBe(true);
    expect(origins.has('https://app.enriqueceai.com.br')).toBe(true);
    expect(origins.has('https://evil.example.com')).toBe(false);
  });

  it('marks only pre-cutover hosts as legacy page hosts', () => {
    expect(LEGACY_PAGE_HOSTS).toContain('app.enriqueceai.com.br');
    expect(isLegacyPageHost('app.enriqueceai.com.br')).toBe(true);
    expect(isLegacyPageHost(CANONICAL_APP_HOST)).toBe(false);
    expect(isLegacyPageHost('evil.example.com')).toBe(false);
  });
});

describe('getRequestPublicHost', () => {
  it('prefers the first x-forwarded-host value over Host', () => {
    const headers = new Headers({
      host: '0.0.0.0:80',
      'x-forwarded-host': 'app.enriqueceai.com.br, proxy.internal',
    });
    expect(getRequestPublicHost(headers)).toBe('app.enriqueceai.com.br');
  });

  it('falls back to Host and strips the port', () => {
    expect(getRequestPublicHost(new Headers({ host: 'enriqueceai.v4companyamaral.com:443' }))).toBe(
      'enriqueceai.v4companyamaral.com',
    );
  });

  it('returns null when no host headers are present', () => {
    expect(getRequestPublicHost(new Headers())).toBeNull();
  });
});
