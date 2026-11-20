import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DialerQueuePreview, type DialerQueueItem, type DialerQueueOutside } from './DialerQueuePreview';

const outside: DialerQueueOutside = { attempts: 0, gap: 0, nextReleaseAt: null, talkedToday: 0, hold: 0 };

function items(n: number): DialerQueueItem[] {
  return Array.from({ length: n }, (_, i) => ({
    leadId: `l${i}`,
    empresa: `Empresa ${i + 1}`,
    contato: `Contato ${i + 1}`,
    tag: (['callback', 'hot', 'base', 'recovery'] as const)[i % 4]!,
    motivo: `motivo ${i + 1}`,
    tentativasHoje: i % 3,
  }));
}

describe('DialerQueuePreview', () => {
  it('mostra 5 linhas e "Ver mais" até 20', () => {
    render(<DialerQueuePreview ordered={items(30)} outside={outside} />);
    expect(screen.getAllByTestId('dialer-queue-item')).toHaveLength(5);
    fireEvent.click(screen.getByTestId('dialer-queue-more'));
    expect(screen.getAllByTestId('dialer-queue-item')).toHaveLength(20);
    expect(screen.getByTestId('dialer-queue-more').textContent).toBe('Ver menos');
    fireEvent.click(screen.getByTestId('dialer-queue-more'));
    expect(screen.getAllByTestId('dialer-queue-item')).toHaveLength(5);
  });

  it('sem "Ver mais" quando cabe em 5', () => {
    render(<DialerQueuePreview ordered={items(3)} outside={outside} />);
    expect(screen.queryByTestId('dialer-queue-more')).toBeNull();
  });

  it('etiquetas com texto, nunca "Frio"', () => {
    render(<DialerQueuePreview ordered={items(4)} outside={outside} />);
    const tags = screen.getAllByTestId('dialer-reason-tag').map((t) => t.textContent);
    expect(tags).toEqual(['Retorno vencido', 'Quente', 'Base', 'Recuperação']);
    expect(screen.getByTestId('dialer-queue-preview').textContent).not.toContain('Frio');
  });

  it('linha mostra empresa, contato e motivo; nome longo trunca', () => {
    render(<DialerQueuePreview ordered={[{ ...items(1)[0]!, empresa: 'Cooperativa Agroindustrial de Produtores Rurais do Vale do Rio Grande Ltda' }]} outside={outside} />);
    const row = screen.getByTestId('dialer-queue-item');
    expect(row.textContent).toContain('Contato 1 · motivo 1');
    expect(row.querySelector('.truncate')).toBeTruthy();
  });

  it('Fora da fila: só contagens e o próximo horário (BRT), sem nomes', () => {
    render(<DialerQueuePreview ordered={items(1)} outside={{ attempts: 12, gap: 3, nextReleaseAt: '2026-11-16T17:30:00Z', talkedToday: 7, hold: 2 }} />);
    const t = screen.getByTestId('dialer-queue-outside').textContent ?? '';
    expect(t).toContain('12 com as tentativas do dia feitas');
    expect(t).toContain('3 no intervalo entre ligações');
    expect(t).toContain('7 já conversaram hoje');
    expect(t).toContain('2 em bloqueio de contato');
    expect(t).toContain('Próxima liberação às 14:30');
    expect(t).not.toContain('Empresa');
  });

  it('sem nada fora da fila, a linha não aparece', () => {
    render(<DialerQueuePreview ordered={items(1)} outside={outside} />);
    expect(screen.queryByTestId('dialer-queue-outside')).toBeNull();
  });

  it('Atualizar chama onRefresh e fica desabilitado carregando', () => {
    const onRefresh = vi.fn();
    const { rerender } = render(<DialerQueuePreview ordered={items(1)} outside={outside} onRefresh={onRefresh} />);
    fireEvent.click(screen.getByTestId('dialer-queue-refresh'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    rerender(<DialerQueuePreview ordered={items(1)} outside={outside} onRefresh={onRefresh} loading />);
    expect((screen.getByTestId('dialer-queue-refresh') as HTMLButtonElement).disabled).toBe(true);
  });

  it('estados vazio, carregando e erro', () => {
    const { rerender } = render(<DialerQueuePreview ordered={[]} outside={outside} />);
    expect(screen.getByTestId('dialer-queue-empty').textContent).toBe('Nenhum lead na fila agora.');
    rerender(<DialerQueuePreview ordered={[]} outside={outside} loading />);
    expect(screen.getByTestId('dialer-queue-loading')).toBeTruthy();
    expect(screen.getByTestId('dialer-queue-preview').getAttribute('aria-busy')).toBe('true');
    rerender(<DialerQueuePreview ordered={[]} outside={outside} error="Não consegui carregar a fila." onRefresh={() => undefined} />);
    expect(screen.getByRole('alert').textContent).toBe('Não consegui carregar a fila.');
    expect(screen.queryByTestId('dialer-queue-empty')).toBeNull();
    expect(screen.getByTestId('dialer-queue-refresh')).toBeTruthy();
  });
});
