import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@tests/mocks/postgrest-table';

import { checkManualSend } from '@/features/contact-holds/services/manual-send-guard';

import { FOLLOWUP_MESSAGES, type FollowupDraftResult } from '../followup-draft.types';

import { type FollowupDeps, markFollowupDraftCopied, readFollowupDraft, writeFollowupDraft } from './followup-draft.service';

vi.mock('@/features/contact-holds/services/manual-send-guard', () => ({ checkManualSend: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({ createNotificationsForOrgMembers: vi.fn() }));

const CALL = 'call-1';
type Row = Record<string, unknown>;

const GOOD = { whatsapp: 'Olá, segue o combinado.', email: { subject: 'Nosso papo', body: 'Olá, segue o material.' }, missing: [] };
const fetchMock = vi.fn();
const reply = (content: string = JSON.stringify(GOOD)) =>
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ content: [{ type: 'text', text: content }], usage: { input_tokens: 100, output_tokens: 40 } }) });
const prompt = () => (JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body)) as { messages: Array<{ content: string }> }).messages[0]?.content ?? '';

interface Setup {
  call?: Row;
  lead?: Row;
  qualification?: Row | null;
  transcript?: string;
  userId?: string;
  isManager?: boolean;
  /** Tabela cuja leitura falha. */
  broken?: string;
  rpcFails?: boolean;
}

function setup({ call = {}, lead = {}, qualification, transcript, userId = 'sdr-1', isManager = false, broken, rpcFails }: Setup = {}) {
  const callRow: Row = {
    id: CALL,
    org_id: 'org-1',
    user_id: 'sdr-1',
    lead_id: 'lead-1',
    contact_id: null,
    destination: '011900000000',
    status: 'significant',
    answered_at: '2026-12-02T13:00:00Z',
    duration_seconds: 120,
    sdr_disposition: 'relevant_conversation',
    notes: null,
    transcription: null,
    transcription_status: 'completed',
    metadata: null,
    ...call,
  };
  const fake = createFakeSupabase({
    calls: [callRow],
    leads: [
      {
        id: 'lead-1',
        org_id: 'org-1',
        nome_fantasia: 'Empresa Fictícia',
        razao_social: 'Fictícia LTDA',
        first_name: 'Pessoa',
        job_title: 'Direção',
        segmento: 'Serviços',
        email: 'contato@exemplo.test',
        telefone: '(11) 3000-0000',
        deleted_at: null,
        ...lead,
      },
    ],
    call_qualifications:
      qualification === null
        ? []
        : [{ org_id: 'org-1', call_id: CALL, provider: 'jev', status: 'completed', summary: 'Pediu material.', next_step_suggestion: 'callback', interest: 'medium', objections: { main_type: 'timing' }, ...qualification }],
    call_transcripts_v2: transcript ? [{ org_id: 'org-1', call_id: CALL, provider: 'assemblyai', status: 'completed', text: transcript }] : [],
  });
  const base = fake.client as unknown as { from: (t: string) => Record<string, unknown> };
  const rpc = vi.fn(async (_fn: string, args: { p_patch: Row }) => {
    if (rpcFails) return { data: null, error: { message: 'falhou' } };
    callRow.metadata = { ...((callRow.metadata as Row) ?? {}), ...args.p_patch };
    return { data: true, error: null };
  });
  const client = {
    rpc,
    from: (table: string) => {
      const builder = base.from(table);
      if (table === broken) {
        const failure = { data: null, error: { message: 'falhou' } };
        builder.maybeSingle = () => Promise.resolve(failure);
        builder.then = (ok: (r: unknown) => unknown) => Promise.resolve(failure).then(ok);
      }
      return builder;
    },
  } as never;
  const deps: FollowupDeps = { supabase: client, db: client, actor: { orgId: 'org-1', userId, isManager }, sdrFirstName: 'Vendedor', now: () => new Date('2026-12-02T15:00:00Z') };
  const record = () => (callRow.metadata as { followup_draft?: Row } | null)?.followup_draft;
  return { deps, record, rpc, callRow };
}

const allow = () => vi.mocked(checkManualSend).mockResolvedValue({ status: 'allow' });
function blockChannels(...channels: string[]) {
  vi.mocked(checkManualSend).mockImplementation(async ({ channel }) =>
    channels.includes(channel)
      ? { status: 'blocked', reason: channel === 'email' ? 'email_suppressed' : 'contact_hold', code: 'CONTACT_BLOCKED', message: 'x' }
      : { status: 'allow' },
  );
}
const status = (r: FollowupDraftResult) => r.status;

