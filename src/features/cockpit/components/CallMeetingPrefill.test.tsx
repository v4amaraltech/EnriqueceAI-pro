import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { scheduleMeeting } from '@/features/integrations/actions/schedule-meeting';

import { CallMeetingConfirmDialog, CallMeetingWeekDialog, type MeetingChoice, type SchedulingPreview } from './CallMeetingDialogs';
import { useMotorLeadActions } from './use-motor-lead-actions';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), message: vi.fn() } }));
vi.mock('@/features/integrations/components/WhatsAppInviteModal', () => ({ WhatsAppInviteModal: () => null }));
vi.mock('@/features/integrations/actions/manage-calendar', () => ({ getCalendarAuthUrl: vi.fn() }));
vi.mock('@/features/activities/actions/check-whatsapp-status', () => ({ checkWhatsAppConnected: vi.fn(async () => false) }));
vi.mock('@/features/leads/actions/get-missing-meeting-fields', () => ({ getMissingMeetingFields: vi.fn(async () => ({ success: true, data: [] })) }));
vi.mock('@/features/settings-prospecting/actions/closers-crud', () => ({ listClosers: vi.fn(async () => ({ success: true, data: [] })) }));
vi.mock('@/features/meetings/closer-availability.action', () => ({ getCloserAvailability: vi.fn() }));
vi.mock('@/features/integrations/actions/schedule-meeting', () => ({
  scheduleMeeting: vi.fn(),
  getLoggedUserEmail: vi.fn(async () => ({ success: true, data: 'sdr@exemplo.test' })),
  getLeadFaturamento: vi.fn(async () => ({ success: true, data: 1000 })),
}));
vi.mock('./MotorCallbackDialog', () => ({ MotorCallbackDialog: () => null }));
vi.mock('./ReferContactDialog', () => ({ ReferContactDialog: () => null }));
vi.mock('@/features/leads/components/MarkLeadLostDialog', () => ({ MarkLeadLostDialog: () => null }));

const closer = { id: 'closer-1', name: 'Closer Fixture', email: 'closer@exemplo.test' };

/** Semana de 9 a 13/11/2026, agora = segunda 09:30 BRT. Terça 14:00 é compromisso no Google. */
const preview: SchedulingPreview = {
  now: new Date('2026-11-09T12:30:00Z'),
  organizerEmail: 'sdr@exemplo.test',
  skipSubmit: true,
  busy: [{ start: '2026-11-10T17:00:00Z', end: '2026-11-10T18:00:00Z', title: 'Compromisso' }],
  closersSchedulable: [closer],
  closersAll: [closer],
};

function week(initialDate: string | null, initialTime: string | null, sourceCallAt: string | null = null) {
  const onChoose = vi.fn<(choice: MeetingChoice) => void>();
  const view = render(<CallMeetingWeekDialog open onOpenChange={vi.fn()} preview={preview} onChoose={onChoose} initialDate={initialDate} initialTime={initialTime} sourceCallAt={sourceCallAt} />);
  return { onChoose, view };
}
function pickCloser() {
  fireEvent.click(screen.getByRole('button', { name: /^Closers/ }));
  fireEvent.click(screen.getByTestId('closer-closer-1'));
}
const scheduleButton = () => screen.getByRole('button', { name: (name) => name === 'Agendar' });
const note = () => screen.queryByTestId('meeting-prefill-note')?.textContent ?? null;
const pressed = (id: string) => screen.getByTestId(id).getAttribute('aria-pressed');

