import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@tests/mocks/postgrest-table';

import { withCallUpdates } from '@/features/cockpit/services/followup-draft.fake-calls';
import { clearPrefillEmails } from '@/features/cockpit/services/meeting-prefill.service';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { GET, POST } from './route';

vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));

const CALL = '6f1c2a3e-0000-4000-8000-000000000002';
const LEAD = '6f1c2a3e-0000-4000-8000-000000000001';
const URL_BASE = 'http://localhost/api/cockpit/meeting-prefill';
type Row = Record<string, unknown>;

const TRANSCRIPT = 'fechado amanhã às quinze horas, manda no pessoa arroba exemplo ponto test';
const ANSWER = { date: '2026-12-03', time: '15:00', email: 'pessoa@exemplo.test' };
const fetchMock = vi.fn();
const reply = (answer: unknown = ANSWER) =>
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(answer) } }], usage: { prompt_tokens: 900, completion_tokens: 30 } }) });

interface Setup {
  users?: string[] | null;
  role?: 'sdr' | 'manager';
  call?: Row;
  transcript?: string | null;
  /** Ligação mais nova, antes da conversa. */
  newer?: Row;
}

function database({ users = ['user-1'], role = 'sdr', call = {}, transcript = TRANSCRIPT, newer }: Setup = {}) {
  const row: Row = {
    id: CALL, org_id: 'org-1', user_id: 'user-1', lead_id: LEAD, status: 'significant', answered_at: '2026-12-02T16:50:00Z',
    duration_seconds: 300, sdr_disposition: null, transcription: null, started_at: '2026-12-02T16:50:00Z', metadata: { api4com: 'x' }, updated_at: 'v0', ...call,
  };
  const fake = createFakeSupabase({
    app_flags: users === null ? [] : [{ key: 'meeting_prefill_v1', enabled: false, allow_org_ids: ['org-1'], allow_user_ids: users }],
    calls: [row, ...(newer ? [{ ...row, id: 'other', started_at: '2026-12-02T16:59:00Z', ...newer }] : [])],
    call_transcripts_v2: transcript ? [{ org_id: 'org-1', call_id: CALL, provider: 'assemblyai', status: 'completed', text: transcript }] : [],
    call_qualifications: [],
    business_holidays: [],
  });
  const base = fake.client as unknown as { from: (t: string) => Record<string, unknown> };
  const writes: Row[] = [];
  const client = { from: vi.fn((t: string) => (t === 'calls' ? withCallUpdates(base.from(t), row, {}, (v) => writes.push(v)) : base.from(t))) };
  vi.mocked(createServiceRoleClient).mockReturnValue(client as never);
  vi.mocked(getAuthOrgIdResult).mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'user-1', role, supabase: client as never } });
  const record = () => (row.metadata as { meeting_prefill?: Row } | null)?.meeting_prefill;
  return { row, record, writes, client };
}

const get = async (query = `?leadId=${LEAD}`) => {
  const res = await GET(new NextRequest(`${URL_BASE}${query}`));
  return { res, body: (await res.json()) as { success: boolean; data?: Record<string, unknown> } };
};
const post = async (callId = CALL) => (await (await POST(new NextRequest(URL_BASE, { method: 'POST', body: JSON.stringify({ callId }) }))).json()) as { data: { recorded: boolean } };

