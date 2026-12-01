import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  enrollLeads: vi.fn(),
  switchLeadsCadence: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: m.toast }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/features/cadences/actions/manage-cadences', () => ({
  enrollLeads: m.enrollLeads,
  switchLeadsCadence: m.switchLeadsCadence,
}));
vi.mock('../actions/fetch-active-cadences', () => ({
  fetchActiveCadences: vi.fn().mockResolvedValue({
    success: true,
    data: [
      { id: 'c1', name: 'Cadência B', total_steps: 3 },
      {
        id: 'c2',
        name: 'Cadência automática',
        total_steps: 2,
        auto_send: { email: true, whatsapp: false, firstStep: 1, immediate: true },
      },
    ],
  }),
}));

import { EnrollInCadenceDialog } from './EnrollInCadenceDialog';

const skip = (id: string) => `Lead ${id}: já está na cadência "Cadência A"`;

async function enrollWith(data: { enrolled: number; errors: string[] }, leadIds = ['L1', 'L2']) {
  m.enrollLeads.mockResolvedValue({ success: true, data });
  render(<EnrollInCadenceDialog open onOpenChange={vi.fn()} leadIds={leadIds} />);
  await userEvent.click(await screen.findByText(/Cadência B/));
  await waitFor(() => expect(m.enrollLeads).toHaveBeenCalled());
}

describe('EnrollInCadenceDialog — aviso de pulados', () => {
  beforeEach(() => vi.clearAllMocks());

  it('1 pulado e nenhum inscrito', async () => {
    await enrollWith({ enrolled: 0, errors: [skip('L1')] }, ['L1']);
    await waitFor(() =>
      expect(m.toast.error).toHaveBeenCalledWith('1 lead pulado: já está em outra cadência (Cadência A)'),
    );
  });

  it('vários pulados com alguns inscritos', async () => {
    await enrollWith({ enrolled: 1, errors: [skip('L1'), skip('L2')] }, ['L1', 'L2', 'L3']);
    await waitFor(() =>
      expect(m.toast.warning).toHaveBeenCalledWith('2 leads pulados: já estão em outra cadência (Cadência A)'),
    );
  });

  it('erro que não é de pulado mantém o toast atual', async () => {
    await enrollWith({ enrolled: 0, errors: ['Lead L1: não encontrado'] }, ['L1']);
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith('Lead L1: não encontrado'));
  });
});

describe('EnrollInCadenceDialog — cadência que envia sozinha', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.enrollLeads.mockResolvedValue({ success: true, data: { enrolled: 2, errors: [] } });
  });

  async function pickAuto(leadIds: string[]) {
    render(<EnrollInCadenceDialog open onOpenChange={vi.fn()} leadIds={leadIds} />);
    await userEvent.click(await screen.findByText(/Cadência automática/));
  }

  it('mostra o que envia e quantos, e só inscreve ao confirmar', async () => {
    await pickAuto(['L1', 'L2']);
    expect(m.enrollLeads).not.toHaveBeenCalled();
    expect(screen.getByText('e-mail')).toBeInTheDocument();
    expect(screen.getByText(/poucos minutos/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar envio para 2 leads' }));
    await waitFor(() =>
      expect(m.enrollLeads).toHaveBeenCalledWith('c2', ['L1', 'L2'], 'active', {
        confirmAutoSend: true,
      }),
    );
  });

  it('Voltar não inscreve ninguém', async () => {
    await pickAuto(['L1']);
    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByText(/Cadência B/)).toBeInTheDocument();
    expect(m.enrollLeads).not.toHaveBeenCalled();
  });

  it('acima de 50: explica e não deixa confirmar', async () => {
    await pickAuto(Array.from({ length: 51 }, (_, i) => `L${i}`));
    expect(screen.getByRole('alert')).toHaveTextContent('no máximo 50 leads');
    expect(screen.getByRole('button', { name: /Confirmar envio/ })).toBeDisabled();
  });

  it('trocar cadência: sem motivo a lista segue travada', async () => {
    // Sem motivo a lista fica travada: o modo troca exige a escolha antes.
    render(<EnrollInCadenceDialog open onOpenChange={vi.fn()} leadIds={['L1']} mode="switch" />);
    expect((await screen.findByText(/Cadência automática/)).closest('button')).toBeDisabled();
  });
});
