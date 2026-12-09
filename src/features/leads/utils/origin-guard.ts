/**
 * Regra de Origem/Sub-origem para quem não é gestor (espelha o trigger `zz_guard_lead_origin`):
 * preencher um campo vazio é livre; mudar um valor já preenchido, não.
 */

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Sem acento, caixa nem espaço sobrando: "apollo" e "Apollo " são o mesmo valor. */
const same = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');

/** `current` já preenchido e `next` diferente dele (inclusive vazio: apagar também é mudar). */
export function isOriginValueChange(current: unknown, next: unknown): boolean {
  const before = clean(current);
  if (!before) return false;
  return same(before) !== same(clean(next));
}
