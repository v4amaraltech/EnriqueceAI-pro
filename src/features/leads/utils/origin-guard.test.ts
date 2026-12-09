import { describe, expect, it } from 'vitest';

import { isOriginValueChange } from './origin-guard';

describe('isOriginValueChange', () => {
  it.each([[null], [undefined], [''], ['   ']])('atual vazio (%j): preencher não é mudança', (current) => {
    expect(isOriginValueChange(current, 'Indicação')).toBe(false);
  });

  it.each([
    ['Outbound', 'Blackbox'],
    ['Indicação', 'Evento'],
    ['Indicação', ''],
    ['Indicação', null],
  ])('atual %j → %j é mudança', (current, next) => {
    expect(isOriginValueChange(current, next)).toBe(true);
  });

  it.each([
    ['Apollo', 'apollo'],
    ['Indicação', 'indicacao'],
    ['Outbound', ' Outbound '],
    ['Outbound', 'Outbound'],
  ])('atual %j → %j é o mesmo valor', (current, next) => {
    expect(isOriginValueChange(current, next)).toBe(false);
  });
});
