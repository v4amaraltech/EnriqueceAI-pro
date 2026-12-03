import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeAutoDialClient, type AutoDialDb, type Row } from './auto-dial.testkit';
import { checkDialGate } from './cockpit-auto-dial.service';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('./cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(), isCockpitAutoDialLive: vi.fn() }));
vi.mock('./dialer-phone-rotation-flag', () => ({ isDialerPhoneRotationEnabled: vi.fn() }));

import { isCockpitAutoDialEnabled, isCockpitAutoDialLive } from './cockpit-auto-dial-flag';
import { isDialerPhoneRotationEnabled } from './dialer-phone-rotation-flag';

/** Sexta 13/11/2026 12:00 BRT. */
const NOW = new Date('2026-11-13T15:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const ORG = 'org-1';
const ME = 'user-1';
const MOTOR = { cockpit_auto_dial: { attempt_no: 1 } };

const lead = (over: Row = {}): Row => ({
  id: 'A', org_id: ORG, assigned_to: ME, closer_id: null, deleted_at: null, status: 'contacted', telefone: '11999990000', lost_at: null, loss_reason_id: null, ...over,
});
const flag = (over: Row = {}): Row => ({ id: 'f1', org_id: ORG, lead_id: 'A', phone_digits: '11999990000', status: 'invalid', source: 'operator_422', cleared_at: null, ...over });
const missed = (over: Row = {}): Row => ({
  id: 'prev', org_id: ORG, user_id: ME, lead_id: 'A', created_at: ago(1), started_at: ago(1), answered_at: null, hangup_cause: 'NO_ANSWER',
  duration_seconds: 0, status: 'no_answer', sdr_disposition: 'no_answer', metadata: MOTOR, destination: '11999990000', contact_id: null, ...over,
});

let db: AutoDialDb;
function setup(tables: Record<string, Row[]> = {}) {
  db = {
    tables: { leads: [lead()], calls: [], contact_holds: [], scheduled_activities: [], loss_reasons: [], business_holidays: [], interactions: [], lead_phone_flags: [], ...tables },
    failReads: new Set(),
    reads: [],
    writes: [],
    rpc: vi.fn(),
  };
  return makeAutoDialClient(db) as never;
}
const gate = (client: never, over: Partial<Parameters<typeof checkDialGate>[0]> = {}) => checkDialGate({ orgId: ORG, userId: ME, leadId: 'A', now: NOW, client, ...over });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(true);
  vi.mocked(isCockpitAutoDialLive).mockResolvedValue(true);
  vi.mocked(isDialerPhoneRotationEnabled).mockResolvedValue(true);
});

describe('portão × número marcado como errado (dialer_phone_rotation_v1)', () => {
  it('marcado não é discado: recusa no_dialable_phone', async () => {
    expect(await gate(setup({ lead_phone_flags: [flag()] }))).toEqual({ ok: false, code: 'no_dialable_phone' });
  });

  it('sem marca: disca o principal como sempre', async () => {
    expect(await gate(setup())).toMatchObject({ ok: true, phone: '11999990000' });
  });

  it('o casamento vale para o mesmo número com/sem o nono dígito', async () => {
    expect(await gate(setup({ lead_phone_flags: [flag({ phone_digits: '1199990000' })] }))).toEqual({ ok: false, code: 'no_dialable_phone' });
    expect(await gate(setup({ leads: [lead({ telefone: '+55 (11) 99999-0000' })], lead_phone_flags: [flag()] }))).toEqual({ ok: false, code: 'no_dialable_phone' });
  });

  it('marca de OUTRO número, de OUTRO lead, de OUTRA org ou já desfeita não bloqueia', async () => {
    for (const over of [{ phone_digits: '11988887777' }, { lead_id: 'B' }, { org_id: 'org-2' }, { cleared_at: ago(5) }]) {
      expect(await gate(setup({ lead_phone_flags: [flag(over)] }))).toMatchObject({ ok: true });
    }
  });

  it('religação e sequência em número marcado: recusa com o código delas (não liga de novo no número ruim)', async () => {
    const client = setup({ calls: [missed({ answered_at: ago(1), hangup_cause: 'NORMAL_CLEARING', duration_seconds: 60, sdr_disposition: null })], lead_phone_flags: [flag()] });
    expect(await gate(client, { redialOf: 'prev' })).toEqual({ ok: false, code: 'redial_unavailable' });
    expect(await gate(setup({ calls: [missed()], lead_phone_flags: [flag()] }), { continueOf: 'prev' })).toEqual({ ok: false, code: 'sequence_unavailable' });
    expect(await gate(setup({ calls: [missed()] }), { continueOf: 'prev' })).toMatchObject({ ok: true });
  });

  it('FLAG DESLIGADA: nada muda — número marcado ainda é discado e a tabela nem é lida', async () => {
    vi.mocked(isDialerPhoneRotationEnabled).mockResolvedValue(false);
    const client = setup({ lead_phone_flags: [flag()] });
    expect(await gate(client)).toMatchObject({ ok: true, phone: '11999990000' });
    expect(db.reads.map((r) => r.table)).not.toContain('lead_phone_flags');
  });

  it('FALHA DE LEITURA com a chave LIGADA (tabela inexistente ou erro): recusa phone_check_failed, nunca disca às cegas', async () => {
    const client = setup({ lead_phone_flags: [flag()] });
    db.failReads.add('lead_phone_flags');
    expect(await gate(client)).toEqual({ ok: false, code: 'phone_check_failed' });
  });

  it('FALHA DE LEITURA com a chave DESLIGADA: segue como hoje (a tabela nem é lida)', async () => {
    vi.mocked(isDialerPhoneRotationEnabled).mockResolvedValue(false);
    const client = setup({ lead_phone_flags: [flag()] });
    db.failReads.add('lead_phone_flags');
    expect(await gate(client)).toMatchObject({ ok: true, phone: '11999990000' });
  });

  it('a leitura é isolada por org (sempre filtra org_id e lead_id)', async () => {
    await gate(setup({ lead_phone_flags: [flag()] }));
    const read = db.reads.find((r) => r.table === 'lead_phone_flags');
    expect(read?.eq).toMatchObject({ org_id: ORG, lead_id: 'A' });
  });
});
