export const RAMPA_SEMANAL = [10, 40, 80]; // semana 1, 2, 3+ desde a conexão da caixa

/** Teto efetivo da caixa: explícito (`daily_cap`) ou rampa pela idade da conexão. Pausada = 0. */
export function effectiveDailyCap({ dailyCap, connectedAt, pausedReason, now }: {
  dailyCap: number | null; connectedAt: string | Date | null; pausedReason: string | null; now: Date;
}): number {
  if (pausedReason) return 0;
  if (dailyCap != null && dailyCap >= 0) return dailyCap;
  if (!connectedAt) return RAMPA_SEMANAL[0]!;
  const semanas = Math.floor((now.getTime() - new Date(connectedAt).getTime()) / (7 * 86400000));
  return RAMPA_SEMANAL[Math.min(semanas, RAMPA_SEMANAL.length - 1)]!;
}
