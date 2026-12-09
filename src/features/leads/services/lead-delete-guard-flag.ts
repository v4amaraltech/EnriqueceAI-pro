import { isGuardFlagOn } from './guard-flag';

export const LEAD_DELETE_GUARD_FLAG = 'lead_delete_guard';

/** A trava de exclusão de lead está LIGADA? (ausente ou erro de leitura = ligada). */
export const isLeadDeleteGuardOn = () => isGuardFlagOn(LEAD_DELETE_GUARD_FLAG);
