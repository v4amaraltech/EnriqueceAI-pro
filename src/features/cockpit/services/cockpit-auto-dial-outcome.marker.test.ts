import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apply = vi.hoisted(() => ({ applySdrCallResult: vi.fn() }));
const merge = vi.hoisted(() => ({ mergeCallsMetadata: vi.fn() }));
const stats = vi.hoisted(() => ({ callsToday: 3 }));
vi.mock('@/features/calls/services/apply-sdr-call-result', () => apply);
vi.mock('@/features/calls/services/merge-calls-metadata', () => merge);
vi.mock('./cockpit-auto-dial.service', () => ({
  AUTO_DIAL_METADATA_KEY: 'cockpit_auto_dial',
  loadLeadCallStats: vi.fn(async () => ({ callsToday: stats.callsToday, lastCallAt: null, conversationToday: false })),
}));

import { buildAutoOutcomeMarker, decideAutoOutcome } from '../utils/auto-outcome';

import { resolveMotorNoAnswer } from './cockpit-auto-dial-outcome.service';

const NOW = new Date('2026-12-01T15:00:00Z');
const base = { orgId: 'org-1', userId: 'u1', callId: 'call-1', now: NOW };
type Row = Record<string, unknown>;

interface Db {
  call: Row;
  updates: Array<{ table: string; values: Row; eq: Row }>;
  /** Roda depois de gravar o desfecho e ANTES da releitura: simula o Desfazer que cai no meio. */
  afterApply?: (call: Row) => void;
}

function setup(db: Db) {
  apply.applySdrCallResult.mockImplementation(async (_s: unknown, input: { sdrOutcome: string; notes?: string }) => {
    db.call.sdr_disposition = input.sdrOutcome;
    if (input.notes) db.call.notes = input.notes;
    db.afterApply?.(db.call);
    return { success: true };
  });
  return {
    from: (table: string) => {
      const eq: Row = {};
      let patch: Row | null = null;
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'contains', 'limit']) b[m] = () => b;
      b.eq = (c: string, v: unknown) => {
        eq[c] = v;
        return b;
      };
      b.update = (v: Row) => {
        patch = v;
        return b;
      };
      b.maybeSingle = () => Promise.resolve({ data: table === 'calls' ? db.call : null, error: null });
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
        if (patch && table === 'calls') {
          db.updates.push({ table, values: patch, eq: { ...eq } });
          const matches = Object.entries(eq).every(([k, v]) => !(k in db.call) || db.call[k] === v);
          if (matches) Object.assign(db.call, patch);
          return Promise.resolve({ data: matches ? [{ id: 'call-1' }] : [], error: null }).then(ok, ko);
        }
        return Promise.resolve({ data: [], error: null }).then(ok, ko);
      };
      return b;
    },
  } as unknown as SupabaseClient;
}

function callRow(metadata: Row, over: Row = {}): Row {
  return {
    id: 'call-1', org_id: 'org-1', user_id: 'u1', lead_id: 'lead-1', answered_at: '2026-12-01T14:59:50Z', duration_seconds: 4,
    hangup_cause: 'NORMAL_CLEARING', notes: null, created_at: '2026-12-01T14:59:40Z', started_at: '2026-12-01T14:59:40Z', sdr_disposition: null, metadata, ...over,
  };
}

const amd = { live_amd: { prediction: 'voicemail', confidence: 0.95 } };
const marker = (over: Row = {}) => ({ ...buildAutoOutcomeMarker(decideAutoOutcome({ answeredAt: 'x', durationSeconds: 4, metadata: amd })!, { attemptNo: 3, recordedAt: NOW }), ...over });

/** Aplica no `call` o que o `mergeCallsMetadata` mockado recebeu (raso, como a RPC). */
function applyMerges(call: Row) {
  merge.mergeCallsMetadata.mockImplementation(async (_s: unknown, _id: string, patch: Row) => {
    call.metadata = { ...(call.metadata as Row), ...patch };
    return { updated: true, error: null };
  });
}

