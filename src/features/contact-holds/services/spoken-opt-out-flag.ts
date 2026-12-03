import { isScopedFlagEnabled } from '@/features/contact-engine/services/flag-scope.service';

/** Por organização. Linha ausente em `app_flags` = desligada. */
export const SPOKEN_OPT_OUT_FLAG = 'spoken_optout_hold_v1';

export function isSpokenOptOutHoldEnabled(orgId: string): Promise<boolean> {
  return isScopedFlagEnabled(SPOKEN_OPT_OUT_FLAG, { orgId });
}
