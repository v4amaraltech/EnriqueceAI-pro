import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import type { ParsedRow } from '../utils/csv-parser';
import { LIST_FIELDS, type ListFieldKey, normalizeFieldName } from '../utils/list-fields';

const TEXT_TYPES = new Set(['text', 'textarea', 'url']);

interface FieldRow {
  id: string;
  field_name: string;
  field_type: string;
  options: string[] | null;
}

export interface ListFieldMapping {
  /** Valores de `custom_field_values` da linha. `null` = nenhum campo utilizável: o lead entra como sempre. */
  valuesFor: ((row: ParsedRow) => Record<string, string>) | null;
  /** A "Fonte da lista" desta linha vai para o campo personalizado? Se não, a coluna segue como sempre. */
  storesSource: (row: ParsedRow) => boolean;
  /** Avisos para o resumo da importação. */
  notices: string[];
}

export async function loadListFieldMapping(db: SupabaseClient, orgId: string, columns: readonly ListFieldKey[], rows: readonly ParsedRow[]): Promise<ListFieldMapping> {
  const nowhere = () => false;
  if (columns.length === 0) return { valuesFor: null, storesSource: nowhere, notices: [] };
  const asOrigin = rows.some((r) => r.source_from_list) ? ' A "Fonte da lista" segue valendo como origem do lead.' : '';
  const { data, error } = (await from(db, 'custom_fields')
    .select('id, field_name, field_type, options')
    .eq('org_id', orgId)) as { data: FieldRow[] | null; error: { message: string } | null };
  if (error || !data) {
    console.error('[importLeads] campos personalizados:', error?.message ?? 'sem dados');
    return { valuesFor: null, storesSource: nowhere, notices: [`Não foi possível ler os campos personalizados: "motivo da escolha" e "fonte da lista" não foram gravados.${asOrigin}`] };
  }

  const notices: string[] = [];
  const kept = (key: ListFieldKey) => (key === 'list_source' ? asOrigin : '');
  const usable: Array<{ key: ListFieldKey; id: string; convert: (value: string) => string | null }> = [];
  for (const { key, name } of LIST_FIELDS) {
    if (!columns.includes(key)) continue;
    const field = data.find((f) => normalizeFieldName(f.field_name) === normalizeFieldName(name));
    if (!field) {
      notices.push(`A coluna "${name}" não foi gravada: a organização não tem um campo personalizado com esse nome. Crie o campo antes da próxima importação.${kept(key)}`);
      continue;
    }
    if (field.field_type === 'select') {
      const options = new Map((field.options ?? []).map((o) => [normalizeFieldName(o), o]));
      const convert = (value: string) => options.get(normalizeFieldName(value)) ?? null;
      const outside = rows.filter((r) => r[key] && convert(r[key]) === null).length;
      if (outside > 0) notices.push(`"${field.field_name}": ${outside} linha(s) com valor fora das opções do campo ficaram sem esse dado.${kept(key)}`);
      usable.push({ key, id: field.id, convert });
    } else if (TEXT_TYPES.has(field.field_type)) {
      usable.push({ key, id: field.id, convert: (value) => value });
    } else {
      notices.push(`A coluna "${name}" não foi gravada: o campo personalizado "${field.field_name}" não é de texto nem de lista.${kept(key)}`);
    }
  }

  if (usable.length === 0) return { valuesFor: null, storesSource: nowhere, notices };
  const source = usable.find((u) => u.key === 'list_source');
  return {
    notices,
    storesSource: (row) => Boolean(source && row.list_source && source.convert(row.list_source)),
    valuesFor: (row) => {
      const values: Record<string, string> = {};
      for (const { key, id, convert } of usable) {
        const value = row[key] ? convert(row[key]) : null;
        if (value) values[id] = value;
      }
      return values;
    },
  };
}
