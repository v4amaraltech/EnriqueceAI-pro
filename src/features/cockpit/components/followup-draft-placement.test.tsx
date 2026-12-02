import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UseCockpitAutoDialResult } from '../hooks/use-cockpit-auto-dial';

import { CallOutcomePanel } from './CallOutcomePanel';
import { DialerTabView } from './DialerTab';
import { NextCallCardWithEngine } from './NextCallCardWithEngine';

const mocks = vi.hoisted(() => ({
  leadActions: vi.fn(),
  answered: vi.fn(),
  engine: vi.fn(),
  outcome: vi.fn(),
}));

vi.mock('./FollowupDraftPanel', () => ({ FollowupDraftPanel: ({ callId }: { callId: string }) => <div data-testid="followup">{callId}</div> }));
vi.mock('./use-motor-lead-actions', () => ({
  useMotorLeadActions: (input: unknown) => {
    mocks.leadActions(input);
    return { schedule: vi.fn(), callback: vi.fn(), refer: vi.fn(), disqualify: vi.fn(), callbackBusy: false, dialogs: null };
  },
}));
vi.mock('./AutoDialAnsweredActions', () => ({
  AutoDialAnsweredActions: (props: unknown) => {
    mocks.answered(props);
    return null;
  },
  AutoDialAnsweredBlock: () => null,
  AutoDialUnknownResultBlock: () => null,
}));
vi.mock('./CockpitAutoDialBar', () => ({ CockpitAutoDialBar: () => null }));
vi.mock('./MotorLeadSidePanel', () => ({ MotorLeadSidePanel: () => null }));
vi.mock('./DialerDaySummary', () => ({ DialerDaySummary: () => null }));
vi.mock('./VerbalConsentButton', () => ({ VerbalConsentButton: () => null }));
vi.mock('../hooks/use-cockpit-auto-dial', () => ({ useCockpitAutoDial: () => mocks.engine() }));
vi.mock('../hooks/use-auto-dial-day-stats', () => ({ useAutoDialDayStats: () => null }));
vi.mock('../hooks/use-motor-call-note-saver', () => ({ useMotorCallNoteSaver: () => vi.fn() }));
vi.mock('../hooks/use-motor-webphone-notes', () => ({ useMotorWebphoneNotes: () => {} }));
vi.mock('../hooks/use-motor-panel-note', () => ({ useMotorPanelNote: () => ({ flush: vi.fn(), getValue: () => '', append: () => '' }) }));
vi.mock('@/features/integrations/webphone/webphone-client', () => ({ hangupCall: vi.fn() }));
vi.mock('../actions/call-outcome', () => ({ getCockpitCallOutcome: mocks.outcome }));

const card = { context: { leadId: 'lead-1', company: { name: 'Empresa Fictícia', status: 'contacted' }, decisionMaker: { email: null } } };
function engine(over: Partial<UseCockpitAutoDialResult> = {}) {
  return {
    state: { phase: 'awaiting-sdr', reason: 'answered' },
    simulated: false,
    callId: 'call-9',
    card,
    attemptNo: 1,
    leadCardExtras: null,
    concludeExternally: vi.fn(),
    scheduleCallback: vi.fn(async () => ({ ok: true })),
    ...over,
  } as unknown as UseCockpitAutoDialResult;
}

type Acted = { onLeadActed: (kind: 'scheduled' | 'lost') => void; scheduleCallback: (input: { scheduledAt: Date }) => Promise<unknown> };
const surfaces = [
  ['aba Discador', (e: UseCockpitAutoDialResult) => <DialerTabView engine={e} queue="normal" onQueueChange={() => {}} />, () => mocks.leadActions.mock.calls.at(-1)?.[0] as Acted],
  [
    'cartão com motor',
    (e: UseCockpitAutoDialResult) => {
      mocks.engine.mockReturnValue(e);
      return <NextCallCardWithEngine card={null} dialerProvider="api4com" autoDial={{ enabled: true, live: true }} />;
    },
    () => mocks.answered.mock.calls.at(-1)?.[0] as Acted,
  ],
] as const;

describe.each(surfaces)('follow-up no motor (%s)', (_name, view, acted) => {
  beforeEach(() => vi.clearAllMocks());

  it('não aparece antes de o SDR escolher a ação', () => {
    render(view(engine()));

    expect(screen.queryByTestId('followup')).not.toBeInTheDocument();
  });

  it('aparece depois de agendar, para a ligação atual, e a discagem segue igual', () => {
    const e = engine();
    render(view(e));

    act(() => acted().onLeadActed('scheduled'));

    expect(screen.getByTestId('followup')).toHaveTextContent('call-9');
    expect(e.concludeExternally).toHaveBeenCalledWith('lead-1', 'scheduled');
  });

  it('aparece depois de "Ligar depois" gravado; se a gravação falhar, não', async () => {
    const failing = engine({ scheduleCallback: vi.fn(async () => ({ ok: false as const, error: 'x' })) });
    const { unmount } = render(view(failing));
    await act(async () => void (await acted().scheduleCallback({ scheduledAt: new Date() })));
    expect(screen.queryByTestId('followup')).not.toBeInTheDocument();
    unmount();

    render(view(engine()));
    await act(async () => void (await acted().scheduleCallback({ scheduledAt: new Date() })));
    expect(screen.getByTestId('followup')).toBeInTheDocument();
  });

  it('simulado não mostra', () => {
    render(view(engine({ simulated: true })));

    act(() => acted().onLeadActed('scheduled'));

    expect(screen.queryByTestId('followup')).not.toBeInTheDocument();
  });
});

describe('follow-up no cartão manual', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  it.each([
    ['conversa', { state: 'confirmed', source: 'sdr', disposition: 'relevant_conversation', summary: null, callbackAt: null, callbackScheduled: false }, 1],
    ['caixa postal', { state: 'confirmed', source: 'ai', disposition: 'voicemail', summary: null, callbackAt: null, callbackScheduled: false }, 0],
    ['não atendeu', { state: 'not_answered', hangupCause: null }, 0],
  ])('resultado %s', async (_name, outcome, shown) => {
    mocks.outcome.mockResolvedValue({ success: true, data: { status: 'ok', outcome } });
    render(<CallOutcomePanel callId="call-9" leadId="lead-1" />);

    await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)));

    await waitFor(() => expect(mocks.outcome).toHaveBeenCalled());
    expect(screen.queryAllByTestId('followup')).toHaveLength(shown);
    vi.useRealTimers();
  });
});
