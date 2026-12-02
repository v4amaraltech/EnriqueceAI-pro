import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { isScopedFlagEnabled, type FlagScope } from '@/features/contact-engine/services/flag-scope.service';

export const FOLLOWUP_DRAFT_FLAG_KEY = 'followup_draft_v1';

/** Usuários listados na linha da flag. Erro de leitura ou linha ausente = ninguém. */
async function readAllowedUsers(): Promise<string[]> {
  try {
    const { data, error } = (await from(createServiceRoleClient(), 'app_flags')
      .select('allow_user_ids')
      .eq('key', FOLLOWUP_DRAFT_FLAG_KEY)
      .limit(1)) as { data: Array<{ allow_user_ids: unknown }> | null; error: unknown };
    const users = data?.[0]?.allow_user_ids;
    if (error || !Array.isArray(users)) return [];
    return users.filter((u): u is string => typeof u === 'string' && u.length > 0).map((u) => u.toLowerCase());
  } catch {
    return [];
  }
}

/**
 * Flag `followup_draft_v1`, SEMPRE por usuário: além da regra comum (global ou organização liberada), o usuário tem de
 * estar em `allow_user_ids`. Lista vazia = desligada para todos (na regra comum ligaria a organização inteira).
 */
export async function isFollowupDraftEnabled(scope: FlagScope): Promise<boolean> {
  const userId = scope.userId?.toLowerCase();
  if (!userId || !(await readAllowedUsers()).includes(userId)) return false;
  return isScopedFlagEnabled(FOLLOWUP_DRAFT_FLAG_KEY, scope);
}
