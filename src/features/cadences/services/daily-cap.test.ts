import { describe, expect, it } from 'vitest';

import { effectiveDailyCap } from './daily-cap';

const now = new Date('2026-09-21T12:00:00-03:00');

describe('effectiveDailyCap', () => {
  it('rampa 10 → 40 → 80 pela idade da conexão; explícito e pausa vencem', () => {
    expect(effectiveDailyCap({ dailyCap: null, connectedAt: '2026-09-20', pausedReason: null, now })).toBe(10);
    expect(effectiveDailyCap({ dailyCap: null, connectedAt: '2026-09-10', pausedReason: null, now })).toBe(40);
    expect(effectiveDailyCap({ dailyCap: null, connectedAt: '2026-08-01', pausedReason: null, now })).toBe(80);
    expect(effectiveDailyCap({ dailyCap: 25, connectedAt: '2026-08-01', pausedReason: null, now })).toBe(25);
    expect(effectiveDailyCap({ dailyCap: 80, connectedAt: '2026-08-01', pausedReason: 'bounce alto', now })).toBe(0);
  });
});
