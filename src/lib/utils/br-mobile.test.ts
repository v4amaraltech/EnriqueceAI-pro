import { describe, expect, it } from 'vitest';

import { celularBr, escolherCelular } from './br-mobile';

describe('celularBr / escolherCelular', () => {
  it('só celular brasileiro', () => {
    expect(celularBr('+55 11 90000-0000')).toBe('5511900000000');
    expect(celularBr('(11) 90000-0000')).toBe('5511900000000');
    expect(celularBr('+55 11 3456-7890')).toBeNull();
    expect(celularBr('+90 533 412 8797')).toBeNull();
    expect(celularBr(null)).toBeNull();
  });

  it('primeiro celular entre o principal e a lista', () => {
    expect(escolherCelular('+55 11 3456-7890', [{ tipo: 'celular', numero: '+55 21 99876-5432' }])).toBe('5521998765432');
    expect(escolherCelular(null, [])).toBeNull();
  });
});
