import { isGuardFlagOn } from './guard-flag';

export const LEAD_ORIGIN_GUARD_FLAG = 'lead_origin_guard';

/** A trava de Origem/Sub-origem está LIGADA? (ausente ou erro de leitura = ligada). */
export const isLeadOriginGuardOn = () => isGuardFlagOn(LEAD_ORIGIN_GUARD_FLAG);
