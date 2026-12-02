import {
  FOLLOWUP_EMAIL_MAX_WORDS,
  FOLLOWUP_WHATSAPP_MAX_CHARS,
  type FollowupDraftInput,
  buildFollowupDraftPrompt,
  followupFacts,
  maskPersonalData,
} from '../prompts/followup-draft';

import { callAnthropicMessages, tryParseJsonObject } from './ai.service';

/**
 * Rascunho de follow-up pós-conversa. NÃO consome a cota `ai_usage` do plano: os tokens voltam para quem chamou
 * registrar na ligação.
 */

/** Teto curto: quem pediu está esperando na tela; fica abaixo do limite da rota (60 s). */
const TIMEOUT_MS = 25_000;
const MAX_TOKENS = 700;
/** Folga sobre o pedido no prompt: passar um pouco não vale perder o rascunho. */
const SIZE_SLACK = 1.4;

export interface FollowupDraftOutput {
  whatsapp: string | null;
  email: { subject: string; body: string } | null;
  missing: string[];
  tokensIn: number;
  tokensOut: number;
  model: string;
}

/** Falha da IA ou resposta recusada. Leva os tokens já gastos para serem registrados. */
export class FollowupDraftError extends Error {
  constructor(
    message: string,
    readonly tokensIn = 0,
    readonly tokensOut = 0,
  ) {
    super(message);
    this.name = 'FollowupDraftError';
  }
}

/** Preço, porcentagem e case são os inventos mais caros: só passam se estiverem nos fatos. */
const RISKY: ReadonlyArray<[string, RegExp]> = [
  ['preço', /R\$/i],
  ['porcentagem', /\d\s*%|por cento/i],
  ['case', /\bcases?\b/i],
];

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function parseDraft(raw: string, input: FollowupDraftInput): Pick<FollowupDraftOutput, 'whatsapp' | 'email' | 'missing'> {
  const parsed = tryParseJsonObject(raw.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, ''));
  if (!parsed) throw new Error('resposta não é JSON');

  let whatsapp: string | null = null;
  if (input.channels.includes('whatsapp')) {
    whatsapp = text(parsed.whatsapp);
    if (!whatsapp) throw new Error('sem texto de WhatsApp');
    if (whatsapp.length > FOLLOWUP_WHATSAPP_MAX_CHARS * SIZE_SLACK) throw new Error('WhatsApp longo demais');
  }

  let email: FollowupDraftOutput['email'] = null;
  if (input.channels.includes('email')) {
    const value = (parsed.email ?? {}) as Record<string, unknown>;
    email = { subject: text(value.subject), body: text(value.body) };
    if (!email.subject || !email.body) throw new Error('e-mail sem assunto ou corpo');
    if (email.body.split(/\s+/).length > FOLLOWUP_EMAIL_MAX_WORDS * SIZE_SLACK) throw new Error('e-mail longo demais');
  }

  const written = [whatsapp, email?.subject, email?.body].filter(Boolean).join('\n');
  const facts = followupFacts(input);
  for (const [label, pattern] of RISKY) {
    if (pattern.test(written) && !pattern.test(facts)) throw new Error(`texto cita ${label} que não está nos fatos`);
  }
  if (maskPersonalData(written) !== written) throw new Error('texto traz telefone, e-mail ou documento');

  const missing = Array.isArray(parsed.missing) ? parsed.missing.map(text).filter(Boolean).slice(0, 5) : [];
  return { whatsapp, email, missing };
}

export async function generateFollowupDraft(input: FollowupDraftInput): Promise<FollowupDraftOutput> {
  let reply: Awaited<ReturnType<typeof callAnthropicMessages>>;
  try {
    reply = await callAnthropicMessages([{ role: 'user', content: buildFollowupDraftPrompt(input) }], {
      maxTokens: MAX_TOKENS,
      timeoutMs: TIMEOUT_MS,
    });
  } catch (err) {
    // O corpo do erro da API fica de fora: a mensagem vai para o log e para a ligação.
    const message = err instanceof Error ? err.message : 'falha na IA';
    throw new FollowupDraftError(message.replace(/^(Claude API error \(\d+\))[\s\S]*/, '$1'));
  }

  const { text: raw, tokensIn, tokensOut, model } = reply;
  try {
    return { ...parseDraft(raw, input), tokensIn, tokensOut, model };
  } catch (err) {
    throw new FollowupDraftError(err instanceof Error ? err.message : 'resposta inválida', tokensIn, tokensOut);
  }
}
