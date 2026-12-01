import { useState, useTransition } from 'react';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activateCadence } from '../actions/manage-cadences';
import { TEST_MODE_QUESTION } from '../utils/test-mode';
import { useActivateCadence } from './useActivateCadence';

vi.mock('../actions/manage-cadences', () => ({ activateCadence: vi.fn() }));

/** Mesma forma de uso das telas: chamado dentro de uma transição. */
function Screen() {
  const { activate, dialog } = useActivateCadence();
  const [, startTransition] = useTransition();
  const [outcome, setOutcome] = useState('');
  return (
    <>
      <button
        type="button"
        onClick={() =>
          startTransition(async () => {
            const result = await activate('cad');
            setOutcome(result.success ? 'ativada' : result.error);
          })
        }
      >
        Ativar
      </button>
      <p>{outcome}</p>
      {dialog}
    </>
  );
}

const ask = { success: false as const, error: 'pergunta', code: TEST_MODE_QUESTION };
const done = { success: true as const, data: {} as never };

beforeEach(() => {
  vi.mocked(activateCadence).mockReset().mockResolvedValueOnce(ask).mockResolvedValue(done);
});

async function open() {
  render(<Screen />);
  await userEvent.click(screen.getByRole('button', { name: 'Ativar' }));
  await screen.findByText('Esta cadência é de teste?');
}

describe('useActivateCadence', () => {
  it.each([
    ['Sim, é teste', true],
    ['Não, enviar para os leads', false],
  ])('"%s" ativa com testMode=%s', async (button, testMode) => {
    await open();
    await userEvent.click(screen.getByRole('button', { name: button }));
    await screen.findByText('ativada');
    expect(activateCadence).toHaveBeenLastCalledWith('cad', { testMode });
  });

  it('fechar sem responder não ativa', async () => {
    await open();
    await userEvent.keyboard('{Escape}');
    await screen.findByText('Ativação cancelada');
    expect(activateCadence).toHaveBeenCalledTimes(1);
  });

  it('cadência sem pergunta: ativa direto', async () => {
    vi.mocked(activateCadence).mockReset().mockResolvedValue(done);
    render(<Screen />);
    await userEvent.click(screen.getByRole('button', { name: 'Ativar' }));
    await waitFor(() => expect(screen.getByText('ativada')).toBeInTheDocument());
    expect(screen.queryByText('Esta cadência é de teste?')).not.toBeInTheDocument();
  });
});
