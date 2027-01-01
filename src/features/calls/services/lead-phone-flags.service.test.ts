import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { clearLeadPhoneFlag, flagLeadPhone, loadActivePhoneFlags } from './lead-phone-flags.service';

type Result = { data?: unknown; error?: { code?: string; message: string } | null };

function db(result: Result | (() => Result), spy: { calls: Array<{ op: string; payload?: unknown; eq: Record<string, unknown>; is: Record<string, unknown> }> } = { calls: [] }) {
  const client = {
    from: () => {
      const rec = { op: 'select', payload: undefined as unknown, eq: {} as Record<string, unknown>, is: {} as Record<string, unknown> };
      spy.calls.push(rec);
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.insert = (p: unknown) => ((rec.op = 'insert'), (rec.payload = p), b);
      b.update = (p: unknown) => ((rec.op = 'update'), (rec.payload = p), b);
      b.eq = (c: string, v: unknown) => ((rec.eq[c] = v), b);
      b.is = (c: string, v: unknown) => ((rec.is[c] = v), b);
      const run = () => {
        const r = typeof result === 'function' ? result() : result;
        return { data: r.data ?? null, error: r.error ?? null };
      };
      b.maybeSingle = () => Promise.resolve(run());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, ko);
      return b;
    },
  };
  return { client: client as unknown as SupabaseClient, spy };
}

describe('loadActivePhoneFlags', () => {
  it('lê só as marcas ativas do lead e da org', async () => {
    const { client, spy } = db({ data: [{ id: 'f1', phone_digits: '11999990000', status: 'invalid', source: 'sdr' }] });
    expect(await loadActivePhoneFlags(client, 'org-1', 'lead-1')).toEqual({ status: 'ok', flags: [{ id: 'f1', phone_digits: '11999990000', status: 'invalid', source: 'sdr' }] });
    expect(spy.calls[0]!.eq).toEqual({ org_id: 'org-1', lead_id: 'lead-1' });
    expect(spy.calls[0]!.is).toEqual({ cleared_at: null });
  });

  it('tabela inexistente ou erro de leitura: error (nunca lança) — quem chama trata como "sem marcas"', async () => {
    expect(await loadActivePhoneFlags(db({ error: { code: '42P01', message: 'relation "lead_phone_flags" does not exist' } }).client, 'o', 'l')).toEqual({ status: 'error' });
    expect(await loadActivePhoneFlags(db({ data: null }).client, 'o', 'l')).toEqual({ status: 'error' });
    expect(await loadActivePhoneFlags(db(() => { throw new Error('rede'); }).client, 'o', 'l')).toEqual({ status: 'error' });
  });
});

describe('flagLeadPhone', () => {
  const input = { orgId: 'org-1', leadId: 'lead-1', phone: '+55 (11) 99999-0000', status: 'invalid' as const, source: 'operator_422' as const, callId: 'call-1', userId: 'u1' };

  it('insere uma marca com o número nacional só em dígitos', async () => {
    const { client, spy } = db({ data: { id: 'f1' } });
    expect(await flagLeadPhone(client, input)).toEqual({ status: 'flagged', flagId: 'f1' });
    expect(spy.calls[0]!.payload).toEqual({ org_id: 'org-1', lead_id: 'lead-1', phone_digits: '11999990000', status: 'invalid', source: 'operator_422', call_id: 'call-1', reason: null, created_by: 'u1' });
  });

  it('grava o motivo recebido (coluna reason) para medir falso positivo', async () => {
    const { client, spy } = db({ data: { id: 'f1' } });
    await flagLeadPhone(client, { ...input, reason: 'API4COM POST /calls failed (422)' });
    expect((spy.calls[0]!.payload as { reason: string }).reason).toBe('API4COM POST /calls failed (422)');
  });

  it('já marcado (índice único): exists, sem erro', async () => {
    expect(await flagLeadPhone(db({ error: { code: '23505', message: 'duplicate key' } }).client, input)).toEqual({ status: 'exists' });
  });

  it('número que não dá para discar: invalid_phone, sem tocar no banco', async () => {
    const { client, spy } = db({ data: { id: 'f1' } });
    expect(await flagLeadPhone(client, { ...input, phone: '123' })).toEqual({ status: 'invalid_phone' });
    expect(await flagLeadPhone(client, { ...input, phone: null })).toEqual({ status: 'invalid_phone' });
    expect(spy.calls).toHaveLength(0);
  });

  it('tabela inexistente, erro ou exceção: error (nunca lança)', async () => {
    expect(await flagLeadPhone(db({ error: { code: '42P01', message: 'does not exist' } }).client, input)).toEqual({ status: 'error' });
    expect(await flagLeadPhone(db({ data: null }).client, input)).toEqual({ status: 'error' });
    expect(await flagLeadPhone(db(() => { throw new Error('rede'); }).client, input)).toEqual({ status: 'error' });
  });
});

describe('clearLeadPhoneFlag', () => {
  const now = new Date('2026-12-02T15:00:00Z');

  it('preenche cleared_at/cleared_by só da marca da org e ainda ativa', async () => {
    const { client, spy } = db({ data: [{ id: 'f1' }] });
    expect(await clearLeadPhoneFlag(client, { orgId: 'org-1', flagId: 'f1', userId: 'u1', now })).toEqual({ status: 'cleared' });
    expect(spy.calls[0]!.payload).toEqual({ cleared_at: now.toISOString(), cleared_by: 'u1' });
    expect(spy.calls[0]!.eq).toEqual({ id: 'f1', org_id: 'org-1' });
    expect(spy.calls[0]!.is).toEqual({ cleared_at: null });
  });

  it('marca inexistente, de outra org ou já desfeita: not_found; erro: error', async () => {
    expect(await clearLeadPhoneFlag(db({ data: [] }).client, { orgId: 'org-1', flagId: 'f1', userId: 'u1' })).toEqual({ status: 'not_found' });
    expect(await clearLeadPhoneFlag(db({ error: { message: 'x' } }).client, { orgId: 'org-1', flagId: 'f1', userId: 'u1' })).toEqual({ status: 'error' });
  });
});
