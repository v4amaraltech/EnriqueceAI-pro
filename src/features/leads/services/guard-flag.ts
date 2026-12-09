import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

/**
 * Uma trava de governança em `app_flags` está LIGADA? É a mesma chave que o trigger do banco lê: só
 * `enabled = false` desliga. Linha ausente = ligada, e falha de leitura também (fica travado). Por isso não
 * usa `isScopedFlagEnabled`, em que linha ausente = desligada.
 */
export async function isGuardFlagOn(key: string): Promise<boolean> {
  try {
    const { data, error } = (await from(createServiceRoleClient(), 'app_flags')
      .select('enabled')
      .eq('key', key)
      .limit(1)) as { data: Array<{ enabled: boolean }> | null; error?: { message: string } | null };
    if (error) return true;
    return data?.[0]?.enabled !== false;
  } catch {
    return true;
  }
}
