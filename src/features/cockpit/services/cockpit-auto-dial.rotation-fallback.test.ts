import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeAutoDialClient, type AutoDialDb, type Row } from './auto-dial.testkit';
import { checkDialGate } from './cockpit-auto-dial.service';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('./cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(), isCockpitAutoDialLive: vi.fn() }));
vi.mock('./dialer-phone-rotation-flag', () => ({ isDialerPhoneRotationEnabled: vi.fn() }));
vi.mock('./dial-target.service', () => ({ resolveDialTarget: vi.fn() }));

import { isCockpitAutoDialEnabled, isCockpitAutoDialLive } from './cockpit-auto-dial-flag';
import { resolveDialTarget } from './dial-target.service';
import { isDialerPhoneRotationEnabled } from './dialer-phone-rotation-flag';

/** Sexta 13/11/2026 12:00 BRT. */
const NOW = new Date('2026-11-13T15:00:00Z');
const ORG = 'org-1';
const ME = 'user-1';

const lead = (over: Row = {}): Row => ({
  id: 'A', org_id: ORG, assigned_to: ME, closer_id: null, deleted_at: null, status: 'contacted', telefone: '11999990000', lost_at: null, loss_reason_id: null, ...over,
});
const flag = (over: Row = {}): Row => ({ id: 'f1', org_id: ORG, lead_id: 'A', phone_digits: '11999990000', status: 'invalid', source: 'operator_422', cleared_at: null, ...over });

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


describe('portão × falha ao ler os números do lead (A4): volta ao principal, mas CONFERINDO a marca', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(true);
    vi.mocked(isCockpitAutoDialLive).mockResolvedValue(true);
    vi.mocked(isDialerPhoneRotationEnabled).mockResolvedValue(true);
    vi.mocked(resolveDialTarget).mockResolvedValue({ status: 'error', stage: 'data' });
  });

  it('principal livre: disca o principal (como hoje)', async () => {
    expect(await gate(setup())).toMatchObject({ ok: true, phone: '11999990000' });
  });

  it('principal MARCADO como errado: recusa no_dialable_phone (não disca número marcado, regressão frente ao PR 1)', async () => {
    expect(await gate(setup({ lead_phone_flags: [flag()] }))).toEqual({ ok: false, code: 'no_dialable_phone' });
  });

  it('marcas também ilegíveis: recusa phone_check_failed', async () => {
    const client = setup();
    db.failReads.add('lead_phone_flags');
    expect(await gate(client)).toEqual({ ok: false, code: 'phone_check_failed' });
  });

  it('erro nas marcas dentro da escolha (stage flags): recusa phone_check_failed', async () => {
    vi.mocked(resolveDialTarget).mockResolvedValue({ status: 'error', stage: 'flags' });
    expect(await gate(setup())).toEqual({ ok: false, code: 'phone_check_failed' });
  });
});
