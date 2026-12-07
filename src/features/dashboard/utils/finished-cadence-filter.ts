/**
 * Cadências que NÃO entram no card "Leads Finalizados".
 *
 * - E-mail automático (`type = 'auto_email'`): roda em paralelo à cadência do SDR
 *   (ex.: "Inbound — E-mail (auto)" junto do "Inbound 2.0"), então o mesmo lead
 *   contava duas vezes e o número não era trabalho do SDR.
 * - Recovery / Recuperação: lead perdido que volta para uma nova tentativa — não é
 *   lead novo e inflava o card (≈1.200 inscrições só em set/2026).
 *
 * Não existe coluna que marque "Recovery", por isso a regra usa o nome.
 */
const RECOVERY_NAME = /^(recovery|recupera)/i;

export function isExcludedFromFinished(cadence: { name: string | null; type: string | null }): boolean {
  if (cadence.type === 'auto_email') return true;
  return RECOVERY_NAME.test((cadence.name ?? '').trim());
}
