import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { removeContactHoldAction } from '../actions/contact-hold';
import { ContactHoldBanner } from './ContactHoldBanner';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../actions/contact-hold', () => ({ removeContactHoldAction: vi.fn() }));

const hold = { id: 'h1', createdAt: '2026-12-02T01:30:00Z' };

describe('faixa de contato bloqueado', () => {
  it('SDR vê o motivo, com a data em BRT, sem botão', () => {
    render(<ContactHoldBanner hold={hold} isManager={false} />);
    expect(screen.getByRole('alert').textContent).toBe('Contato bloqueado: pediu para sair durante a ligação de 01/12.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('gestor só desbloqueia depois de confirmar', async () => {
    vi.mocked(removeContactHoldAction).mockResolvedValue({ success: true, data: { leadId: 'l1' } });
    render(<ContactHoldBanner hold={hold} isManager />);
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    expect(screen.getByText('Desbloquear este contato? Ele volta a receber ligações e mensagens.')).toBeInTheDocument();
    expect(removeContactHoldAction).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar desbloqueio' }));
    });
    expect(removeContactHoldAction).toHaveBeenCalledWith({ holdId: 'h1' });
    expect(refresh).toHaveBeenCalled();
  });
});
