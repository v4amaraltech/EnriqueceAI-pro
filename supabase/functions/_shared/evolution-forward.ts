// Repasse de eventos da Evolution para o app e receptores externos — sem imports de
// Deno/remotos, para o Vitest (tests/edge/evolution-forward.test.ts).

const UPSERT_EVENTS = new Set(['messages.upsert', 'MESSAGES_UPSERT']);
const LABEL_EVENTS = new Set(['LABELS_ASSOCIATION', 'LABELS_EDIT']);

/** Bytes de mídia: não usados no repasse. */
const DROPPED_KEYS = new Set(['base64', 'jpegThumbnail']);
/** Chaves sensíveis removidas antes de encaminhar eventos de etiqueta. */
const SECRET_KEY_RE = /api.?key|token|secret|authorization|password|^auth$/i;

const TIMEOUT_MS = 10_000;
/** Espera antes de cada nova tentativa. Pior caso: 3 × 10 s + 1 s + 3 s = 34 s. */
const RETRY_DELAYS_MS = [1_000, 3_000];

/**
 * Normaliza o nome do evento (case-insensitive, ponto/hífen/espaço -> underscore)
 * e verifica se é evento de etiqueta suportado (LABELS_ASSOCIATION / LABELS_EDIT).
 */
export function isLabelEvent(event?: string): boolean {
  const normalized = (event ?? '').trim().toUpperCase().replace(/[.\-\s]+/g, '_');
  return LABEL_EVENTS.has(normalized);
}

function parseAllowedInstances(raw?: string): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

function postWithRetry(
  label: string,
  url: string,
  headers: Record<string, string>,
  serializeBody: () => string,
  fetchImpl: typeof fetch,
): Promise<void> {
  return (async () => {
    let failure = 'unknown';
    let attempts = 0;
    try {
      const body = serializeBody();
      for (const delay of [0, ...RETRY_DELAYS_MS]) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        attempts += 1;
        try {
          const response = await fetchImpl(url, {
            method: 'POST',
            headers,
            body,
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          if (response.ok) return;
          failure = `HTTP ${response.status}`;
          console.warn(`[evolution-webhook] ${label} failed: ${failure}`);
          if (response.status < 500) break;
        } catch (error) {
          failure = error instanceof Error ? error.name : 'unknown';
          console.warn(`[evolution-webhook] ${label} failed: ${failure}`);
        }
      }
    } catch (error) {
      failure = error instanceof Error ? error.name : 'unknown';
    }
    console.warn(`[evolution-webhook] ${label} gave up: ${failure}, attempts=${attempts}`);
  })();
}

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
  return postWithRetry(
    'message forward',
    url,
    { 'content-type': 'application/json', 'x-evolution-secret': secret },
    () =>
      JSON.stringify({ event, instance, date_time, data }, (key, value) =>
        DROPPED_KEYS.has(key) ? undefined : value,
      ),
    fetchImpl,
  );
}

/**
 * Repasse de LABELS_ASSOCIATION e LABELS_EDIT para receptor externo (ex.: n8n).
 * Devolve null quando não é evento de etiqueta, quando falta URL/lista de instâncias
 * permitidas ou quando a instância não está na lista. A promessa nunca rejeita.
 * Leva só event, instance, date_time e data, removendo chaves de mídia e segredos.
 * O segredo de saída (x-evolution-secret) é opcional.
 */
export function forwardLabelEvent(
  payload: { event?: string; instance?: string; date_time?: string; data?: unknown },
  config: { url?: string; instances?: string; secret?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<void> | null {
  const { url, instances, secret } = config;
  if (!url || !isLabelEvent(payload.event)) return null;
  const allowed = parseAllowedInstances(instances);
  if (allowed.size === 0 || !payload.instance || !allowed.has(payload.instance)) return null;
  const { event, instance, date_time, data } = payload;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret) headers['x-evolution-secret'] = secret;
  return postWithRetry(
    'label forward',
    url,
    headers,
    () =>
      JSON.stringify({ event, instance, date_time, data }, (key, value) =>
        DROPPED_KEYS.has(key) || (key && SECRET_KEY_RE.test(key)) ? undefined : value,
      ),
    fetchImpl,
  );
}
