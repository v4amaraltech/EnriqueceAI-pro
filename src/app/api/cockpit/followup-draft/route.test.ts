import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@tests/mocks/postgrest-table';

import { FOLLOWUP_MESSAGES } from '@/features/calls/types/followup-draft.types';
import { checkManualSend } from '@/features/contact-holds/services/manual-send-guard';
import { withCallUpdates } from '@/features/calls/services/followup-draft.fake-calls';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { GET, POST } from './route';

vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('@/features/contact-holds/services/manual-send-guard', () => ({ checkManualSend: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({ createNotificationsForOrgMembers: vi.fn() }));

const CALL = '6f1c2a3e-0000-4000-8000-000000000002';
const URL_BASE = 'http://localhost/api/cockpit/followup-draft';
type Row = Record<string, unknown>;

const fetchMock = vi.fn();
const GOOD = { whatsapp: 'Olá, segue o combinado.', email: { subject: 'Nosso papo', body: 'Olá.' }, missing: [] };

function database({ users = ['user-1'], owner = 'user-1' } = {}) {
  const call: Row = {
    id: CALL, org_id: 'org-1', user_id: owner, lead_id: 'lead-1', contact_id: null, destination: '011900000000', status: 'significant',
    answered_at: '2026-12-02T13:00:00Z', duration_seconds: 120, sdr_disposition: 'relevant_conversation', notes: 'ligar 11 90000-0000',
    transcription: null, transcription_status: 'completed', metadata: null, updated_at: 'v0',
  };
  const fake = createFakeSupabase({
    app_flags: [{ key: 'followup_draft_v1', enabled: false, allow_org_ids: ['org-1'], allow_user_ids: users }],
    calls: [call],
    leads: [{ id: 'lead-1', org_id: 'org-1', nome_fantasia: 'Empresa Fictícia', razao_social: null, first_name: 'Pessoa', job_title: null, segmento: null, email: 'contato@exemplo.test', telefone: '(11) 3000-0000', deleted_at: null }],
    call_qualifications: [{ org_id: 'org-1', call_id: CALL, provider: 'jev', status: 'completed', summary: 'Pediu material no contato@exemplo.test.', next_step_suggestion: null, interest: null, objections: null }],
  });
  const base = fake.client as unknown as { from: (t: string) => Record<string, unknown> };
  const client = {
    from: vi.fn((t: string) => (t === 'calls' ? withCallUpdates(base.from(t), call, {}, () => {}) : base.from(t))),
    auth: { getUser: async () => ({ data: { user: { user_metadata: { full_name: 'Vendedor Fictício' } } } }) },
  };
  vi.mocked(createServiceRoleClient).mockReturnValue(client as never);
  vi.mocked(getAuthOrgIdResult).mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'user-1', role: 'sdr', supabase: client as never } });
  return { call, client };
}

const post = (body: unknown = { callId: CALL }) => POST(new NextRequest(URL_BASE, { method: 'POST', body: JSON.stringify(body) }));
const get = (query = `?callId=${CALL}`) => GET(new NextRequest(`${URL_BASE}${query}`));

describe('/api/cockpit/followup-draft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('OPENROUTER_API_KEY', 'chave-de-teste');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(checkManualSend).mockResolvedValue({ status: 'allow' });
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(GOOD) } }] }) });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('sem sessão o redirecionamento do requireAuth passa, sem ler nada', async () => {
    database();
    vi.mocked(getAuthOrgIdResult).mockRejectedValue(new Error('NEXT_REDIRECT'));

    await expect(post()).rejects.toThrow('NEXT_REDIRECT');
    await expect(get()).rejects.toThrow('NEXT_REDIRECT');
    expect(createServiceRoleClient).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('usuário sem organização: 403', async () => {
    database();
    vi.mocked(getAuthOrgIdResult).mockResolvedValue({ success: false, error: 'Organização não encontrada' });

    expect((await post()).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([[[]], [['outro-usuario']]])('chave desligada para o usuário (lista %j): nenhuma ligação é lida', async (users) => {
    const { client } = database({ users });

    for (const res of [await get(), await post()]) expect(await res.json()).toEqual({ success: true, data: { status: 'disabled' } });
    expect(client.from.mock.calls.map(([t]) => t).filter((t) => t !== 'app_flags')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('escreve e depois lê o salvo, sem cache', async () => {
    database();

    const written = await post();
    const read = await get();

    expect(written.headers.get('Cache-Control')).toBe('no-store');
    expect((await written.json()).data).toMatchObject({ status: 'ready', whatsapp: GOOD.whatsapp });
    expect((await read.json()).data).toMatchObject({ status: 'ready', whatsapp: GOOD.whatsapp });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('GET nunca chama a IA', async () => {
    database();

    expect((await (await get()).json()).data).toEqual({ status: 'idle' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('organização e usuário vêm da sessão, não do corpo', async () => {
    database({ owner: 'user-2' });

    const res = await post({ callId: CALL, userId: 'user-2', orgId: 'org-2' });

    expect((await res.json()).data).toEqual({ status: 'disabled' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('contato bloqueado: não chama a IA', async () => {
    database();
    vi.mocked(checkManualSend).mockResolvedValue({ status: 'blocked', reason: 'contact_hold', code: 'CONTACT_BLOCKED', message: 'x' });

    expect((await (await post()).json()).data).toEqual({ status: 'blocked', message: FOLLOWUP_MESSAGES.blocked });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falha ao conferir o bloqueio: fechada', async () => {
    database();
    vi.mocked(checkManualSend).mockResolvedValue({ status: 'error', code: 'SEND_CHECK_FAILED', message: 'x' });

    expect((await (await post()).json()).data).toEqual({ status: 'error', message: FOLLOWUP_MESSAGES.checkFailed });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falha inesperada: 500 com mensagem clara e log sem dados', async () => {
    database();
    vi.mocked(checkManualSend).mockRejectedValue(new TypeError('contato@exemplo.test'));

    const res = await post();

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: FOLLOWUP_MESSAGES.aiFailed });
    expect(vi.mocked(console.error).mock.calls.flat().map(String).join(' ')).not.toContain('exemplo.test');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a IA tem tempo limite de 25 s e o estouro vira mensagem clara', async () => {
    database();
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockRejectedValue(new DOMException('tempo esgotado', 'TimeoutError'));

    expect((await (await post()).json()).data).toEqual({ status: 'error', message: FOLLOWUP_MESSAGES.aiFailed });
    expect(timeout).toHaveBeenCalledWith(25_000);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('o prompt não leva telefone nem e-mail', async () => {
    database();

    await post();

    const sent = String(fetchMock.mock.calls[0]?.[1]?.body);
    for (const leaked of ['90000-0000', '011900000000', '3000-0000', 'contato@exemplo.test']) expect(sent).not.toContain(leaked);
    expect(sent).toContain('Pediu material no [e-mail]');
  });

  it('entrada inválida: 400', async () => {
    database();

    expect((await post({ callId: 'x' })).status).toBe(400);
    expect((await POST(new NextRequest(URL_BASE, { method: 'POST', body: 'não é json' }))).status).toBe(400);
    expect((await get('')).status).toBe(400);
    expect(getAuthOrgIdResult).not.toHaveBeenCalled();
  });
});
