/**
 * O que uma cadência envia sozinha, e os textos da confirmação.
 * Módulo puro: usado pelo servidor (trava) e pelas telas (2ª etapa).
 */

export interface CadenceAutoSend {
  email: boolean;
  whatsapp: boolean;
  /** Ordem do primeiro passo automático; null quando não há passo carregado. */
  firstStep: number | null;
  /** true = o primeiro passo automático é o 1 e não tem prazo. */
  immediate: boolean;
}

/** Teto de leads por operação em cadência com envio automático (vale para gestor também). */
export const MAX_AUTO_SEND_BATCH = 50;

export const AUTO_SEND_NOT_CONFIRMED =
  'Esta cadência envia sozinha. Confirme o envio antes de inscrever os leads.';

export function autoSendLimitMessage(count: number): string {
  return `Cadência com envio automático aceita no máximo ${MAX_AUTO_SEND_BATCH} leads por vez (você escolheu ${count}). Selecione menos leads.`;
}

export function autoSendChannels(info: CadenceAutoSend): string {
  if (info.email && info.whatsapp) return 'e-mail e WhatsApp';
  return info.email ? 'e-mail' : 'WhatsApp';
}

/** Sem horário prometido: o motor depende de dia útil, horário comercial, fila e teto diário. */
export function autoSendTiming(info: CadenceAutoSend): string {
  if (info.immediate) {
    return 'O primeiro envio pode sair em poucos minutos, em dia útil e horário comercial. Fora disso, fica para o próximo período útil.';
  }
  const step = info.firstStep ? ` na etapa ${info.firstStep}` : '';
  return `O primeiro envio automático é${step}: sai quando o lead chegar nela e vencer o prazo, em dia útil e horário comercial.`;
}
