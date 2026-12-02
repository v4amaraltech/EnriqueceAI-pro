import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PendingActivity } from '@/features/activities/types';

import type { NextCallCardData } from '../types';
import { suggestApproach } from '../utils/call-approach';

import { CallSidePanel } from './CallSidePanel';
import { MotorLeadSidePanel } from './MotorLeadSidePanel';
import { NextCallCardBody } from './NextCallCard';

vi.mock('./LeadCardInsights', () => ({ LeadCardInsights: ({ leadId }: { leadId: string }) => <div data-testid="insights">{leadId}</div> }));
vi.mock('./use-lead-history', () => ({ useLeadHistory: () => ({ entries: [], status: 'ready' }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/cockpit', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/features/calls/actions/initiate-api4com-call', () => ({ initiateApi4ComCall: vi.fn() }));
vi.mock('../actions/call-outcome', () => ({ armCockpitCallOutcomeAction: vi.fn() }));
vi.mock('./CallOutcomePanel', () => ({ CallOutcomePanel: () => null }));
vi.mock('./CallMeetingDialogs', () => ({ CallMeetingWeekDialog: () => null, CallMeetingConfirmDialog: () => null }));
vi.mock('@/features/activities/components/ActivityPhonePanel', () => ({ ActivityPhonePanel: () => null }));
vi.mock('@/features/activities/components/ReturnContactNotice', () => ({ ReturnContactNotice: () => null, ReturnContactLoading: () => null }));
vi.mock('@/features/activities/hooks/useReturnContact', () => ({ useReturnContact: () => ({ ready: false, contact: null, failed: false }), returnTaskPhones: () => [] }));

const context: NextCallCardData['context'] = {
  leadId: 'lead-1',
  whyNow: { code: 'replied', label: 'Respondeu por email recentemente' },
  company: { name: 'Empresa Fictícia', cnpj: null, segmento: null, porte: null, status: 'contacted' },
  decisionMaker: { name: 'Pessoa', jobTitle: null, email: null, phone: null, partners: [] },
  signals: [],
  interactions: [],
  interactionsPage: { page: 1, perPage: 5, total: 0, hasMore: false },
  calls: [],
  callsPage: { page: 1, perPage: 5, total: 0, hasMore: false },
  objections: null,
  scores: { fit: null, engagement: null },
  missing: [],
};
const card: NextCallCardData = { context, approach: suggestApproach(context), generatedAt: '2026-12-02T12:00:00Z' };

const activity = {
  enrollmentId: 'e-1',
  stepId: 's-1',
  stepOrder: 1,
  totalSteps: 1,
  stepDay: 1,
  cadenceName: 'Cadência',
  callScript: null,
  lead: { id: 'lead-2', nome_fantasia: 'Empresa Fictícia', razao_social: null, cnpj: '', first_name: null, last_name: null, telefone: null, phones: null, socios: [], email: null },
} as unknown as PendingActivity;

const side = (over: Partial<React.ComponentProps<typeof CallSidePanel>> = {}) =>
  render(<CallSidePanel activity={activity} minimized={false} onMinimize={vi.fn()} onRestore={vi.fn()} onClose={vi.fn()} onMarkDone={vi.fn()} onLeadLost={vi.fn()} onScheduled={vi.fn()} {...over} />);

describe('dados do lead nos cartões do Cockpit', () => {
  it('painel do lead em ligação (motor)', () => {
    render(<MotorLeadSidePanel card={card} attemptNo={1} leadCardEnabled={false} open onOpenChange={vi.fn()} simulated={false} />);

    expect(screen.getByTestId('insights')).toHaveTextContent('lead-1');
  });

  it('cartão da próxima ligação', () => {
    render(<NextCallCardBody card={card} dialerProvider={null} />);

    expect(screen.getByTestId('insights')).toHaveTextContent('lead-1');
  });

  it('painel da tarefa de ligação, quando o Cockpit pede', () => {
    side({ showInsights: true });

    expect(screen.getByTestId('insights')).toHaveTextContent('lead-2');
  });

  it.each([
    ['sem pedir (tela de Atividades)', {}],
    ['na página de visualização', { showInsights: true, previewOnly: true }],
  ])('painel da tarefa %s: nada', (_name, props) => {
    side(props);

    expect(screen.queryByTestId('insights')).not.toBeInTheDocument();
  });
});
