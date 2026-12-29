import { afterEach, describe, expect, it } from 'vitest';

import { getPlatformEmailDomain, getPlatformFromEmail } from './platform-email';

describe('platform email sender', () => {
  const prev = process.env.PLATFORM_EMAIL_FROM;

  afterEach(() => {
    if (prev === undefined) delete process.env.PLATFORM_EMAIL_FROM;
    else process.env.PLATFORM_EMAIL_FROM = prev;
  });

  it('defaults to noreply@v4companyamaral.com with EnriqueceAI display name', () => {
    delete process.env.PLATFORM_EMAIL_FROM;
    expect(getPlatformFromEmail()).toBe('EnriqueceAI <noreply@v4companyamaral.com>');
    expect(getPlatformEmailDomain()).toBe('v4companyamaral.com');
  });

  it('accepts a bare address override and keeps the display name', () => {
    process.env.PLATFORM_EMAIL_FROM = 'alerts@v4companyamaral.com';
    expect(getPlatformFromEmail()).toBe('EnriqueceAI <alerts@v4companyamaral.com>');
    expect(getPlatformEmailDomain()).toBe('v4companyamaral.com');
  });

  it('accepts a full Name <addr> override as-is', () => {
    process.env.PLATFORM_EMAIL_FROM = 'Ops <ops@example.com>';
    expect(getPlatformFromEmail()).toBe('Ops <ops@example.com>');
    expect(getPlatformEmailDomain()).toBe('example.com');
  });
});
