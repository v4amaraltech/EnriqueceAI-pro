import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FOLLOWUP_MESSAGES } from '../followup-draft.types';

import { FollowupDraftPanel } from './FollowupDraftPanel';

const mocks = vi.hoisted(() => ({ get: vi.fn(), generate: vi.fn(), copied: vi.fn(), success: vi.fn(), error: vi.fn(), write: vi.fn() }));
vi.mock('../actions/followup-draft', () => ({ markFollowupDraftCopiedAction: mocks.copied }));
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }));

const ok = (data: object) => ({ success: true, data });
const READY = { status: 'ready', whatsapp: 'Texto do zap', email: { subject: 'Assunto', body: 'Corpo' }, missing: ['data do retorno'], blocked: {}, regenerationsLeft: 2 };

describe('FollowupDraftPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.get.mockResolvedValue(ok({ status: 'idle' }));
    mocks.generate.mockResolvedValue(ok(READY));
    mocks.copied.mockResolvedValue(ok({ recorded: true }));
    mocks.write.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: mocks.write } });
    // A leitura e a escrita vão pela rota: GET responde com `get`, POST com `generate`.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const body = await (init.method === 'POST' ? mocks.generate(url, JSON.parse(String(init.body))) : mocks.get(url));
        return { ok: true, json: async () => body };
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('lê e escreve pela rota própria, com tempo limite', async () => {
    render(<FollowupDraftPanel callId="c1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Escrever follow-up com IA' }));
    await screen.findByText('Texto do zap');

    expect(mocks.get).toHaveBeenCalledWith('/api/cockpit/followup-draft?callId=c1');
    expect(mocks.generate).toHaveBeenCalledWith('/api/cockpit/followup-draft', { callId: 'c1', regenerate: false });
    for (const [, init] of vi.mocked(fetch).mock.calls) expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('"Escrever de novo" que não responde mantém o rascunho na tela', async () => {
    mocks.get.mockResolvedValue(ok(READY));
    mocks.generate.mockRejectedValue(new Error('rede'));
    render(<FollowupDraftPanel callId="c1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Escrever de novo' }));

    expect(await screen.findByText(FOLLOWUP_MESSAGES.aiFailed)).toBeInTheDocument();
    expect(screen.getByText('Texto do zap')).toBeInTheDocument();
  });

  it('flag desligada: não renderiza nada', async () => {
    mocks.get.mockResolvedValue(ok({ status: 'disabled' }));
    const { container } = render(<FollowupDraftPanel callId="c1" />);

    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('só escreve sob clique e mostra os dois rascunhos com o aviso', async () => {
    render(<FollowupDraftPanel callId="c1" />);
    const button = await screen.findByRole('button', { name: 'Escrever follow-up com IA' });
    expect(mocks.generate).not.toHaveBeenCalled();

    fireEvent.click(button);

    expect(screen.getByText('Escrevendo rascunho…')).toBeInTheDocument();
    expect(await screen.findByText('Texto do zap')).toBeInTheDocument();
    expect(screen.getByText('Rascunho da IA: confira antes de enviar. Nada foi enviado.')).toBeInTheDocument();
    expect(screen.getByTestId('followup-missing')).toHaveTextContent('data do retorno');
    expect(screen.getByRole('button', { name: 'Escrever de novo' })).toBeInTheDocument();
  });

  it('copiar leva o texto, avisa e registra', async () => {
    mocks.get.mockResolvedValue(ok(READY));
    render(<FollowupDraftPanel callId="c1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copiar E-mail' }));

    await waitFor(() => expect(mocks.copied).toHaveBeenCalledWith({ callId: 'c1', channel: 'email' }));
    expect(mocks.write).toHaveBeenCalledWith('Assunto: Assunto\n\nCorpo');
    expect(mocks.success).toHaveBeenCalledWith('Copiado. Revise antes de enviar.');
  });

  it('se a cópia falhar, não registra', async () => {
    mocks.get.mockResolvedValue(ok(READY));
    mocks.write.mockRejectedValue(new Error('negado'));
    render(<FollowupDraftPanel callId="c1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copiar WhatsApp' }));

    await waitFor(() => expect(mocks.error).toHaveBeenCalled());
    expect(mocks.copied).not.toHaveBeenCalled();
  });

  it('e-mail descadastrado: sem bloco de e-mail e com o motivo', async () => {
    mocks.get.mockResolvedValue(ok({ ...READY, email: null, blocked: { email: 'email_suppressed' }, regenerationsLeft: 0 }));
    render(<FollowupDraftPanel callId="c1" />);

    expect(await screen.findByText('E-mail descadastrado: sem rascunho de e-mail.')).toBeInTheDocument();
    expect(screen.queryByTestId('followup-email')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Escrever de novo' })).not.toBeInTheDocument();
  });

  it.each([
    ['erro da IA', ok({ status: 'error', message: FOLLOWUP_MESSAGES.aiFailed }), FOLLOWUP_MESSAGES.aiFailed],
    ['falha da chamada', { success: false, error: 'x' }, FOLLOWUP_MESSAGES.aiFailed],
    ['resumo não pronto', ok({ status: 'not_ready', message: FOLLOWUP_MESSAGES.notReady }), FOLLOWUP_MESSAGES.notReady],
  ])('%s: mensagem clara e pode tentar de novo', async (_name, response, message) => {
    mocks.generate.mockResolvedValue(response);
    render(<FollowupDraftPanel callId="c1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Escrever follow-up com IA' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Escrever follow-up com IA' })).toBeEnabled();
  });

  it('bloqueado: só a mensagem, sem botão', async () => {
    mocks.get.mockResolvedValue(ok({ status: 'blocked', message: FOLLOWUP_MESSAGES.blocked }));
    render(<FollowupDraftPanel callId="c1" />);

    expect(await screen.findByText(FOLLOWUP_MESSAGES.blocked)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('limite atingido sem rascunho: mostra o aviso e nenhum botão', async () => {
    mocks.get.mockResolvedValue(ok({ status: 'limit', message: FOLLOWUP_MESSAGES.limit }));
    render(<FollowupDraftPanel callId="c1" />);

    expect(await screen.findByText(FOLLOWUP_MESSAGES.limit)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['whatsapp', 'Sem telefone: sem rascunho de WhatsApp.'],
    ['email', 'Sem e-mail no cadastro: sem rascunho de e-mail.'],
  ])('canal sem destino (%s) explica o motivo', async (channel, text) => {
    mocks.get.mockResolvedValue(ok({ ...READY, [channel]: null, blocked: { [channel]: 'no_destination' } }));
    render(<FollowupDraftPanel callId="c1" />);

    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
