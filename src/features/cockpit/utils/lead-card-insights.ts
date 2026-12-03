/**
 * Campos do lead mostrados no cartão do Cockpit. São campos personalizados da organização, achados PELO NOME
 * (nunca por id). Para mudar o que aparece ou aceitar outro nome, mexa só nesta lista.
 */
export const LEAD_INSIGHT_FIELDS = [
  { id: 'tier', label: 'Tier', names: ['Tier'] },
  { id: 'faturamento', label: 'Faturamento (último mês)', names: ['Faturamento do último mês'] },
  { id: 'gaps', label: 'Gaps da ligação', names: ['Gaps da ligação'] },
  { id: 'oportunidades', label: 'Oportunidades', names: ['Oportunidades'] },
] as const;

export type LeadInsightId = (typeof LEAD_INSIGHT_FIELDS)[number]['id'];

export interface LeadInsight {
  id: LeadInsightId;
  label: string;
  value: string;
}

export interface CustomFieldName {
  id: string;
  field_name: string;
}

/** Sem acento, caixa, espaço sobrando nem ":" no fim. */
function normalize(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[:?]+\s*$/, '').replace(/\s+/g, ' ').trim();
}

const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

/** Só o que existe: campo que a organização não tem, ou vazio no lead, não entra. */
export function pickLeadInsights(fields: readonly CustomFieldName[], values: Record<string, unknown> | null): LeadInsight[] {
  if (!values) return [];
  return LEAD_INSIGHT_FIELDS.flatMap(({ id, label, names }) => {
    const wanted = new Set<string>(names.map(normalize));
    const value = fields.filter((f) => wanted.has(normalize(f.field_name))).map((f) => text(values[f.id])).find(Boolean);
    return value ? [{ id, label, value }] : [];
  });
}
