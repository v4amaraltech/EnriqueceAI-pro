import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createServiceRoleClient } from '@/lib/supabase/service';

import * as actions from './followup-draft';

const mocks = vi.hoisted(() => ({ flag: vi.fn(), auth: vi.fn(), copied: vi.fn() }));
vi.mock('../services/followup-draft-flag', () => ({ isFollowupDraftEnabled: mocks.flag }));
vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: mocks.auth }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn(() => ({})) }));
vi.mock('../services/followup-draft.service', () => ({ markFollowupDraftCopied: mocks.copied }));

const CALL_ID = '6f1c2a3e-0000-4000-8000-000000000002';
const supabase = { auth: { getUser: async () => ({ data: { user: null } }) } };

describe('action de cópia do follow-up', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.flag.mockResolvedValue(true);
    mocks.copied.mockResolvedValue(true);
    mocks.auth.mockResolvedValue({ success: true, data: { orgId: 'o', userId: 'u', role: 'sdr', supabase } });
  });

  it('só a cópia é Server Action: ler e escrever ficam na rota, fora da fila', () => {
    expect(Object.keys(actions)).toEqual(['markFollowupDraftCopiedAction']);
  });

  it('desligada para o usuário: não toca em ligação', async () => {
    mocks.flag.mockResolvedValue(false);

    expect(await actions.markFollowupDraftCopiedAction({ callId: CALL_ID, channel: 'email' })).toEqual({ success: true, data: { recorded: false } });
    expect(mocks.copied).not.toHaveBeenCalled();
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('liberada: registra com a org e o usuário da sessão', async () => {
    await actions.markFollowupDraftCopiedAction({ callId: CALL_ID, channel: 'email' });

    expect(mocks.copied).toHaveBeenCalledWith(expect.objectContaining({ actor: { orgId: 'o', userId: 'u', isManager: false } }), CALL_ID, 'email');
  });

  it('rejeita entrada inválida', async () => {
    expect(await actions.markFollowupDraftCopiedAction({ callId: CALL_ID, channel: 'sms' })).toEqual({ success: false, error: 'Dados inválidos' });
  });
});
