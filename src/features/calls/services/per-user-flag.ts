import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { isScopedFlagEnabled, type FlagScope } from '@/features/contact-engine/services/flag-scope.service';

/** Usuários listados na linha da flag. Erro de leitura ou linha ausente = ninguém. */
async function readAllowedUsers(key: string): Promise<string[]> {
  try {
    const { data, error } = (await from(createServiceRoleClient(), 'app_flags')
      .select('allow_user_ids')
      .eq('key', key)
      .limit(1)) as { data: Array<{ allow_user_ids: unknown }> | null; error: unknown };
    const users = data?.[0]?.allow_user_ids;
    if (error || !Array.isArray(users)) return [];
    return users.filter((u): u is string => typeof u === 'string' && u.length > 0).map((u) => u.toLowerCase());
  } catch {
    return [];
  }
}

/**
 * Flag SEMPRE por usuário: além da regra comum (global ou organização liberada), o usuário tem de estar em
 * `allow_user_ids`. Lista vazia = desligada para todos (na regra comum ligaria a organização inteira).
 */
export async function isPerUserFlagEnabled(key: string, scope: FlagScope): Promise<boolean> {
  const userId = scope.userId?.toLowerCase();
  if (!userId || !(await readAllowedUsers(key)).includes(userId)) return false;
  return isScopedFlagEnabled(key, scope);
}
