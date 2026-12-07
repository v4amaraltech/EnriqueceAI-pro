import { describe, expect, it } from 'vitest';

import { isExcludedFromFinished } from './finished-cadence-filter';

describe('isExcludedFromFinished', () => {
  it('exclui e-mail automático', () => {
    expect(isExcludedFromFinished({ name: 'Inbound — E-mail (auto)', type: 'auto_email' })).toBe(true);
    expect(isExcludedFromFinished({ name: 'Prospect - Educação', type: 'auto_email' })).toBe(true);
  });

  it('exclui Recovery e Recuperação pelo nome', () => {
    expect(isExcludedFromFinished({ name: 'Recovery', type: 'standard' })).toBe(true);
    expect(isExcludedFromFinished({ name: 'recuperação — Ligação + E-mail', type: 'standard' })).toBe(true);
  });

  it('mantém as cadências do SDR', () => {
    expect(isExcludedFromFinished({ name: 'Inbound 2.0', type: 'standard' })).toBe(false);
    expect(isExcludedFromFinished({ name: 'Prospecção Fria', type: 'standard' })).toBe(false);
    expect(isExcludedFromFinished({ name: null, type: null })).toBe(false);
  });
});
