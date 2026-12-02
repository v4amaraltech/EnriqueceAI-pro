import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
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
import { resolveMotorNoAnswer } from '../services/cockpit-auto-dial-outcome.service';
import { useApi4ComWebphone } from '@/features/integrations/webphone/useApi4ComWebphone';
import { useWebphoneLeadAnswer } from '@/features/integrations/webphone/useWebphoneLeadAnswer';
import { prepareWebphoneMicForDial } from '@/features/integrations/webphone/webphone-client';
import { dialingBlockReason } from '@/features/integrations/webphone/webphone-state';

import { useCockpitAutoDial } from './use-cockpit-auto-dial';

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
const apply = vi.hoisted(() => ({ applySdrCallResult: vi.fn() }));
vi.mock('@/features/calls/services/apply-sdr-call-result', () => apply);
vi.mock('@/features/calls/services/merge-calls-metadata', () => ({ mergeCallsMetadata: vi.fn(async () => ({ updated: true, error: null })) }));
vi.mock('@/features/calls/services/undo-ai-return-after-redial.service', () => ({ undoAiReturnAfterRedial: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('../services/cockpit-auto-dial.service', () => ({
  AUTO_DIAL_METADATA_KEY: 'cockpit_auto_dial',
  loadLeadCallStats: vi.fn(async () => ({ callsToday: 3, lastCallAt: null, conversationToday: false })),
}));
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
type Row = Record<string, unknown>;

/** Ligação no banco de mentira, lida pelo serviço REAL (resolveMotorNoAnswer). */
const call: Row = {};
function resetCall() {
  Object.assign(call, {
    id: 'call-1', org_id: 'org-1', user_id: 'u1', lead_id: 'A', answered_at: '2026-11-13T14:59:50Z', duration_seconds: 4,
    hangup_cause: 'NORMAL_CLEARING', notes: null, created_at: new Date().toISOString(), started_at: new Date().toISOString(), sdr_disposition: null,
    metadata: { cockpit_auto_dial: { attempt_no: 3 }, live_amd: { prediction: 'voicemail', confidence: 0.95 } },
  });
}
function db(): SupabaseClient {
  return {
    from: () => {
      const eq: Row = {};
      let patch: Row | null = null;
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'contains', 'limit']) b[m] = () => b;
      b.eq = (c: string, v: unknown) => {
        eq[c] = v;
        return b;
      };
      b.update = (v: Row) => {
        patch = v;
        return b;
      };
      b.maybeSingle = () => Promise.resolve({ data: call, error: null });
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
        if (patch && Object.entries(eq).every(([k, v]) => !(k in call) || call[k] === v)) Object.assign(call, patch);
        return Promise.resolve({ data: [{ id: 'call-1' }], error: null }).then(ok, ko);
      };
      return b;
    },
  } as unknown as SupabaseClient;
}

describe('Desfazer na 3ª tentativa + "Não foi conversa" — pelo SERVIÇO REAL (sem mock escondendo a recusa)', () => {
  beforeEach(() => {
    resetCall();
    apply.applySdrCallResult.mockImplementation(async (_s: unknown, input: { sdrOutcome: string }) => {
      call.sdr_disposition = input.sdrOutcome;
      return { success: true };
    });
    vi.mocked(getNextAutoDialCardAction).mockResolvedValue(ok('A', true));
    vi.mocked(classifyAutoDialAnsweredAction).mockResolvedValue(MACHINE);
    // a action de verdade só faz isto: repassa ao serviço com org/usuário da sessão e traduz "error" em falha
    vi.mocked(resolveAutoDialNoAnswerAction).mockImplementation((async (input: { callId: string; notConversation?: boolean; bySdr?: boolean }) => {
      const r = await resolveMotorNoAnswer({
        supabase: db(), orgId: 'org-1', userId: 'u1', callId: input.callId, now: new Date(),
        notConversation: input.notConversation, ...(input.bySdr ? { bySdr: true } : {}), trackAutoOutcome: true,
      });
      return r.status === 'error' ? { success: false, error: 'Falha ao registrar a ligação não atendida' } : { success: true, data: r };
    }) as never);
    // o Desfazer do servidor marca o marcador como desfeito, como o serviço real faz
    vi.mocked(undoAutoDialAutoOutcomeAction).mockImplementation((async () => {
      (call.metadata as Row).call_outcome_auto = { ...((call.metadata as Row).call_outcome_auto as Row), undone_at: new Date().toISOString(), undone_by: 'u1' };
      return { success: true, data: { status: 'undone', cleared: false } };
    }) as never);
    vi.mocked(recordAutoDialAutoOutcomeAction).mockImplementation((async () => {
      (call.metadata as Row).call_outcome_auto = { v: 1, source: 'amd_machine', prediction: 'voicemail', confidence: 0.95, min_confidence: 0.75, attempt_no: 3, recorded_at: new Date().toISOString() };
      return { success: true, data: { status: 'recorded', label: 'Caixa postal', source: 'amd_machine' } };
    }) as never);
  });

  it('o motor NÃO pausa nem fica sem o no_answer: o clique do SDR depois do Desfazer é gravado', async () => {
    let release: (() => void) | null = null;
    // O 1º registro automático (3ª tentativa) ainda está no ar quando o SDR desfaz
    vi.mocked(resolveAutoDialNoAnswerAction).mockImplementationOnce(
      () => new Promise((resolve) => { release = () => resolve({ success: true, data: { status: 'pending' } }); }) as never,
    );
    const { result } = await endAnswered(3);
    expect(result.current.state.phase).toBe('auto-completing');
    await act(async () => {
      await result.current.undoAutoOutcome?.();
    });
    expect(result.current.state).toEqual({ phase: 'awaiting-sdr', reason: 'answered' });
    expect(((call.metadata as Row).call_outcome_auto as Row).undone_at).toBeTruthy();

    await act(async () => {
      result.current.notConversation?.();
    });
    await advance(0);
    expect(call.sdr_disposition).not.toBeNull(); // o desfecho do SDR foi gravado de verdade pelo serviço
    expect(result.current.state.phase).toBe('countdown'); // seguiu
    expect(result.current.state.phase).not.toBe('paused');
    await act(async () => {
      release?.();
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(result.current.state.phase).not.toBe('paused');
  });

  it('o registro AUTOMÁTICO depois de desfeito continua recusado pelo servidor real (não burla o Desfazer)', async () => {
    (call.metadata as Row).call_outcome_auto = { v: 1, source: 'amd_machine', prediction: 'voicemail', confidence: 0.95, min_confidence: 0.75, attempt_no: 3, recorded_at: new Date().toISOString(), undone_at: new Date().toISOString(), undone_by: 'u1' };
    const r = await resolveMotorNoAnswer({ supabase: db(), orgId: 'org-1', userId: 'u1', callId: 'call-1', now: new Date(), notConversation: true, trackAutoOutcome: true });
    expect(r).toEqual({ status: 'refused' });
    expect(call.sdr_disposition).toBeNull();
  });
});
