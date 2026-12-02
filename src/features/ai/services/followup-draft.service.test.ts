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
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ content: [{ type: 'text', text: content }], usage: { input_tokens: 100, output_tokens: 40 } }) });

describe('generateFollowupDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('ANTHROPIC_API_KEY', 'chave-de-teste');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('devolve os dois rascunhos e os tokens', async () => {
    reply(JSON.stringify(GOOD));

    expect(await generateFollowupDraft(INPUT)).toMatchObject({ ...GOOD, tokensIn: 100, tokensOut: 40 });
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

  it('o corpo do erro da API não entra na mensagem', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, text: async () => 'eco do prompt com dados' });

    await expect(generateFollowupDraft(INPUT)).rejects.toMatchObject({ message: 'Claude API error (400)' });
  });

  it('erro da API vira FollowupDraftError', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => 'indisponível' });

    await expect(generateFollowupDraft(INPUT)).rejects.toBeInstanceOf(FollowupDraftError);
  });
});
