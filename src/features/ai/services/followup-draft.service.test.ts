import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service';

import type { FollowupDraftInput } from '../prompts/followup-draft';

import { AIService } from './ai.service';
import { FollowupDraftError, generateFollowupDraft } from './followup-draft.service';

vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({ createNotificationsForOrgMembers: vi.fn() }));

const INPUT: FollowupDraftInput = {
  channels: ['whatsapp', 'email'],
  company: 'Empresa Fictícia',
  contactFirstName: 'Pessoa',
  contactRole: null,
  segment: null,
  sdrFirstName: 'Vendedor',
  summary: 'Pediu material.',
  nextStep: null,
  interest: null,
  objection: null,
  notes: null,
  transcript: null,
};
const GOOD = { whatsapp: 'Olá, segue o combinado.', email: { subject: 'Nosso papo', body: 'Olá, segue o material.' }, missing: ['data do retorno'] };

const fetchMock = vi.fn();
const reply = (content: string) =>
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 40 } }) });

describe('generateFollowupDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('OPENROUTER_API_KEY', 'chave-de-teste');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('devolve os dois rascunhos e os tokens', async () => {
    reply(JSON.stringify(GOOD));

    expect(await generateFollowupDraft(INPUT)).toMatchObject({ ...GOOD, tokensIn: 100, tokensOut: 40, model: 'openai/gpt-4.1' });
  });

  it('chama o OpenRouter com o modelo, o teto de tokens e o tempo limite', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    reply(JSON.stringify(GOOD));

    await generateFollowupDraft(INPUT);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer chave-de-teste' });
    expect(JSON.parse(String(init.body))).toMatchObject({ model: 'openai/gpt-4.1', max_tokens: 700 });
    expect(timeout).toHaveBeenCalledWith(25_000);
  });

  it('não consome nem confere a cota do plano', async () => {
    const limit = vi.spyOn(AIService, 'checkRateLimit');
    const usage = vi.spyOn(AIService, 'incrementUsage');
    reply(JSON.stringify(GOOD));

    await generateFollowupDraft(INPUT);

    expect(limit).not.toHaveBeenCalled();
    expect(usage).not.toHaveBeenCalled();
    expect(createServiceRoleClient).not.toHaveBeenCalled();
    expect(createServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('aceita JSON com texto em volta', async () => {
    reply(`Aqui está:\n${JSON.stringify(GOOD)}\nBoa sorte`);

    expect((await generateFollowupDraft(INPUT)).whatsapp).toBe(GOOD.whatsapp);
  });

  it('canal não pedido volta nulo, mesmo que a IA escreva', async () => {
    reply(JSON.stringify(GOOD));

    expect((await generateFollowupDraft({ ...INPUT, channels: ['whatsapp'] })).email).toBeNull();
  });

  it.each([
    ['não é JSON', 'desculpe'],
    ['falta o WhatsApp', JSON.stringify({ email: GOOD.email })],
    ['falta o corpo do e-mail', JSON.stringify({ ...GOOD, email: { subject: 'x' } })],
    ['WhatsApp longo demais', JSON.stringify({ ...GOOD, whatsapp: 'a'.repeat(701) })],
    ['e-mail longo demais', JSON.stringify({ ...GOOD, email: { subject: 'x', body: 'palavra '.repeat(169) } })],
    ['preço inventado', JSON.stringify({ ...GOOD, whatsapp: 'Sai por R$ 900' })],
    ['porcentagem inventada', JSON.stringify({ ...GOOD, whatsapp: 'Crescemos 30% as vendas' })],
    ['case inventado', JSON.stringify({ ...GOOD, whatsapp: 'Temos um case parecido' })],
    ['telefone no texto', JSON.stringify({ ...GOOD, whatsapp: 'Me ligue no 11 90000-0000' })],
  ])('recusa quando %s, guardando os tokens gastos', async (_name, content) => {
    reply(content);

    const error = await generateFollowupDraft(INPUT).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(FollowupDraftError);
    expect(error).toMatchObject({ tokensIn: 100, tokensOut: 40 });
  });

  it('preço que está nos fatos passa', async () => {
    reply(JSON.stringify({ ...GOOD, whatsapp: 'Sobre o valor de R$ 900 que conversamos' }));

    await expect(generateFollowupDraft({ ...INPUT, summary: 'Falaram em R$ 900.' })).resolves.toMatchObject({ tokensIn: 100 });
  });

  const fail = () => generateFollowupDraft(INPUT).catch((e: unknown) => e);

  it('erro do provedor guarda status e mensagem curta', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'modelo inválido' } }) });

    const error = await fail();

    expect(error).toBeInstanceOf(FollowupDraftError);
    expect(error).toMatchObject({ message: 'OpenRouter 400: modelo inválido', tokensIn: 0 });
  });

  it('corpo que não é o formato do provedor não entra na mensagem', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => 'eco do prompt com dados' });

    expect(await fail()).toMatchObject({ message: 'OpenRouter 500' });
  });

  it('erro dentro de resposta 200 também é falha', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ error: { message: 'provedor fora' } }) });

    expect(await fail()).toMatchObject({ message: 'OpenRouter 200: provedor fora' });
  });

  it.each([
    ['tempo esgotado', Object.assign(new Error('aborted'), { name: 'TimeoutError' }), 'OpenRouter: tempo esgotado'],
    ['falha de rede', new TypeError('Headers: "Bearer chave-de-teste" inválido'), 'OpenRouter: falha de rede'],
  ])('%s: mensagem fixa, sem o texto original', async (_name, thrown, message) => {
    fetchMock.mockRejectedValue(thrown);

    expect(await fail()).toMatchObject({ message });
  });

  it('sem chave configurada não chama o provedor', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '');

    expect(await fail()).toMatchObject({ message: 'OPENROUTER_API_KEY não configurada' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
