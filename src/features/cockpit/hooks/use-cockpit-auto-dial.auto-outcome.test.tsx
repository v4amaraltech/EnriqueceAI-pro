import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  classifyAutoDialAnsweredAction,
  confirmAutoDialOutcomeAction,
  dialAutoLeadAction,
  cancelAutoDialAutoOutcomeAction,
  getAutoDialCarrierHangupAction,
  getNextAutoDialCardAction,
  recordAutoDialAutoOutcomeAction,
  resolveAutoDialNoAnswerAction,
  undoAutoDialAutoOutcomeAction,
} from '../actions/auto-dial';
import { toast } from 'sonner';
import { useApi4ComWebphone } from '@/features/integrations/webphone/useApi4ComWebphone';
import { useWebphoneLeadAnswer } from '@/features/integrations/webphone/useWebphoneLeadAnswer';
import { prepareWebphoneMicForDial } from '@/features/integrations/webphone/webphone-client';
import { requestWebphoneAutoConclude } from '@/features/integrations/webphone/webphone-call-context';
import { dialingBlockReason } from '@/features/integrations/webphone/webphone-state';

import { AUTO_OUTCOME_EXPIRED_MESSAGE, AUTO_OUTCOME_TOO_LATE_MESSAGE, AUTO_OUTCOME_UNDO_FAILED_MESSAGE, NOT_ANSWERED_NOTICE, VOICEMAIL_NOTICE, useCockpitAutoDial } from './use-cockpit-auto-dial';

vi.mock('../actions/auto-dial', () => ({
  getNextAutoDialCardAction: vi.fn(),
  dialAutoLeadAction: vi.fn(),
  resolveAutoDialNoAnswerAction: vi.fn(),
  // Veredito padrão: conversou (as ligações atendidas dos testes seguem para awaiting-sdr).
  classifyAutoDialAnsweredAction: vi.fn(async () => ({ success: true, data: { status: 'verdict', verdict: 'conversou', reason: 'long_enough', machine: false } })),
  confirmAutoDialOutcomeAction: vi.fn(),
  getAutoDialCarrierHangupAction: vi.fn(async () => ({ success: true, data: { status: 'none' } })),
  recordAutoDialAutoOutcomeAction: vi.fn(),
  undoAutoDialAutoOutcomeAction: vi.fn(),
  cancelAutoDialAutoOutcomeAction: vi.fn(),
}));
vi.mock('@/features/integrations/webphone/useApi4ComWebphone', () => ({ useApi4ComWebphone: vi.fn() }));
vi.mock('@/features/integrations/webphone/useWebphoneLeadAnswer', () => {
  const useWebphoneLeadAnswer = vi.fn();
  const useWebphoneCallOutcome = (id: string | null) => ({ leadAnswer: useWebphoneLeadAnswer(id) ?? 'unknown', hangupCause: null, durationSeconds: 0 });
  return { useWebphoneLeadAnswer, useWebphoneCallOutcome };
});
vi.mock('@/features/integrations/webphone/webphone-client', () => ({
  getWebphoneState: vi.fn(() => ({ call: null })),
  prepareWebphoneMicForDial: vi.fn(),
  hangupCall: vi.fn(),
}));
vi.mock('@/features/integrations/webphone/webphone-state', () => ({ dialingBlockReason: vi.fn() }));
vi.mock('@/features/integrations/webphone/webphone-dial-correlation', () => ({
  reserveWebphoneDial: vi.fn(() => ({ token: 'tok', seq: 1 })),
  publishWebphoneDial: vi.fn((_seq: number, fn: () => void) => {
    fn();
    return true;
  }),
  cancelWebphoneDial: vi.fn(),
}));
vi.mock('@/features/integrations/webphone/webphone-call-context', () => ({ setWebphoneCallContext: vi.fn(), requestWebphoneAutoConclude: vi.fn() }));
vi.mock('@/features/calls/hooks/use-call-hangup-detection', () => ({ useCallHangupDetection: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));

import { getWebphoneState } from '@/features/integrations/webphone/webphone-client';

const cardOf = (leadId: string) =>
  ({
    context: { leadId, company: { name: `Empresa ${leadId}` }, decisionMaker: { name: 'Ana', phone: '11999990000' } },
    approach: {},
    generatedAt: '2026-11-13T15:00:00.000Z',
  }) as never;
const ok = (leadId: string, autoOutcome = false) => ({ success: true as const, data: { status: 'ok' as const, card: cardOf(leadId), live: false, tier: 'cold' as const, leadCardExtras: null, queue: 'normal' as const, ...(autoOutcome ? { autoOutcome: true } : {}) } });
const sim = (attemptNo = 1) => ({ success: true as const, data: { status: 'simulated' as const, attemptNo } });

/** Ligação "ao vivo" desta aba, para o modo real. */
const phone: { call: unknown } = { call: null };
let leadAnswer: 'unknown' | 'answered' | 'not_answered' = 'unknown';

/** Avança o relógio em passos de 1 s, um `act` por passo (os efeitos só rodam entre os `act`), como no teste do PowerDialerTab. */
async function advance(ms: number) {
  let left = ms;
  do {
    const step = Math.min(left, 1000);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(step);
    });
    left -= step;
  } while (left > 0);
}
async function startIt(result: { current: ReturnType<typeof useCockpitAutoDial> }) {
  await act(async () => {
    await result.current.start();
  });
}

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-13T15:00:00Z'));
  vi.clearAllMocks();
  phone.call = null;
  leadAnswer = 'unknown';
  vi.mocked(useApi4ComWebphone).mockImplementation(() => ({ call: phone.call }) as never);
  vi.mocked(useWebphoneLeadAnswer).mockImplementation(() => leadAnswer);
  vi.mocked(getWebphoneState).mockImplementation(() => ({ call: phone.call }) as never);
  vi.mocked(prepareWebphoneMicForDial).mockReturnValue(null);
  vi.mocked(dialingBlockReason).mockReturnValue(null);
  vi.mocked(getNextAutoDialCardAction).mockResolvedValue(ok('A'));
  vi.mocked(getAutoDialCarrierHangupAction).mockResolvedValue({ success: true, data: { status: 'none' } });
  vi.mocked(recordAutoDialAutoOutcomeAction).mockResolvedValue({ success: true, data: { status: 'recorded', label: 'Caixa postal', source: 'amd_machine' } });
  vi.mocked(undoAutoDialAutoOutcomeAction).mockResolvedValue({ success: true, data: { status: 'undone', cleared: false } });
  vi.mocked(cancelAutoDialAutoOutcomeAction).mockResolvedValue({ success: true, data: { cancelled: true } });
  vi.mocked(dialAutoLeadAction).mockResolvedValue(sim());
  vi.mocked(resolveAutoDialNoAnswerAction).mockResolvedValue({ success: true, data: { status: 'recorded', attemptNo: 3 } });
  vi.mocked(confirmAutoDialOutcomeAction).mockResolvedValue({ success: true, data: { confirmed: true } });
  vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue({ success: true, data: { status: 'verdict', verdict: 'conversou', reason: 'long_enough', machine: false } });
});
afterEach(() => vi.useRealTimers());


