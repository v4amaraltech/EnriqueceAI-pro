// Repasse de MESSAGES_UPSERT para o app — sem imports de Deno/remotos, para o Vitest
// (tests/edge/evolution-forward.test.ts).

const UPSERT_EVENTS = new Set(['messages.upsert', 'MESSAGES_UPSERT']);

/** Bytes de mídia: o app não usa. */
const DROPPED_KEYS = new Set(['base64', 'jpegThumbnail']);

const TIMEOUT_MS = 3000;

/**
 * Devolve null quando não há o que repassar (outro evento ou variável ausente). A promessa
 * devolvida nunca rejeita. Leva só event, instance, date_time e data (o payload da Evolution
 * traz também a apikey). O log não leva payload, telefone nem a URL.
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
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-evolution-secret': secret },
        body: JSON.stringify({ event, instance, date_time, data }, (key, value) =>
          DROPPED_KEYS.has(key) ? undefined : value,
        ),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) console.warn(`[evolution-webhook] message forward failed: HTTP ${response.status}`);
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown';
      console.warn(`[evolution-webhook] message forward failed: ${name}`);
    }
  })();
}
