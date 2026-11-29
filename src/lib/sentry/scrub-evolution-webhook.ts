import type { Event } from '@sentry/nextjs';

const ROUTE = '/api/webhooks/evolution/messages';
const SECRET_HEADER = 'x-evolution-secret';

/**
 * Tira o segredo e o corpo (conversa e telefone) do webhook de mensagens da Evolution antes de o
 * evento sair para o Sentry. Vale para erro e transação: o SDK anexa headers e corpo aos dois.
 */
export function scrubEvolutionWebhook<T extends Event>(event: T): T {
  const request = event.request;
  if (!request) return event;
  const secretKeys = Object.keys(request.headers ?? {}).filter(
    (k) => k.toLowerCase() === SECRET_HEADER,
  );
  if (secretKeys.length === 0 && !request.url?.includes(ROUTE)) return event;
  for (const key of secretKeys) delete request.headers![key];
  delete request.data;
  return event;
}
