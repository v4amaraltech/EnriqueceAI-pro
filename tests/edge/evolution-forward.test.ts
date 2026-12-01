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
  vi.useFakeTimers();
  fetchMock.mockReset().mockResolvedValue(new Response('{}'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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

  const logs = () => vi.mocked(console.warn).mock.calls.map(([line]) => String(line));
  /** Roda o repasse até o fim com o relógio falso (as esperas somam 4 s). */
  const finish = async () => {
    const done = run();
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(done).resolves.toBeUndefined();
  };
  const status = (code: number) => () => Promise.resolve(new Response('x', { status: code }));
  const timeout = () =>
    Promise.reject(Object.assign(new Error('demorou'), { name: 'TimeoutError' }));
  const network = () => Promise.reject(new TypeError('falha 5511900000000 texto privado'));

  it('espera 1 s e depois 3 s, com 10 s de limite em cada tentativa', async () => {
    const limit = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockImplementation(status(503));
    const done = run();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await done;
    expect(limit.mock.calls).toEqual([[10_000], [10_000], [10_000]]);
    const [first, , third] = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(third![1].body).toBe(first![1].body);
    expect(third![1].signal).not.toBe(first![1].signal);
  });

  it.each([
    ['sem resposta', timeout, 'TimeoutError'],
    ['erro de rede', network, 'TypeError'],
    ['HTTP 500', status(500), 'HTTP 500'],
  ])('%s: tenta 3 vezes, desiste sem rejeitar e sem conteúdo no log', async (_n, fail, why) => {
    fetchMock.mockImplementation(fail);
    await finish();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(logs().at(-1)).toBe(`[evolution-webhook] message forward gave up: ${why}, attempts=3`);
    expect(logs().join(' ')).not.toMatch(/texto privado|900000000|999998888|app\.example|s3/);
  });

  it.each([400, 401, 404, 429])('HTTP %i: não repete', async (code) => {
    fetchMock.mockImplementation(status(code));
    await finish();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logs().at(-1)).toContain(`gave up: HTTP ${code}, attempts=1`);
  });

  it('falha e depois passa: para ali, sem "gave up"', async () => {
    fetchMock.mockImplementationOnce(timeout);
    await finish();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(logs().join(' ')).not.toContain('gave up');
  });

  it('payload que não vira JSON: não rejeita nem chama o app', async () => {
    await expect(run({ ...payload, data: { id: 1n } as never })).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logs().at(-1)).toContain('gave up: TypeError, attempts=0');
  });
});
