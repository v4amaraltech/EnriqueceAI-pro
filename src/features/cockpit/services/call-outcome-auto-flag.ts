import type { FlagScope } from '@/features/contact-engine/services/flag-scope.service';
import { isScopedFlagEnabled } from '@/features/contact-engine/services/flag-scope.service';

import { isCockpitAutoDialEnabled } from './cockpit-auto-dial-flag';

/**
 * "IA registrou: <resultado> — Desfazer" no motor do Cockpit. Nasce DESLIGADA: linha ausente em `app_flags`, erro de
 * leitura ou org fora de `allow_org_ids` = desligada (falha fechada). Nunca liberar por `enabled = true` global.
 * Exige o motor do Cockpit ligado para o mesmo escopo.
 */
export const CALL_OUTCOME_AUTO_FLAG = 'call_outcome_auto_v1';

export async function isCallOutcomeAutoEnabled(scope?: FlagScope): Promise<boolean> {
  if (!(await isScopedFlagEnabled(CALL_OUTCOME_AUTO_FLAG, scope))) return false;
  return isCockpitAutoDialEnabled(scope);
}
