import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logLeadEvent } from '@/features/leads/actions/log-lead-event';
import { createNotification } from '@/features/notifications/services/notification.service';

import { applySpokenOptOut } from './spoken-opt-out.service';
import { isSpokenOptOutHoldEnabled } from './spoken-opt-out-flag';

vi.mock('./spoken-opt-out-flag', () => ({ isSpokenOptOutHoldEnabled: vi.fn() }));
vi.mock('@/features/leads/actions/log-lead-event', () => ({ logLeadEvent: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({ createNotification: vi.fn() }));

type Row = Record<string, unknown>;

function fakeDb(options: { held?: boolean; failHold?: boolean; managers?: boolean } = {}) {
  const holds: Array<{ row: Row; options: unknown }> = [];
  const writes: string[] = [];
  const member = (user_id: string, extra: Row = {}) => ({ user_id, org_id: 'org-1', role: 'manager', status: 'active', ...extra });
  const tables: Record<string, Row[]> = {
    leads: [{ id: 'lead-1', org_id: 'org-1', assigned_to: 'sdr-1' }],
    organization_members: options.managers === false ? [] : [member('g1'), member('g2'), member('s1', { role: 'sdr' }), member('g3', { status: 'suspended' }), member('g4', { org_id: 'org-2' })],
  };
  const db = {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let result: { data: unknown; error: unknown } | null = null;
      const b: Record<string, unknown> = {
        select: () => b,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), b),
        upsert: (row: Row, opts: unknown) => {
          writes.push(table);
          if (options.failHold) result = { data: null, error: { message: 'timeout' } };
          else {
            if (!options.held) holds.push({ row, options: opts });
            result = { data: options.held ? [] : [{ id: 'h1' }], error: null };
          }
          return b;
        },
        insert: () => (writes.push(table), b),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(result ?? { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null }).then(resolve),
      };
      return b;
    },
  };
  return { db: db as never, holds, writes };
}

const input = (transcript: string, extra: { outcome?: string } = {}) => ({ orgId: 'org-1', leadId: 'lead-1', callId: 'call-1', channels: ['list' as const], transcript, ...extra });
const CLEAR = 'Me tira da lista.';

describe('pedido de saída falado', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isSpokenOptOutHoldEnabled).mockResolvedValue(true);
    vi.mocked(createNotification).mockResolvedValue({ id: 'n1' });
  });

  it('chave desligada: não grava nem avisa', async () => {
    vi.mocked(isSpokenOptOutHoldEnabled).mockResolvedValue(false);
    const fake = fakeDb();
    expect(await applySpokenOptOut(fake.db, input(CLEAR))).toBe('off');
    expect(fake.writes).toEqual([]);
    expect(logLeadEvent).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('caso claro: bloqueio total, evento e aviso ao SDR', async () => {
    const fake = fakeDb();
    expect(await applySpokenOptOut(fake.db, input(CLEAR))).toBe('blocked');
    expect(fake.holds).toEqual([{ row: { org_id: 'org-1', lead_id: 'lead-1', tipo: 'total', origem: 'ligacao_opt_out:call-1' }, options: { onConflict: 'lead_id,tipo', ignoreDuplicates: true } }]);
    expect(fake.writes).toEqual(['contact_holds']);
    expect(logLeadEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: 'contact_hold_from_call', userId: null }));
    expect(vi.mocked(createNotification).mock.calls.map(([n]) => n.user_id)).toEqual(['sdr-1']);
  });

  it.each([
    ['tira meu telefone', input('Tira meu telefone.')],
    ['tira meu e-mail', { ...input('Remove meu e-mail.'), channels: ['email' as const] }],
    ['reunião marcada', input(CLEAR, { outcome: 'meeting_booked' })],
  ])('%s: não bloqueia nem descadastra; avisa só os gestores ativos da org, com o lead', async (_label, value) => {
    const fake = fakeDb();
    expect(await applySpokenOptOut(fake.db, value)).toBe('review');
    expect(fake.writes).toEqual([]);
    expect(logLeadEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: 'spoken_opt_out_review', leadId: 'lead-1' }));
    expect(vi.mocked(createNotification).mock.calls.map(([n]) => n.user_id)).toEqual(['g1', 'g2']);
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ resource_type: 'lead', resource_id: 'lead-1', title: expect.stringContaining('revise o contato'), body: expect.stringContaining('Nada foi bloqueado') }));
  });

  it('um aviso que falha não segura o outro', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(createNotification).mockRejectedValueOnce(new Error('x'));
    expect(await applySpokenOptOut(fakeDb().db, input('Tira meu telefone.'))).toBe('review');
    expect(createNotification).toHaveBeenCalledTimes(2);
    expect(error.mock.calls[0]?.[0]).toContain('1 de 2');
    error.mockRestore();
  });

  it('já bloqueado: não repete evento nem aviso', async () => {
    expect(await applySpokenOptOut(fakeDb({ held: true }).db, input(CLEAR))).toBe('already');
    expect(logLeadEvent).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('erro não lança; aviso que falha não desfaz o bloqueio', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await applySpokenOptOut(fakeDb({ failHold: true }).db, input(CLEAR))).toBe('failed');
    expect(error.mock.calls[0]?.[0]).toContain('NÃO GRAVADO');
    vi.mocked(createNotification).mockRejectedValue(new Error('x'));
    expect(await applySpokenOptOut(fakeDb().db, input(CLEAR))).toBe('blocked');
    error.mockRestore();
  });
});
