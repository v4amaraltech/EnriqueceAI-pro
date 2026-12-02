import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const merge = vi.hoisted(() => ({ mergeCallsMetadata: vi.fn() }));
vi.mock('@/features/calls/services/merge-calls-metadata', () => merge);
vi.mock('@/features/calls/services/apply-sdr-call-result', () => ({ applySdrCallResult: vi.fn() }));
vi.mock('@/features/calls/services/undo-ai-return-after-redial.service', () => ({ undoAiReturnAfterRedial: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('./cockpit-auto-dial.service', () => ({ AUTO_DIAL_METADATA_KEY: 'cockpit_auto_dial', loadLeadCallStats: vi.fn() }));

import { buildAutoOutcomeMarker, decideAutoOutcome } from '../utils/auto-outcome';

import { cancelMotorAutoOutcome, recordMotorAutoOutcome, undoMotorAutoOutcome } from './cockpit-auto-outcome.service';

const NOW = new Date('2026-12-01T15:00:00Z');
const base = { orgId: 'org-1', userId: 'u1', callId: 'call-1', now: NOW };
const NOTE = '01/12 11h59: não atendeu (tentativa 3/3).';
type Row = Record<string, unknown>;

function callRow(over: Row = {}): Row {
  return {
    id: 'call-1',
    org_id: 'org-1',
    user_id: 'u1',
    lead_id: 'lead-1',
    answered_at: '2026-12-01T14:59:50Z',
    duration_seconds: 4,
    hangup_cause: 'NORMAL_CLEARING',
    notes: null,
    created_at: '2026-12-01T14:59:40Z',
    started_at: '2026-12-01T14:59:40Z',
    sdr_disposition: null,
    metadata: { cockpit_auto_dial: { attempt_no: 1 } },
    ...over,
  };
}

interface DbOpts {
  failRead?: boolean;
  failUpdateOn?: string;
  beforeUpdate?: (table: string, call: Row) => void;
  interaction?: Row | null;
}

/** Banco de uma ligação + uma interação: leitura, UPDATE condicional (as `eq` de colunas da linha valem como guarda). */
function makeDb(call: Row | null, opts: DbOpts = {}) {
  const updates: Array<{ table: string; values: Row; eq: Row }> = [];
  const interaction = opts.interaction ?? null;
  const client = {
    from: (table: string) => {
      const eq: Row = {};
      let patch: Row | null = null;
      const target = () => (table === 'calls' ? call : interaction);
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'contains', 'limit']) b[m] = () => b;
      b.eq = (c: string, v: unknown) => {
        eq[c] = v;
        return b;
      };
      b.update = (values: Row) => {
        if (call) opts.beforeUpdate?.(table, call);
        patch = values;
        return b;
      };
      b.maybeSingle = async () => (opts.failRead ? { data: null, error: { message: 'x' } } : { data: target(), error: null });
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
        if (!patch) return Promise.resolve({ data: target() ? [target()] : [], error: null }).then(ok, ko);
        if (opts.failUpdateOn === table) return Promise.resolve({ data: null, error: { message: 'x' } }).then(ok, ko);
        updates.push({ table, values: patch, eq: { ...eq } });
        const row = target();
        const matches = row && Object.entries(eq).every(([k, v]) => !(k in row) || row[k] === v);
        if (matches && row) Object.assign(row, patch);
        return Promise.resolve({ data: matches ? [{ id: row?.id }] : [], error: null }).then(ok, ko);
      };
      return b;
    },
  };
  return { supabase: client as unknown as SupabaseClient, updates };
}

const amd = (prediction: string, confidence = 0.95, extra: Row = {}) => ({ cockpit_auto_dial: { attempt_no: 1 }, live_amd: { prediction, confidence }, ...extra });
const marker = (over: Row = {}, recordedAt = NOW) => {
  const decision = decideAutoOutcome({ answeredAt: 'x', durationSeconds: 4, metadata: amd('voicemail') })!;
  return { ...buildAutoOutcomeMarker(decision, { attemptNo: 3, recordedAt }), ...over };
};
const withMarker = (over: Row = {}, recordedAt = NOW, extra: Row = {}) => ({ cockpit_auto_dial: { attempt_no: 3 }, call_outcome_auto: marker(over, recordedAt), ...extra });
const written = (disposition: string, note: string | null = null) => ({ call_outcome_auto_written: { disposition, note, at: NOW.toISOString() } });

