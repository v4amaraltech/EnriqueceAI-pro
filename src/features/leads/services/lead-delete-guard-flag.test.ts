import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ result: vi.fn(), key: vi.fn() }));

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: () => ({}) }));
vi.mock('@/lib/supabase/from', () => ({
  from: () => ({ select: () => ({ eq: (_c: string, key: string) => ((mocks.key(key)), { limit: async () => mocks.result() }) }) }),
}));

import { isLeadDeleteGuardOn } from './lead-delete-guard-flag';

describe('isLeadDeleteGuardOn', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['linha ausente', { data: [], error: null }, true],
    ['enabled = true', { data: [{ enabled: true }], error: null }, true],
    ['enabled = false', { data: [{ enabled: false }], error: null }, false],
    ['erro de leitura', { data: null, error: { message: 'x' } }, true],
  ])('%s', async (_name, result, expected) => {
    mocks.result.mockResolvedValue(result);

    expect(await isLeadDeleteGuardOn()).toBe(expected);
    expect(mocks.key).toHaveBeenCalledWith('lead_delete_guard');
  });

  it('exceção na leitura mantém travado', async () => {
    mocks.result.mockRejectedValue(new Error('rede'));

    expect(await isLeadDeleteGuardOn()).toBe(true);
  });
});
