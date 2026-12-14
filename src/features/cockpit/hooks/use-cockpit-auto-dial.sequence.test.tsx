import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useApi4ComWebphone } from '@/features/integrations/webphone/useApi4ComWebphone';
import { useWebphoneLeadAnswer } from '@/features/integrations/webphone/useWebphoneLeadAnswer';
import { getWebphoneState, hangupCall } from '@/features/integrations/webphone/webphone-client';
import { contextMatchesCall, setWebphoneCallContext } from '@/features/integrations/webphone/webphone-call-context';
import { dialingBlockReason } from '@/features/integrations/webphone/webphone-state';

import {
  classifyAutoDialAnsweredAction,
  concludeAutoDialCallAction,
  dialAutoLeadAction,
  getNextAutoDialCardAction,
  resolveAutoDialNoAnswerAction,
} from '../actions/auto-dial';

import { useCockpitAutoDial } from './use-cockpit-auto-dial';

vi.mock('../actions/auto-dial', () => ({
  getNextAutoDialCardAction: vi.fn(),
  dialAutoLeadAction: vi.fn(),
  resolveAutoDialNoAnswerAction: vi.fn(),
  classifyAutoDialAnsweredAction: vi.fn(),
  confirmAutoDialOutcomeAction: vi.fn(),
  concludeAutoDialCallAction: vi.fn(),
  getAutoDialCarrierHangupAction: vi.fn(async () => ({ success: true, data: { status: 'none' } })),
}));
vi.mock('@/features/integrations/webphone/useApi4ComWebphone', () => ({ useApi4ComWebphone: vi.fn() }));
vi.mock('@/features/integrations/webphone/useWebphoneLeadAnswer', () => {
  const useWebphoneLeadAnswer = vi.fn();
  // A causa do fim vem junto do resultado, por ligação, como na linha de `calls`.
  const useWebphoneCallOutcome = (id: string | null) => ({ leadAnswer: useWebphoneLeadAnswer(id) ?? 'unknown', hangupCause: (id && causes[id]) || null, durationSeconds: 0 });
  return { useWebphoneLeadAnswer, useWebphoneCallOutcome };
});
vi.mock('@/features/integrations/webphone/webphone-client', () => ({ getWebphoneState: vi.fn(), prepareWebphoneMicForDial: vi.fn(() => null), hangupCall: vi.fn() }));
vi.mock('@/features/integrations/webphone/webphone-state', () => ({ dialingBlockReason: vi.fn() }));
vi.mock('@/features/integrations/webphone/webphone-dial-correlation', () => {
  let seq = 0;
  return {
    reserveWebphoneDial: vi.fn(() => ({ token: `tok-${++seq}`, seq })),
    publishWebphoneDial: vi.fn((_seq: number, fn: () => void) => {
      fn();
      return true;
    }),
    cancelWebphoneDial: vi.fn(),
  };
});
// `contextMatchesCall` é a regra REAL do painel: o teste prova que o contexto de uma tentativa não casa com a seguinte.
vi.mock('@/features/integrations/webphone/webphone-call-context', async (original) => ({
  ...(await original<typeof import('@/features/integrations/webphone/webphone-call-context')>()),
  setWebphoneCallContext: vi.fn(),
  requestWebphoneAutoConclude: vi.fn(),
}));
vi.mock('@/features/calls/hooks/use-call-hangup-detection', () => ({ useCallHangupDetection: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));

import { reserveWebphoneDial } from '@/features/integrations/webphone/webphone-dial-correlation';

const cardOf = (leadId: string) =>
  ({ context: { leadId, company: { name: 'Empresa' }, decisionMaker: { name: 'Ana', phone: '11999990000' } }, approach: {}, generatedAt: '2026-11-13T15:00:00.000Z' }) as never;
const next = (leadId = 'A') => ({ success: true as const, data: { status: 'ok' as const, card: cardOf(leadId), live: true, tier: 'cold' as const, leadCardExtras: null, queue: 'normal' as const } });
const dialed = (callId: string, attemptNo: number) => ({ success: true as const, data: { status: 'dialed' as const, callId, providerCallId: `p-${callId}`, attemptNo } });
const refused = (code: 'sequence_pending' | 'sequence_unavailable') => ({ success: true as const, data: { status: 'refused' as const, code } });

const phone: { call: unknown } = { call: null };
/** Resultado da operadora POR LIGAÇÃO: o de uma tentativa nunca vale para outra. */
let answers: Record<string, 'answered' | 'not_answered'> = {};
let causes: Record<string, string> = {};
let lastToken = '';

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
async function started() {
  const hook = renderHook(() => useCockpitAutoDial({ enabled: true, live: true }));
  await act(async () => {
    await hook.result.current.start();
  });
  await advance(5000);
  return hook;
}
type Hook = Awaited<ReturnType<typeof started>>;

/** A sessão SIP da discagem mais recente entra e termina; o webhook diz o resultado de `callId`. */
async function finish(hook: Hook, callId: string, answer: 'answered' | 'not_answered') {
  lastToken = vi.mocked(reserveWebphoneDial).mock.results.at(-1)!.value.token;
  phone.call = { integrated: true, phase: 'active', dialToken: lastToken };
  hook.rerender();
  await advance(0);
  phone.call = { integrated: true, phase: 'ended', dialToken: lastToken };
  answers = { ...answers, [callId]: answer };
  hook.rerender();
  await advance(0);
}
const dialArgs = () => vi.mocked(dialAutoLeadAction).mock.calls.map((c) => c[0] as Record<string, unknown>);

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-13T15:00:00Z'));
  vi.clearAllMocks();
  phone.call = null;
  answers = {};
  causes = {};
  vi.mocked(useApi4ComWebphone).mockImplementation(() => ({ call: phone.call }) as never);
  vi.mocked(useWebphoneLeadAnswer).mockImplementation((id) => (id && answers[id]) || 'unknown');
  vi.mocked(getWebphoneState).mockImplementation(() => ({ call: phone.call }) as never);
  vi.mocked(dialingBlockReason).mockReturnValue(null);
  vi.mocked(getNextAutoDialCardAction).mockReset().mockResolvedValueOnce(next('A')).mockResolvedValue(next('B'));
  vi.mocked(dialAutoLeadAction).mockReset().mockResolvedValueOnce(dialed('c1', 1)).mockResolvedValueOnce(dialed('c2', 2)).mockResolvedValueOnce(dialed('c3', 3)).mockResolvedValue(dialed('c9', 1));
  vi.mocked(resolveAutoDialNoAnswerAction).mockReset().mockResolvedValue({ success: true, data: { status: 'recorded', attemptNo: 3 } });
  vi.mocked(concludeAutoDialCallAction).mockResolvedValue({ success: true, data: { status: 'recorded', disposition: 'x' } });
});
afterEach(() => vi.useRealTimers());

