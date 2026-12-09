import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

export const LEAD_ORIGIN_GUARD_FLAG = 'lead_origin_guard';

/**
 * A trava de Origem/Sub-origem está LIGADA? É a mesma chave que o trigger do banco lê
 * (`app_flags.lead_origin_guard`): só `enabled = false` desliga. Linha ausente = ligada, e falha de
 * leitura também (fica travado). Por isso não usa `isScopedFlagEnabled`, em que linha ausente = desligada.
 */
export async function isLeadOriginGuardOn(): Promise<boolean> {
  try {
    const { data, error } = (await from(createServiceRoleClient(), 'app_flags')
      .select('enabled')
      .eq('key', LEAD_ORIGIN_GUARD_FLAG)
      .limit(1)) as { data: Array<{ enabled: boolean }> | null; error?: { message: string } | null };
    if (error) return true;
    return data?.[0]?.enabled !== false;
  } catch {
    return true;
  }
}
