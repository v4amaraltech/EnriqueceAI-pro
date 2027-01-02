import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';
import { BR_NATIONAL_HOLIDAYS } from '@/lib/utils/br-holidays';

/**
 * Feriados para cálculo de dia útil: a lista nacional fixa do app UNIDA à tabela `business_holidays` (a mesma da régua
 * de atraso). A união é a mais restritiva. A tabela é global (não tem `org_id`). Erro de leitura = só a lista fixa, que
 * continua bloqueando os feriados nacionais (falha fechada para eles).
 */
export async function loadMotorHolidays(client: SupabaseClient): Promise<Set<string>> {
  const out = new Set<string>(Object.keys(BR_NATIONAL_HOLIDAYS));
  try {
    const { data, error } = (await from(client, 'business_holidays').select('holiday_date')) as {
      data: { holiday_date: string }[] | null;
      error: { message: string } | null;
    };
    if (error || !data) {
      console.error('[holidays] business_holidays:', error?.message ?? 'sem dados');
      return out;
    }
    for (const r of data) if (typeof r.holiday_date === 'string') out.add(r.holiday_date.slice(0, 10));
  } catch (err) {
    console.error('[holidays] business_holidays:', err instanceof Error ? err.message : 'erro');
  }
  return out;
}