describe('rota meeting-prefill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPrefillEmails();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T17:00:00Z'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('OPENROUTER_API_KEY', 'chave-de-teste');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reply();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('devolve data, hora e e-mail; grava sem o e-mail e sem apagar o resto do metadata', async () => {
    const { record, row } = database();
    const { res, body } = await get();
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(body.data).toEqual({ status: 'ready', callId: CALL, callAt: '2026-12-02T16:50:00Z', date: '2026-12-03', time: '15:00', email: 'pessoa@exemplo.test', source: 'ia' });
    expect(record()).toMatchObject({ status: 'done', date: '2026-12-03', time: '15:00', email_found: true, tokens_in: 900, tokens_out: 30, model: 'openai/gpt-5-nano' });
    expect(JSON.stringify(row.metadata)).not.toContain('exemplo');
    expect(row.metadata).toMatchObject({ api4com: 'x' });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ model: 'openai/gpt-5-nano', response_format: { type: 'json_object' } });
  });

  it('segunda abertura não chama a IA de novo', async () => {
    database();
    await get();
    const { body } = await get();
    expect(body.data).toMatchObject({ status: 'ready', date: '2026-12-03', email: 'pessoa@exemplo.test' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('depois de reiniciar o servidor: volta a data, sem e-mail e sem nova chamada', async () => {
    database();
    await get();
    clearPrefillEmails();
    const { body } = await get();
    expect(body.data).toMatchObject({ status: 'ready', date: '2026-12-03', email: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('duas aberturas ao mesmo tempo: uma chamada só', async () => {
    database();
    const results = await Promise.all([get(), get()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.body.data?.status).sort()).toEqual(['pending', 'ready']);
  });

  it('falha da IA: diálogo como sempre e sem nova tentativa; o log não repete a conversa', async () => {
    const { record } = database();
    fetchMock.mockRejectedValue(new Error('rede fora'));
    expect((await get()).body.data).toEqual({ status: 'none' });
    expect(record()).toMatchObject({ status: 'failed' });
    reply();
    expect((await get()).body.data).toEqual({ status: 'none' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.mocked(console.error).mock.calls.flat().map(String).join(' ')).not.toContain('quinze');
  });

  it('resposta que não passa na conferência vira "none"', async () => {
    database();
    reply({ date: '2026-12-05', time: '15:00', email: 'x@inventado.com' });
    expect((await get()).body.data).toEqual({ status: 'none' });
  });

  it('data guardada que já passou não é sugerida', async () => {
    database();
    await get();
    clearPrefillEmails();
    vi.setSystemTime(new Date('2026-12-03T19:00:00Z'));
    // Fora da janela de 12 h a ligação nem entra; aqui vale a conferência da data guardada.
    const { row } = database({ call: { started_at: '2026-12-03T10:00:00Z', metadata: { meeting_prefill: { status: 'done', date: '2026-12-03', time: '15:00' } } } });
    expect(row).toBeDefined();
    expect((await get()).body.data).toEqual({ status: 'none' });
  });

  it('sem transcrição ainda: "pending" sem gastar nem gravar', async () => {
    const { record } = database({ transcript: null });
    expect((await get()).body.data).toEqual({ status: 'pending' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(record()).toBeUndefined();
  });

  it.each<[string, Setup]>([
    ['outra tentativa depois, sem atender', { newer: { sdr_disposition: 'no_answer', duration_seconds: 20 } }],
    ['ligação nova em curso', { newer: { answered_at: null, duration_seconds: 0, status: 'not_connected' } }],
    ['conversa ainda sem fim registrado', { call: { duration_seconds: 0, sdr_disposition: 'relevant_conversation' } }],
  ])('%s: "none", sem usar a conversa anterior', async (_label, setup) => {
    database(setup);
    expect((await get()).body.data).toEqual({ status: 'none' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('conversa mais nova ainda sem transcrição: "pending", sem usar a anterior', async () => {
    database({ newer: {} });
    expect((await get()).body.data).toEqual({ status: 'pending' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each<[string, Setup]>([
    ['flag sem linha', { users: null }],
    ['lista de usuários vazia', { users: [] }],
    ['usuário fora da lista', { users: ['user-2'] }],
    ['ligação de outro SDR', { call: { user_id: 'user-2' } }],
    ['ligação de outra organização', { call: { org_id: 'org-2' } }],
    ['caixa postal', { call: { sdr_disposition: 'voicemail' } }],
    ['ligação antiga', { call: { started_at: '2026-12-01T10:00:00Z' } }],
  ])('%s: "none" e IA não chamada', async (_label, setup) => {
    const { writes } = database(setup);
    expect((await get()).body.data).toEqual({ status: 'none' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(writes).toHaveLength(0);
  });

  it('gestor lê a ligação de um SDR da organização', async () => {
    database({ role: 'manager', call: { user_id: 'user-2' } });
    expect((await get()).body.data).toMatchObject({ status: 'ready' });
  });

  it('400 sem leadId válido, 403 sem organização', async () => {
    database();
    expect((await get('?leadId=abc')).res.status).toBe(400);
    vi.mocked(getAuthOrgIdResult).mockResolvedValue({ success: false, error: 'Organização não encontrada' } as never);
    expect((await get()).res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST anota o horário usado uma vez, só para o dono', async () => {
    const { record, row } = database();
    await get();
    row.user_id = 'user-2';
    expect((await post()).data.recorded).toBe(false);
    row.user_id = 'user-1';
    expect((await post()).data.recorded).toBe(true);
    expect(record()).toMatchObject({ used_date: true, date: '2026-12-03' });
    expect((await post()).data.recorded).toBe(false);
  });
});
