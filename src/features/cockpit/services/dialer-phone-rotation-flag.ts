import type { FlagScope } from '@/features/contact-engine/services/flag-scope.service';
import { isScopedFlagEnabled } from '@/features/contact-engine/services/flag-scope.service';

import { isCockpitAutoDialEnabled } from './cockpit-auto-dial-flag';

/**
 * "Número errado" por número (Fase 5). Controla TUDO: marcar número, recusar número marcado e o botão do SDR.
 * Nasce DESLIGADA: linha ausente em `app_flags`, erro de leitura ou org fora de `allow_org_ids` = desligada (falha fechada
 * para a feature, ou seja, o motor segue exatamente como antes). Exige o motor do Cockpit ligado para o mesmo escopo.
 */
export const DIALER_PHONE_ROTATION_FLAG = 'dialer_phone_rotation_v1';

export async function isDialerPhoneRotationEnabled(scope?: FlagScope): Promise<boolean> {
  if (!(await isScopedFlagEnabled(DIALER_PHONE_ROTATION_FLAG, scope))) return false;
  return isCockpitAutoDialEnabled(scope);
}
