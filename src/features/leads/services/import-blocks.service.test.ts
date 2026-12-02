import { describe, expect, it } from 'vitest';

import { findImportBlock, type ImportBlockData } from './import-blocks.service';

const data = (over: Partial<ImportBlockData> = {}): ImportBlockData => ({
  cnpjs: new Set(),
  phones: new Set(),
  emails: new Set(),
  suppressed: new Set(),
  blacklistedDomains: new Set(),
  ...over,
});

describe('findImportBlock', () => {
  it('nada carregado: ninguém é bloqueado', () => {
    expect(findImportBlock(data(), { cnpj: '11222333000181', emails: ['a@x.com'], phones: ['11999998888'] })).toBeNull();
  });

  it('CNPJ com máscara casa com o CNPJ do lead bloqueado', () => {
    expect(findImportBlock(data({ cnpjs: new Set(['11222333000181']) }), { cnpj: '11.222.333/0001-81' })).toBe('contact_blocked');
  });

  it('telefone casa com e sem o nono dígito, com e sem +55 e com máscara', () => {
    const held = data({ phones: new Set(['11999998888', '1199998888', '5511999998888', '551199998888']) });
    for (const p of ['(11) 99999-8888', '+55 11 99999-8888', '1199998888', '5511999998888']) {
      expect(findImportBlock(held, { phones: [p] })).toBe('contact_blocked');
    }
    expect(findImportBlock(held, { phones: ['(11) 98888-7777'] })).toBeNull();
  });

  it('e-mail do bloqueado casa sem diferenciar caixa nem espaços', () => {
    expect(findImportBlock(data({ emails: new Set(['a@x.com']) }), { emails: ['  A@X.com '] })).toBe('contact_blocked');
  });

  it('descadastro e blacklist têm motivo próprio; bloqueio de contato vence os dois', () => {
    const d = data({ suppressed: new Set(['s@x.com']), blacklistedDomains: new Set(['ruim.com']), emails: new Set(['b@x.com']) });
    expect(findImportBlock(d, { emails: ['S@x.com'] })).toBe('email_suppressed');
    expect(findImportBlock(d, { emails: ['fulano@RUIM.com'] })).toBe('email_blacklisted');
    expect(findImportBlock(d, { emails: ['b@x.com', 's@x.com'] })).toBe('contact_blocked');
  });

  it('domínio parecido não é blacklist (só o domínio exato do e-mail)', () => {
    expect(findImportBlock(data({ blacklistedDomains: new Set(['ruim.com']) }), { emails: ['a@naoruim.com', 'b@ruim.com.br'] })).toBeNull();
  });

  it('valores vazios ou nulos são ignorados', () => {
    expect(findImportBlock(data({ emails: new Set(['']) }), { emails: [null, undefined, '  '], phones: [null, ''] })).toBeNull();
  });
});

describe('provedores gratuitos (M3)', () => {
  it('a lista cobre os provedores comuns e compara o domínio exato, sem caixa', async () => {
    const { isFreeEmailProviderDomain } = await import('../utils/free-email-providers');
    for (const d of ['gmail.com', 'HOTMAIL.com', 'outlook.com', 'yahoo.com', 'yahoo.com.br', 'uol.com.br', 'bol.com.br', 'icloud.com', 'live.com', 'terra.com.br', 'globo.com', 'ig.com.br']) {
      expect(isFreeEmailProviderDomain(d)).toBe(true);
    }
    expect(isFreeEmailProviderDomain('empresa.com.br')).toBe(false);
    expect(isFreeEmailProviderDomain('meugmail.com')).toBe(false);
  });
});

