import { beforeEach, describe, expect, it, vi } from 'vitest';

import { storeOrQuarantine } from './inbound';

const quarantine = vi.fn();
const record = vi.fn();
const enabled = vi.fn();

vi.mock('./flag', () => ({ isLeadMessagesCaptureEnabled: () => enabled() }));
vi.mock('./record', () => ({
  recordLeadMessage: (draft: unknown) => record(draft),
  recordLeadMessageStatus: vi.fn(),
}));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: () => ({}) }));

interface Lead {
  id: string;
  org_id: string;
  telefone: string | null;
  phones: unknown;
  deleted_at: string | null;
}

let leads: Lead[] = [];
/** Leads que casam pelo contato (lead_contacts). */
let contacts: string[] = [];
/** O que a RPC por telefone devolve como candidatos. */
let candidates: string[] = [];
let failing: string | null = null;
const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

const fail = { data: null, error: { message: 'timeout' } };

vi.mock('@/lib/supabase/from', () => ({
  from: (_db: unknown, table: string) => {
    if (table !== 'leads') {
      return {
        upsert: (row: unknown) => {
          quarantine(table, row);
          return Promise.resolve({ error: null });
        },
      };
    }
    let rows = [...leads];
    const query = {
      select: () => query,
      in: (_c: string, ids: string[]) => ((rows = rows.filter((l) => ids.includes(l.id))), query),
      eq: (_c: string, org: string) => ((rows = rows.filter((l) => l.org_id === org)), query),
      is: () => ((rows = rows.filter((l) => l.deleted_at === null)), query),
      then: (resolve: (v: unknown) => unknown) =>
        resolve(failing === 'leads' ? fail : { data: rows, error: null }),
    };
    return query;
  },
}));

const db = {
  rpc: (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args });
    if (failing === fn) return Promise.resolve(fail);
    const data =
      fn === 'match_lead_contacts_by_phone'
        ? contacts.map((id) => ({ lead_id: id, lead_contact_id: `c-${id}` }))
        : candidates;
    return Promise.resolve({ data, error: null });
  },
};

type Provider = Parameters<typeof storeOrQuarantine>[0]['provider'];

function send(provider: Provider = 'evolution', direction: 'inbound' | 'outbound' = 'inbound') {
  return storeOrQuarantine({
    db: db as never,
    orgId: 'org-1',
    channel: 'whatsapp',
    provider,
    phone: '5511999998888',
    connectionId: 'inst-1',
    ourAddress: '5511888887777',
    bodyText: 'conversa pessoal',
    media: { type: 'image', provider_media_id: 'MSG-1', mime: 'image/jpeg' },
    providerMessageId: 'MSG-1',
    direction,
    occurredAt: '2026-11-28T12:00:00.000Z',
  });
}

const lead = (id: string, data: Partial<Lead> = {}): Lead => ({
  id,
  org_id: 'org-1',
  telefone: null,
  phones: null,
  deleted_at: null,
  ...data,
});

const kept = {
  org_id: 'org-1',
  channel: 'whatsapp',
  connection_id: 'inst-1',
  our_address: '5511888887777',
  their_address: '5511999998888',
  provider_message_id: 'MSG-1',
  occurred_at: '2026-11-28T12:00:00.000Z',
};
const content = {
  body_text: 'conversa pessoal',
  media: { type: 'image', provider_media_id: 'MSG-1', mime: 'image/jpeg' },
};
const noLead = {
  ...kept,
  their_address: null,
  provider: 'evolution',
  reason: 'no_lead',
  body_text: null,
  media: null,
};

beforeEach(() => {
  quarantine.mockReset();
  record.mockReset();
  enabled.mockReset().mockResolvedValue(true);
  leads = [];
  contacts = [];
  candidates = [];
  failing = null;
  rpcCalls.length = 0;
});

