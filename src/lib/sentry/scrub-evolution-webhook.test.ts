import type { Event } from '@sentry/nextjs';
import { describe, expect, it } from 'vitest';

import { scrubEvolutionWebhook } from './scrub-evolution-webhook';

const request = (url: string, headers: Record<string, string>): Event => ({
  request: { url, headers, data: '{"conversa":"privada"}' },
});

describe('Sentry: webhook de mensagens da Evolution', () => {
  it.each<[string, Event]>([
    [
      'pela rota',
      request('https://app.example/api/webhooks/evolution/messages', {
        'x-evolution-secret': 's3',
        host: 'h',
      }),
    ],
    [
      'só pelo header, em qualquer caixa',
      request('/outra', { 'X-Evolution-Secret': 's3', host: 'h' }),
    ],
  ])('%s: sai sem segredo e sem corpo', (_name, event) => {
    expect(scrubEvolutionWebhook(event).request).toEqual({
      url: event.request!.url,
      headers: { host: 'h' },
    });
  });

  it('outras requisições ficam como estão', () => {
    const event = request('https://app.example/api/webhooks/stripe', { host: 'h' });
    expect(scrubEvolutionWebhook(event).request).toEqual({
      url: 'https://app.example/api/webhooks/stripe',
      headers: { host: 'h' },
      data: '{"conversa":"privada"}',
    });
    expect(scrubEvolutionWebhook({})).toEqual({});
  });
});
