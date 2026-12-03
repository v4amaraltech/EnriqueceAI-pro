import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getAuthOrgIdResult: vi.fn() }));
const flag = vi.hoisted(() => ({ isCallOutcomeAutoEnabled: vi.fn() }));
const svc = vi.hoisted(() => ({ recordMotorAutoOutcome: vi.fn(), undoMotorAutoOutcome: vi.fn(), cancelMotorAutoOutcome: vi.fn() }));
const outcome = vi.hoisted(() => ({ resolveMotorNoAnswer: vi.fn() }));

vi.mock('@/lib/auth/get-org-id', () => auth);
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('@/features/calls/actions/initiate-api4com-call', () => ({ initiateApi4ComCall: vi.fn() }));
vi.mock('@/features/calls/services/merge-calls-metadata', () => ({ mergeCallsMetadata: vi.fn() }));
vi.mock('@/features/integrations/webphone/webphone-dial-correlation', () => ({ sameDialedPhone: vi.fn() }));
vi.mock('../services/cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(), isCockpitAutoDialLive: vi.fn() }));
vi.mock('../services/call-outcome-auto-flag', () => flag);
vi.mock('../services/cockpit-auto-outcome.service', () => svc);
vi.mock('../services/cockpit-auto-dial-outcome.service', () => outcome);
vi.mock('../services/cockpit-auto-dial.service', () => ({ AUTO_DIAL_METADATA_KEY: 'cockpit_auto_dial' }));
vi.mock('../services/call-outcome.service', () => ({ armCockpitCallOutcome: vi.fn() }));
vi.mock('../services/cockpit-auto-dial-extras.service', () => ({ loadLeadCardExtras: vi.fn() }));
vi.mock('../services/next-call-card.service', () => ({ buildNextCallCardForLead: vi.fn() }));

import { cancelAutoDialAutoOutcomeAction, recordAutoDialAutoOutcomeAction, resolveAutoDialNoAnswerAction, undoAutoDialAutoOutcomeAction } from './auto-dial';
import { isCockpitAutoDialEnabled } from '../services/cockpit-auto-dial-flag';

const CALL = '11111111-1111-4111-8111-111111111111';
const supabase = { tag: 'client' };

beforeEach(() => {
  vi.clearAllMocks();
  auth.getAuthOrgIdResult.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'u1', role: 'sdr', supabase } });
  flag.isCallOutcomeAutoEnabled.mockResolvedValue(true);
});

describe('recordAutoDialAutoOutcomeAction', () => {
  it('flag desligada: refused e NADA é lido nem gravado', async () => {
    flag.isCallOutcomeAutoEnabled.mockResolvedValue(false);
    expect(await recordAutoDialAutoOutcomeAction({ callId: CALL })).toEqual({ success: true, data: { status: 'refused' } });
    expect(svc.recordMotorAutoOutcome).not.toHaveBeenCalled();
  });

  it('confere a flag com a org e o usuário de quem chamou', async () => {
    svc.recordMotorAutoOutcome.mockResolvedValue({ status: 'none' });
    await recordAutoDialAutoOutcomeAction({ callId: CALL });
    expect(flag.isCallOutcomeAutoEnabled).toHaveBeenCalledWith({ orgId: 'org-1', userId: 'u1' });
  });

  it('flag ligada: delega ao serviço com org/usuário da sessão (o navegador só manda o callId)', async () => {
    svc.recordMotorAutoOutcome.mockResolvedValue({ status: 'recorded', label: 'Caixa postal', source: 'amd_machine' });
    const r = await recordAutoDialAutoOutcomeAction({ callId: CALL, orgId: 'outra', userId: 'outro' });
    expect(r).toEqual({ success: true, data: { status: 'recorded', label: 'Caixa postal', source: 'amd_machine' } });
    expect(svc.recordMotorAutoOutcome).toHaveBeenCalledWith(expect.objectContaining({ supabase, orgId: 'org-1', userId: 'u1', callId: CALL }));
  });

  it('sem base da IA: none (nada gravado)', async () => {
    svc.recordMotorAutoOutcome.mockResolvedValue({ status: 'none' });
    expect(await recordAutoDialAutoOutcomeAction({ callId: CALL })).toEqual({ success: true, data: { status: 'none' } });
  });

  it('erro do serviço vira falha; entrada inválida é recusada; sem login devolve o erro da sessão', async () => {
    svc.recordMotorAutoOutcome.mockResolvedValue({ status: 'error' });
    expect(await recordAutoDialAutoOutcomeAction({ callId: CALL })).toMatchObject({ success: false });
    expect(await recordAutoDialAutoOutcomeAction({ callId: 'x' })).toEqual({ success: false, error: 'Dados inválidos' });
    auth.getAuthOrgIdResult.mockResolvedValue({ success: false, error: 'Não autenticado' });
    expect(await recordAutoDialAutoOutcomeAction({ callId: CALL })).toEqual({ success: false, error: 'Não autenticado' });
  });
});

