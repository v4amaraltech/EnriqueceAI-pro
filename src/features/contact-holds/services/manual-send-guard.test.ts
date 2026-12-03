import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase, type RecordedQuery } from '@/features/whatsapp-auto-send/services/test-helpers';

const testMode = vi.hoisted(() => ({ checkTestSend: vi.fn() }));
vi.mock('@/features/cadences/services/test-mode', () => testMode);
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));

import { checkManualSend, manualSendMessages, type ManualSendInput } from './manual-send-guard';

interface Db {
  holds?: Array<{ lead_id: string; tipo: string }>;
  byPhone?: Record<string, string[]>;
  leads?: Array<{ id: string; email: string | null; emails: unknown }>;
  suppressed?: string[];
  fail?: string;
}

function db(data: Db = {}) {
  const fake = createFakeSupabase((q: RecordedQuery) => {
    if (data.fail === q.table) return { error: { message: 'timeout' } };
    if (q.table === 'contact_holds') {
      const [start, end] = q.filters.find((f) => f[0] === 'range')!.slice(1) as [number, number];
      return { data: (data.holds ?? []).slice(start, end + 1) };
    }
    if (q.table === 'email_suppressions') return { data: (data.suppressed ?? []).map((email) => ({ email })) };
    const ids = (q.filters.find((f) => f[0] === 'in')?.[2] ?? []) as string[];
    if (q.table === 'leads') return { data: (data.leads ?? []).filter((l) => ids.includes(l.id)) };
    return { data: [] };
  });
  fake.rpc.mockImplementation(((fn: string, args: { p_phone_digits?: string }) => {
    if (data.fail === fn) return Promise.resolve({ data: null, error: { message: 'permission denied' } });
    if (fn === 'find_lead_ids_by_phone') return Promise.resolve({ data: data.byPhone?.[args.p_phone_digits!] ?? [], error: null });
    return Promise.resolve({ data: [], error: null });
  }) as never);
  return fake;
}

const wa: ManualSendInput = { orgId: 'org-1', leadId: 'lead-1', channel: 'whatsapp', destination: '(11) 99999-8888', purpose: 'cadence' };
const mail: ManualSendInput = { orgId: 'org-1', leadId: 'lead-1', channel: 'email', destination: 'Contato@Exemplo.com', purpose: 'cadence' };
const hold = (lead_id: string, tipo = 'total') => ({ holds: [{ lead_id, tipo }] });

beforeEach(() => {
  testMode.checkTestSend.mockReset();
  testMode.checkTestSend.mockResolvedValue({ status: 'allow' });
});

describe('checkManualSend — bloqueio de contato', () => {
  it('sem bloqueio: libera (envio normal continua)', async () => {
    expect(await checkManualSend(wa, db().client)).toEqual({ status: 'allow' });
    expect(await checkManualSend(mail, db().client)).toEqual({ status: 'allow' });
  });

  it('total no próprio lead barra WhatsApp e e-mail, com o texto exato', async () => {
    for (const input of [wa, mail]) {
      expect(await checkManualSend(input, db(hold('lead-1')).client)).toEqual({
        status: 'blocked', reason: 'contact_hold', code: 'CONTACT_BLOCKED',
        message: 'Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi enviado.',
        ownLead: true,
      });
    }
  });

  it('total em OUTRO lead com o mesmo telefone barra o WhatsApp', async () => {
    const r = await checkManualSend(wa, db({ ...hold('outro'), byPhone: { '1199998888': ['outro'] } }).client);
    expect(r).toMatchObject({ status: 'blocked', reason: 'contact_hold', ownLead: false });
  });

  it('total em OUTRO lead com o mesmo e-mail (caixa diferente) barra o e-mail', async () => {
    const r = await checkManualSend(mail, db({ ...hold('outro'), leads: [{ id: 'outro', email: 'contato@exemplo.COM', emails: null }] }).client);
    expect(r).toMatchObject({ status: 'blocked', reason: 'contact_hold', ownLead: false });
  });

  it('[M1] ownLead: true só quando o bloqueio é do PRÓPRIO lead; prospeccao de outro lead no mesmo destino => false', async () => {
    expect(await checkManualSend(wa, db(hold('lead-1', 'prospeccao')).client)).toMatchObject({ reason: 'prospecting_hold', ownLead: true });
    expect(await checkManualSend(wa, db({ ...hold('outro', 'prospeccao'), byPhone: { '1199998888': ['outro'] } }).client)).toMatchObject({ status: 'blocked', reason: 'prospecting_hold', ownLead: false });
    expect(await checkManualSend(mail, db({ ...hold('outro', 'prospeccao'), leads: [{ id: 'outro', email: 'contato@exemplo.com', emails: null }] }).client)).toMatchObject({ reason: 'prospecting_hold', ownLead: false });
  });

  it('bloqueio de lead sem relação com o destino libera', async () => {
    expect(await checkManualSend(wa, db(hold('outro')).client)).toEqual({ status: 'allow' });
  });

  it('[M2] prospeccao: barra o passo de cadência com um texto que EXISTE (e-mail: ficha; WhatsApp: fora do sistema) mas NÃO barra conversa', async () => {
    const h = hold('lead-1', 'prospeccao');
    expect(await checkManualSend(wa, db(h).client)).toEqual({
      status: 'blocked', reason: 'prospecting_hold', code: 'CONTACT_BLOCKED', ownLead: true,
      message: 'Envio bloqueado: este lead já respondeu ou tem reunião marcada, então a cadência parou. Nada foi enviado. Para falar com ele, use o seu WhatsApp fora do sistema.',
    });
    expect(await checkManualSend(mail, db(h).client)).toEqual({
      status: 'blocked', reason: 'prospecting_hold', code: 'CONTACT_BLOCKED', ownLead: true,
      message: 'Envio bloqueado: este lead já respondeu ou tem reunião marcada, então a cadência parou. Nada foi enviado. Para falar com ele, use Enviar e-mail na ficha do lead.',
    });
    expect(manualSendMessages.prospeccao(false, 'email')).not.toMatch(/conversa do lead/);
    expect(manualSendMessages.prospeccao(false, 'whatsapp')).not.toMatch(/conversa do lead/);
    expect(await checkManualSend({ ...wa, purpose: 'conversation' }, db(h).client)).toEqual({ status: 'allow' });
    expect(await checkManualSend({ ...mail, purpose: 'conversation' }, db(h).client)).toEqual({ status: 'allow' });
  });

  it('total barra também a conversa', async () => {
    expect(await checkManualSend({ ...mail, purpose: 'conversation' }, db(hold('lead-1')).client)).toMatchObject({ status: 'blocked', reason: 'contact_hold' });
  });

  it('"Enviado manualmente": mesma recusa, com "Nada foi registrado."', async () => {
    const r = await checkManualSend({ ...wa, registerOnly: true }, db(hold('lead-1')).client);
    expect(r).toMatchObject({ status: 'blocked', message: 'Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi registrado.' });
  });

  it('sem destino (registro manual sem número): vale o bloqueio do próprio lead', async () => {
    expect(await checkManualSend({ ...wa, destination: '', registerOnly: true }, db(hold('lead-1')).client)).toMatchObject({ status: 'blocked' });
    expect(await checkManualSend({ ...wa, destination: null }, db().client)).toEqual({ status: 'allow' });
  });
});

