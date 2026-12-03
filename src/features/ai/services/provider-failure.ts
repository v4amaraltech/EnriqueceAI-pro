import { maskPersonalData } from '../prompts/followup-draft';

const MAX_LENGTH = 200;
/** Trecho do prompt a partir deste tamanho dentro da mensagem = o provedor está repetindo o conteúdo. */
const ECHO_LENGTH = 24;

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

function echoes(message: string, prompt: string): boolean {
  const haystack = squash(prompt);
  const needle = squash(message);
  for (let start = 0; start + ECHO_LENGTH <= needle.length; start++) {
    if (haystack.includes(needle.slice(start, start + ECHO_LENGTH))) return true;
  }
  return false;
}

/** Só o campo `error.message`: o resto do corpo (`metadata`, entrada recusada) pode repetir o que foi enviado. */
function providerMessage(body: string): string {
  try {
    const { error } = JSON.parse(body) as { error?: { message?: unknown } };
    return typeof error?.message === 'string' ? error.message : '';
  } catch {
    return '';
  }
}

/**
 * Motivo de uma falha do provedor de IA, para log e registro na ligação: status e mensagem curta, sem dado pessoal,
 * chave ou eco do prompt. Nunca passa de 200 caracteres.
 */
export function providerFailure(status: number, body: string, secret: { apiKey: string; prompt: string }): string {
  const base = `OpenRouter ${status}`;
  const message = providerMessage(body).replace(/\s+/g, ' ').trim();
  if (!message) return base;
  if (echoes(message, secret.prompt)) return `${base}: mensagem do provedor omitida (repetia o conteúdo)`;
  const clean = maskPersonalData(message.replaceAll(secret.apiKey, '[chave]').replace(/\b(?:bearer\s+\S+|sk-[\w-]{6,})/gi, '[chave]'));
  return `${base}: ${clean}`.slice(0, MAX_LENGTH);
}
