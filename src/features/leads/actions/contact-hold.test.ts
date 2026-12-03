import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireAuthWithMember } from '@/lib/auth/require-auth-with-member';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { removeContactHoldAction } from './contact-hold';
import { logLeadEvent } from './log-lead-event';

vi.mock('@/lib/auth/require-auth-with-member', () => ({ requireAuthWithMember: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('./log-lead-event', () => ({ logLeadEvent: vi.fn() }));

const HOLD = '11111111-1111-4111-8111-111111111111';
let filters: unknown[][];

function database(rows: Array<{ lead_id: string; origem: string }>) {
  const b: Record<string, unknown> = {
    delete: () => (filters.push(['delete']), b),
    eq: (...a: unknown[]) => (filters.push(['eq', ...a]), b),
    like: (...a: unknown[]) => (filters.push(['like', ...a]), b),
    select: () => Promise.resolve({ data: rows, error: null }),
  };
  vi.mocked(createServiceRoleClient).mockReturnValue({ from: () => b } as never);
}

describe('desbloquear contato', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    filters = [];
    vi.mocked(requireAuthWithMember).mockResolvedValue({ userId: 'gestor', orgId: 'org-1', role: 'manager' });
    database([{ lead_id: 'lead-1', origem: 'ligacao_opt_out:call-1' }]);
  });

  it('SDR não desbloqueia', async () => {
    vi.mocked(requireAuthWithMember).mockResolvedValue({ userId: 'sdr', orgId: 'org-1', role: 'sdr' });
    expect(await removeContactHoldAction({ holdId: HOLD })).toEqual({ success: false, error: 'Só um gestor pode desbloquear.' });
    expect(filters).toEqual([]);
  });

  it('gestor: apaga só na própria org e só bloqueio de pedido falado; registra quem desbloqueou', async () => {
    expect(await removeContactHoldAction({ holdId: HOLD })).toEqual({ success: true, data: { leadId: 'lead-1' } });
    expect(filters).toEqual([['delete'], ['eq', 'id', HOLD], ['eq', 'org_id', 'org-1'], ['like', 'origem', 'ligacao\\_opt\\_out:%']]);
    expect(logLeadEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: 'contact_hold_removed', userId: 'gestor', leadId: 'lead-1' }));
  });

  it('nada apagado: erro e sem registro; id inválido nem consulta', async () => {
    database([]);
    expect((await removeContactHoldAction({ holdId: HOLD })).success).toBe(false);
    expect(logLeadEvent).not.toHaveBeenCalled();
    filters = [];
    expect((await removeContactHoldAction({ holdId: 'x' })).success).toBe(false);
    expect(filters).toEqual([]);
  });
});
