import { describe, expect, it, vi } from 'vitest';

import {
  type RecordedQuery,
  createFakeSupabase,
} from '@/features/whatsapp-auto-send/services/test-helpers';

import { checkSendBlock } from './send-block';

interface Db {
  holds?: Array<{ lead_id: string; tipo: string }>;
  byPhone?: Record<string, string[]>;
  byContactPhone?: string[];
  leads?: Array<{ id: string; email: string | null; emails: unknown }>;
  contacts?: Array<{ lead_id: string; emails: unknown }>;
  fail?: string;
}

function db(data: Db = {}) {
  const fake = createFakeSupabase((q: RecordedQuery) => {
    if (data.fail === q.table) return { error: { message: 'timeout' } };
    if (q.table === 'contact_holds') {
      const [start, end] = q.filters.find((f) => f[0] === 'range')!.slice(1) as [number, number];
      return { data: (data.holds ?? []).slice(start, end + 1) };
    }
    const ids = (q.filters.find((f) => f[0] === 'in')?.[2] ?? []) as string[];
    if (q.table === 'leads') return { data: (data.leads ?? []).filter((l) => ids.includes(l.id)) };
    return { data: (data.contacts ?? []).filter((c) => ids.includes(c.lead_id)) };
  });
  fake.rpc.mockImplementation(((fn: string, args: { p_phone_digits?: string }) => {
    if (data.fail === fn)
      return Promise.resolve({ data: null, error: { message: 'permission denied' } });
    if (fn === 'find_lead_ids_by_phone')
      return Promise.resolve({ data: data.byPhone?.[args.p_phone_digits!] ?? [], error: null });
    return Promise.resolve({
      data: (data.byContactPhone ?? []).map((lead_id) => ({ lead_id })),
      error: null,
    });
  }) as never);
  return fake;
}

const input = {
  orgId: 'org-1',
  leadId: 'lead-1',
  phones: ['(11) 99999-8888'],
  emails: ['Joao.Silva@Acme.com'],
};
const total = (lead_id: string) => ({ holds: [{ lead_id, tipo: 'total' }] });

describe('checkSendBlock', () => {
  it('sem nenhum bloqueio na org libera sem procurar telefone nem e-mail', async () => {
    const fake = db();
    expect(await checkSendBlock(fake.client, input)).toEqual({ status: 'clear' });
    expect(fake.queries.map((q) => q.table)).toEqual(['contact_holds']);
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it('bloqueio de lead sem relação com o destino libera', async () => {
    const other = { ...total('outro'), leads: [{ id: 'outro', email: 'x@y.com', emails: null }] };
    expect(await checkSendBlock(db(other).client, input)).toEqual({ status: 'clear' });
  });

  it('bloqueio do próprio lead', async () => {
    expect(await checkSendBlock(db(total('lead-1')).client, input)).toEqual({
      status: 'blocked',
      tipo: 'total',
    });
  });

  it('bloqueio de outro lead com o mesmo telefone (com e sem o nono dígito) ou contato', async () => {
    for (const extra of [{ byPhone: { '1199998888': ['outro'] } }, { byContactPhone: ['outro'] }]) {
      expect(await checkSendBlock(db({ ...total('outro'), ...extra }).client, input)).toMatchObject(
        { status: 'blocked' },
      );
    }
  });

  it.each([
    ['leads.email', { leads: [{ id: 'outro', email: 'JOAO.SILVA@acme.com', emails: null }] }],
    [
      'leads.emails',
      {
        leads: [
          {
            id: 'outro',
            email: null,
            emails: [{ tipo: 'comercial', email: ' joao.silva@ACME.com ' }],
          },
        ],
      },
    ],
    [
      'leads.emails em texto solto',
      { leads: [{ id: 'outro', email: null, emails: ['joao.silva@acme.COM'] }] },
    ],
    [
      'lead_contacts.emails',
      { contacts: [{ lead_id: 'outro', emails: [{ email: 'JoAo.SiLvA@AcMe.CoM' }] }] },
    ],
  ])('mesmo e-mail sem diferenciar maiúsculas em %s', async (_nome, extra) => {
    expect(await checkSendBlock(db({ ...total('outro'), ...extra }).client, input)).toEqual({
      status: 'blocked',
      tipo: 'total',
    });
  });

  it('passa da primeira página de bloqueios', async () => {
    const holds = Array.from({ length: 1001 }, (_, i) => ({
      lead_id: i === 1000 ? 'lead-1' : `l${i}`,
      tipo: 'total',
    }));
    expect(await checkSendBlock(db({ holds }).client, input)).toMatchObject({ status: 'blocked' });
  });

  it.each([
    'contact_holds',
    'leads',
    'lead_contacts',
    'find_lead_ids_by_phone',
    'match_lead_contacts_by_phone',
  ])('falha em %s vira erro, nunca liberado', async (fail) => {
    expect(await checkSendBlock(db({ ...total('outro'), fail }).client, input)).toMatchObject({
      status: 'error',
    });
  });

  it('exceção também vira erro', async () => {
    const client = {
      from: vi.fn(() => {
        throw new Error('boom');
      }),
      rpc: vi.fn(),
    } as never;
    expect(await checkSendBlock(client, { orgId: 'o', leadId: 'l' })).toEqual({
      status: 'error',
      error: 'boom',
    });
  });
});
