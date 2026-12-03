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
  /** Só em campo do tipo moeda: o valor como veio (número = reais; texto sem ponto = centavos). */
  amount?: number | string;
}

export interface CustomFieldName {
  id: string;
  field_name: string;
  field_type?: string | null;
}

/** Sem acento, caixa, espaço sobrando nem ":" no fim. */
function normalize(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[:?]+\s*$/, '').replace(/\s+/g, ' ').trim();
}

const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

/** Texto livre ("150.000,00", "uns 50 mil") fica como está: formatar mudaria o valor. */
function amountOf(field: CustomFieldName, value: unknown): number | string | undefined {
  if (field.field_type !== 'currency') return undefined;
  if (typeof value === 'number') return value;
  return /^\d+(\.\d+)?$/.test(text(value)) ? text(value) : undefined;
}

/** Só o que existe: campo que a organização não tem, ou vazio no lead, não entra. */
export function pickLeadInsights(fields: readonly CustomFieldName[], values: Record<string, unknown> | null): LeadInsight[] {
  if (!values) return [];
  return LEAD_INSIGHT_FIELDS.flatMap(({ id, label, names }) => {
    const wanted = new Set<string>(names.map(normalize));
    const field = fields.find((f) => wanted.has(normalize(f.field_name)) && text(values[f.id]));
    if (!field) return [];
    const amount = amountOf(field, values[field.id]);
    return [{ id, label, value: text(values[field.id]), ...(amount === undefined ? {} : { amount }) }];
  });
}