describe('checkManualSend — descadastro de e-mail', () => {
  it('e-mail descadastrado barra (texto exato) em passo e em conversa', async () => {
    for (const purpose of ['cadence', 'conversation'] as const) {
      expect(await checkManualSend({ ...mail, purpose }, db({ suppressed: ['contato@exemplo.com'] }).client)).toEqual({
        status: 'blocked', reason: 'email_suppressed', code: 'CONTACT_BLOCKED',
        message: 'Envio bloqueado: este e-mail pediu descadastro. Nada foi enviado.',
      });
    }
  });

  it('descadastro não afeta WhatsApp', async () => {
    expect(await checkManualSend(wa, db({ suppressed: ['contato@exemplo.com'] }).client)).toEqual({ status: 'allow' });
  });
});

describe('checkManualSend — modo teste', () => {
  it('passo de cadência: destino fora da equipe barra (texto exato) e o código é próprio', async () => {
    testMode.checkTestSend.mockResolvedValue({ status: 'blocked' });
    expect(await checkManualSend({ ...mail, cadenceId: 'cad-1' }, db().client)).toEqual({
      status: 'blocked', reason: 'test_mode', code: 'TEST_MODE_BLOCKED',
      message: 'Esta cadência está em modo teste: só envia para números e e-mails da equipe. Nada foi enviado.',
    });
    expect(testMode.checkTestSend).toHaveBeenCalledWith(expect.anything(), { orgId: 'org-1', cadenceId: 'cad-1', channel: 'email', destination: 'Contato@Exemplo.com' });
  });

  it('destino da equipe libera; sem cadenceId (retorno/ficha) nem consulta o modo teste; sem destino também não', async () => {
    expect(await checkManualSend({ ...wa, cadenceId: 'cad-1' }, db().client)).toEqual({ status: 'allow' });
    await checkManualSend({ ...wa, purpose: 'conversation' }, db().client);
    await checkManualSend({ ...wa, destination: '', cadenceId: 'cad-1', registerOnly: true }, db().client);
    expect(testMode.checkTestSend).toHaveBeenCalledTimes(1);
  });

  it('o bloqueio de contato vem ANTES do modo teste', async () => {
    testMode.checkTestSend.mockResolvedValue({ status: 'blocked' });
    expect(await checkManualSend({ ...wa, cadenceId: 'cad-1' }, db(hold('lead-1')).client)).toMatchObject({ reason: 'contact_hold' });
  });
});

describe('checkManualSend — FALHA FECHADA', () => {
  const failed = {
    status: 'error', code: 'SEND_CHECK_FAILED',
    message: 'Não foi possível conferir se este contato pode receber mensagens. Nada foi enviado. Tente de novo em instantes.',
  };

  it.each([
    ['contact_holds', wa],
    ['contact_holds', mail],
    ['find_lead_ids_by_phone', wa],
    ['match_lead_contacts_by_phone', wa],
    ['leads', mail],
    ['email_suppressions', mail],
  ] as const)('falha ao ler %s (%#) => error, nada liberado', async (fail, input) => {
    // bloqueio de OUTRO lead força a busca por telefone/e-mail; sem ele a leitura seguinte nem aconteceria
    expect(await checkManualSend(input, db({ ...hold('outro'), fail }).client)).toEqual(failed);
  });

  it('falha do modo teste => error', async () => {
    testMode.checkTestSend.mockResolvedValue({ status: 'error', error: 'x' });
    expect(await checkManualSend({ ...mail, cadenceId: 'cad-1' }, db().client)).toEqual(failed);
  });

  it('exceção inesperada => error (nunca libera)', async () => {
    testMode.checkTestSend.mockRejectedValue(new Error('boom'));
    expect(await checkManualSend({ ...mail, cadenceId: 'cad-1' }, db().client)).toEqual(failed);
  });

  it('"Enviado manualmente": texto de falha diz "Nada foi registrado."', () => {
    expect(manualSendMessages.checkFailed(true)).toBe('Não foi possível conferir se este contato pode receber mensagens. Nada foi registrado. Tente de novo em instantes.');
  });
});
