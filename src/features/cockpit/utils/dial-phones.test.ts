import { describe, expect, it } from 'vitest';

import { isPhoneFlagged, toDialDigits } from './dial-phones';

describe('toDialDigits', () => {
  it('normaliza máscara, +55 e texto solto para o número nacional (10 ou 11 dígitos)', () => {
    expect(toDialDigits('(11) 99999-0000')).toBe('11999990000');
    expect(toDialDigits('+55 11 99999-0000')).toBe('11999990000');
    expect(toDialDigits('5511999990000')).toBe('11999990000');
    expect(toDialDigits('1133330000')).toBe('1133330000');
    expect(toDialDigits('551133330000')).toBe('1133330000');
  });

  it('aceita { numero }', () => {
    expect(toDialDigits({ tipo: 'celular', numero: '(11) 99999-0000' })).toBe('11999990000');
  });

  it('lixo, curto, longo ou vazio: null', () => {
    for (const bad of [null, undefined, '', 'abc', '12345', '551199', '119999900001234', 42, {}, { numero: 5 }]) expect(toDialDigits(bad)).toBeNull();
  });
});

describe('isPhoneFlagged', () => {
  it('mesmo número com ou sem nono dígito, com ou sem +55 e com máscara conta como o mesmo', () => {
    const flagged = ['11999990000'];
    for (const p of ['11999990000', '(11) 99999-0000', '+55 11 99999-0000', '1199990000', '551199990000']) expect(isPhoneFlagged(p, flagged)).toBe(true);
    expect(isPhoneFlagged('1199990000', ['11999990000'])).toBe(true);
    expect(isPhoneFlagged('11999990000', ['1199990000'])).toBe(true);
  });

  it('outro número, lista vazia ou telefone vazio/inválido: false', () => {
    expect(isPhoneFlagged('11988887777', ['11999990000'])).toBe(false);
    expect(isPhoneFlagged('11999990000', [])).toBe(false);
    expect(isPhoneFlagged(null, ['11999990000'])).toBe(false);
    expect(isPhoneFlagged('123', ['11999990000'])).toBe(false);
  });
});
