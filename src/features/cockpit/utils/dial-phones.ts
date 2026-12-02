import { brPhoneVariants } from '@/features/lead-messages/phone-match';

/**
 * Telefones do motor (puro). `phone_digits` das marcas = número NACIONAL só com dígitos (DDD + número, 10 ou 11 dígitos,
 * sem 55). O casamento usa as variantes com/sem o nono dígito e com/sem 55 (`brPhoneVariants`).
 */

/** Número nacional (10 ou 11 dígitos, sem 55). Aceita texto solto ou `{ numero }`. `null` se não der um número discável. */
export function toDialDigits(raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw : typeof raw === 'object' && raw !== null ? (raw as { numero?: unknown }).numero : null;
  if (typeof text !== 'string') return null;
  const digits = text.replace(/\D/g, '');
  const national = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  return national.length === 10 || national.length === 11 ? national : null;
}

/** Este telefone é algum dos números marcados? (mesma linha com ou sem nono dígito, com ou sem +55 conta como o mesmo). */
export function isPhoneFlagged(phone: string | null | undefined, flaggedDigits: readonly string[]): boolean {
  if (!phone || flaggedDigits.length === 0) return false;
  const mine = new Set(brPhoneVariants(phone));
  if (mine.size === 0) return false;
  return flaggedDigits.some((d) => brPhoneVariants(d).some((v) => mine.has(v)));
}