describe('semana preenchida pela ligação', () => {
  it('abre na semana dita e, com o closer, marca o horário livre: 2 cliques', () => {
    const { onChoose } = week('2026-11-17', '15:00');
    expect(note()).toContain('Preenchido pela IA — confira');
    expect(note()).toContain('17/11 às 15:00');
    expect(note()).toContain('Escolha um closer');
    pickCloser();
    expect(pressed('slot-1-15')).toBe('true');
    expect(note()).toContain('já marcado');
    fireEvent.click(scheduleButton());
    expect(onChoose.mock.calls[0]?.[0].start.toISOString()).toBe('2026-11-17T18:00:00.000Z');
    expect(onChoose.mock.calls[0]?.[0]).not.toHaveProperty('allowOverlap');
  });

  it('horário ocupado: destaca e avisa, sem marcar', () => {
    week('2026-11-10', '14:00');
    pickCloser();
    expect(pressed('slot-1-14')).toBe('false');
    expect(screen.getByTestId('slot-1-14').getAttribute('data-suggested')).toBe('true');
    expect(note()).toContain('Atenção');
    expect(scheduleButton()).toBeDisabled();
    expect(screen.queryByTestId('overlap-confirm-dialog')).toBeNull();
  });

  it('só o dia, ou hora fora da grade: abre a semana sem marcar', () => {
    const { view } = week('2026-11-17', '15:30');
    pickCloser();
    expect(note()).toContain('não está na grade');
    expect(scheduleButton()).toBeDisabled();
    view.unmount();
    week('2026-11-17', null);
    expect(note()).toContain('sem horário');
  });

  it('limpar a seleção ou trocar de semana larga a sugestão sem pular de semana à força', () => {
    week('2026-11-17', '15:00');
    pickCloser();
    fireEvent.click(screen.getByRole('button', { name: 'Limpar seleção' }));
    expect(note()).toBeNull();
    expect(pressed('slot-1-15')).toBe('false');
    expect(screen.getByText(/16 – 20 de novembro/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByText(/9 – 13 de novembro/)).toBeTruthy();
  });

  it('sugestão que chega depois de o SDR escolher não troca a escolha', () => {
    const { view, onChoose } = week(null, null);
    pickCloser();
    fireEvent.click(screen.getByTestId('slot-1-9'));
    view.rerender(<CallMeetingWeekDialog open onOpenChange={vi.fn()} preview={preview} onChoose={onChoose} initialDate="2026-11-17" initialTime="15:00" />);
    fireEvent.click(scheduleButton());
    expect(onChoose.mock.calls[0]?.[0].start.toISOString()).toBe('2026-11-10T12:00:00.000Z');
  });

  it('o aviso mostra a hora da ligação de origem', () => {
    week('2026-11-17', '15:00', '2026-11-09T11:45:00Z');
    expect(note()).toContain('dito na ligação de 09/11 às 08:45: 17/11 às 15:00');
  });

  it('sem sugestão: igual a antes', () => {
    week(null, null);
    pickCloser();
    expect(note()).toBeNull();
    expect(scheduleButton()).toBeDisabled();
    expect(screen.getByText(/9 – 13 de novembro/)).toBeTruthy();
  });
});

const choice: MeetingChoice = { start: new Date('2026-11-17T18:00:00Z'), end: new Date('2026-11-17T19:00:00Z'), closer };

async function confirm(leadEmail: string | null, spokenEmail: string | null) {
  vi.mocked(scheduleMeeting).mockResolvedValue({ success: false, error: 'parar aqui' });
  render(<CallMeetingConfirmDialog open choice={choice} leadId="lead-1" leadName="Empresa Fictícia" leadEmail={leadEmail} spokenEmail={spokenEmail} sourceCallAt="2026-11-09T11:45:00Z" onOpenChange={vi.fn()} onScheduled={vi.fn()} />);
  await waitFor(() => expect(screen.getByLabelText(/Faturamento/)).not.toHaveValue(''));
}
async function attendees() {
  await act(async () => {
    fireEvent.click(screen.getByTestId('confirm-meeting'));
  });
  return vi.mocked(scheduleMeeting).mock.calls.at(-1)?.[1].attendeeEmails ?? [];
}

describe('e-mail dito na confirmação', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([null, 'cadastro@exemplo.test'])('nunca vem marcado (cadastro: %s)', async (leadEmail) => {
    await confirm(leadEmail, 'dito@exemplo.test');
    expect(screen.getByRole('checkbox', { name: /usar este/ })).not.toBeChecked();
    expect(screen.getByTestId('spoken-email').textContent).toContain('E-mail dito na ligação de 09/11 às 08:45: dito@exemplo.test — usar este');
    expect(screen.getByTestId('spoken-email').textContent).toContain('Preenchido pela IA — confira');
    expect(await attendees()).not.toContain('dito@exemplo.test');
  });

  it('marcando, troca só no convite; desmarcando, volta', async () => {
    await confirm('cadastro@exemplo.test', 'dito@exemplo.test');
    const box = screen.getByRole('checkbox', { name: /usar este/ });
    fireEvent.click(box);
    expect(await attendees()).toEqual(['dito@exemplo.test', 'closer@exemplo.test', 'sdr@exemplo.test']);
    fireEvent.click(box);
    expect(await attendees()).toEqual(['cadastro@exemplo.test', 'closer@exemplo.test', 'sdr@exemplo.test']);
  });

  it('igual ao do cadastro ou ausente: nada aparece', async () => {
    await confirm('dito@exemplo.test', 'Dito@exemplo.test');
    expect(screen.queryByTestId('spoken-email')).toBeNull();
  });
});

