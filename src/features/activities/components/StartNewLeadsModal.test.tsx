import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchActiveCadences } from '@/features/leads/actions/fetch-active-cadences';

import { StartNewLeadsModal } from './StartNewLeadsModal';

const m = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  enrollLeads: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: m.toast }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/features/cadences/actions/manage-cadences', () => ({ enrollLeads: m.enrollLeads }));
vi.mock('../actions/fetch-cadences-with-availability', () => {
  const cadence = (id: string, name: string) => ({
    id,
    name,
    origin: 'outbound',
    availableLeads: 4,
    totalSteps: 2,
    firstDayActivities: 1,
    priority: 'medium',
  });
  return {
    fetchCadencesWithAvailability: vi.fn().mockResolvedValue({
      success: true,
      data: {
        cadences: [cadence('manual', 'Manual'), cadence('auto', 'Automática')],
        totalAvailable: 4,
        availableLeadIds: ['L1', 'L2', 'L3', 'L4'],
        subOrigins: [],
      },
    }),
  };
});
vi.mock('@/features/leads/actions/fetch-active-cadences', () => ({
  fetchActiveCadences: vi.fn().mockResolvedValue({
    success: true,
    data: [
      { id: 'manual', name: 'Manual', total_steps: 2, auto_send: null },
      {
        id: 'auto',
        name: 'Automática',
        total_steps: 2,
        auto_send: { email: true, whatsapp: true, firstStep: 1, immediate: true },
      },
    ],
  }),
}));

async function openAndPick(...names: string[]) {
  render(<StartNewLeadsModal open onOpenChange={vi.fn()} />);
  for (const name of names) await userEvent.click(await screen.findByText(name));
  await userEvent.click(screen.getByRole('button', { name: /^Iniciar \d+ lead/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  m.enrollLeads.mockResolvedValue({ success: true, data: { enrolled: 2, errors: [] } });
});

describe('Iniciar novos leads — envio automático', () => {
  it('só com cadência manual: 1 clique', async () => {
    await openAndPick('Manual');
    await waitFor(() =>
      expect(m.enrollLeads).toHaveBeenCalledWith('manual', ['L1', 'L2', 'L3', 'L4']),
    );
  });

  it('com cadência automática: confirma a parte dela antes de inscrever qualquer uma', async () => {
    await openAndPick('Manual', 'Automática');
    expect(m.enrollLeads).not.toHaveBeenCalled();
    expect(screen.getByText('e-mail e WhatsApp')).toBeInTheDocument();
    expect(screen.getByText(/Ao todo 4 leads/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar envio para 2 leads' }));
    await waitFor(() => expect(m.enrollLeads).toHaveBeenCalledTimes(2));
    expect(m.enrollLeads).toHaveBeenCalledWith('manual', ['L1', 'L3']);
    expect(m.enrollLeads).toHaveBeenCalledWith('auto', ['L2', 'L4'], 'active', {
      confirmAutoSend: true,
    });
  });

  it('recusa do servidor em uma cadência aparece com o nome e o motivo', async () => {
    m.enrollLeads
      .mockResolvedValueOnce({ success: true, data: { enrolled: 2, errors: [] } })
      .mockResolvedValueOnce({ success: false, error: 'Motivo da recusa.' });
    await openAndPick('Manual', 'Automática');
    await userEvent.click(screen.getByRole('button', { name: /Confirmar envio/ }));
    await waitFor(() =>
      expect(m.toast.error).toHaveBeenCalledWith(
        'Automática: 2 lead(s) não inscrito(s). Motivo da recusa.',
      ),
    );
  });
});

describe('Iniciar novos leads — sem saber quem envia sozinha', () => {
  const start = () => screen.getByRole('button', { name: /^Iniciar \d+ lead/ });

  it.each([
    ['erro da consulta', () => Promise.resolve({ success: false as const, error: 'x' })],
    ['falha de rede', () => Promise.reject(new Error('rede'))],
  ])('%s: bloqueia tudo, avisa e libera depois de tentar de novo', async (_caso, fail) => {
    vi.mocked(fetchActiveCadences).mockImplementationOnce(fail);
    render(<StartNewLeadsModal open onOpenChange={vi.fn()} />);
    await userEvent.click(await screen.findByText('Manual'));
    await userEvent.click(screen.getByText('Automática'));
    expect(screen.getByRole('alert')).toHaveTextContent('Nenhum lead será iniciado');
    expect(start()).toBeDisabled();
    await userEvent.click(start());
    expect(m.enrollLeads).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(start()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(start());
    expect(screen.getByRole('button', { name: /Confirmar envio/ })).toBeInTheDocument();
  });
});