describe('quarentena de mensagem sem lead', () => {
  it.each(['inbound', 'outbound'] as const)(
    'Evolution sem lead (%s): sem número, texto nem mídia',
    async (direction) => {
      await send('evolution', direction);
      expect(quarantine).toHaveBeenCalledWith('lead_message_unmatched', noLead);
      expect(JSON.stringify(quarantine.mock.calls)).not.toContain('999998888');
      expect(record).not.toHaveBeenCalled();
    },
  );

  it('Evolution com número em mais de um lead: guarda como antes', async () => {
    leads = [lead('a'), lead('b')];
    contacts = ['a', 'b'];
    await send();
    expect(quarantine).toHaveBeenCalledWith('lead_message_unmatched', {
      ...kept,
      ...content,
      provider: 'evolution',
      reason: 'ambiguous_lead',
    });
  });

  it.each(['meta', 'gmail', 'ana_n8n'] as const)(
    '%s sem lead: guarda como antes',
    async (provider) => {
      await send(provider);
      expect(quarantine).toHaveBeenCalledWith('lead_message_unmatched', {
        ...kept,
        ...content,
        provider,
        reason: 'no_lead',
      });
    },
  );

  it('lead identificado: grava a conversa com o conteúdo', async () => {
    leads = [lead('a')];
    contacts = ['a'];
    await send();
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: 'a',
        leadContactId: 'c-a',
        bodyText: 'conversa pessoal',
        media: content.media,
      }),
    );
    expect(quarantine).not.toHaveBeenCalled();
  });

  it('flag desligada: não grava nada', async () => {
    enabled.mockResolvedValue(false);
    await send();
    expect(quarantine).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

describe('casamento pelos telefones do lead', () => {
  it.each<[string, Partial<Lead>]>([
    ['telefone formatado com +55', { telefone: '+55 (11) 99999-8888' }],
    ['telefone sem o 9º dígito', { telefone: '(11) 9999-8888' }],
    ['phones com numero', { phones: [{ tipo: 'celular', numero: '11 99999-8888' }] }],
    ['phones como texto', { phones: ['5511999998888'] }],
  ])('%s, sem contato: grava no lead, sem contato', async (_name, data) => {
    leads = [lead('a', data)];
    candidates = ['a'];
    await send();
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ leadId: 'a', leadContactId: null }),
    );
  });

  it('consulta a RPC com a org e as formas locais', async () => {
    await send();
    expect(rpcCalls.filter((c) => c.fn === 'find_lead_ids_by_phone').map((c) => c.args)).toEqual([
      { p_org_id: 'org-1', p_phone_digits: '11999998888' },
      { p_org_id: 'org-1', p_phone_digits: '1199998888' },
    ]);
  });

  it.each<[string, Partial<Lead>]>([
    ['candidato de outro DDD', { telefone: '(51) 99999-8888' }],
    ['lead apagado', { telefone: '11999998888', deleted_at: '2026-01-01' }],
    ['outra org', { telefone: '11999998888', org_id: 'org-2' }],
  ])('%s não casa', async (_name, data) => {
    leads = [lead('a', data)];
    candidates = ['a'];
    await send();
    expect(quarantine).toHaveBeenCalledWith('lead_message_unmatched', noLead);
  });

  it('contato de lead apagado não casa', async () => {
    leads = [lead('a', { deleted_at: '2026-01-01' })];
    contacts = ['a'];
    await send();
    expect(quarantine).toHaveBeenCalledWith('lead_message_unmatched', noLead);
  });

  it('contato num lead e telefone em outro: ambíguo', async () => {
    leads = [lead('a'), lead('b', { telefone: '11999998888' })];
    contacts = ['a'];
    candidates = ['b'];
    await send();
    expect(record).not.toHaveBeenCalled();
    expect(quarantine).toHaveBeenCalledWith(
      'lead_message_unmatched',
      expect.objectContaining({ reason: 'ambiguous_lead' }),
    );
  });

  it.each(['match_lead_contacts_by_phone', 'find_lead_ids_by_phone', 'leads'])(
    'erro em %s é falha, não vira no_lead',
    async (source) => {
      candidates = ['a'];
      failing = source;
      await expect(send()).rejects.toThrow('timeout');
      expect(quarantine).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
    },
  );

  it('Meta continua casando só por contato', async () => {
    leads = [lead('a', { telefone: '11999998888' })];
    candidates = ['a'];
    await send('meta');
    expect(rpcCalls.map((c) => c.fn)).toEqual(['match_lead_contacts_by_phone']);
    expect(record).not.toHaveBeenCalled();
  });
});
