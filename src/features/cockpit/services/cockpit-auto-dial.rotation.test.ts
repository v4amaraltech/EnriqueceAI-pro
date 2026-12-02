import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeAutoDialClient, type AutoDialDb, type Row } from './auto-dial.testkit';
import { checkDialGate } from './cockpit-auto-dial.service';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('./cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(), isCockpitAutoDialLive: vi.fn() }));
vi.mock('./dialer-phone-rotation-flag', () => ({ isDialerPhoneRotationEnabled: vi.fn() }));
vi.mock('./callback-contact.service', () => ({ loadCallbackTarget: vi.fn() }));

import { isCockpitAutoDialEnabled, isCockpitAutoDialLive } from './cockpit-auto-dial-flag';
import { loadCallbackTarget } from './callback-contact.service';
import { isDialerPhoneRotationEnabled } from './dialer-phone-rotation-flag';
import { AUTO_DIAL_RULES } from '../utils/auto-dial-rules';

/** Sexta 13/11/2026 12:00 BRT. */
const NOW = new Date('2026-11-13T15:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const ORG = 'org-1';
const ME = 'user-1';
const MOTOR = { cockpit_auto_dial: { attempt_no: 1 } };

const lead = (over: Row = {}): Row => ({
  id: 'A', org_id: ORG, assigned_to: ME, closer_id: null, deleted_at: null, status: 'contacted', telefone: '(11) 3333-0001',
  phones: [{ tipo: 'celular', numero: '(11) 99999-0002' }], lost_at: null, loss_reason_id: null, ...over,
});
const flag = (digits: string, over: Row = {}): Row => ({ id: `f-${digits}`, org_id: ORG, lead_id: 'A', phone_digits: digits, status: 'invalid', source: 'sdr', cleared_at: null, ...over });
const callTo = (destination: string, minutesAgo: number, over: Row = {}): Row => ({
  id: `c-${destination}-${minutesAgo}`, org_id: ORG, user_id: ME, lead_id: 'A', created_at: ago(minutesAgo), started_at: ago(minutesAgo), answered_at: null,
  hangup_cause: 'NO_ANSWER', duration_seconds: 0, sdr_disposition: null, status: 'no_answer', metadata: MOTOR, destination, ...over,
});

let db: AutoDialDb;
function setup(tables: Record<string, Row[]> = {}) {
  db = {
    tables: { leads: [lead()], calls: [], contact_holds: [], scheduled_activities: [], loss_reasons: [], business_holidays: [], interactions: [], lead_phone_flags: [], lead_contacts: [], ...tables },
    failReads: new Set(),
    reads: [],
    writes: [],
    rpc: vi.fn(async () => ({ data: [], error: null })),
  };
  return makeAutoDialClient(db) as never;
}
const gate = (client: never, over: Partial<Parameters<typeof checkDialGate>[0]> = {}) => checkDialGate({ orgId: ORG, userId: ME, leadId: 'A', now: NOW, client, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(true);
  vi.mocked(isCockpitAutoDialLive).mockResolvedValue(true);
  vi.mocked(isDialerPhoneRotationEnabled).mockResolvedValue(true);
  vi.mocked(loadCallbackTarget).mockResolvedValue(null);
});

describe('portão × rotação entre os números do lead (dialer_phone_rotation_v1)', () => {
  it('sem histórico: disca o principal, com o rótulo "Principal"', async () => {
    expect(await gate(setup())).toMatchObject({ ok: true, phone: '(11) 3333-0001', phoneLabel: 'Principal', attemptNo: 1 });
  });

  it('principal MARCADO como errado: disca o outro número do lead (e não recusa mais)', async () => {
    expect(await gate(setup({ lead_phone_flags: [flag('1133330001')] }))).toMatchObject({ ok: true, phone: '(11) 99999-0002', phoneLabel: 'Número 2 de 2' });
  });

  it('TODOS os números marcados: recusa no_dialable_phone', async () => {
    expect(await gate(setup({ lead_phone_flags: [flag('1133330001'), flag('11999990002')] }))).toEqual({ ok: false, code: 'no_dialable_phone' });
  });

  it('CONTATOS de outras pessoas FORA da rotação (A1): nunca são escolhidos nem lidos; sem outro número, recusa', async () => {
    const contacts = [{ id: 'c1', org_id: ORG, lead_id: 'A', phones: [{ numero: '11977770004' }] }];
    const client = setup({ lead_contacts: contacts, lead_phone_flags: [flag('1133330001'), flag('11999990002')] });
    expect(await gate(client)).toEqual({ ok: false, code: 'no_dialable_phone' });
    expect(db.reads.map((r) => r.table)).not.toContain('lead_contacts');
    const free = await gate(setup({ lead_contacts: contacts }));
    expect(free).toMatchObject({ ok: true, phoneLabel: 'Principal' });
    expect(free).not.toHaveProperty('contactId'); // o portão nunca devolve contactId pela rotação (o cartão não o guarda)
  });

  describe('retorno com contato INDICADO (A1b): a rotação não interfere', () => {
    const indicated = { contactId: 'c9', name: 'Indicado', jobTitle: null, phone: '11966660009' };
    beforeEach(() => vi.mocked(loadCallbackTarget).mockResolvedValue(indicated));

    it('disca o número do indicado, com o contactId (igual ao cartão), sem escolher outro', async () => {
      expect(await gate(setup())).toMatchObject({ ok: true, phone: '11966660009', contactId: 'c9' });
    });

    it('indicado MARCADO como errado: recusa no_dialable_phone (o lead sai da sessão), NÃO cai no principal', async () => {
      expect(await gate(setup({ lead_phone_flags: [flag('11966660009')] }))).toEqual({ ok: false, code: 'no_dialable_phone' });
    });

    it('indicado BLOQUEADO (por outro lead): recusa held; erro no bloqueio: recusa error', async () => {
      const blocked = setup({ contact_holds: [{ org_id: ORG, lead_id: 'B', tipo: 'total' }], leads: [lead(), { id: 'B', org_id: ORG, email: null, emails: null }] });
      db.rpc.mockImplementation((async (fn: string) => ({ data: fn === 'find_lead_ids_by_phone' ? ['B'] : [], error: null })) as never);
      expect(await gate(blocked)).toEqual({ ok: false, code: 'held' });
      const broken = setup({ contact_holds: [{ org_id: ORG, lead_id: 'B', tipo: 'total' }], leads: [lead(), { id: 'B', org_id: ORG, email: null, emails: null }] });
      db.rpc.mockImplementation((async () => ({ data: null, error: { message: 'permission denied' } })) as never);
      expect(await gate(broken)).toEqual({ ok: false, code: 'error' });
    });

    it('sem ler as marcas: recusa phone_check_failed (chave ligada nunca libera às cegas)', async () => {
      const client = setup();
      db.failReads.add('lead_phone_flags');
      expect(await gate(client)).toEqual({ ok: false, code: 'phone_check_failed' });
    });

    it('[M1] indicado SEM telefone válido (phone nulo): o portão rotaciona como o cartão (sem contactId)', async () => {
      vi.mocked(loadCallbackTarget).mockResolvedValue({ ...indicated, phone: null });
      const r = await gate(setup({ lead_phone_flags: [flag('1133330001')] }));
      expect(r).toMatchObject({ ok: true, phone: '(11) 99999-0002', phoneLabel: 'Número 2 de 2' });
      expect(r).not.toHaveProperty('contactId');
    });

    it('com a chave DESLIGADA o indicado segue como sempre (sem ler marcas)', async () => {
      vi.mocked(isDialerPhoneRotationEnabled).mockResolvedValue(false);
      const client = setup({ lead_phone_flags: [flag('11966660009')] });
      expect(await gate(client)).toMatchObject({ ok: true, phone: '11966660009', contactId: 'c9' });
      expect(db.reads.map((r) => r.table)).not.toContain('lead_phone_flags');
    });
  });

  it('A4: falha ao ler as MARCAS com a chave ligada recusa phone_check_failed (nunca disca às cegas)', async () => {
    const client = setup({ lead_phone_flags: [flag('1133330001')] });
    db.failReads.add('lead_phone_flags');
    expect(await gate(client)).toEqual({ ok: false, code: 'phone_check_failed' });
  });

  it('A5: principal fora do padrão (sem DDD / ramal) e nenhum outro número: mantém o principal bruto como hoje', async () => {
    for (const telefone of ['3333-0001', 'ramal 204']) {
      expect(await gate(setup({ leads: [lead({ telefone, phones: [] })] }))).toMatchObject({ ok: true, phone: telefone, phoneLabel: 'Principal' });
    }
    // com reconhecíveis todos marcados, recusa (a mensagem "marcados" só aparece aqui)
    expect(await gate(setup({ leads: [lead({ telefone: '3333-0001' })], lead_phone_flags: [flag('11999990002')] }))).toEqual({ ok: false, code: 'no_dialable_phone' });
  });

  it('lead sem nenhum número: no_phone (não "marcados")', async () => {
    expect(await gate(setup({ leads: [lead({ telefone: null, phones: [] })] }))).toEqual({ ok: false, code: 'no_phone' });
  });

  it('teto de 3 por LEAD continua valendo (3 ligações hoje = attempts), mesmo com outros números livres', async () => {
    const calls = [callTo('1133330001', 300), callTo('11999990002', 200), callTo('1133330001', 100)];
    expect(await gate(setup({ calls }))).toEqual({ ok: false, code: 'attempts' });
  });

  it('teto de 3 por NÚMERO: com 3 ligações hoje ao principal (e teto do lead mais alto), passa para o outro número', async () => {
    const calls = [callTo('1133330001', 300), callTo('1133330001', 200), callTo('1133330001', 100)];
    const rules = { ...AUTO_DIAL_RULES, maxAttemptsPerDay: 10, blockedHoldTypes: [...AUTO_DIAL_RULES.blockedHoldTypes] };
    expect(await gate(setup({ calls }), { rules })).toMatchObject({ ok: true, phone: '(11) 99999-0002' });
    // e com os dois números no teto, recusa
    const both = [...calls, callTo('11999990002', 290), callTo('11999990002', 190), callTo('11999990002', 90)];
    expect(await gate(setup({ calls: both }), { rules })).toEqual({ ok: false, code: 'no_dialable_phone' });
  });

  it('dentro do dia segue no mesmo número; entre dias começa pelo MENOS tentado (7 dias)', async () => {
    // hoje já ligou ao 2º número (há 2 h): continua nele
    expect(await gate(setup({ calls: [callTo('11999990002', 120)] }))).toMatchObject({ ok: true, phone: '(11) 99999-0002' });
    // ontem e anteontem só o principal: hoje começa pelo outro (menos tentado)
    const days = (d: number) => d * 24 * 60;
    expect(await gate(setup({ calls: [callTo('1133330001', days(1)), callTo('1133330001', days(2))] }))).toMatchObject({ ok: true, phone: '(11) 99999-0002' });
  });

  it('BLOQUEIO de contato por número: número usado por OUTRO lead bloqueado é pulado', async () => {
    const client = setup({ contact_holds: [{ org_id: ORG, lead_id: 'B', tipo: 'total' }], leads: [lead(), { id: 'B', org_id: ORG, email: null, emails: null }] });
    db.rpc.mockImplementation((async (fn: string, args: { p_phone_digits?: string }) => ({ data: fn === 'find_lead_ids_by_phone' && args.p_phone_digits === '1133330001' ? ['B'] : [], error: null })) as never);
    expect(await gate(client)).toMatchObject({ ok: true, phone: '(11) 99999-0002' });
  });

  it('todos os números bloqueados por outro lead: no_dialable_phone', async () => {
    const client = setup({ contact_holds: [{ org_id: ORG, lead_id: 'B', tipo: 'total' }], leads: [lead(), { id: 'B', org_id: ORG, email: null, emails: null }] });
    db.rpc.mockImplementation((async (fn: string) => ({ data: fn === 'find_lead_ids_by_phone' ? ['B'] : [], error: null })) as never);
    expect(await gate(client)).toEqual({ ok: false, code: 'no_dialable_phone' });
  });

  it('bloqueio do PRÓPRIO lead continua saindo como "held" (a escolha do número vem depois das regras do lead)', async () => {
    expect(await gate(setup({ contact_holds: [{ org_id: ORG, lead_id: 'A', tipo: 'total' }] }))).toEqual({ ok: false, code: 'held' });
  });

  it('erro ao ler o bloqueio de contato do número: recusa (error), nunca disca', async () => {
    const client = setup({ contact_holds: [{ org_id: ORG, lead_id: 'B', tipo: 'total' }], leads: [lead(), { id: 'B', org_id: ORG, email: null, emails: null }] });
    db.rpc.mockImplementation((async () => ({ data: null, error: { message: 'permission denied' } })) as never);
    expect(await gate(client)).toEqual({ ok: false, code: 'error' });
  });

  it('contatos com falha de leitura não atrapalham (a tabela nem é lida)', async () => {
    const client = setup();
    db.failReads.add('lead_contacts');
    expect(await gate(client)).toMatchObject({ ok: true, phone: '(11) 3333-0001' });
  });

  it('sequência (continueOf) segue no MESMO número da ligação anterior, sem rotacionar', async () => {
    const prev = callTo('11999990002', 1, { id: 'prev', created_at: ago(1), started_at: ago(1) });
    expect(await gate(setup({ calls: [prev] }), { continueOf: 'prev' })).toMatchObject({ ok: true, phone: '11999990002' });
  });

  it('marca de OUTRA org, de OUTRO lead ou desfeita não tira o número', async () => {
    for (const over of [{ org_id: 'org-2' }, { lead_id: 'B' }, { cleared_at: ago(5) }]) {
      expect(await gate(setup({ lead_phone_flags: [flag('1133330001', over)] }))).toMatchObject({ ok: true, phone: '(11) 3333-0001' });
    }
  });

  it('nono dígito e +55 normalizados: marca "+55 11 3333..." e ligações em outro formato valem para o mesmo número', async () => {
    const client = setup({ leads: [lead({ telefone: '+55 (11) 99999-0001', phones: [{ numero: '11 98888-0002' }] })], lead_phone_flags: [flag('1199990001')] });
    expect(await gate(client)).toMatchObject({ ok: true, phone: '11 98888-0002' });
  });

  it('FLAG DESLIGADA: nada muda — principal marcado ainda é discado, sem rótulo e sem ler as tabelas novas', async () => {
    vi.mocked(isDialerPhoneRotationEnabled).mockResolvedValue(false);
    const client = setup({ lead_phone_flags: [flag('1133330001')], lead_contacts: [{ id: 'c1', org_id: ORG, lead_id: 'A', phones: ['11977770004'] }] });
    const r = await gate(client);
    expect(r).toMatchObject({ ok: true, phone: '(11) 3333-0001' });
    expect(r).not.toHaveProperty('phoneLabel');
    const tables = db.reads.map((x) => x.table);
    expect(tables).not.toContain('lead_phone_flags');
    expect(tables).not.toContain('lead_contacts');
  });
});
