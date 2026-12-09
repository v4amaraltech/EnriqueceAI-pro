import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  logAudit: vi.fn(),
  update: vi.fn(),
  guardOn: vi.fn(),
  current: { lead_source: 'Outbound', canal: 'Indicação', notes: 'x' } as Record<string, unknown> | null,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: mocks.auth }));
vi.mock('@/lib/audit/audit-log', () => ({ logAudit: mocks.logAudit }));
vi.mock('./log-lead-event', () => ({ logLeadEvent: vi.fn() }));
vi.mock('../services/lead-origin-guard-flag', () => ({ isLeadOriginGuardOn: mocks.guardOn }));
vi.mock('./recalc-fit-scores', () => ({ recalcFitScoreForLead: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/lib/supabase/from', () => ({
  from: (_db: unknown, table: string) => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.single = async () => ({ data: mocks.current, error: null });
    chain.update = (values: Record<string, unknown>) => {
      const done = { eq: () => done, then: (resolve: (v: unknown) => unknown) => Promise.resolve(mocks.update(table, values)).then(resolve) };
      return done;
    };
    return chain;
  },
}));

import { updateLead } from './update-lead';

const MESSAGE = 'Somente o gestor pode alterar Origem ou Sub-origem.';
const as = (role: 'manager' | 'sdr') => mocks.auth.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'user-1', role, supabase: {} } });

describe('updateLead — Origem e Sub-origem só para o gestor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.current = { lead_source: 'Outbound', canal: 'Indicação', notes: 'x' };
    mocks.update.mockReturnValue({ error: null });
    mocks.guardOn.mockResolvedValue(true);
  });

  it.each([
    ['canal', { canal: 'Evento' }],
    ['lead_source', { lead_source: 'Blackbox' }],
    ['os dois', { lead_source: 'Blackbox', canal: 'Evento' }],
  ])('SDR muda %s: recusa antes de gravar e registra a tentativa', async (_name, updates) => {
    as('sdr');

    const result = await updateLead('lead-1', updates);

    expect(result).toEqual({ success: false, error: MESSAGE });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.logAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'lead.origin_change_blocked', resourceType: 'lead', resourceId: 'lead-1', metadata: expect.objectContaining({ layer: 'app' }) }),
    );
    expect(JSON.stringify(mocks.logAudit.mock.calls[0])).not.toContain('Evento');
  });

  it('SDR regrava os mesmos valores (e muda outro campo): passa', async () => {
    as('sdr');

    const result = await updateLead('lead-1', { lead_source: 'Outbound', canal: 'Indicação', notes: 'novo' });

    expect(result).toEqual({ success: true, data: undefined });
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'lead.origin_change_blocked' }));
  });

  it.each([
    ['Origem e Sub-origem vazias (null)', { lead_source: null, canal: null }],
    ['Origem e Sub-origem vazias (string vazia)', { lead_source: '', canal: '' }],
  ])('SDR preenche campo vazio — %s: passa', async (_name, current) => {
    as('sdr');
    mocks.current = { ...current, notes: 'x' };

    const result = await updateLead('lead-1', { lead_source: 'Outbound', canal: 'Evento' });

    expect(result.success).toBe(true);
    expect(mocks.update).toHaveBeenCalledWith('leads', expect.objectContaining({ lead_source: 'Outbound', canal: 'Evento' }));
    expect(mocks.logAudit).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'lead.origin_change_blocked' }));
  });

  it('SDR preenche só o vazio e não mexe no preenchido: passa', async () => {
    as('sdr');
    mocks.current = { lead_source: 'Outbound', canal: null };

    const result = await updateLead('lead-1', { lead_source: 'Outbound', canal: 'Evento' });

    expect(result.success).toBe(true);
  });

  it('SDR apaga um valor existente: recusa', async () => {
    as('sdr');

    const result = await updateLead('lead-1', { lead_source: null });

    expect(result).toEqual({ success: false, error: MESSAGE });
  });

  it('SDR troca por apelido do mesmo valor (caixa e acento): passa', async () => {
    as('sdr');
    mocks.current = { lead_source: 'Outbound', canal: 'Indicação' };

    expect((await updateLead('lead-1', { canal: 'indicacao' })).success).toBe(true);
  });

  it('chave lead_origin_guard desligada libera o SDR no app', async () => {
    as('sdr');
    mocks.guardOn.mockResolvedValue(false);

    const result = await updateLead('lead-1', { canal: 'Evento' });

    expect(result.success).toBe(true);
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.logAudit).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'lead.origin_change_blocked' }));
  });

  it('chave que falha ao ler (guardOn = true) mantém travado', async () => {
    as('sdr');
    mocks.guardOn.mockResolvedValue(true);

    expect(await updateLead('lead-1', { canal: 'Evento' })).toEqual({ success: false, error: MESSAGE });
  });

  it('gestor não precisa consultar a chave', async () => {
    as('manager');

    await updateLead('lead-1', { canal: 'Evento' });

    expect(mocks.guardOn).not.toHaveBeenCalled();
  });

  it('SDR muda só outro campo: passa', async () => {
    as('sdr');

    expect((await updateLead('lead-1', { notes: 'novo' })).success).toBe(true);
  });

  it('gestor muda Origem e Sub-origem: passa', async () => {
    as('manager');

    const result = await updateLead('lead-1', { lead_source: 'Blackbox', canal: 'Evento' });

    expect(result.success).toBe(true);
    expect(mocks.update).toHaveBeenCalledWith('leads', expect.objectContaining({ lead_source: 'Blackbox', canal: 'Evento' }));
  });

  it('erro 42501 do trigger vira a mensagem amigável e é registrado', async () => {
    as('manager');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.update.mockReturnValue({ error: { code: '42501', message: 'Somente o gestor pode alterar Origem ou Sub-origem' } });

    const result = await updateLead('lead-1', { canal: 'Evento' });

    expect(result).toEqual({ success: false, error: MESSAGE });
    expect(mocks.logAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'lead.origin_change_blocked', metadata: { fields: ['canal'], layer: 'db' } }),
    );
  });

  it('42501 de outra causa (RLS) não vira a mensagem da trava', async () => {
    as('manager');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.update.mockReturnValue({ error: { code: '42501', message: 'new row violates row-level security policy for table "leads"' } });

    const result = await updateLead('lead-1', { canal: 'Evento' });

    expect(result).toEqual({ success: false, error: 'Erro ao atualizar lead. Tente novamente.' });
    expect(mocks.logAudit).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'lead.origin_change_blocked' }));
  });
});
