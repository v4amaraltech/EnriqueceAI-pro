import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const block = vi.hoisted(() => ({ checkSendBlock: vi.fn() }));
vi.mock('@/features/contact-holds/services/send-block', () => block);

import { DIAL_ROTATION_INCLUDE_CONTACTS, resolveDialTarget } from './dial-target.service';

type Row = Record<string, unknown>;
const NOW = new Date('2026-12-02T15:00:00Z'); // 12:00 BRT
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 3_600_000).toISOString();

interface Db {
  lead: Row | null;
  contacts: Row[];
  calls: Row[];
  flags: Row[];
  fail: Set<string>;
  filters: Array<{ table: string; eq: Record<string, unknown> }>;
}
let db: Db;

function client(): SupabaseClient {
  return {
    from: (table: string) => {
      const eq: Record<string, unknown> = {};
      db.filters.push({ table, eq });
      const b: Record<string, unknown> = {};
      const nulls: string[] = [];
      for (const m of ['select', 'gte']) b[m] = () => b;
      b.is = (c: string) => (nulls.push(c), b);
      b.eq = (c: string, v: unknown) => ((eq[c] = v), b);
      const rows = (): Row[] => {
        const src = table === 'calls' ? db.calls : table === 'lead_contacts' ? db.contacts : table === 'lead_phone_flags' ? db.flags : [];
        return src.filter((r) => Object.entries(eq).every(([k, v]) => !(k in r) || r[k] === v) && nulls.every((c) => r[c] == null));
      };
      const result = () => (db.fail.has(table) ? { data: null, error: { message: 'x' } } : { data: rows(), error: null });
      b.maybeSingle = () => Promise.resolve(db.fail.has(table) ? { data: null, error: { message: 'x' } } : { data: db.lead, error: null });
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko);
      return b;
    },
  } as unknown as SupabaseClient;
}

const run = (over: Partial<Parameters<typeof resolveDialTarget>[0]> = {}) =>
  resolveDialTarget({ client: client(), orgId: 'org-1', leadId: 'lead-1', now: NOW, telefone: '(11) 3333-0001', ...over });
const ok = async (over: Partial<Parameters<typeof resolveDialTarget>[0]> = {}) => {
  const r = await run(over);
  if (r.status !== 'ok') throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r.target;
};
const flag = (digits: string, over: Row = {}): Row => ({ org_id: 'org-1', lead_id: 'lead-1', phone_digits: digits, status: 'invalid', source: 'sdr', cleared_at: null, ...over });
const callTo = (destination: string, createdAt: string, over: Row = {}): Row => ({ org_id: 'org-1', lead_id: 'lead-1', destination, created_at: createdAt, ...over });

beforeEach(() => {
  db = {
    lead: { phones: [{ tipo: 'celular', numero: '(11) 99999-0002' }, '11 98888-0003'] },
    contacts: [{ org_id: 'org-1', lead_id: 'lead-1', id: 'c1', phones: [{ numero: '11977770004' }] }],
    calls: [],
    flags: [],
    fail: new Set(),
    filters: [],
  };
  block.checkSendBlock.mockReset();
  block.checkSendBlock.mockResolvedValue({ status: 'clear' });
});

