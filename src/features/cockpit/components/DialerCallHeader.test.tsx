import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DialerCallHeader, formatElapsed, initialsOf } from './DialerCallHeader';

type Props = React.ComponentProps<typeof DialerCallHeader>;
const base: Props = {
  empresa: 'Padaria Grão Dourado',
  contato: 'Marina Costa',
  cargo: 'Sócia',
  telefone: '(11) 98765-4321',
  phase: 'in-call',
  startedAt: 1_000_000,
  endedAt: null,
  attemptNo: 1,
  maxAttempts: 3,
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('DialerCallHeader', () => {
  it('mostra avatar de iniciais, empresa e "contato · cargo · telefone"', () => {
    render(<DialerCallHeader {...base} now={() => 1_000_000} />);
    expect(screen.getByTestId('dialer-call-avatar').textContent).toBe('PG');
    expect(screen.getByTestId('dialer-call-empresa').textContent).toBe('Padaria Grão Dourado');
    expect(screen.getByTestId('dialer-call-meta').textContent).toBe('Marina Costa · Sócia · (11) 98765-4321');
    expect(screen.getByTestId('dialer-call-attempt').textContent).toBe('Tentativa 1/3');
  });

  it('chip de estado: só Discando, Em ligação e Ligação encerrada', () => {
    const { rerender } = render(<DialerCallHeader {...base} phase="dialing" startedAt={null} now={() => 0} />);
    expect(screen.getByRole('status').textContent).toBe('Discando');
    rerender(<DialerCallHeader {...base} now={() => 1_000_000} />);
    expect(screen.getByRole('status').textContent).toBe('Em ligação');
    rerender(<DialerCallHeader {...base} phase="ended" endedAt={1_065_000} now={() => 9_999_999} />);
    expect(screen.getByRole('status').textContent).toBe('Ligação encerrada');
    expect(screen.getByTestId('dialer-call-header').textContent).not.toMatch(/tocando|gravando|motor/i);
  });

  it('cronômetro anda a cada 1 s com o relógio injetado; número em aria-hidden e rótulo "duração"', () => {
    let t = 1_000_000;
    const now = () => t;
    render(<DialerCallHeader {...base} now={now} />);
    const timer = screen.getByTestId('dialer-call-timer');
    expect(timer.textContent).toBe('00:00');
    expect(timer.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('duração')).toBeTruthy();
    act(() => {
      t += 3000;
      vi.advanceTimersByTime(3000);
    });
    expect(timer.textContent).toBe('00:03');
    expect(screen.getByTestId('dialer-call-header').textContent).not.toMatch(/conversa/i);
  });

  it('discando mostra 00:00 parado; encerrada congela na duração final', () => {
    const { rerender } = render(<DialerCallHeader {...base} phase="dialing" startedAt={null} now={() => 5_000_000} />);
    expect(screen.getByTestId('dialer-call-timer').textContent).toBe('00:00');
    rerender(<DialerCallHeader {...base} phase="ended" endedAt={1_108_000} now={() => 9_000_000} />);
    expect(screen.getByTestId('dialer-call-timer').textContent).toBe('01:48');
  });

  it('para de contar ao sair de in-call (limpa o intervalo)', () => {
    let t = 1_000_000;
    const { rerender } = render(<DialerCallHeader {...base} now={() => t} />);
    rerender(<DialerCallHeader {...base} phase="ended" endedAt={1_002_000} now={() => t} />);
    act(() => {
      t += 10_000;
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByTestId('dialer-call-timer').textContent).toBe('00:02');
  });

  it('etiqueta e motivo opcionais; sem contato mostra o telefone ou "Sem contato"', () => {
    const { rerender } = render(<DialerCallHeader {...base} tag="callback" motivo="Pediu retorno ontem 15h" now={() => 1_000_000} />);
    expect(screen.getByTestId('dialer-reason-tag').textContent).toBe('Retorno vencido');
    expect(screen.getByText('Pediu retorno ontem 15h')).toBeTruthy();
    rerender(<DialerCallHeader {...base} contato={null} cargo={null} telefone={null} now={() => 1_000_000} />);
    expect(screen.getByTestId('dialer-call-meta').textContent).toBe('Sem contato');
    expect(screen.queryByTestId('dialer-reason-tag')).toBeNull();
  });

  it('nome longo trunca e tem title; não tem botões', () => {
    const empresa = 'Cooperativa Agroindustrial de Produtores Rurais do Vale do Rio Grande Ltda';
    render(<DialerCallHeader {...base} empresa={empresa} now={() => 1_000_000} />);
    const h = screen.getByTestId('dialer-call-empresa');
    expect(h.className).toContain('truncate');
    expect(h.getAttribute('title')).toBe(empresa);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('helpers: iniciais e formato do tempo', () => {
    expect(initialsOf('padaria grão dourado')).toBe('PG');
    expect(initialsOf('  ')).toBe('?');
    expect(formatElapsed(65_000)).toBe('01:05');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
    expect(formatElapsed(-5)).toBe('00:00');
  });
});
