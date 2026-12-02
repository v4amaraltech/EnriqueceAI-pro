import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@tests/mocks/postgrest-table';

import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { GET } from './route';

vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));

const LEAD = '6f1c2a3e-0000-4000-8000-000000000003';
type Row = Record<string, unknown>;

function database({ flag = { key: 'lead_card_insights_v1', enabled: false, allow_org_ids: ['org-1'], allow_user_ids: [] as string[] } as Row | null, lead = {} as Row, broken = '' } = {}) {
  vi.mocked(createServiceRoleClient).mockReturnValue(createFakeSupabase({ app_flags: flag ? [flag] : [] }).client);
  const fake = createFakeSupabase({
    custom_fields: [
      { id: 'f-tier', org_id: 'org-1', field_name: 'Tier', sort_order: 1 },
      { id: 'f-outra', org_id: 'org-2', field_name: 'Oportunidades', sort_order: 1 },
    ],
    leads: [{ id: LEAD, org_id: 'org-1', deleted_at: null, custom_field_values: { 'f-tier': 'Tier A', 'f-outra': 'de outra org' }, ...lead }],
  });
  const base = fake.client as unknown as { from: (t: string) => Record<string, unknown> };
  const client = {
    from: vi.fn((table: string) => {
      const builder = base.from(table);
      if (table === broken) {
        const failure = { data: null, error: { message: 'falhou' } };
        builder.maybeSingle = () => Promise.resolve(failure);
        builder.then = (ok: (r: unknown) => unknown) => Promise.resolve(failure).then(ok);
      }
      return builder;
    }),
  };
  vi.mocked(getAuthOrgIdResult).mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'user-1', role: 'sdr', supabase: client as never } });
  return client;
}

const get = (query = `?leadId=${LEAD}`) => GET(new NextRequest(`http://localhost/api/cockpit/lead-card-insights${query}`));

describe('GET /api/cockpit/lead-card-insights', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('devolve só os campos preenchidos da organização do usuário, sem cache', async () => {
    database();

    const res = await get();

    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ success: true, data: [{ id: 'tier', label: 'Tier', value: 'Tier A' }] });
  });

  it.each([
    ['linha ausente', null],
    ['outra organização', { key: 'lead_card_insights_v1', enabled: false, allow_org_ids: ['org-2'], allow_user_ids: [] }],
  ])('desligada (%s): não lê o lead', async (_name, flag) => {
    const client = database({ flag });

    expect(await (await get()).json()).toEqual({ success: true, data: [] });
    expect(client.from).not.toHaveBeenCalled();
  });

  it.each([
    ['de outra organização', { org_id: 'org-2' }],
    ['excluído', { deleted_at: '2026-12-01T00:00:00Z' }],
  ])('lead %s: nada', async (_name, lead) => {
    database({ lead });

    expect(await (await get()).json()).toEqual({ success: true, data: [] });
  });

  it.each(['custom_fields', 'leads'])('falha ao ler %s: 500', async (broken) => {
    database({ broken });

    expect((await get()).status).toBe(500);
  });

  it('identificador inválido: 400 sem abrir sessão', async () => {
    database();

    expect((await get('?leadId=x')).status).toBe(400);
    expect((await get('')).status).toBe(400);
    expect(getAuthOrgIdResult).not.toHaveBeenCalled();
  });

  it('sem sessão o redirecionamento passa; sem organização, 403', async () => {
    database();
    vi.mocked(getAuthOrgIdResult).mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(get()).rejects.toThrow('NEXT_REDIRECT');

    vi.mocked(getAuthOrgIdResult).mockResolvedValue({ success: false, error: 'Organização não encontrada' });
    expect((await get()).status).toBe(403);
  });
});
