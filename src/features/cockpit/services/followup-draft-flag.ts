import type { FlagScope } from '@/features/contact-engine/services/flag-scope.service';

import { isPerUserFlagEnabled } from './per-user-flag';

export const FOLLOWUP_DRAFT_FLAG_KEY = 'followup_draft_v1';

/** Flag `followup_draft_v1`, sempre por usuário (ver `per-user-flag`). */
export const isFollowupDraftEnabled = (scope: FlagScope) => isPerUserFlagEnabled(FOLLOWUP_DRAFT_FLAG_KEY, scope);
