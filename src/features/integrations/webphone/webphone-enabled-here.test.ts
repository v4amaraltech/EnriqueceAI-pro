import { describe, expect, it } from 'vitest';

import { initialWebphoneState, webphoneEnabledHere } from './webphone-state';

describe('webphoneEnabledHere', () => {
  it.each([
    ['desligado', { registration: 'disabled' }, false],
    ['conectando', { registration: 'connecting' }, true],
    ['registrado', { registration: 'registered' }, true],
    ['sem conexão', { registration: 'disconnected' }, true],
    ['outra aba assumiu (UA parado)', { registration: 'disabled', sessionConflict: 'other_tab' }, true],
  ] as const)('%s', (_name, patch, expected) => {
    expect(webphoneEnabledHere({ ...initialWebphoneState, ...patch })).toBe(expected);
  });
});
