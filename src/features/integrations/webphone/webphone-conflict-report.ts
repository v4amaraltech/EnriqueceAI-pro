// Registro, no servidor, dos conflitos de ramal que o webphone detecta. Só OBSERVA o estado: não mexe em
// registro SIP, atendimento ou discagem. Tudo é "dispara e esquece": falha aqui nunca afeta a ligação.

import { contextMatchesCall, getWebphoneCallContextState } from './webphone-call-context';
import { getWebphoneState, subscribeWebphone } from './webphone-client';

const ENDPOINT = '/api/webphone/session-conflict';

let lastCallId: string | undefined;

function send(body: Record<string, unknown>): void {
  try {
    void fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

/** `calls.id` da ligação que está no webphone, quando o contexto publicado é mesmo dela. */
function currentCallId(): string | undefined {
  const { call } = getWebphoneState();
  const { context } = getWebphoneCallContextState();
  return contextMatchesCall(context, call) ? context.callId : undefined;
}

/**
 * Envia 1 registro cada vez que o conflito APARECE (enquanto ele continuar marcado, não repete).
 * `other_tab` (duas abas do mesmo navegador) não é registrado. Devolve a função que para de observar.
 */
export function startWebphoneConflictReporting(): () => void {
  let previous = getWebphoneState().sessionConflict;
  return subscribeWebphone(() => {
    try {
      const conflict = getWebphoneState().sessionConflict;
      if (conflict === previous) return;
      previous = conflict;
      if (conflict !== 'extension_answered' && conflict !== 'lost_to_other') return;
      lastCallId = currentCallId();
      send({ event: 'conflict', kind: conflict, callId: lastCallId });
    } catch {
      /* ignore */
    }
  });
}

/** Clique em "Já desativei" (leva o id da ligação do último conflito, se havia). */
export function reportWebphoneConflictAck(): void {
  send({ event: 'ack', callId: lastCallId });
}