describe('sequência: 3 ligações seguidas no mesmo lead', () => {
  it('não atendeu → 5 s → liga de novo; só a 3ª grava "Não atendeu" e segue', async () => {
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    expect(hook.result.current.state).toEqual({ phase: 'retry-wait', secondsLeft: 5, attempt: 2 });
    expect(hook.result.current.statusText).toBe('Não atendeu: ligando de novo em 5 s (tentativa 2 de 3)');
    await advance(4000);
    expect(dialAutoLeadAction).toHaveBeenCalledTimes(1);
    await advance(1000);
    expect(dialArgs()[1]).toEqual({ leadId: 'A', expectLive: true, continueOf: 'c1', expectPhone: expect.stringContaining('11999990000') });
    await finish(hook, 'c2', 'not_answered');
    expect(resolveAutoDialNoAnswerAction).not.toHaveBeenCalled();
    await advance(5000);
    expect(dialArgs()[2]).toMatchObject({ leadId: 'A', continueOf: 'c2' });
    await finish(hook, 'c3', 'not_answered');
    expect(resolveAutoDialNoAnswerAction).toHaveBeenCalledWith({ callId: 'c3' });
    expect(hook.result.current.state.phase).toBe('countdown');
    expect(getNextAutoDialCardAction).toHaveBeenCalledTimes(2);
    await advance(5000);
    expect(dialArgs()[3]).not.toHaveProperty('continueOf');
  });

  it('o resultado, o contexto e o desligamento da tentativa anterior NÃO derrubam nem classificam a nova', async () => {
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    const firstToken = lastToken;
    const firstContext = vi.mocked(setWebphoneCallContext).mock.calls[0]![0];
    // A 2ª nasce com a sessão ainda tocando; o webphone ainda mostra a anterior encerrada por um instante.
    await advance(5000);
    expect(hook.result.current.callId).toBe('c2');
    expect(hook.result.current.state.phase).toBe('awaiting-session');
    const secondToken = vi.mocked(reserveWebphoneDial).mock.results.at(-1)!.value.token;
    expect(secondToken).not.toBe(firstToken);
    expect(vi.mocked(setWebphoneCallContext).mock.calls[1]![0]).toMatchObject({ callId: 'c2', dialToken: secondToken });
    expect(contextMatchesCall({ ...firstContext, dialToken: firstContext.dialToken ?? null, startedAt: Date.now() }, { startedAt: Date.now(), dialToken: secondToken })).toBe(false);
    phone.call = { integrated: true, phase: 'active', dialToken: secondToken };
    hook.rerender();
    await advance(60_000); // c1 continua "não atendeu"; c2 sem resultado
    expect(hook.result.current.state.phase).toBe('in-call');
    expect(hangupCall).not.toHaveBeenCalled();
    expect(dialAutoLeadAction).toHaveBeenCalledTimes(2);
    expect(resolveAutoDialNoAnswerAction).not.toHaveBeenCalled();
    expect(classifyAutoDialAnsweredAction).not.toHaveBeenCalled();
  });

  it.each(['USER_BUSY', 'CALL_REJECTED'])('ocupado/recusou (%s) na 1ª/2ª: nem começa a contagem; segue ao próximo lead sem gravar', async (cause) => {
    causes = { c1: cause };
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    expect(hook.result.current.state.phase).toBe('countdown');
    await advance(5000);
    expect(dialArgs()[1]).toMatchObject({ leadId: 'B' });
    expect(dialArgs()[1]).not.toHaveProperty('continueOf');
    expect(resolveAutoDialNoAnswerAction).not.toHaveBeenCalled();
  });

  it('linha ocupada na 3ª do dia: grava "Não atendeu" como sem a sequência', async () => {
    causes = { c1: 'USER_BUSY' };
    vi.mocked(dialAutoLeadAction).mockReset().mockResolvedValueOnce(dialed('c1', 3)).mockResolvedValue(dialed('c9', 1));
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    expect(resolveAutoDialNoAnswerAction).toHaveBeenCalledWith({ callId: 'c1' });
    expect(hook.result.current.state.phase).toBe('countdown');
  });

  it('atendeu na 2ª: para a sequência e espera o SDR', async () => {
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue({ success: true, data: { status: 'verdict', verdict: 'conversou', reason: 'long_enough', machine: false } });
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    await advance(5000);
    await finish(hook, 'c2', 'answered');
    expect(hook.result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    await advance(120_000);
    expect(dialAutoLeadAction).toHaveBeenCalledTimes(2);
  });

  it('caixa postal atendida (não conversou): não liga em seguida, o lead volta à fila', async () => {
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue({ success: true, data: { status: 'verdict', verdict: 'nao_conversou', reason: 'machine', machine: true } });
    const hook = await started();
    await finish(hook, 'c1', 'answered');
    expect(hook.result.current.state.phase).toBe('countdown');
    await advance(5000);
    expect(dialArgs()[1]).not.toHaveProperty('continueOf');
  });

  it('Pular: próximo lead sem gravar; Parar e Pausar não discam; Retomar não continua a sequência', async () => {
    for (const control of ['skip', 'stop', 'pause'] as const) {
      vi.mocked(getNextAutoDialCardAction).mockReset().mockResolvedValueOnce(next('A')).mockResolvedValue(next('B'));
      vi.mocked(dialAutoLeadAction).mockReset().mockResolvedValue(dialed('c1', 1));
      answers = {};
      phone.call = null;
      window.localStorage.clear();
      const hook = await started();
      await finish(hook, 'c1', 'not_answered');
      await advance(2000); // no meio da espera de 5 s
      act(() => hook.result.current[control]?.());
      await advance(0);
      expect(hook.result.current.state.phase).toBe(control === 'skip' ? 'countdown' : control === 'stop' ? 'off' : 'paused');
      if (control === 'pause') {
        await advance(60_000);
        expect(dialAutoLeadAction).toHaveBeenCalledTimes(1);
        act(() => hook.result.current.resume());
      }
      await advance(control === 'stop' ? 60_000 : 5000);
      expect(dialAutoLeadAction).toHaveBeenCalledTimes(control === 'stop' ? 1 : 2);
      if (control !== 'stop') {
        expect(dialArgs()[1]).toMatchObject({ leadId: 'B' });
        expect(dialArgs()[1]).not.toHaveProperty('continueOf');
      }
      expect(resolveAutoDialNoAnswerAction).not.toHaveBeenCalled();
      hook.unmount();
    }
  });

  it('operadora atrasada: pergunta de novo em 5 s; sequência recusada vai ao próximo lead sem pausar', async () => {
    vi.mocked(dialAutoLeadAction).mockReset().mockResolvedValueOnce(dialed('c1', 1)).mockResolvedValueOnce(refused('sequence_pending')).mockResolvedValueOnce(refused('sequence_unavailable')).mockResolvedValue(dialed('c9', 1));
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    await advance(5000);
    expect(hook.result.current.state).toMatchObject({ phase: 'retry-wait', secondsLeft: 5, attempt: 2 });
    await advance(5000);
    expect(dialArgs()[2]).toMatchObject({ continueOf: 'c1' });
    expect(hook.result.current.state.phase).toBe('countdown');
    await advance(5000);
    expect(dialArgs()[3]).toMatchObject({ leadId: 'B' });
    expect(dialArgs()[3]).not.toHaveProperty('continueOf');
  });

  it('424 na continuação (ramal ainda ocupado após os 5 s): tenta de novo a cada 5 s com a MESMA anterior, sem pausar', async () => {
    const busy = { success: true as const, data: { status: 'ramal_busy' as const, error: 'ocupado' } };
    vi.mocked(dialAutoLeadAction).mockReset().mockResolvedValueOnce(dialed('c1', 1)).mockResolvedValueOnce(busy).mockResolvedValueOnce(busy).mockResolvedValue(dialed('c2', 2));
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    await advance(5000);
    expect(hook.result.current.state.phase).toBe('releasing');
    await advance(5000);
    await advance(5000);
    expect(dialArgs()).toHaveLength(4);
    for (const args of dialArgs().slice(1)) expect(args).toMatchObject({ leadId: 'A', continueOf: 'c1' });
    expect(hook.result.current.callId).toBe('c2');
    expect(hook.result.current.state.phase).not.toBe('paused');
  });

  it('SDR conclui o lead durante a espera: o desfecho vai para a ligação anterior e não há nova tentativa', async () => {
    const hook = await started();
    await finish(hook, 'c1', 'not_answered');
    act(() => hook.result.current.concludeExternally?.('A', 'lost'));
    await advance(5000);
    expect(concludeAutoDialCallAction).toHaveBeenCalledWith({ callId: 'c1', kind: 'lost' });
    expect(dialArgs()[1]).toMatchObject({ leadId: 'B' });
    expect(resolveAutoDialNoAnswerAction).not.toHaveBeenCalled();
  });
});