describe('follow-up da ligação', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('ANTHROPIC_API_KEY', 'chave-de-teste');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    allow();
    reply();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('escreve, grava rascunho e tokens na ligação', async () => {
    const { deps, record } = setup();

    const result = await writeFollowupDraft(deps, CALL, false);

    expect(result).toMatchObject({ status: 'ready', whatsapp: GOOD.whatsapp, email: GOOD.email, blocked: {}, regenerationsLeft: 2 });
    expect(record()).toMatchObject({ v: 1, tokens_in: 100, tokens_out: 40, regenerations: 0, generated_at: '2026-12-02T15:00:00.000Z', whatsapp: GOOD.whatsapp });
  });

  it('o que vai para a IA não tem telefone, e-mail nem documento do lead', async () => {
    const { deps } = setup({ call: { notes: 'falar no 11 90000-0000 ou contato@exemplo.test' } });

    await writeFollowupDraft(deps, CALL, false);

    for (const leaked of ['90000-0000', '011900000000', '3000-0000', 'contato@exemplo.test']) expect(prompt()).not.toContain(leaked);
    expect(prompt()).toContain('Resumo da ligação: Pediu material.');
    expect(prompt()).toContain('Próximo passo sugerido: ligar novamente');
    expect(prompt()).toContain('Principal objeção: momento');
  });

  it('confere o bloqueio nos dois canais, com o número discado e o principal', async () => {
    const { deps } = setup();

    await writeFollowupDraft(deps, CALL, false);

    expect(vi.mocked(checkManualSend).mock.calls.map(([i]) => [i.channel, i.destination, i.purpose])).toEqual([
      ['whatsapp', '011900000000', 'conversation'],
      ['whatsapp', '(11) 3000-0000', 'conversation'],
      ['email', 'contato@exemplo.test', 'conversation'],
    ]);
  });

  it('contato bloqueado nos dois canais: não chama a IA nem grava', async () => {
    blockChannels('whatsapp', 'email');
    const { deps, rpc } = setup();

    expect(await writeFollowupDraft(deps, CALL, false)).toEqual({ status: 'blocked', message: FOLLOWUP_MESSAGES.blocked });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('e-mail descadastrado: só WhatsApp, e a IA nem recebe o pedido de e-mail', async () => {
    blockChannels('email');
    const { deps } = setup();

    const result = await writeFollowupDraft(deps, CALL, false);

    expect(result).toMatchObject({ status: 'ready', email: null, blocked: { email: 'email_suppressed' } });
    expect(prompt()).not.toContain('"email":');
  });

  it('bloqueio que chegou depois esconde o rascunho salvo', async () => {
    const { deps } = setup();
    await writeFollowupDraft(deps, CALL, false);
    blockChannels('whatsapp');

    expect(await readFollowupDraft(deps, CALL)).toMatchObject({ status: 'ready', whatsapp: null, email: GOOD.email });
    blockChannels('whatsapp', 'email');
    expect(status(await readFollowupDraft(deps, CALL))).toBe('blocked');
  });

  it('falha ao conferir o bloqueio: não gera nem entrega o salvo', async () => {
    const { deps } = setup();
    await writeFollowupDraft(deps, CALL, false);
    fetchMock.mockClear();
    vi.mocked(checkManualSend).mockResolvedValue({ status: 'error', code: 'SEND_CHECK_FAILED', message: 'x' });

    expect(await readFollowupDraft(deps, CALL)).toEqual({ status: 'error', message: FOLLOWUP_MESSAGES.checkFailed });
    expect(await writeFollowupDraft(deps, CALL, true)).toEqual({ status: 'error', message: FOLLOWUP_MESSAGES.checkFailed });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['calls', 'leads', 'call_qualifications', 'call_transcripts_v2'])('falha ao ler %s: não gera', async (broken) => {
    const { deps } = setup({ broken, qualification: broken === 'call_transcripts_v2' ? null : {} });

    expect(status(await writeFollowupDraft(deps, CALL, false))).toBe('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ligação de outro usuário em lead de outra carteira: nada', async () => {
    const { deps } = setup({ userId: 'sdr-2' });

    expect(await writeFollowupDraft(deps, CALL, false)).toEqual({ status: 'disabled' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lead excluído: nada', async () => {
    const { deps } = setup({ lead: { deleted_at: '2026-12-01T00:00:00Z' } });

    expect(await writeFollowupDraft(deps, CALL, false)).toEqual({ status: 'disabled' });
  });

  it('desfecho sem conversa: não escreve', async () => {
    const { deps } = setup({ call: { sdr_disposition: 'voicemail' } });

    expect(status(await writeFollowupDraft(deps, CALL, false))).toBe('not_conversation');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sem desfecho e ligação curta: ainda não está pronto', async () => {
    const { deps } = setup({ call: { sdr_disposition: null, duration_seconds: 5 } });

    expect(status(await writeFollowupDraft(deps, CALL, false))).toBe('not_ready');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['qualificação em andamento', { qualification: { status: 'processing', summary: null }, call: { notes: 'nota' }, transcript: 'fala' }],
    ['transcrição em andamento', { qualification: null, call: { transcription_status: 'processing', notes: 'nota' } }],
    ['nada sobre a conversa', { qualification: null }],
  ])('resumo ausente (%s): avisa para tentar depois', async (_name, options) => {
    const { deps } = setup(options);

    expect(await writeFollowupDraft(deps, CALL, false)).toEqual({ status: 'not_ready', message: FOLLOWUP_MESSAGES.notReady });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sem resumo usa a transcrição mascarada', async () => {
    const { deps } = setup({ qualification: null, transcript: 'meu número é 11 90000-0000, mande o material' });

    await writeFollowupDraft(deps, CALL, false);

    expect(prompt()).toContain('meu número é [número], mande o material');
  });

  it('ligação para contato indicado não leva o nome do contato do lead', async () => {
    const { deps } = setup({ call: { contact_id: 'contato-1' } });

    await writeFollowupDraft(deps, CALL, false);

    expect(prompt()).not.toContain('Primeiro nome do contato');
    expect(prompt()).not.toContain('Cargo do contato');
  });

  it('devolve o salvo sem chamar a IA de novo e limita "Escrever de novo" a 2', async () => {
    const { deps, record } = setup();
    await writeFollowupDraft(deps, CALL, false);
    await writeFollowupDraft(deps, CALL, false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await writeFollowupDraft(deps, CALL, true);
    await writeFollowupDraft(deps, CALL, true);
    const last = await writeFollowupDraft(deps, CALL, true);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(last).toMatchObject({ status: 'ready', regenerationsLeft: 0 });
    expect(record()).toMatchObject({ regenerations: 2, tokens_in: 300, tokens_out: 120 });
  });

  it('resposta inválida: mensagem clara, grava só o erro e os tokens', async () => {
    reply('não sei');
    const { deps, record } = setup();

    expect(await writeFollowupDraft(deps, CALL, false)).toEqual({ status: 'error', message: FOLLOWUP_MESSAGES.aiFailed });
    expect(record()).toMatchObject({ whatsapp: null, email: null, tokens_in: 100, error: 'resposta não é JSON' });
  });

  it('"Escrever de novo" que falha mantém o rascunho e não gasta uma tentativa', async () => {
    const { deps } = setup();
    await writeFollowupDraft(deps, CALL, false);
    fetchMock.mockRejectedValue(new Error('tempo esgotado'));

    expect(await writeFollowupDraft(deps, CALL, true)).toMatchObject({ status: 'ready', whatsapp: GOOD.whatsapp, regenerationsLeft: 2, warning: FOLLOWUP_MESSAGES.aiFailed });
  });

  it.each([
    ['com rascunho novo', () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: JSON.stringify(GOOD) }] }) })],
    ['com falha da IA', () => ({ ok: false, status: 500, text: async () => '' })],
  ])('cópia marcada enquanto a IA escrevia não se perde (%s)', async (_name, response) => {
    const { deps, record } = setup();
    await writeFollowupDraft(deps, CALL, false);
    fetchMock.mockImplementation(async () => {
      await markFollowupDraftCopied(deps, CALL, 'whatsapp');
      return response();
    });

    await writeFollowupDraft(deps, CALL, true);

    expect(record()?.copied).toEqual({ whatsapp_at: '2026-12-02T15:00:00.000Z' });
  });

  it('se não conseguir salvar, não entrega o rascunho', async () => {
    const { deps } = setup({ rpcFails: true });

    expect(await writeFollowupDraft(deps, CALL, false)).toEqual({ status: 'error', message: FOLLOWUP_MESSAGES.saveFailed });
  });

  it('registra a primeira cópia de cada canal e preserva o resto do metadata', async () => {
    const { deps, record, callRow } = setup({ call: { metadata: { outra: 1 } } });
    await writeFollowupDraft(deps, CALL, false);

    expect(await markFollowupDraftCopied(deps, CALL, 'whatsapp')).toBe(true);
    await markFollowupDraftCopied({ ...deps, now: () => new Date('2026-12-03T00:00:00Z') }, CALL, 'whatsapp');
    await markFollowupDraftCopied(deps, CALL, 'email');

    expect(record()?.copied).toEqual({ whatsapp_at: '2026-12-02T15:00:00.000Z', email_at: '2026-12-02T15:00:00.000Z' });
    expect((callRow.metadata as Row).outra).toBe(1);
  });

  it('não registra cópia sem rascunho nem de ligação alheia', async () => {
    const { deps, rpc } = setup();

    expect(await markFollowupDraftCopied(deps, CALL, 'whatsapp')).toBe(false);
    expect(await markFollowupDraftCopied({ ...deps, actor: { orgId: 'org-1', userId: 'sdr-2', isManager: false } }, CALL, 'whatsapp')).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});
