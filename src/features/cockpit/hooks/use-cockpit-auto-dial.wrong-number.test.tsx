import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  classifyAutoDialAnsweredAction,
  clearPhoneFlagAction,
  confirmAutoDialOutcomeAction,
  dialAutoLeadAction,
  getNextAutoDialCardAction,
  markWrongNumberAction,
  recordDialHangupAction,
  resolveAutoDialNoAnswerAction,
} from '../actions/auto-dial';
import { toast } from 'sonner';
import { useApi4ComWebphone } from '@/features/integrations/webphone/useApi4ComWebphone';
import { useWebphoneLeadAnswer } from '@/features/integrations/webphone/useWebphoneLeadAnswer';
import { prepareWebphoneMicForDial } from '@/features/integrations/webphone/webphone-client';
import { dialingBlockReason } from '@/features/integrations/webphone/webphone-state';

import { NO_DIALABLE_PHONE_MESSAGE, WRONG_NUMBER_FAILED_MESSAGE, WRONG_NUMBER_MARKED_MESSAGE, WRONG_NUMBER_UNDO_MS, useCockpitAutoDial } from './use-cockpit-auto-dial';

vi.mock('../actions/auto-dial', () => ({
  getNextAutoDialCardAction: vi.fn(),
  dialAutoLeadAction: vi.fn(),
  resolveAutoDialNoAnswerAction: vi.fn(),
  // Veredito padrão: conversou (as ligações atendidas dos testes seguem para awaiting-sdr).
  classifyAutoDialAnsweredAction: vi.fn(async () => ({ success: true, data: { status: 'verdict', verdict: 'conversou', reason: 'long_enough', machine: false } })),
  confirmAutoDialOutcomeAction: vi.fn(),
  getAutoDialCarrierHangupAction: vi.fn(async () => ({ success: true, data: { status: 'none' } })),
  markWrongNumberAction: vi.fn(),
  clearPhoneFlagAction: vi.fn(),
  recordDialHangupAction: vi.fn(),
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
const ok = (leadId: string, phoneFlags = false) => ({ success: true as const, data: { status: 'ok' as const, card: cardOf(leadId), live: false, tier: 'cold' as const, leadCardExtras: null, queue: 'normal' as const, ...(phoneFlags ? { phoneFlags: true } : {}) } });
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
  vi.mocked(markWrongNumberAction).mockResolvedValue({ success: true, data: { status: 'flagged', flagId: 'flag-1' } });
  vi.mocked(clearPhoneFlagAction).mockResolvedValue({ success: true, data: { cleared: true } });
  vi.mocked(recordDialHangupAction).mockResolvedValue({ success: true, data: { status: 'none' } });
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


const on = () => vi.mocked(getNextAutoDialCardAction).mockResolvedValue(ok('A', true));

describe('"Número errado" por número (dialer_phone_rotation_v1)', () => {
  it('flag ligada + conversa: o botão existe; ao clicar marca o número, mostra o toast exato com Desfazer (8 s) e segue como "Não foi conversa"', async () => {
    on();
    const { result } = await endAnswered(1);
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    expect(result.current.wrongNumber).toBeTypeOf('function');

    await act(async () => {
      await result.current.wrongNumber?.();
    });

    expect(markWrongNumberAction).toHaveBeenCalledTimes(1);
    expect(markWrongNumberAction).toHaveBeenCalledWith({ callId: 'call-1' });
    // Texto VERDADEIRO até o PR 2 (rotação): sem outro número para trocar, o lead fica fora do motor.
    expect(WRONG_NUMBER_MARKED_MESSAGE).toBe('Número marcado como errado. O motor não liga mais para ele; o lead fica fora do motor até ter outro número.');
    expect(WRONG_NUMBER_MARKED_MESSAGE).not.toMatch(/os outros números do lead seguem/);
    expect(toast.success).toHaveBeenCalledWith(WRONG_NUMBER_MARKED_MESSAGE, expect.objectContaining({ duration: WRONG_NUMBER_UNDO_MS, action: expect.objectContaining({ label: 'Desfazer' }) }));
    expect(WRONG_NUMBER_UNDO_MS).toBe(8000);
    expect(result.current.state.phase).toBe('countdown'); // seguiu como "não foi conversa"
  });

  it('Desfazer do toast desmarca o número', async () => {
    on();
    const { result } = await endAnswered(1);
    await act(async () => {
      await result.current.wrongNumber?.();
    });
    const opts = vi.mocked(toast.success).mock.calls.at(-1)![1] as unknown as { action: { onClick: () => void } };
    await act(async () => {
      opts.action.onClick();
    });
    expect(clearPhoneFlagAction).toHaveBeenCalledWith({ flagId: 'flag-1' });
  });

  it('já marcado (exists): segue sem Desfazer; falha ao marcar: avisa e NÃO segue', async () => {
    on();
    vi.mocked(markWrongNumberAction).mockResolvedValue({ success: true, data: { status: 'exists' } });
    const first = await endAnswered(1);
    await act(async () => {
      await first.result.current.wrongNumber?.();
    });
    expect(vi.mocked(toast.success).mock.calls.at(-1)![1]).not.toHaveProperty('action');
    first.unmount();

    vi.clearAllMocks();
    vi.mocked(getNextAutoDialCardAction).mockResolvedValue(ok('A', true));
    vi.mocked(markWrongNumberAction).mockResolvedValue({ success: false, error: 'x' });
    const second = await endAnswered(1);
    await act(async () => {
      await second.result.current.wrongNumber?.();
    });
    expect(toast.error).toHaveBeenCalledWith(WRONG_NUMBER_FAILED_MESSAGE);
    expect(second.result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
  });

  it('FLAG DESLIGADA: sem botão e nada é chamado', async () => {
    const { result } = await endAnswered(1);
    expect(result.current.wrongNumber).toBeUndefined();
    await act(async () => {
      await result.current.wrongNumber?.();
    });
    expect(markWrongNumberAction).not.toHaveBeenCalled();
  });

  it('modo simulado: sem botão, mesmo com a flag', async () => {
    on();
    const { result } = renderHook(() => useCockpitAutoDial({ enabled: true, live: false }));
    await startIt(result);
    await advance(20_000);
    expect(result.current.wrongNumber).toBeUndefined();
    expect(recordDialHangupAction).not.toHaveBeenCalled();
  });

  it('fim de ligação NÃO atendida com a flag: o servidor é avisado UMA vez (ele decide se o número vira ruim)', async () => {
    on();
    vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-1', providerCallId: 'prov-1', attemptNo: 1 } });
    phone.call = liveCall('active');
    const { result, rerender } = renderHook(() => useCockpitAutoDial({ enabled: true, live: true }));
    await startIt(result);
    await advance(5000);
    phone.call = liveCall('ended');
    leadAnswer = 'not_answered';
    rerender();
    await advance(1000);
    expect(recordDialHangupAction).toHaveBeenCalledTimes(1);
    expect(recordDialHangupAction).toHaveBeenCalledWith({ callId: 'call-1' });
  });

  it('FLAG DESLIGADA: fim de ligação não chama o servidor de marcas', async () => {
    vi.mocked(dialAutoLeadAction).mockResolvedValue({ success: true, data: { status: 'dialed', callId: 'call-1', providerCallId: 'prov-1', attemptNo: 1 } });
    phone.call = liveCall('active');
    const { result, rerender } = renderHook(() => useCockpitAutoDial({ enabled: true, live: true }));
    await startIt(result);
    await advance(5000);
    phone.call = liveCall('ended');
    leadAnswer = 'not_answered';
    rerender();
    await advance(1000);
    expect(recordDialHangupAction).not.toHaveBeenCalled();
  });

  it('portão recusa com no_dialable_phone: avisa e o lead sai da sessão (o motor segue para o próximo)', async () => {
    on();
    vi.mocked(getNextAutoDialCardAction).mockResolvedValueOnce(ok('A', true)).mockResolvedValue(ok('B', true));
    vi.mocked(dialAutoLeadAction).mockResolvedValueOnce({ success: true, data: { status: 'refused', code: 'no_dialable_phone' } }).mockResolvedValue(sim());
    const { result } = renderHook(() => useCockpitAutoDial({ enabled: true, live: false }));
    await startIt(result);
    await advance(6000);
    expect(NO_DIALABLE_PHONE_MESSAGE).toBe('O número deste lead está marcado como errado. O lead fica fora do motor até ter outro número.');
    expect(NO_DIALABLE_PHONE_MESSAGE).not.toMatch(/Todos os números/);
    expect(toast.info).toHaveBeenCalledWith(NO_DIALABLE_PHONE_MESSAGE);
    const excludedSecond = vi.mocked(getNextAutoDialCardAction).mock.calls[1]?.[0] as { excludeLeadIds?: string[] } | undefined;
    expect(excludedSecond?.excludeLeadIds).toContain('A');
  });
});