const LEAD = '6f1c2a3e-0000-4000-8000-000000000001';
const fetchMock = vi.fn();

function Harness({ simulated = false, previewOnly = false }: { simulated?: boolean; previewOnly?: boolean }) {
  const actions = useMotorLeadActions({ leadId: LEAD, leadName: 'Empresa Fictícia', leadEmail: null, simulated, previewOnly, schedulingPreview: previewOnly ? preview : undefined });
  return (
    <div>
      <button type="button" data-testid="open" onClick={actions.schedule} />
      {actions.dialogs}
    </div>
  );
}

describe('consulta só ao abrir o "Agendar reunião"', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const answer = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });
  const ready = { status: 'ready', callId: 'c', callAt: '2026-11-09T11:45:00Z', date: '2099-11-17', time: '15:00', email: null, source: 'ia' };
  const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('enquanto "pending", o diálogo fica aberto e a sugestão entra quando chega', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(answer({ status: 'pending' })).mockResolvedValueOnce(answer({ status: 'pending' })).mockResolvedValue(answer(ready));
    render(<Harness />);
    fireEvent.click(screen.getByTestId('open'));
    await advance(0);
    expect(screen.getByTestId('call-week-dialog')).toBeTruthy();
    expect(note()).toBeNull();
    await advance(6_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(note()).toContain('Preenchido pela IA');
  });

  it('desiste em 30 s', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(answer({ status: 'pending' }));
    render(<Harness />);
    fireEvent.click(screen.getByTestId('open'));
    await advance(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it('"none" não repete; saindo da tela, para de consultar', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(answer({ status: 'none' }));
    const view = render(<Harness />);
    fireEvent.click(screen.getByTestId('open'));
    await advance(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValue(answer({ status: 'pending' }));
    fireEvent.click(screen.getByTestId('open'));
    await advance(0);
    view.unmount();
    await advance(20_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('não consulta ao montar; ao abrir, mostra o selo', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true, data: { status: 'ready', callId: 'c', date: '2099-11-17', time: '15:00', email: null, source: 'ia' } }) });
    render(<Harness />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('open'));
    await screen.findByTestId('meeting-prefill-note');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/cockpit/meeting-prefill?leadId=${LEAD}`);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('falha: diálogo abre como sempre', async () => {
    fetchMock.mockRejectedValue(new Error('fora'));
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('open'));
    });
    expect(screen.getByTestId('call-week-dialog')).toBeTruthy();
    expect(note()).toBeNull();
  });

  it.each([{ simulated: true }, { previewOnly: true }])('simulado ou visualização não consulta: %o', (props) => {
    render(<Harness {...props} />);
    fireEvent.click(screen.getByTestId('open'));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
