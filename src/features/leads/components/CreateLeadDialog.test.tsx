import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createLead } from '../actions/create-lead';
import { CreateLeadDialog } from './CreateLeadDialog';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../actions/create-lead', () => ({ createLead: vi.fn() }));
vi.mock('../actions/fetch-org-members', () => ({
  fetchOrgMembersAuth: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));
vi.mock('@/features/settings-prospecting/actions/standard-field-settings', () => ({
  listStandardFieldSettingsForMember: vi.fn().mockResolvedValue({ success: false }),
}));
vi.mock('@/features/leads/actions/get-job-title-options', () => ({
  getJobTitleOptions: vi.fn().mockResolvedValue([{ value: 'Diretor' }]),
}));
vi.mock('../actions/fetch-active-cadences', () => ({
  fetchActiveCadences: vi.fn().mockResolvedValue({
    success: true,
    data: [
      { id: 'c1', name: 'Manual', total_steps: 2, auto_send: null },
      {
        id: 'c2',
        name: 'Automática',
        total_steps: 2,
        auto_send: { email: true, whatsapp: false, firstStep: 1, immediate: true },
      },
    ],
  }),
}));

// Radix Select e Checkbox no jsdom.
beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
});

const user = userEvent.setup({ pointerEventsCheck: 0 });

/** Os selects aparecem nesta ordem: responsável, cadência, cargo, segmento, origem, sub-origem. */
async function choose(index: number, option?: RegExp) {
  await user.click(screen.getAllByRole('combobox')[index]!);
  const options = await screen.findAllByRole('option');
  await user.click(option ? screen.getByRole('option', { name: option }) : options.at(-1)!);
}

async function fillLead() {
  render(<CreateLeadDialog open onOpenChange={vi.fn()} currentUserId="u1" />);
  await user.type(await screen.findByLabelText(/Primeiro nome/), 'Maria');
  await user.type(screen.getByLabelText(/Sobrenome/), 'Teste');
  await user.type(screen.getByLabelText(/Email/), 'maria@exemplo.com');
  await user.type(screen.getByLabelText(/Telefone/), '11900000000');
  await user.type(screen.getByLabelText(/Empresa/), 'Empresa Fictícia');
  for (const index of [2, 3, 4, 5]) await choose(index);
}

const submit = () => screen.getByRole('button', { name: 'Criar Lead' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createLead).mockResolvedValue({ success: true, data: { id: 'lead-1' } });
});

describe('CreateLeadDialog — cadência que envia sozinha', () => {
  it('avisa o que envia, exige marcar e manda a confirmação', async () => {
    await fillLead();
    await choose(1, /Automática/);
    expect(screen.getByText('e-mail')).toBeInTheDocument();
    expect(submit()).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: /Confirmo o envio/ }));
    expect(submit()).toBeEnabled();
    await user.click(submit());
    await waitFor(() =>
      expect(createLead).toHaveBeenCalledWith(
        expect.objectContaining({ cadence_id: 'c2', confirm_auto_send: true }),
      ),
    );
  }, 15_000);

  it('trocar de cadência desmarca; cadência manual não pede nada', async () => {
    await fillLead();
    await choose(1, /Automática/);
    await user.click(screen.getByRole('checkbox', { name: /Confirmo o envio/ }));
    await choose(1, /Manual/);
    expect(screen.queryByRole('checkbox', { name: /Confirmo o envio/ })).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();
    await choose(1, /Automática/);
    expect(submit()).toBeDisabled();
  }, 15_000);
});
