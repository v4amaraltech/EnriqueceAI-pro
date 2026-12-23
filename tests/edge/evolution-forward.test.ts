import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  forwardLabelEvent,
  forwardMessageUpsert,
  isLabelEvent,
} from '../../supabase/functions/_shared/evolution-forward';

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

describe('isLabelEvent', () => {
  it.each([
    'LABELS_ASSOCIATION',
    'labels.association',
    'labels_association',
    'Labels.Association',
    'LABELS_EDIT',
    'labels.edit',
    'labels-edit',
    ' labels edit ',
  ])('reconhece %s', (event) => {
    expect(isLabelEvent(event)).toBe(true);
  });

  it.each(['messages.upsert', 'MESSAGES_UPDATE', 'connection.update', 'qrcode.updated', ''])(
    'rejeita %s',
    (event) => {
      expect(isLabelEvent(event)).toBe(false);
    },
  );
});

describe('repasse de etiquetas da Edge para receptor externo', () => {
  const labelConfig = {
    url: 'https://hooks.example/labels',
    instances: 'inst_alpha, inst_target',
  };
  const labelPayload = {
    event: 'labels.association',
    instance: 'inst_target',
    date_time: '2026-12-23T14:00:00Z',
    apikey: 'chave-da-instancia',
    data: {
      chatId: '5511999998888@s.whatsapp.net',
      labelId: '8',
      type: 'add',
      api_key: 'nested-key',
      access_token: 'nested-token',
      secret: 'nested-secret',
      authorization: 'Bearer abc',
      password: 'pw',
      auth: 'x',
      jpegThumbnail: 'BBBB',
      base64: 'AAAA',
    },
  };
  const runLabel = (
    body = labelPayload,
    cfg: { url?: string; instances?: string; secret?: string } = labelConfig,
  ) => forwardLabelEvent(body, cfg, fetchMock as unknown as typeof fetch);

  it.each([
    {},
    { url: labelConfig.url },
    { url: labelConfig.url, instances: '' },
    { url: labelConfig.url, instances: ' , ' },
    { instances: labelConfig.instances },
  ])('sem URL ou sem instâncias permitidas não repassa: %o', (cfg) => {
    expect(runLabel(labelPayload, cfg)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignora instância fora da lista permitida', () => {
    expect(runLabel({ ...labelPayload, instance: 'inst_other' })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignora eventos que não são etiqueta', () => {
    expect(runLabel({ ...labelPayload, event: 'messages.upsert' })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('repassa sem exigir segredo, removendo apikey, segredos aninhados e mídia', async () => {
    await runLabel({ ...labelPayload, event: 'LABELS_ASSOCIATION' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(labelConfig.url);
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init.body))).toEqual({
      event: 'LABELS_ASSOCIATION',
      instance: 'inst_target',
      date_time: labelPayload.date_time,
      data: {
        chatId: '5511999998888@s.whatsapp.net',
        labelId: '8',
        type: 'add',
      },
    });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('inclui x-evolution-secret apenas quando configurado', async () => {
    await runLabel({ ...labelPayload, event: 'labels.edit' }, { ...labelConfig, secret: 'lbl-s' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({
      'content-type': 'application/json',
      'x-evolution-secret': 'lbl-s',
    });
  });

  it('tenta 3 vezes em 5xx, desiste sem rejeitar e sem vazar dados no log', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response('erro', { status: 502 })));
    const done = runLabel();
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(done).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const allLogs = vi
      .mocked(console.warn)
      .mock.calls.map(([line]) => String(line))
      .join(' ');
    expect(allLogs).toContain('[evolution-webhook] label forward gave up: HTTP 502, attempts=3');
    expect(allLogs).not.toMatch(/999998888|hooks\.example|chave-da-instancia|nested-token/);
  });

  it('não repete em HTTP 4xx', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response('bad', { status: 400 })));
    const done = runLabel();
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(done).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.mocked(console.warn).mock.calls.at(-1)?.[0]).toContain(
      '[evolution-webhook] label forward gave up: HTTP 400, attempts=1',
    );
  });
});
