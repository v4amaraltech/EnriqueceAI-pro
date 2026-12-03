import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@tests/mocks/postgrest-table';

import { createServiceRoleClient } from '@/lib/supabase/service';

import { isFollowupDraftEnabled } from './followup-draft-flag';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));

const rows = (flags: Array<Record<string, unknown>>) => vi.mocked(createServiceRoleClient).mockReturnValue(createFakeSupabase({ app_flags: flags }).client);
const piloto = { key: 'followup_draft_v1', enabled: false, allow_org_ids: ['org-1'], allow_user_ids: ['user-1'] };

describe('flag followup_draft_v1', () => {
  beforeEach(() => vi.clearAllMocks());

  it('linha ausente = desligada (outra chave não vale)', async () => {
    rows([{ ...piloto, key: 'outra', enabled: true }]);

    expect(await isFollowupDraftEnabled({ orgId: 'org-1', userId: 'user-1' })).toBe(false);
  });

  it('liga só o usuário listado da organização listada', async () => {
    rows([piloto]);

    expect(await isFollowupDraftEnabled({ orgId: 'org-1', userId: 'user-1' })).toBe(true);
    expect(await isFollowupDraftEnabled({ orgId: 'org-1', userId: 'user-2' })).toBe(false);
    expect(await isFollowupDraftEnabled({ orgId: 'org-2', userId: 'user-1' })).toBe(false);
  });

  it.each([
    ['organização listada', { allow_user_ids: [] }],
    ['lista nula', { allow_user_ids: null }],
    ['ligada global', { enabled: true, allow_user_ids: [] }],
  ])('lista de usuários vazia = desligada (%s)', async (_name, over) => {
    rows([{ ...piloto, ...over }]);

    expect(await isFollowupDraftEnabled({ orgId: 'org-1', userId: 'user-1' })).toBe(false);
  });

  it('ligada global também exige o usuário na lista', async () => {
    rows([{ ...piloto, enabled: true }]);

    expect(await isFollowupDraftEnabled({ orgId: 'org-1', userId: 'user-1' })).toBe(true);
    expect(await isFollowupDraftEnabled({ orgId: 'org-1', userId: 'user-2' })).toBe(false);
  });

  it('erro de leitura = desligada', async () => {
    vi.mocked(createServiceRoleClient).mockImplementation(() => {
      throw new Error('sem banco');
    });

    expect(await isFollowupDraftEnabled({ orgId: 'org-1', userId: 'user-1' })).toBe(false);
  });
});