beforeEach(() => {
  apply.applySdrCallResult.mockReset();
  merge.mergeCallsMetadata.mockReset();
  merge.mergeCallsMetadata.mockResolvedValue({ updated: true, error: null });
  stats.callsToday = 3;
});

describe('resolveMotorNoAnswer + "IA registrou" (trackAutoOutcome)', () => {
  it('3ª tentativa: anota o desfecho e a nota em chave PRÓPRIA (nunca reescreve o marcador)', async () => {
    const call = callRow({ cockpit_auto_dial: {}, ...amd, call_outcome_auto: marker() });
    const db: Db = { call, updates: [] };
    applyMerges(call);
    expect(await resolveMotorNoAnswer({ ...base, supabase: setup(db), trackAutoOutcome: true })).toEqual({ status: 'recorded', attemptNo: 3 });
    expect(apply.applySdrCallResult).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ sdrOutcome: 'voicemail' }));
    const patch = merge.mergeCallsMetadata.mock.calls[0]![2];
    expect(Object.keys(patch)).toEqual(['call_outcome_auto_written']);
    expect(patch.call_outcome_auto_written).toMatchObject({ disposition: 'voicemail', note: expect.stringContaining('não atendeu') });
    expect((call.metadata as Row).call_outcome_auto).toEqual(marker()); // intacto
  });

  it('no_answer da escuta na 3ª: anota no_answer', async () => {
    const call = callRow({ cockpit_auto_dial: {}, live_amd: { prediction: 'no_answer', confidence: 0.95 }, call_outcome_auto: marker({ prediction: 'no_answer' }) });
    applyMerges(call);
    await resolveMotorNoAnswer({ ...base, supabase: setup({ call, updates: [] }), trackAutoOutcome: true });
    expect(merge.mergeCallsMetadata.mock.calls[0]![2].call_outcome_auto_written.disposition).toBe('no_answer');
  });

  it('sem trackAutoOutcome (flag desligada): como hoje, nenhuma escrita extra', async () => {
    const call = callRow({ cockpit_auto_dial: {}, ...amd });
    expect(await resolveMotorNoAnswer({ ...base, supabase: setup({ call, updates: [] }) })).toEqual({ status: 'recorded', attemptNo: 3 });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('1ª/2ª tentativa: nada é gravado e nada é anotado', async () => {
    stats.callsToday = 2;
    const call = callRow({ cockpit_auto_dial: {}, ...amd, call_outcome_auto: marker() });
    expect(await resolveMotorNoAnswer({ ...base, supabase: setup({ call, updates: [] }), trackAutoOutcome: true })).toEqual({ status: 'not_last', attemptNo: 2 });
    expect(apply.applySdrCallResult).not.toHaveBeenCalled();
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('[C] Desfazer JÁ feito antes da gravação: o motor não grava o desfecho', async () => {
    const call = callRow({ cockpit_auto_dial: {}, ...amd, call_outcome_auto: marker({ undone_at: NOW.toISOString(), undone_by: 'u1' }) });
    expect(await resolveMotorNoAnswer({ ...base, supabase: setup({ call, updates: [] }), trackAutoOutcome: true })).toEqual({ status: 'refused' });
    expect(apply.applySdrCallResult).not.toHaveBeenCalled();
    expect(call.sdr_disposition).toBeNull();
  });

  it('[C] Desfazer que cai NO MEIO da gravação: o desfecho e a nota recém-gravados são revertidos e o undone_at fica', async () => {
    const call = callRow({ cockpit_auto_dial: {}, ...amd, call_outcome_auto: marker() });
    const undone = marker({ undone_at: NOW.toISOString(), undone_by: 'u1' });
    const db: Db = { call, updates: [], afterApply: (c) => void (c.metadata = { ...(c.metadata as Row), call_outcome_auto: undone }) };
    applyMerges(call);
    expect(await resolveMotorNoAnswer({ ...base, supabase: setup(db), trackAutoOutcome: true })).toEqual({ status: 'refused' });
    expect(call.sdr_disposition).toBeNull(); // o no_answer/voicemail não ficou
    expect(call.notes).toBeNull(); // nem a nota padrão
    expect((call.metadata as Row).call_outcome_auto).toEqual(undone); // o undone_at NÃO foi apagado
  });

  it('[C] se o SDR já tinha trocado o desfecho nesse meio tempo, o revert não apaga o dele', async () => {
    const call = callRow({ cockpit_auto_dial: {}, ...amd, call_outcome_auto: marker() });
    const undone = marker({ undone_at: NOW.toISOString(), undone_by: 'u1' });
    const db: Db = {
      call,
      updates: [],
      afterApply: (c) => {
        c.metadata = { ...(c.metadata as Row), call_outcome_auto: undone };
        c.sdr_disposition = 'callback_requested';
      },
    };
    applyMerges(call);
    await resolveMotorNoAnswer({ ...base, supabase: setup(db), trackAutoOutcome: true });
    expect(call.sdr_disposition).toBe('callback_requested');
  });

  it('[ALTO] depois do Desfazer, o desfecho ESCOLHIDO PELO SDR ("Não foi conversa") é gravado (não é recusado)', async () => {
    const call = callRow({ cockpit_auto_dial: {}, ...amd, call_outcome_auto: marker({ undone_at: NOW.toISOString(), undone_by: 'u1' }) });
    applyMerges(call);
    const db: Db = { call, updates: [] };
    expect(await resolveMotorNoAnswer({ ...base, supabase: setup(db), trackAutoOutcome: true, bySdr: true, notConversation: true })).toEqual({ status: 'recorded', attemptNo: 3 });
    expect(apply.applySdrCallResult).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ sdrOutcome: expect.stringMatching(/voicemail|no_answer/) }));
    expect(call.sdr_disposition).not.toBeNull();
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled(); // escolha do SDR: nada de rastreio do Desfazer
    expect((call.metadata as Row).call_outcome_auto).toMatchObject({ undone_at: NOW.toISOString() });
  });

  it('[ALTO] depois do Desfazer, o registro AUTOMÁTICO (inclusive o do auto_hangup) continua recusado', async () => {
    const call = callRow({ cockpit_auto_dial: {}, live_amd: { prediction: 'voicemail', confidence: 0.95, auto_hangup: { prediction: 'voicemail', confidence: 0.9, phrase: 'x' } }, call_outcome_auto: marker({ undone_at: NOW.toISOString(), undone_by: 'u1' }) });
    for (const notConversation of [undefined, true]) {
      expect(await resolveMotorNoAnswer({ ...base, supabase: setup({ call, updates: [] }), trackAutoOutcome: true, notConversation })).toEqual({ status: 'refused' });
    }
    expect(apply.applySdrCallResult).not.toHaveBeenCalled();
    expect(call.sdr_disposition).toBeNull();
  });

  it('[ALTO] SDR + Desfazer caindo no meio da gravação: o que o SDR escolheu NÃO é revertido', async () => {
    const call = callRow({ cockpit_auto_dial: {}, ...amd, call_outcome_auto: marker() });
    const undone = marker({ undone_at: NOW.toISOString(), undone_by: 'u1' });
    const db: Db = { call, updates: [], afterApply: (c) => void (c.metadata = { ...(c.metadata as Row), call_outcome_auto: undone }) };
    applyMerges(call);
    expect(await resolveMotorNoAnswer({ ...base, supabase: setup(db), trackAutoOutcome: true, bySdr: true, notConversation: true })).toEqual({ status: 'recorded', attemptNo: 3 });
    expect(call.sdr_disposition).not.toBeNull();
  });
});
