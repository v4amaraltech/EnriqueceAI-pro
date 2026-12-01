import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.fn();
const quarantine = vi.fn();
const reply = vi.fn();

vi.mock('@/features/lead-messages/reply-handler', () => ({
  handleInboundReply: (input: unknown) => reply(input),
}));

vi.mock('@/features/lead-messages/inbound', () => ({
  storeOrQuarantine: (...args: unknown[]) => store(...args),
  quarantineLeadMessage: (...args: unknown[]) => quarantine(...args),
}));

vi.mock('@/lib/supabase/service', () => ({
  createServiceRoleClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({
            data: { id: 'inst-1', org_id: 'org-1', phone: '5511888887777' },
          }),
        }),
      }),
    }),
  }),
}));

import { POST } from './route';

const SECRET = 'segredo-de-teste';

function request(body: unknown, secret: string | null = SECRET) {
  return new Request('http://localhost/api/webhooks/evolution/messages', {
    method: 'POST',
    headers: secret ? { 'x-evolution-secret': secret, 'content-type': 'application/json' } : { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const upsert = {
  event: 'messages.upsert',
  instance: 'ea_org_1',
  data: {
    key: { id: 'MSG-A', remoteJid: '5511999998888@s.whatsapp.net', fromMe: false },
    message: { conversation: 'oi' },
  },
};

beforeEach(() => {
  store.mockReset();
  quarantine.mockReset();
  reply.mockReset();
  process.env.EVOLUTION_MESSAGES_WEBHOOK_SECRET = SECRET;
});

describe('webhook de mensagens da Evolution', () => {
  it('recusa sem segredo e ignora grupo', async () => {
    delete process.env.EVOLUTION_MESSAGES_WEBHOOK_SECRET;
    expect((await POST(request(upsert))).status).toBe(503);
    process.env.EVOLUTION_MESSAGES_WEBHOOK_SECRET = SECRET;
    expect((await POST(request(upsert, 'errado'))).status).toBe(401);
    const group = await POST(request({
      ...upsert,
      data: { key: { id: 'G1', remoteJid: '123@g.us', fromMe: false }, message: { conversation: 'grupo' } },
    }));
    expect(group.status).toBe(200);
    expect(store).not.toHaveBeenCalled();
  });

  it('@lid sem número: registra sem número, texto nem mídia', async () => {
    const response = await POST(request({
      ...upsert,
      data: { key: { id: 'L1', remoteJid: '123456789012345@lid', fromMe: false }, message: { conversation: 'privado' } },
    }));
    expect(response.status).toBe(200);
    expect(store).not.toHaveBeenCalled();
    expect(quarantine).toHaveBeenCalledWith({
      orgId: 'org-1',
      channel: 'whatsapp',
      provider: 'evolution',
      connectionId: 'inst-1',
      ourAddress: '5511888887777',
      providerMessageId: 'L1',
      occurredAt: null,
      reason: 'lid_no_number',
    });
  });

  it('falha na captura: responde 500 sem lançar e loga sem segredo nem conteúdo', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    store.mockRejectedValueOnce(new Error('falha com 5511999998888 oi'));
    const response = await POST(request(upsert));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Falha ao processar' });
    expect(log.mock.calls).toEqual([['[evolution-messages] captura falhou:', 'Error']]);
    log.mockRestore();
  });

  it('aceita o reenvio da mesma mensagem sem mudar o id gravado', async () => {
    const first = await POST(request(upsert));
    const second = await POST(request(upsert));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(store).toHaveBeenCalledTimes(2);
    expect(store.mock.calls[0]?.[0]).toMatchObject({
      orgId: 'org-1',
      provider: 'evolution',
      providerMessageId: 'MSG-A',
      direction: 'inbound',
      bodyText: 'oi',
    });
    expect(store.mock.calls[1]?.[0]).toMatchObject({ providerMessageId: 'MSG-A' });
  });

  it('só mensagem recebida vai para o tratamento de resposta, com o resultado da gravação', async () => {
    store.mockResolvedValue({ kind: 'matched', leadId: 'lead-1', record: 'inserted' });
    await POST(request({ ...upsert, data: { ...upsert.data, key: { ...upsert.data.key, fromMe: true } } }));
    expect(reply).not.toHaveBeenCalled();
    expect((await POST(request(upsert))).status).toBe(200);
    expect(reply).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: 'org-1', messageId: 'MSG-A', stored: { kind: 'matched', leadId: 'lead-1', record: 'inserted' } }),
    );
  });

  it.each(['reactionMessage', 'protocolMessage', 'editedMessage', 'pollUpdateMessage'])('%s não conta como resposta', async (key) => {
    await POST(request({ ...upsert, data: { ...upsert.data, message: { [key]: {} } } }));
    expect(reply).not.toHaveBeenCalled();
  });

  it('falha no tratamento da resposta: 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    reply.mockRejectedValueOnce(new Error('falha'));
    expect((await POST(request(upsert))).status).toBe(500);
  });
});
