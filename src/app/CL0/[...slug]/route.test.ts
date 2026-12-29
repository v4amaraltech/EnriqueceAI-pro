import { afterEach, describe, expect, it } from 'vitest';

import { GET } from './route';

describe('CL0 click-tracking redirect', () => {
  const prev = process.env.NEXT_PUBLIC_APP_URL;

  afterEach(() => {
    if (prev === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = prev;
  });

  it('allows the new production host', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://enriqueceai.v4companyamaral.com';
    const target = encodeURIComponent('https://enriqueceai.v4companyamaral.com/feedback/abc');
    const res = await GET(new Request(`https://enriqueceai.v4companyamaral.com/CL0/${target}/id/hash`));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://enriqueceai.v4companyamaral.com/feedback/abc');
  });

  it('still allows the old host during transition', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://enriqueceai.v4companyamaral.com';
    const target = encodeURIComponent('https://app.enriqueceai.com.br/leads/1');
    const res = await GET(new Request(`https://enriqueceai.v4companyamaral.com/CL0/${target}/id/hash`));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://app.enriqueceai.com.br/leads/1');
  });

  it('rejects an open-redirect to an unknown host', async () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://enriqueceai.v4companyamaral.com';
    const target = encodeURIComponent('https://evil.example.com/phish');
    const res = await GET(new Request(`https://enriqueceai.v4companyamaral.com/CL0/${target}/id/hash`));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://enriqueceai.v4companyamaral.com/');
  });
});
