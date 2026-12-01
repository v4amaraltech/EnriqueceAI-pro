// Repasse de MESSAGES_UPSERT para o app — sem imports de Deno/remotos, para o Vitest
// (tests/edge/evolution-forward.test.ts).

const UPSERT_EVENTS = new Set(['messages.upsert', 'MESSAGES_UPSERT']);

/** Bytes de mídia: o app não usa. */
const DROPPED_KEYS = new Set(['base64', 'jpegThumbnail']);

const TIMEOUT_MS = 10_000;
/** Espera antes de cada nova tentativa. Pior caso: 3 × 10 s + 1 s + 3 s = 34 s. */
const RETRY_DELAYS_MS = [1_000, 3_000];

/**
 * Devolve null quando não há o que repassar (outro evento ou variável ausente). A promessa
 * devolvida nunca rejeita. Leva só event, instance, date_time e data (o payload da Evolution
 * traz também a apikey). O log não leva payload, telefone nem a URL.
 *
 * Tenta de novo só em falta de resposta, erro de rede ou 5xx. A repetição pode chegar com a
 * anterior ainda rodando no app, que precisa tratar a mesma mensagem sem duplicar.
 */
export function forwardMessageUpsert(
  payload: { event?: string; instance?: string; date_time?: string; data?: unknown },
  config: { url?: string; secret?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<void> | null {
  const { url, secret } = config;
  if (!url || !secret || !UPSERT_EVENTS.has(payload.event ?? '')) return null;
  const { event, instance, date_time, data } = payload;
  return (async () => {
    let failure = 'unknown';
    let attempts = 0;
    try {
      const body = JSON.stringify({ event, instance, date_time, data }, (key, value) =>
        DROPPED_KEYS.has(key) ? undefined : value,
      );
      for (const delay of [0, ...RETRY_DELAYS_MS]) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        attempts += 1;
        try {
          const response = await fetchImpl(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-evolution-secret': secret },
            body,
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          if (response.ok) return;
          failure = `HTTP ${response.status}`;
          console.warn(`[evolution-webhook] message forward failed: ${failure}`);
          if (response.status < 500) break;
        } catch (error) {
          failure = error instanceof Error ? error.name : 'unknown';
          console.warn(`[evolution-webhook] message forward failed: ${failure}`);
        }
      }
    } catch (error) {
      failure = error instanceof Error ? error.name : 'unknown';
    }
    console.warn(`[evolution-webhook] message forward gave up: ${failure}, attempts=${attempts}`);
  })();
}
