import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  kommoAccountMismatch,
  kommoAuthorizeRedirectUri,
  kommoRefreshRedirectUri,
} from './kommo-oauth';

describe('kommoAuthorizeRedirectUri', () => {
  it('usa o host do app (não KOMMO_REDIRECT_URI)', () => {
    expect(kommoAuthorizeRedirectUri('https://enriqueceai.v4companyamaral.com')).toBe(
      'https://enriqueceai.v4companyamaral.com/api/auth/callback/kommo',
    );
    expect(kommoAuthorizeRedirectUri('https://enriqueceai.v4companyamaral.com/')).toBe(
      'https://enriqueceai.v4companyamaral.com/api/auth/callback/kommo',
    );
  });
});

describe('kommoRefreshRedirectUri', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefere redirect_uri persistido nas credenciais', () => {
    expect(
      kommoRefreshRedirectUri(
        { redirect_uri: 'https://app.enriqueceai.com.br/api/auth/callback/kommo' },
        'https://ignored.example/cb',
        'https://enriqueceai.v4companyamaral.com',
      ),
    ).toBe('https://app.enriqueceai.com.br/api/auth/callback/kommo');
  });

  it('cai em KOMMO_REDIRECT_URI quando credenciais antigas não têm redirect_uri', () => {
    expect(
      kommoRefreshRedirectUri(
        {},
        'https://app.enriqueceai.com.br/api/auth/callback/kommo',
        'https://enriqueceai.v4companyamaral.com',
      ),
    ).toBe('https://app.enriqueceai.com.br/api/auth/callback/kommo');
  });

  it('cai no app URL quando não há URI persistido nem env', () => {
    expect(
      kommoRefreshRedirectUri({}, undefined, 'https://enriqueceai.v4companyamaral.com'),
    ).toBe('https://enriqueceai.v4companyamaral.com/api/auth/callback/kommo');
  });
});

describe('kommoAccountMismatch', () => {
  it('rejeita contas diferentes', () => {
    expect(kommoAccountMismatch('v4amaral', 'outra')).toBe(true);
  });

  it('aceita a mesma conta (case-insensitive)', () => {
    expect(kommoAccountMismatch('V4Amaral', 'v4amaral')).toBe(false);
  });

  it('não bloqueia quando um dos lados falta', () => {
    expect(kommoAccountMismatch(undefined, 'v4amaral')).toBe(false);
    expect(kommoAccountMismatch('v4amaral', undefined)).toBe(false);
  });
});