const liveCall = (phase: string) => ({ integrated: true, phase, dialToken: 'tok' });

/** Liga o motor real, discando o lead A (tentativa `attemptNo`), e termina a ligação com o lead atendendo. */
async function endAnswered(attemptNo = 1) {
  vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-1', providerCallId: 'prov-1', attemptNo } });
  phone.call = liveCall('active');
  const hook = renderHook(() => useCockpitAutoDial({ enabled: true, live: true }));
  await startIt(hook.result);
  await advance(5000);
  phone.call = liveCall('ended');
  leadAnswer = 'answered';
  hook.rerender();
  await advance(0);
  return hook;
}


const MACHINE = { success: true as const, data: { status: 'verdict' as const, verdict: 'nao_conversou' as const, reason: 'machine', machine: true } };
const TEXT = 'IA registrou: Caixa postal · volta para a fila';

/** Flag ligada: o servidor devolve `autoOutcome: true` a cada lead escolhido (A, depois B). */
function flagOn() {
  vi.mocked(getNextAutoDialCardAction).mockResolvedValue(ok('A', true));
}

describe('IA registrou — Desfazer (call_outcome_auto_v1)', () => {
  it('flag ligada + máquina: registra UMA vez, mostra o texto, dura 8 s e não usa o aviso antigo', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    const { result } = await endAnswered(1);
    expect(recordAutoDialAutoOutcomeAction).toHaveBeenCalledTimes(1);
    expect(recordAutoDialAutoOutcomeAction).toHaveBeenCalledWith({ callId: 'call-1' });
    expect(result.current.autoOutcome).toEqual({ label: 'Caixa postal', text: TEXT });
    expect(result.current.notice).toBeNull();
    expect(result.current.state).toEqual({ phase: 'countdown', secondsLeft: 8 });
    // idempotência: mais tempo e re-renders não registram de novo
    await advance(2000);
    expect(recordAutoDialAutoOutcomeAction).toHaveBeenCalledTimes(1);
    expect(resolveAutoDialNoAnswerAction).not.toHaveBeenCalled(); // 1ª tentativa: nada gravado, como hoje
  });

  it('Desfazer: volta às ações de "conversou" no MESMO lead, mesmo com o próximo já carregado', async () => {
    vi.mocked(getNextAutoDialCardAction).mockResolvedValueOnce(ok('A', true)).mockResolvedValue(ok('B', true));
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    const { result } = await endAnswered(1);
    expect(result.current.card?.context.leadId).toBe('B'); // o próximo já estava carregando
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(undoAutoDialAutoOutcomeAction).toHaveBeenCalledWith({ callId: 'call-1' });
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    expect(result.current.card?.context.leadId).toBe('A');
    expect(result.current.autoOutcome).toBeNull();
    expect(result.current.callId).toBe('call-1');
    expect(toast.success).toHaveBeenCalledWith('Desfeito. Escolha o desfecho desta ligação.');
    // a busca do próximo lead que estava no ar não sobrescreve o lead restaurado, nem com o tempo
    await advance(10_000);
    expect(result.current.card?.context.leadId).toBe('A');
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    expect(dialAutoLeadAction).toHaveBeenCalledTimes(1); // nada foi discado depois do desfazer
  });

  it('Desfazer que falha: avisa, nada muda e a contagem segue', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    vi.mocked(undoAutoDialAutoOutcomeAction).mockResolvedValue({ success: false, error: 'x' });
    const { result } = await endAnswered(1);
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(toast.error).toHaveBeenCalledWith(AUTO_OUTCOME_UNDO_FAILED_MESSAGE);
    expect(result.current.state).toMatchObject({ phase: 'countdown' });
    expect(result.current.autoOutcome).not.toBeNull();
  });

  it('[I] depois de 30 min: mensagem específica "o prazo acabou" e nada muda', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    vi.mocked(undoAutoDialAutoOutcomeAction).mockResolvedValue({ success: true, data: { status: 'expired' } });
    const { result } = await endAnswered(1);
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(toast.error).toHaveBeenCalledWith(AUTO_OUTCOME_EXPIRED_MESSAGE);
    expect(toast.error).not.toHaveBeenCalledWith(AUTO_OUTCOME_UNDO_FAILED_MESSAGE);
    expect(result.current.state).toMatchObject({ phase: 'countdown' });
  });

  it('o aviso some quando a próxima discagem começa (não dá mais para desfazer)', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    const { result } = await endAnswered(1);
    expect(result.current.autoOutcome).not.toBeNull();
    vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-2', providerCallId: 'prov-2', attemptNo: 1 } });
    phone.call = liveCall('active');
    leadAnswer = 'unknown';
    await advance(8000); // a contagem de 8 s acaba e a próxima discagem começa
    expect(result.current.callId).toBe('call-2');
    expect(result.current.autoOutcome).toBeNull();
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(undoAutoDialAutoOutcomeAction).not.toHaveBeenCalled();
  });

  it('servidor sem base da IA (none): segue com o aviso de hoje, sem Desfazer e com 5 s', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    vi.mocked(recordAutoDialAutoOutcomeAction).mockResolvedValue({ success: true, data: { status: 'none' } });
    const { result } = await endAnswered(1);
    expect(result.current.autoOutcome).toBeNull();
    expect(result.current.notice).toBe(VOICEMAIL_NOTICE);
    expect(result.current.state).toEqual({ phase: 'countdown', secondsLeft: 5 });
  });

  it('erro ou demora no registro nunca trava o motor: segue como hoje', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    vi.mocked(recordAutoDialAutoOutcomeAction).mockRejectedValue(new Error('rede'));
    const { result } = await endAnswered(1);
    expect(cancelAutoDialAutoOutcomeAction).toHaveBeenCalledWith({ callId: 'call-1' }); // [F] não deixa registro "visível" sem aviso
    expect(result.current.state).toMatchObject({ phase: 'countdown' });
    expect(result.current.notice).toBe(VOICEMAIL_NOTICE);
    expect(result.current.autoOutcome).toBeNull();
  });

  it('FLAG DESLIGADA: nada muda — não chama o registro, aviso antigo e contagem de 5 s', async () => {
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    const { result } = await endAnswered(1);
    expect(recordAutoDialAutoOutcomeAction).not.toHaveBeenCalled();
    expect(undoAutoDialAutoOutcomeAction).not.toHaveBeenCalled();
    expect(result.current.autoOutcome).toBeNull();
    expect(result.current.notice).toBe(VOICEMAIL_NOTICE);
    expect(result.current.state).toEqual({ phase: 'countdown', secondsLeft: 5 });
  });

  it('conversa de verdade (flag ligada): não registra nada e espera o SDR', async () => {
    flagOn();
    const { result } = await endAnswered(1);
    expect(recordAutoDialAutoOutcomeAction).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    expect(result.current.autoOutcome).toBeNull();
  });

  it('atendida curta sem máquina (too_short), flag ligada: não registra (fora desta entrega)', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue({ success: true, data: { status: 'verdict', verdict: 'nao_conversou', reason: 'too_short', machine: false } });
    const { result } = await endAnswered(1);
    expect(recordAutoDialAutoOutcomeAction).not.toHaveBeenCalled();
    expect(result.current.notice).toBe(NOT_ANSWERED_NOTICE);
    expect(result.current.autoOutcome).toBeNull();
  });

  it('modo simulado: nunca registra, mesmo com a flag', async () => {
    flagOn();
    const { result } = renderHook(() => useCockpitAutoDial({ enabled: true, live: false }));
    await startIt(result);
    await advance(20_000);
    expect(recordAutoDialAutoOutcomeAction).not.toHaveBeenCalled();
    expect(result.current.autoOutcome).toBeNull();
  });

  it('desligamento pela escuta (auto_hangup): registra, mostra o texto e o Desfazer volta ao mesmo lead (sequência cancelada)', async () => {
    flagOn();
    vi.mocked(getAutoDialCarrierHangupAction).mockResolvedValue({ success: true, data: { status: 'auto_hangup', prediction: 'no_answer' } });
    vi.mocked(recordAutoDialAutoOutcomeAction).mockResolvedValue({ success: true, data: { status: 'recorded', label: 'Ninguém na linha', source: 'auto_hangup' } });
    vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-1', providerCallId: 'prov-1', attemptNo: 1 } });
    phone.call = liveCall('active');
    const { result, rerender } = renderHook(() => useCockpitAutoDial({ enabled: true, live: true }));
    await startIt(result);
    await advance(5000);
    phone.call = liveCall('ended');
    rerender();
    await advance(0);
    expect(recordAutoDialAutoOutcomeAction).toHaveBeenCalledTimes(1);
    expect(result.current.state.phase).toBe('retry-wait'); // 1ª tentativa: o motor ligaria de novo para o mesmo lead
    expect(result.current.autoOutcome?.text).toBe('IA registrou: Ninguém na linha · volta para a fila');
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    await advance(30_000);
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' }); // a sequência não liga de novo sozinha
    expect(dialAutoLeadAction).toHaveBeenCalledTimes(1);
  });

  it('3ª tentativa: o Desfazer interrompe o registro do "não atendeu" que ainda estiver em andamento', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    let release: (() => void) | null = null;
    vi.mocked(resolveAutoDialNoAnswerAction).mockImplementation(
      () => new Promise((resolve) => { release = () => resolve({ success: true, data: { status: 'pending' } }); }) as never,
    );
    const { result } = await endAnswered(3);
    expect(result.current.state.phase).toBe('auto-completing');
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    await act(async () => {
      release?.();
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(resolveAutoDialNoAnswerAction).toHaveBeenCalledTimes(1); // não tentou de novo depois do desfazer
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
  });

  it('[A] Desfazer na 3ª -> "Não foi conversa": o motor NÃO trava e grava o desfecho do SDR', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    let release: (() => void) | null = null;
    vi.mocked(resolveAutoDialNoAnswerAction).mockImplementationOnce(
      () => new Promise((resolve) => { release = () => resolve({ success: true, data: { status: 'pending' } }); }) as never,
    );
    const { result } = await endAnswered(3);
    expect(result.current.state.phase).toBe('auto-completing');
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    // o SDR decide: "Não foi conversa" -> o fluxo normal grava o no_answer pelo servidor
    vi.mocked(resolveAutoDialNoAnswerAction).mockResolvedValue({ success: true, data: { status: 'recorded', attemptNo: 3 } });
    await act(async () => {
      result.current.notConversation?.();
    });
    await advance(0);
    expect(resolveAutoDialNoAnswerAction).toHaveBeenLastCalledWith({ callId: 'call-1', notConversation: true, bySdr: true });
    expect(result.current.state.phase).toBe('countdown'); // seguiu, não ficou parado em auto-completing
    // e o registro automático antigo, que ainda estava no ar, sai sem mexer em nada
    await act(async () => {
      release?.();
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(resolveAutoDialNoAnswerAction).toHaveBeenCalledTimes(2);
  });

  it('[B] contagem zera DURANTE o Desfazer: o servidor desfaz, mas o cartão da ligação nova não é trocado', async () => {
    vi.mocked(getNextAutoDialCardAction).mockResolvedValueOnce(ok('A', true)).mockResolvedValue(ok('B', true));
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    const { result } = await endAnswered(1);
    expect(result.current.card?.context.leadId).toBe('B');
    let finish: (() => void) | null = null;
    vi.mocked(undoAutoDialAutoOutcomeAction).mockImplementation(
      () => new Promise((resolve) => { finish = () => resolve({ success: true, data: { status: 'undone', cleared: false } }); }) as never,
    );
    vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-2', providerCallId: 'prov-2', attemptNo: 1 } });
    phone.call = liveCall('active');
    leadAnswer = 'unknown';
    let pending: Promise<void> | undefined;
    await act(async () => {
      pending = result.current.undoAutoOutcome?.();
    });
    await advance(8000); // enquanto o servidor responde, a contagem acaba e o próximo lead é discado
    expect(result.current.callId).toBe('call-2');
    await act(async () => {
      finish?.();
      await pending;
    });
    expect(toast.info).toHaveBeenCalledWith(AUTO_OUTCOME_TOO_LATE_MESSAGE);
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.card?.context.leadId).toBe('B'); // o cartão da ligação no ar continua o dela
    expect(result.current.state.phase).not.toBe('awaiting-sdr');
    expect(result.current.callId).toBe('call-2');
  });

  it('[E] webhook chega na espera do registro: a ligação segue como "não conversa" (auto-conclusão do webphone e fila) e sem marcador órfão', async () => {
    flagOn();
    vi.mocked(getAutoDialCarrierHangupAction).mockResolvedValue({ success: true, data: { status: 'auto_hangup', prediction: 'voicemail' } });
    let finish: (() => void) | null = null;
    vi.mocked(recordAutoDialAutoOutcomeAction).mockImplementation(
      () => new Promise((resolve) => { finish = () => resolve({ success: true, data: { status: 'recorded', label: 'Caixa postal', source: 'auto_hangup' } }); }) as never,
    );
    vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-1', providerCallId: 'prov-1', attemptNo: 3 } });
    phone.call = liveCall('active');
    const { result, rerender } = renderHook(() => useCockpitAutoDial({ enabled: true, live: true }));
    await startIt(result);
    await advance(5000);
    phone.call = liveCall('ended');
    rerender();
    await advance(0);
    expect(recordAutoDialAutoOutcomeAction).toHaveBeenCalledTimes(1); // esperando o servidor
    leadAnswer = 'answered'; // o webhook chega nessa janela e o efeito é refeito
    rerender();
    await advance(0);
    await act(async () => {
      finish?.();
    });
    await advance(0);
    expect(requestWebphoneAutoConclude).toHaveBeenCalledWith('call-1');
    expect(recordAutoDialAutoOutcomeAction).toHaveBeenCalledTimes(1);
    expect(cancelAutoDialAutoOutcomeAction).not.toHaveBeenCalled();
  });

  it('[F] registro que passa de 4 s: o hook desiste, mostra o aviso antigo e MARCA o registro como não mostrado', async () => {
    flagOn();
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    let finish: (() => void) | null = null;
    vi.mocked(recordAutoDialAutoOutcomeAction).mockImplementation(
      () => new Promise((resolve) => { finish = () => resolve({ success: true, data: { status: 'recorded', label: 'Caixa postal', source: 'amd_machine' } }); }) as never,
    );
    vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-1', providerCallId: 'prov-1', attemptNo: 1 } });
    phone.call = liveCall('active');
    const { result, rerender } = renderHook(() => useCockpitAutoDial({ enabled: true, live: true }));
    await startIt(result);
    await advance(5000);
    phone.call = liveCall('ended');
    leadAnswer = 'answered';
    rerender();
    await advance(4500);
    expect(cancelAutoDialAutoOutcomeAction).toHaveBeenCalledWith({ callId: 'call-1' });
    expect(result.current.notice).toBe(VOICEMAIL_NOTICE);
    expect(result.current.autoOutcome).toBeNull();
    await act(async () => {
      finish?.(); // o servidor responde tarde: nada aparece na tela
    });
    await advance(0);
    expect(result.current.autoOutcome).toBeNull();
  });
});