describe('resolveDialTarget', () => {
  it('sem histórico: o principal, com o rótulo "Principal"', async () => {
    expect(await ok()).toMatchObject({ phone: '(11) 3333-0001', digits: '1133330001', label: 'Principal', flaggedCount: 0 });
  });

  it('principal marcado como errado: disca o 2º número (rótulo "Número 2 de 3"), com marca contada', async () => {
    db.flags = [flag('1133330001')];
    expect(await ok()).toMatchObject({ digits: '11999990002', label: 'Número 2 de 3', flaggedCount: 1 });
  });

  it('marca com/sem nono dígito e com +55 vale para o mesmo número', async () => {
    db.flags = [flag('1199990002')];
    expect((await ok()).digits).toBe('1133330001');
    db.flags = [flag('1133330001'), flag('11999990002')];
    expect((await ok()).digits).toBe('11988880003');
  });

  it('marca DESFEITA (cleared_at) ou de outro lead/org não conta', async () => {
    db.flags = [flag('1133330001', { cleared_at: hoursAgo(1) }), flag('1133330001', { lead_id: 'outro' }), flag('1133330001', { org_id: 'org-2' })];
    expect((await ok()).digits).toBe('1133330001');
  });

  it('TODOS marcados (inclusive o contato): none', async () => {
    db.flags = [flag('1133330001'), flag('11999990002'), flag('11988880003'), flag('11977770004')];
    expect(await run()).toEqual({ status: 'none', flaggedCount: 4 });
  });

  it('CONTATOS FORA da rotação nesta entrega: a constante é falsa, a tabela nem é lida e o contato nunca é escolhido', async () => {
    expect(DIAL_ROTATION_INCLUDE_CONTACTS).toBe(false);
    db.flags = [flag('1133330001'), flag('11999990002'), flag('11988880003')];
    expect(await run()).toEqual({ status: 'none', flaggedCount: 3 });
    expect(db.filters.map((f) => f.table)).not.toContain('lead_contacts');
  });

  it('[infra] com includeContacts: contato por último, só quando os números da empresa estão fora; rótulo "Contato" e contactId', async () => {
    expect((await ok({ includeContacts: true })).label).toBe('Principal');
    db.flags = [flag('1133330001'), flag('11999990002'), flag('11988880003')];
    expect(await ok({ includeContacts: true })).toMatchObject({ digits: '11977770004', label: 'Contato', contactId: 'c1' });
  });

  it('DENTRO do dia segue no mesmo número (o da última ligação de hoje)', async () => {
    db.calls = [callTo('11988880003', hoursAgo(2)), callTo('11999990002', hoursAgo(6))];
    expect((await ok()).digits).toBe('11988880003');
  });

  it('ENTRE dias começa pelo MENOS tentado nos últimos 7 dias', async () => {
    db.calls = [callTo('1133330001', daysAgo(1)), callTo('1133330001', daysAgo(2)), callTo('11999990002', daysAgo(1))];
    expect((await ok()).digits).toBe('11988880003');
  });

  it('TETO de 3 por número no dia: o número com 3 ligações hoje sai; com os 3 estourados, none', async () => {
    db.calls = [callTo('1133330001', hoursAgo(1)), callTo('1133330001', hoursAgo(2)), callTo('1133330001', hoursAgo(3))];
    expect((await ok()).digits).not.toBe('1133330001');
    db.calls = ['1133330001', '11999990002', '11988880003', '11977770004'].flatMap((n) => [1, 2, 3].map((h) => callTo(n, hoursAgo(h))));
    expect((await run()).status).toBe('none');
  });

  it('contato do retorno (preferred) vai PRIMEIRO; marcado, cai para a rotação', async () => {
    const preferred = { phone: '11966660009', contactId: 'c9' };
    expect(await ok({ preferred })).toMatchObject({ digits: '11966660009', label: 'Contato', contactId: 'c9' });
    db.flags = [flag('11966660009')];
    expect((await ok({ preferred })).digits).toBe('1133330001');
  });

  it('BLOQUEIO de contato por número escolhido: número bloqueado (inclusive por outro lead) é pulado', async () => {
    block.checkSendBlock.mockImplementation(async (_c: unknown, input: { phones: string[] }) => (input.phones[0]!.includes('3333') ? { status: 'blocked', tipo: 'total' } : { status: 'clear' }));
    expect((await ok()).digits).toBe('11999990002');
    expect(block.checkSendBlock).toHaveBeenCalledWith(expect.anything(), { orgId: 'org-1', leadId: 'lead-1', phones: ['(11) 3333-0001'] });
    block.checkSendBlock.mockResolvedValue({ status: 'blocked', tipo: 'total' });
    expect((await run()).status).toBe('none');
  });

  it('erro no bloqueio de contato: error (stage block), nunca libera', async () => {
    block.checkSendBlock.mockResolvedValue({ status: 'error', error: 'x' });
    expect(await run()).toEqual({ status: 'error', stage: 'block' });
  });

  it('erro ao ler leads/ligações (e contatos, quando incluídos): error (stage data)', async () => {
    for (const table of ['leads', 'calls']) {
      db.fail = new Set([table]);
      expect(await run()).toEqual({ status: 'error', stage: 'data' });
    }
    db.fail = new Set(['lead_contacts']);
    expect(await run({ includeContacts: true })).toEqual({ status: 'error', stage: 'data' });
  });

  it('erro ao ler as MARCAS (ou tabela ausente): error (stage flags), NUNCA escolhe número às cegas', async () => {
    db.flags = [flag('1133330001')];
    db.fail = new Set(['lead_phone_flags']);
    expect(await run()).toEqual({ status: 'error', stage: 'flags' });
  });

  it('principal fora do padrão (sem DDD, ramal, 0 na frente): sem NENHUM reconhecível, mantém o principal bruto como hoje', async () => {
    db.lead = { phones: [] };
    for (const raw of ['3333-0001', '0 11 99999-0000', ' ramal 204 ']) {
      expect(await ok({ telefone: raw })).toMatchObject({ phone: raw.trim(), label: 'Principal' });
    }
    expect(block.checkSendBlock).toHaveBeenCalled(); // o bloqueio de contato também confere o bruto
  });

  it('com números reconhecíveis, todos marcados: none (o principal bruto só vale quando nada é reconhecível)', async () => {
    db.flags = [flag('11999990002'), flag('11988880003')];
    expect(await run({ telefone: '3333-0001' })).toMatchObject({ status: 'none' });
  });

  it('org isolada: todas as leituras filtram org_id e lead_id', async () => {
    await run();
    for (const f of db.filters) expect(f.eq).toMatchObject({ org_id: 'org-1' });
    expect(db.filters.filter((f) => f.table !== 'leads').every((f) => f.eq.lead_id === 'lead-1')).toBe(true);
  });

  it('só o principal e nada marcado: igual a hoje; lead sem nenhum número: none', async () => {
    db.lead = { phones: [] };
    db.contacts = [];
    expect((await ok()).label).toBe('Principal');
    expect(await run({ telefone: null })).toMatchObject({ status: 'none', empty: true });
  });
});
