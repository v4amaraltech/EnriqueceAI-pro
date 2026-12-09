import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ result: vi.fn(), service: vi.fn() }));

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: mocks.service }));
vi.mock('@/lib/supabase/from', () => ({
  from: () => ({ select: () => ({ eq: () => ({ limit: async () => mocks.result() }) }) }),
}));

import { isLeadOriginGuardOn } from './lead-origin-guard-flag';

describe('isLeadOriginGuardOn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['linha ausente', { data: [], error: null }, true],
    ['sem dados', { data: null, error: null }, true],
    ['enabled = true', { data: [{ enabled: true }], error: null }, true],
    ['enabled = false', { data: [{ enabled: false }], error: null }, false],
    ['erro de leitura', { data: null, error: { message: 'x' } }, true],
  ])('%s', async (_name, result, expected) => {
    mocks.result.mockResolvedValue(result);

    expect(await isLeadOriginGuardOn()).toBe(expected);
  });

  it('exceção na leitura mantém travado', async () => {
    mocks.result.mockRejectedValue(new Error('rede'));

    expect(await isLeadOriginGuardOn()).toBe(true);
  });

  it('exceção ao criar o cliente mantém travado', async () => {
    mocks.service.mockImplementation(() => {
      throw new Error('sem chave');
    });

    expect(await isLeadOriginGuardOn()).toBe(true);
  });
});
