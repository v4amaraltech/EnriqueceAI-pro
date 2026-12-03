/**
 * Colunas "motivo da escolha" e "fonte da lista" do CSV. Vão para os campos personalizados que a organização JÁ tem
 * com esses nomes; nada é criado. Módulo puro.
 */

export const LIST_FIELDS = [
  { key: 'list_reason', name: 'Motivo da escolha' },
  { key: 'list_source', name: 'Fonte da lista' },
] as const;

export type ListFieldKey = (typeof LIST_FIELDS)[number]['key'];

export const LIST_VALUE_MAX_CHARS = 500;

/** Compara nomes sem ligar para acento, caixa ou "_". */
export function normalizeFieldName(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[_\s]+/g, ' ').trim();
}
