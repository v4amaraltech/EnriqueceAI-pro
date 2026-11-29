import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { forwardMessageUpsert } from '../../supabase/functions/_shared/evolution-forward';

const config = { url: 'https://app.example/api/webhooks/evolution/messages', secret: 's3' };
const payload = {
  event: 'messages.upsert',
  instance: 'ea_1',
  date_time: '2026-11-28T12:00:00Z',
  apikey: 'chave-da-instancia',
  data: {
    key: { id: 'M1', remoteJid: '5511999998888@s.whatsapp.net' },
    message: { base64: 'AAAA', imageMessage: { caption: 'texto privado', jpegThumbnail: 'BBBB' } },
  },
};
const fetchMock = vi.fn();
const run = (body = payload, cfg: { url?: string; secret?: string } = config) =>
  forwardMessageUpsert(body, cfg, fetchMock as unknown as typeof fetch);

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('{}'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('repasse de mensagens da Edge para o app', () => {
  it.each([{}, { url: config.url }, { secret: config.secret }])(
    'sem as duas variáveis não repassa: %o',
    (cfg) => {
      expect(run(payload, cfg)).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(['messages.update', 'connection.update', 'qrcode.updated'])('não repassa %s', (event) => {
    expect(run({ ...payload, event })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('manda o segredo, sem apikey e sem bytes de mídia, com timeout', async () => {
    await run({ ...payload, event: 'MESSAGES_UPSERT' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(config.url);
    expect(init.headers).toMatchObject({ 'x-evolution-secret': 's3' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init.body))).toEqual({
      event: 'MESSAGES_UPSERT',
      instance: 'ea_1',
      date_time: payload.date_time,
      data: { key: payload.data.key, message: { imageMessage: { caption: 'texto privado' } } },
    });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each([
    [
      'erro de rede',
      () => fetchMock.mockRejectedValue(new Error('falha 5511999998888 texto privado')),
    ],
    ['HTTP 500', () => fetchMock.mockResolvedValue(new Response('x', { status: 500 }))],
  ])('%s: não rejeita e o log não leva conteúdo', async (_name, arrange) => {
    arrange();
    await expect(run()).resolves.toBeUndefined();
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logged).toContain('forward failed');
    expect(logged).not.toMatch(/texto privado|999998888|app\.example|s3/);
  });
});
