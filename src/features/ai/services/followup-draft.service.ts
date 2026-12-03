import { ANALYSIS_MODEL, OPENROUTER_BASE_URL, getOpenRouterApiKey, openRouterHeaders } from '@/features/calls/services/openrouter-client';

import {
  FOLLOWUP_EMAIL_MAX_WORDS,
  FOLLOWUP_WHATSAPP_MAX_CHARS,
  type FollowupDraftInput,
  buildFollowupDraftPrompt,
  followupFacts,
  maskPersonalData,
} from '../prompts/followup-draft';

import { tryParseJsonObject } from './ai.service';
import { providerFailure } from './provider-failure';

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

interface ChatReply {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: unknown;
}

/** Chamada ao OpenRouter. Toda falha sai como `FollowupDraftError` com o motivo já limpo (ver `providerFailure`). */
async function askModel(prompt: string) {
  let apiKey: string;
  try {
    apiKey = getOpenRouterApiKey();
  } catch {
    throw new FollowupDraftError('OPENROUTER_API_KEY não configurada');
  }

  let status: number | null = null;
  try {
    const response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: openRouterHeaders(apiKey),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({ model: ANALYSIS_MODEL, max_tokens: MAX_TOKENS, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }),
    });
    status = response.status;
    if (!response.ok) throw new FollowupDraftError(providerFailure(status, await response.text(), { apiKey, prompt }));
    const payload = (await response.json()) as ChatReply;
    // O OpenRouter também devolve erro dentro de uma resposta 200.
    if (payload.error) throw new FollowupDraftError(providerFailure(status, JSON.stringify(payload), { apiKey, prompt }));
    return {
      raw: payload.choices?.[0]?.message?.content ?? '',
      tokensIn: payload.usage?.prompt_tokens ?? 0,
      tokensOut: payload.usage?.completion_tokens ?? 0,
    };
  } catch (err) {
    if (err instanceof FollowupDraftError) throw err;
    // A mensagem original não é repassada: um erro de cabeçalho inválido, por exemplo, traz a chave.
    const name = (err as { name?: unknown } | null)?.name;
    const timedOut = name === 'TimeoutError' || name === 'AbortError';
    const why = timedOut ? 'tempo esgotado' : status === null ? 'falha de rede' : 'resposta ilegível';
    throw new FollowupDraftError(`OpenRouter${status === null ? '' : ` ${status}`}: ${why}`);
  }
}

export async function generateFollowupDraft(input: FollowupDraftInput): Promise<FollowupDraftOutput> {
  const { raw, tokensIn, tokensOut } = await askModel(buildFollowupDraftPrompt(input));
  try {
    return { ...parseDraft(raw, input), tokensIn, tokensOut, model: ANALYSIS_MODEL };
  } catch (err) {
    throw new FollowupDraftError(err instanceof Error ? err.message : 'resposta inválida', tokensIn, tokensOut);
  }
}
