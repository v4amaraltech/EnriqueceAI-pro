import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DialerGoalRing } from './DialerGoalRing';

const ring = () => screen.getByTestId('dialer-goal-ring');

describe('DialerGoalRing', () => {
  it('role=img com o texto "N de M ligações"', () => {
    render(<DialerGoalRing value={87} max={400} />);
    expect(screen.getByRole('img', { name: '87 de 400 ligações' })).toBeTruthy();
    expect(ring().getAttribute('data-pct')).toBe('22');
  });

  it('limites: 0, 200 e 400', () => {
    const { rerender } = render(<DialerGoalRing value={0} max={400} />);
    expect(ring().getAttribute('data-pct')).toBe('0');
    rerender(<DialerGoalRing value={200} max={400} />);
    expect(ring().getAttribute('data-pct')).toBe('50');
    rerender(<DialerGoalRing value={400} max={400} />);
    expect(ring().getAttribute('data-pct')).toBe('100');
  });

  it('acima do teto trava o arco em 100%, mas o texto mostra o valor real', () => {
    render(<DialerGoalRing value={450} max={400} />);
    expect(ring().getAttribute('data-pct')).toBe('100');
    expect(ring().getAttribute('aria-label')).toBe('450 de 400 ligações');
  });

  it('valores inválidos viram 0 sem quebrar', () => {
    render(<DialerGoalRing value={Number.NaN} max={0} />);
    expect(ring().getAttribute('data-pct')).toBe('0');
    expect(ring().getAttribute('aria-label')).toBe('0 de 0 ligações');
  });
});