beforeEach(() => {
  merge.mergeCallsMetadata.mockReset();
  merge.mergeCallsMetadata.mockResolvedValue({ updated: true, error: null });
});

describe('recordMotorAutoOutcome', () => {
  it('máquina com confiança alta: grava só o marcador (nunca sdr_disposition)', async () => {
    const { supabase, updates } = makeDb(callRow({ metadata: amd('voicemail') }));
    expect(await recordMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'recorded', label: 'Caixa postal', source: 'amd_machine' });
    expect(merge.mergeCallsMetadata).toHaveBeenCalledTimes(1);
    const [, id, patch, opts] = merge.mergeCallsMetadata.mock.calls[0]!;
    expect(id).toBe('call-1');
    expect(opts).toEqual({ orgId: 'org-1' });
    expect(patch.call_outcome_auto).toMatchObject({ v: 1, source: 'amd_machine', prediction: 'voicemail', confidence: 0.95, min_confidence: 0.75, attempt_no: 1, recorded_at: NOW.toISOString() });
    expect(Object.keys(patch)).toEqual(['call_outcome_auto']);
    expect(updates).toHaveLength(0);
  });

  it('o servidor recalcula: o que o navegador acha não importa', async () => {
    const { supabase } = makeDb(callRow({ metadata: amd('human', 0.99), duration_seconds: 4 }));
    expect(await recordMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'none' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it.each([
    ['conversa real longa', callRow({ duration_seconds: 90, metadata: { cockpit_auto_dial: {} } })],
    ['confiança baixa', callRow({ metadata: amd('voicemail', 0.8) })],
    ['atendida curta sem escuta (too_short)', callRow({ metadata: { cockpit_auto_dial: {} } })],
    ['previsão humana', callRow({ metadata: amd('human', 0.9) })],
    ['não atendida pela operadora', callRow({ answered_at: null, metadata: { cockpit_auto_dial: {} } })],
  ])('%s: não grava nada', async (_name, row) => {
    const { supabase, updates } = makeDb(row);
    expect(await recordMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'none' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('[H] ligação própria RECENTE sem o marcador do motor não é registrada', async () => {
    const row = callRow({ metadata: { live_amd: { prediction: 'voicemail', confidence: 0.95 } } }); // criada há 20 s, sem cockpit_auto_dial
    expect(await recordMotorAutoOutcome({ ...base, supabase: makeDb(row).supabase })).toEqual({ status: 'refused' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('[F] registro que o hook cancelou (não mostrado) nunca é gravado depois', async () => {
    const row = callRow({ metadata: amd('voicemail', 0.95, { call_outcome_auto_cancelled: { at: NOW.toISOString() } }) });
    expect(await recordMotorAutoOutcome({ ...base, supabase: makeDb(row).supabase })).toEqual({ status: 'none' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('idempotente: com marcador já gravado não grava de novo', async () => {
    const { supabase } = makeDb(callRow({ metadata: { ...amd('voicemail'), ...withMarker() } }));
    expect(await recordMotorAutoOutcome({ ...base, supabase })).toMatchObject({ status: 'already', undone: false, label: 'Caixa postal' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('já desfeito: devolve already/undone e nunca regrava', async () => {
    const { supabase } = makeDb(callRow({ metadata: { ...amd('voicemail'), ...withMarker({ undone_at: NOW.toISOString(), undone_by: 'u1' }) } }));
    expect(await recordMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'already', undone: true });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('ligação de outro usuário ou sem lead: refused', async () => {
    expect(await recordMotorAutoOutcome({ ...base, supabase: makeDb(callRow({ user_id: 'u2', metadata: amd('voicemail') })).supabase })).toEqual({ status: 'refused' });
    expect(await recordMotorAutoOutcome({ ...base, supabase: makeDb(callRow({ lead_id: null, metadata: amd('voicemail') })).supabase })).toEqual({ status: 'refused' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('erro de leitura ou de gravação do marcador: error (não finge)', async () => {
    expect(await recordMotorAutoOutcome({ ...base, supabase: makeDb(callRow(), { failRead: true }).supabase })).toEqual({ status: 'error' });
    merge.mergeCallsMetadata.mockResolvedValue({ updated: false, error: 'x' });
    expect(await recordMotorAutoOutcome({ ...base, supabase: makeDb(callRow({ metadata: amd('voicemail') })).supabase })).toEqual({ status: 'error' });
  });
});

describe('undoMotorAutoOutcome', () => {
  it('limpa sdr_disposition SÓ se for o que o motor gravou, e marca undone_at/by', async () => {
    const row = callRow({ sdr_disposition: 'voicemail', metadata: withMarker({}, NOW, written('voicemail')) });
    const { supabase, updates } = makeDb(row);
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'undone', cleared: true });
    expect(updates).toEqual([{ table: 'calls', values: { sdr_disposition: null }, eq: { id: 'call-1', org_id: 'org-1', sdr_disposition: 'voicemail' } }]);
    const patch = merge.mergeCallsMetadata.mock.calls[0]![2];
    expect(patch.call_outcome_auto).toMatchObject({ undone_at: NOW.toISOString(), undone_by: 'u1' });
  });

  it('o SDR já tinha marcado outro desfecho: NADA é apagado (só o marcador)', async () => {
    const row = callRow({ sdr_disposition: 'relevant_conversation', metadata: withMarker({}, NOW, written('voicemail')) });
    const { supabase } = makeDb(row);
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'undone', cleared: false });
    expect(row.sdr_disposition).toBe('relevant_conversation');
    expect(merge.mergeCallsMetadata).toHaveBeenCalledTimes(1);
  });

  it('1ª/2ª tentativa (o motor não gravou nada): não toca em sdr_disposition nem em notas', async () => {
    const row = callRow({ sdr_disposition: 'voicemail', notes: 'texto do SDR', metadata: withMarker() });
    const { supabase, updates } = makeDb(row);
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'undone', cleared: false });
    expect(updates).toHaveLength(0);
    expect(row.sdr_disposition).toBe('voicemail');
    expect(row.notes).toBe('texto do SDR');
  });

  it('o SDR trocou o desfecho entre a leitura e o UPDATE: a guarda do UPDATE não apaga', async () => {
    const row = callRow({ sdr_disposition: 'voicemail', metadata: withMarker({}, NOW, written('voicemail')) });
    const { supabase } = makeDb(row, { beforeUpdate: (_t, r) => void (r.sdr_disposition = 'callback_requested') });
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'undone', cleared: false });
    expect(row.sdr_disposition).toBe('callback_requested');
  });

  it('[D] reverte também a nota padrão de "não atendeu" (calls.notes e a interação) quando ainda é o texto padrão', async () => {
    const row = callRow({ sdr_disposition: 'no_answer', notes: NOTE, metadata: withMarker({}, NOW, written('no_answer', NOTE)) });
    const interaction = { id: 'int-1', message_content: NOTE, metadata: { callId: 'call-1', webphone_notes: NOTE, classified_via: 'webphone' } };
    const { supabase, updates } = makeDb(row, { interaction });
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'undone', cleared: true });
    expect(row.sdr_disposition).toBeNull();
    expect(row.notes).toBeNull();
    expect(interaction.message_content).toBeNull();
    expect(interaction.metadata).toEqual({ callId: 'call-1', classified_via: 'webphone' });
    expect(updates.map((u) => u.table)).toEqual(['calls', 'calls', 'interactions']);
  });

  it('[D] nota digitada pelo SDR (texto diferente do padrão) NUNCA é apagada', async () => {
    const row = callRow({ sdr_disposition: 'no_answer', notes: 'liguei de novo, pediu retorno', metadata: withMarker({}, NOW, written('no_answer', NOTE)) });
    const interaction = { id: 'int-1', message_content: 'liguei de novo, pediu retorno', metadata: { callId: 'call-1', webphone_notes: 'liguei de novo, pediu retorno' } };
    const { supabase } = makeDb(row, { interaction });
    await undoMotorAutoOutcome({ ...base, supabase });
    expect(row.notes).toBe('liguei de novo, pediu retorno');
    expect(interaction.message_content).toBe('liguei de novo, pediu retorno');
    expect(interaction.metadata.webphone_notes).toBe('liguei de novo, pediu retorno');
  });

  it('[D] o motor não pôs nota (a ligação já tinha): nada de nota é tocado', async () => {
    const row = callRow({ sdr_disposition: 'no_answer', notes: 'nota anterior', metadata: withMarker({}, NOW, written('no_answer', null)) });
    const { supabase, updates } = makeDb(row);
    await undoMotorAutoOutcome({ ...base, supabase });
    expect(updates.map((u) => u.table)).toEqual(['calls']);
    expect(row.notes).toBe('nota anterior');
  });

  it('não desfaz duas vezes', async () => {
    const row = callRow({ metadata: withMarker({ undone_at: NOW.toISOString(), undone_by: 'u1' }, NOW, written('voicemail')) });
    expect(await undoMotorAutoOutcome({ ...base, supabase: makeDb(row).supabase })).toEqual({ status: 'already_undone' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
  });

  it('recusa depois de 30 min do registro, sem apagar nada', async () => {
    const row = callRow({ sdr_disposition: 'voicemail', metadata: withMarker({}, new Date(NOW.getTime() - 31 * 60_000), written('voicemail')) });
    const { supabase, updates } = makeDb(row);
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'expired' });
    expect(updates).toHaveLength(0);
    expect(row.sdr_disposition).toBe('voicemail');
  });

  it('[F] registro cancelado (não mostrado): não há Desfazer', async () => {
    const row = callRow({ sdr_disposition: 'voicemail', metadata: withMarker({}, NOW, { ...written('voicemail'), call_outcome_auto_cancelled: { at: NOW.toISOString() } }) });
    const { supabase, updates } = makeDb(row);
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'refused' });
    expect(updates).toHaveLength(0);
  });

  it('sem marcador (a IA nunca registrou): refused, e nunca apaga o desfecho do SDR', async () => {
    const row = callRow({ sdr_disposition: 'voicemail', metadata: { cockpit_auto_dial: {}, ...written('voicemail') } });
    const { supabase, updates } = makeDb(row);
    expect(await undoMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'refused' });
    expect(updates).toHaveLength(0);
    expect(row.sdr_disposition).toBe('voicemail');
  });

  it('ligação de outro usuário: refused', async () => {
    const row = callRow({ user_id: 'u2', metadata: withMarker({}, NOW, written('voicemail')) });
    expect(await undoMotorAutoOutcome({ ...base, supabase: makeDb(row).supabase })).toEqual({ status: 'refused' });
  });

  it('erro de banco ao limpar, ao marcar ou ao ler: error', async () => {
    const row = () => callRow({ sdr_disposition: 'voicemail', metadata: withMarker({}, NOW, written('voicemail')) });
    expect(await undoMotorAutoOutcome({ ...base, supabase: makeDb(row(), { failUpdateOn: 'calls' }).supabase })).toEqual({ status: 'error' });
    merge.mergeCallsMetadata.mockResolvedValue({ updated: false, error: 'x' });
    expect(await undoMotorAutoOutcome({ ...base, supabase: makeDb(callRow({ metadata: withMarker() })).supabase })).toEqual({ status: 'error' });
    expect(await undoMotorAutoOutcome({ ...base, supabase: makeDb(row(), { failRead: true }).supabase })).toEqual({ status: 'error' });
  });
});

describe('cancelMotorAutoOutcome [F]', () => {
  it('marca em chave própria, sem mexer em desfecho nem no marcador', async () => {
    const row = callRow({ sdr_disposition: 'voicemail', metadata: withMarker() });
    const { supabase, updates } = makeDb(row);
    expect(await cancelMotorAutoOutcome({ ...base, supabase })).toEqual({ status: 'cancelled' });
    expect(Object.keys(merge.mergeCallsMetadata.mock.calls[0]![2])).toEqual(['call_outcome_auto_cancelled']);
    expect(updates).toHaveLength(0);
    expect(row.sdr_disposition).toBe('voicemail');
  });

  it('idempotente; outro usuário recusado; erro vira error', async () => {
    const done = callRow({ metadata: withMarker({}, NOW, { call_outcome_auto_cancelled: { at: 'x' } }) });
    expect(await cancelMotorAutoOutcome({ ...base, supabase: makeDb(done).supabase })).toEqual({ status: 'cancelled' });
    expect(merge.mergeCallsMetadata).not.toHaveBeenCalled();
    expect(await cancelMotorAutoOutcome({ ...base, supabase: makeDb(callRow({ user_id: 'u2' })).supabase })).toEqual({ status: 'refused' });
    merge.mergeCallsMetadata.mockResolvedValue({ updated: false, error: 'x' });
    expect(await cancelMotorAutoOutcome({ ...base, supabase: makeDb(callRow()).supabase })).toEqual({ status: 'error' });
  });
});
