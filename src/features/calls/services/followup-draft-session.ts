import type { ActionResult } from '@/lib/actions/action-result';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { isFollowupDraftEnabled } from './followup-draft-flag';
import type { FollowupDeps } from './followup-draft.service';

/**
 * Sessão (`requireAuth`; sem usuário redireciona) + flag. Organização e usuário saem SEMPRE da sessão.
 * `data: null` = desligada para este usuário: nada de ligação é lido.
 */
export async function openFollowupSession(): Promise<ActionResult<FollowupDeps | null>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, role, supabase } = auth.data;
  if (!(await isFollowupDraftEnabled({ orgId, userId }))) return { success: true, data: null };

  const { data } = await supabase.auth.getUser();
  const fullName = data.user?.user_metadata?.full_name;
  const sdrFirstName = typeof fullName === 'string' ? (fullName.trim().split(/\s+/)[0] ?? '') || null : null;
  return { success: true, data: { supabase, db: createServiceRoleClient(), actor: { orgId, userId, isManager: role === 'manager' }, sdrFirstName } };
}
