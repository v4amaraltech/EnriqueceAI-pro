import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// evolution.ts lê Deno.env ao ser importado.
let createInstance: typeof import('../../supabase/functions/_shared/evolution').createInstance;
const fetchMock = vi.fn();

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: { get: (key: string) => (key === 'EVOLUTION_API_URL' ? 'https://evo.test' : 'k') },
  });
  vi.stubGlobal('fetch', fetchMock);
  ({ createInstance } = await import('../../supabase/functions/_shared/evolution'));
});
afterAll(() => vi.unstubAllGlobals());

describe('configuração do webhook ao criar a instância na Evolution', () => {
  it('não embute mídia nos eventos (base64: false) e mantém o QR code', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ instance: {}, qrcode: { base64: 'qr' } })),
    );

    const result = await createInstance('ea_1', 'https://edge.test/evolution-webhook', 's3');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://evo.test/instance/create');
    const body = JSON.parse(String(init.body));
    expect(body.webhook).toEqual({
      url: 'https://edge.test/evolution-webhook',
      headers: { 'X-EVOLUTION-SECRET': 's3' },
      byEvents: false,
      base64: false,
      events: ['CONNECTION_UPDATE', 'QRCODE_UPDATED', 'MESSAGES_UPSERT', 'MESSAGES_UPDATE'],
    });
    expect(body.qrcode).toBe(true);
    expect(result).toMatchObject({ ok: true, data: { qrcode: { base64: 'qr' } } });
  });
});
