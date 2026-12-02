import { extractAmd, extractAutoHangup } from './answered-verdict';

/**
 * Quando um número vira "ruim" SOZINHO (puro). Só por sinais fortes de que o número não existe:
 *  - `hangup_cause` da operadora `UNALLOCATED_NUMBER` ou `INVALID_NUMBER_FORMAT`;
 *  - a escuta ao vivo disse "número não existe" com confiança e JÁ houve outra ligação a este número com a mesma previsão
 *    (confirmação; uma previsão só, sem a operadora, não marca).
 * NUNCA por caixa postal, não atendeu, ocupado, rejeitada, `NUMBER_CHANGED` ou qualquer outra causa.
 */
export const BAD_NUMBER_HANGUP_CAUSES: ReadonlySet<string> = new Set(['UNALLOCATED_NUMBER', 'INVALID_NUMBER_FORMAT']);
/** Mesmo piso da previsão de máquina do veredito "conversou?". */
const AMD_NOT_EXIST_MIN_CONFIDENCE = 0.85;

/**
 * A escuta disse "número não existe" COM CONFIANÇA (desligamento automático >= 0,84 ou previsão >= 0,85)? É o mesmo piso para
 * a ligação atual e para a anterior que a confirma.
 */
export function saysNumberNotExist(metadata: unknown): boolean {
  if (extractAutoHangup(metadata)?.prediction === 'number_not_exist') return true;
  const amd = extractAmd(metadata);
  return amd?.prediction === 'number_not_exist' && amd.confidence !== null && amd.confidence >= AMD_NOT_EXIST_MIN_CONFIDENCE;
}

/** Texto do motivo para a coluna `reason` e o log: sem telefone nem e-mail (números longos e e-mails viram marcador) e no máximo 200 caracteres. */
export const PHONE_FLAG_REASON_MAX = 200;
export function sanitizePhoneFlagReason(message: string | null | undefined): string | null {
  const text = (message ?? '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[número]')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, PHONE_FLAG_REASON_MAX) : null;
}

export type AutoPhoneFlag = { source: 'operator_hangup' | 'amd_confirmed'; status: 'invalid' };

export function decidePhoneFlag(input: {
  hangupCause: string | null | undefined;
  metadata: unknown;
  /** Existe OUTRA ligação deste lead a este mesmo número, nos últimos 30 dias, com previsão "número não existe". */
  priorNotExistSameNumber: boolean;
}): AutoPhoneFlag | null {
  if (input.hangupCause && BAD_NUMBER_HANGUP_CAUSES.has(input.hangupCause)) return { source: 'operator_hangup', status: 'invalid' };

  if (saysNumberNotExist(input.metadata) && input.priorNotExistSameNumber) return { source: 'amd_confirmed', status: 'invalid' };
  return null;
}
