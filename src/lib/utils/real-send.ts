/**
 * Regra única de "envio de verdade".
 *
 * Eventos de sistema (lead inscrito, passo pulado, bloqueio do modo teste, CRM
 * sincronizado...) são gravados em `interactions` como `type='sent'` com
 * `channel='system'`. Servem à linha do tempo, mas nada foi enviado ao lead:
 * toda contagem de "Enviados", e as taxas calculadas sobre eles, os ignora.
 *
 * Nas consultas, filtrar no banco com `.neq('channel', SYSTEM_CHANNEL)` (a coluna
 * é NOT NULL, então o `neq` não perde linhas). Quando as mesmas linhas também
 * alimentam outra conta, filtrar em memória com `isRealSend`.
 */
export const SYSTEM_CHANNEL = 'system';

export function isRealSend(row: { type: string; channel: string }): boolean {
  return row.type === 'sent' && row.channel !== SYSTEM_CHANNEL;
}
