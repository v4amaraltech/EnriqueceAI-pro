import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type MicPermission,
  type WebphoneState,
  initialWebphoneState,
} from '@/features/integrations/webphone/webphone-state';

import { ActivityPhonePanel } from './ActivityPhonePanel';

// Textos sobre a extensão da API4COM: quem usa o webphone é orientado a desativá-la; quem não usa, a abri-la.

const actions = vi.hoisted(() => ({ initiateCall: vi.fn(), hangupCall: vi.fn() }));
const toasts = vi.hoisted(() => ({ error: vi.fn(), message: vi.fn() }));
const webphone = vi.hoisted(() => ({ state: null as unknown, request: vi.fn() }));

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), toasts) }));
vi.mock('@/features/calls/actions/initiate-call', () => ({
  initiateCall: actions.initiateCall,
  hangupCall: actions.hangupCall,
}));
vi.mock('@/features/calls/actions/classify-webphone-call', () => ({
  classifyWebphoneCall: vi.fn(),
}));
vi.mock('../actions/schedule-activity', () => ({ scheduleActivity: vi.fn() }));
vi.mock('@/features/leads/actions/lead-noshow', () => ({ markMeetingNoShow: vi.fn() }));
vi.mock('@/features/calls/hooks/use-call-hangup-detection', () => ({
  useCallHangupDetection: () => {},
}));
vi.mock('@/features/integrations/webphone/useApi4ComWebphone', () => ({
  useApi4ComWebphone: () => webphone.state,
}));
vi.mock('@/features/integrations/webphone/webphone-client', async () => {
  const { resolveMicForDial, webphoneMicNeedsGesture } = await vi.importActual<
    typeof import('@/features/integrations/webphone/webphone-state')
  >('@/features/integrations/webphone/webphone-state');
  return {
    getWebphoneState: () => webphone.state,
    hangupCall: vi.fn(),
    prepareWebphoneMicForDial: () => {
      const state = webphone.state as WebphoneState;
      if (!webphoneMicNeedsGesture(state)) return null;
      return resolveMicForDial(state, async () => {
        const permission = (await webphone.request()) as MicPermission;
        webphone.state = { ...state, mic: permission };
        return permission;
      });
    },
  };
});
vi.mock('@/features/integrations/webphone/useWebphoneCallContext', () => ({
  useWebphoneCallContext: () => ({ notes: '' }),
}));
vi.mock('@/features/integrations/webphone/useWebphoneLeadAnswer', () => ({
  useWebphoneLeadAnswer: () => 'unknown',
  useWebphoneCallOutcome: () => ({ leadAnswer: 'unknown', hangupCause: null, durationSeconds: 0 }),
}));
vi.mock('@/features/integrations/webphone/webphone-call-context', () => ({
  clearWebphoneCallContext: vi.fn(),
  notesRevisionForSubmit: () => 1,
  onWebphoneConcludeRequested: () => () => {},
  releaseWebphoneCallOwner: vi.fn(),
  setWebphoneCallContext: vi.fn(),
}));
vi.mock('./DockMicControl', () => ({ DockMicControl: () => null }));
vi.mock('@/features/calls/use-post-call-suggestion', () => ({
  usePostCallSuggestion: () => ({
    outcome: null,
    nextActivity: null,
    reason: null,
    source: null,
    alreadyFilled: false,
    alreadyFilledDisposition: null,
    meetingPrefill: null,
  }),
}));
vi.mock('@/features/integrations/components/ScheduleMeetingModal', () => ({
  ScheduleMeetingModal: () => null,
}));


const onMarkDone = vi.fn();

function panel(layout: 'dock' | 'full') {
  return (
    <ActivityPhonePanel
      layout={layout === 'dock' ? 'dock' : undefined}
      leadName="Mercante Net"
      leadId="969ea854-1724-4f22-85a3-3633cd314553"
      phoneNumber="11954958486"
      phones={[
        { formatted: '11954958486', raw: '11954958486', label: 'Celular', source: 'lead_telefone' },
      ]}
      isSending={false}
      onMarkDone={onMarkDone}
    />
  );
}

describe('ActivityPhonePanel: textos da extensão', () => {
  beforeEach(() => {
    actions.initiateCall.mockReset().mockResolvedValue({ success: false, error: '' });
    toasts.error.mockReset();
  });
  afterEach(() => cleanup());

  const usingWebphone: WebphoneState = { ...initialWebphoneState, registration: 'disconnected' };
  const off = /desative a extensão da api4com/i;

  it.each(['dock', 'full'] as const)('%s, com webphone ligado e fora do verde: manda desativar, não abrir', (layout) => {
    webphone.state = usingWebphone;
    const { container } = render(panel(layout));

    expect(container.textContent).toMatch(off);
    expect(container.textContent).not.toMatch(/está aberta|extensão\s+atende/i);
  });

  it('full, sem webphone: continua pedindo a extensão aberta', () => {
    webphone.state = initialWebphoneState;
    const { container } = render(panel('full'));

    expect(container.textContent).toMatch(/extensão API4COM \(webphone\).*está aberta/);
    expect(container.textContent).not.toMatch(off);
  });

  it('dock, sem webphone: a extensão atende o ramal', () => {
    webphone.state = initialWebphoneState;
    const { container } = render(panel('dock'));

    expect(container.textContent).toMatch(/A extensão atende o ramal/);
    expect(container.textContent).not.toMatch(off);
  });

  it('sem webphone e erro sem mensagem: o toast manda conferir a extensão aberta', async () => {
    webphone.state = initialWebphoneState;
    const user = userEvent.setup();
    render(panel('dock'));

    await user.click(screen.getByRole('button', { name: 'Ligar' }));

    await waitFor(() =>
      expect(toasts.error).toHaveBeenCalledWith(expect.stringMatching(/extensão API4COM está aberta/), expect.anything()),
    );
  });
});