describe('undoAutoDialAutoOutcomeAction', () => {
  it('flag desligada: refused e nada é revertido', async () => {
    flag.isCallOutcomeAutoEnabled.mockResolvedValue(false);
    expect(await undoAutoDialAutoOutcomeAction({ callId: CALL })).toEqual({ success: true, data: { status: 'refused' } });
    expect(svc.undoMotorAutoOutcome).not.toHaveBeenCalled();
  });

  it('flag ligada: delega e devolve o resultado', async () => {
    svc.undoMotorAutoOutcome.mockResolvedValue({ status: 'undone', cleared: true });
    expect(await undoAutoDialAutoOutcomeAction({ callId: CALL })).toEqual({ success: true, data: { status: 'undone', cleared: true } });
    expect(svc.undoMotorAutoOutcome).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'org-1', userId: 'u1', callId: CALL }));
  });

  it('erro do serviço vira falha; entrada inválida é recusada', async () => {
    svc.undoMotorAutoOutcome.mockResolvedValue({ status: 'error' });
    expect(await undoAutoDialAutoOutcomeAction({ callId: CALL })).toMatchObject({ success: false });
    expect(await undoAutoDialAutoOutcomeAction({})).toEqual({ success: false, error: 'Dados inválidos' });
  });
});

describe('cancelAutoDialAutoOutcomeAction [F]', () => {
  it('flag desligada: não cancela nada', async () => {
    flag.isCallOutcomeAutoEnabled.mockResolvedValue(false);
    expect(await cancelAutoDialAutoOutcomeAction({ callId: CALL })).toEqual({ success: true, data: { cancelled: false } });
    expect(svc.cancelMotorAutoOutcome).not.toHaveBeenCalled();
  });

  it('flag ligada: delega com org/usuário da sessão', async () => {
    svc.cancelMotorAutoOutcome.mockResolvedValue({ status: 'cancelled' });
    expect(await cancelAutoDialAutoOutcomeAction({ callId: CALL })).toEqual({ success: true, data: { cancelled: true } });
    expect(svc.cancelMotorAutoOutcome).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'org-1', userId: 'u1', callId: CALL }));
    svc.cancelMotorAutoOutcome.mockResolvedValue({ status: 'error' });
    expect(await cancelAutoDialAutoOutcomeAction({ callId: CALL })).toMatchObject({ success: false });
  });
});

describe('resolveAutoDialNoAnswerAction repassa o rastreio só com a flag [D]', () => {
  beforeEach(() => {
    vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(true);
    outcome.resolveMotorNoAnswer.mockResolvedValue({ status: 'recorded', attemptNo: 3 });
  });

  it('flag ligada: trackAutoOutcome true', async () => {
    await resolveAutoDialNoAnswerAction({ callId: CALL });
    expect(outcome.resolveMotorNoAnswer).toHaveBeenCalledWith(expect.objectContaining({ trackAutoOutcome: true }));
  });

  it('flag desligada: o serviço é chamado exatamente como hoje (sem o campo)', async () => {
    flag.isCallOutcomeAutoEnabled.mockResolvedValue(false);
    await resolveAutoDialNoAnswerAction({ callId: CALL });
    expect(outcome.resolveMotorNoAnswer.mock.calls[0]![0]).not.toHaveProperty('trackAutoOutcome');
  });

  it('bySdr (clique do SDR) chega ao serviço; sem ele o campo nem existe', async () => {
    await resolveAutoDialNoAnswerAction({ callId: CALL, notConversation: true, bySdr: true });
    expect(outcome.resolveMotorNoAnswer).toHaveBeenLastCalledWith(expect.objectContaining({ bySdr: true, notConversation: true }));
    await resolveAutoDialNoAnswerAction({ callId: CALL, notConversation: true });
    expect(outcome.resolveMotorNoAnswer.mock.calls.at(-1)![0]).not.toHaveProperty('bySdr');
  });
});
