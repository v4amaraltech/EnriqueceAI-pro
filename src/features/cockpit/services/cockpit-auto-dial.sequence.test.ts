import { beforeEach, describe, expect, it, vi } from 'vitest';

import { makeAutoDialClient, type AutoDialDb, type Row } from './auto-dial.testkit';
import { checkDialGate } from './cockpit-auto-dial.service';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('./cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(), isCockpitAutoDialLive: vi.fn() }));

import { isCockpitAutoDialEnabled, isCockpitAutoDialLive } from './cockpit-auto-dial-flag';

/** Sexta 13/11/2026 12:00 BRT. */
const NOW = new Date('2026-11-13T15:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const ORG = 'org-1';
const ME = 'user-1';
const MOTOR = { cockpit_auto_dial: { attempt_no: 1 } };

const lead = (over: Row = {}): Row => ({
  id: 'A', org_id: ORG, assigned_to: ME, closer_id: null, deleted_at: null, status: 'contacted', telefone: '11999990000', lost_at: null, loss_reason_id: null, ...over,
});
/** A 1ª da sequência: criada há 1 min, não atendida, já encerrada, para o número do contato indicado. */
const missed = (over: Row = {}): Row => ({
  id: 'prev', org_id: ORG, user_id: ME, lead_id: 'A', created_at: ago(1), started_at: ago(1), answered_at: null, hangup_cause: 'NO_ANSWER',
  duration_seconds: 0, status: 'no_answer', sdr_disposition: 'no_answer', metadata: MOTOR, destination: '11988887777', contact_id: 'contact-9', ...over,
});
const returnRow = (over: Row = {}): Row => ({ lead_id: 'A', org_id: ORG, status: 'pending', channel: 'phone', kind: 'return', scheduled_at: ago(30), ...over });

let db: AutoDialDb;
function setup(tables: Record<string, Row[]> = {}) {
  db = {
    tables: { leads: [lead()], calls: [missed()], contact_holds: [], scheduled_activities: [], loss_reasons: [], business_holidays: [], interactions: [], ...tables },
    failReads: new Set(),
    reads: [],
    writes: [],
    rpc: vi.fn(),
  };
  return makeAutoDialClient(db) as never;
}
const gate = (client: never, over: Partial<Parameters<typeof checkDialGate>[0]> = {}) =>
  checkDialGate({ orgId: ORG, userId: ME, leadId: 'A', now: NOW, continueOf: 'prev', client, ...over });
const unavailable = { ok: false, code: 'sequence_unavailable' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isCockpitAutoDialEnabled).mockResolvedValue(true);
  vi.mocked(isCockpitAutoDialLive).mockResolvedValue(true);
});

describe('portão: continuação da sequência (3 ligações seguidas)', () => {
  it('dispensa o intervalo de 1 h e liga para o MESMO número e contato; sem continueOf segue travado', async () => {
    const client = setup();
    expect(await checkDialGate({ orgId: ORG, userId: ME, leadId: 'A', now: NOW, client })).toEqual({ ok: false, code: 'gap' });
    expect(await gate(client)).toEqual({ ok: true, live: true, phone: '11988887777', contactId: 'contact-9', attemptNo: 2, leadId: 'A' });
    expect(db.writes).toEqual([]);
  });

  it('só a ligação anterior do PRÓPRIO motor, SDR, lead e org, recente e que seja a mais nova do lead', async () => {
    for (const over of [{ user_id: 'outro' }, { lead_id: 'B' }, { org_id: 'org-2' }, { metadata: {} }, { created_at: ago(6), started_at: ago(6) }]) {
      expect(await gate(setup({ calls: [missed(over)] }))).toEqual(unavailable);
    }
    expect(await gate(setup(), { continueOf: 'inventada' })).toEqual(unavailable);
    // Outra ligação depois dela (de qualquer origem ou usuário): a sequência morreu.
    const newer = missed({ id: 'manual', user_id: 'outro', metadata: null, created_at: ago(0.5), started_at: ago(0.5) });
    expect(await gate(setup({ calls: [missed(), newer] }))).toEqual(unavailable);
  });

  it('atendida (mesmo caixa postal), com desfecho de conversa, número errado ou falha técnica: não liga em seguida', async () => {
    for (const over of [
      { answered_at: ago(1) },
      { answered_at: ago(1), sdr_disposition: 'voicemail' },
      { sdr_disposition: 'callback_requested' },
      { sdr_disposition: 'technical_failure' },
      { hangup_cause: 'USER_BUSY' },
      { hangup_cause: 'CALL_REJECTED' },
      { hangup_cause: 'UNALLOCATED_NUMBER' },
      { hangup_cause: 'NORMAL_TEMPORARY_FAILURE' },
      { metadata: { ...MOTOR, live_amd: { auto_hangup: { prediction: 'number_not_exist', confidence: 0.95, phrase: 'x' } } } },
    ]) {
      expect(await gate(setup({ calls: [missed(over)] }))).toEqual(unavailable);
    }
  });

  it('operadora ainda não avisou o fim: pede para perguntar de novo', async () => {
    expect(await gate(setup({ calls: [missed({ hangup_cause: null, sdr_disposition: null })] }))).toEqual({ ok: false, code: 'sequence_pending' });
  });

  it('3 por dia de qualquer origem: a sequência usa só o que sobra', async () => {
    const manual = (id: string, min: number) => missed({ id, metadata: null, created_at: ago(min), started_at: ago(min) });
    expect(await gate(setup({ calls: [missed(), manual('m1', 120)] }))).toMatchObject({ ok: true, attemptNo: 3 });
    expect(await gate(setup({ calls: [missed(), manual('m1', 120), manual('m2', 180)] }))).toEqual({ ok: false, code: 'attempts' });
  });

  it('janela, feriado, teto, bloqueio, dono e disparo duplo continuam valendo em CADA ligação', async () => {
    expect(await gate(setup(), { holidays: ['2026-11-13'] })).toEqual({ ok: false, code: 'holiday' });
    expect(await gate(setup(), { now: new Date('2026-11-14T15:00:00Z') })).toMatchObject({ ok: false, code: 'outside_hours' });
    expect(await gate(setup(), { rules: { maxAttemptsPerDay: 3, minGapMs: 3_600_000, dailyCap: 1, dailyCapMax: 400, windowStartHour: 8, windowEndHour: 20, blockedHoldTypes: ['total'] } })).toEqual({ ok: false, code: 'daily_cap' });
    expect(await gate(setup({ contact_holds: [{ org_id: ORG, lead_id: 'A', tipo: 'total' }] }))).toEqual({ ok: false, code: 'held' });
    expect(await gate(setup({ leads: [lead({ assigned_to: 'outro' })] }))).toEqual({ ok: false, code: 'not_owner' });
    const elsewhere = missed({ id: 'outra-aba', lead_id: 'B', hangup_cause: null, created_at: ago(0.1), started_at: ago(0.1) });
    expect(await gate(setup({ calls: [missed(), elsewhere] }))).toEqual({ ok: false, code: 'too_soon' });
  });

  it('retorno vencido que a 1ª tentativa consumiu continua valendo (lead qualificado); retorno futuro novo para a sequência', async () => {
    const qualified = [lead({ status: 'qualified' })];
    expect(await gate(setup({ leads: qualified, scheduled_activities: [returnRow()] }))).toMatchObject({ ok: true });
    expect(await gate(setup({ leads: qualified }))).toEqual({ ok: false, code: 'lead_unavailable' });
    expect(await gate(setup({ scheduled_activities: [returnRow({ scheduled_at: ago(-60 * 24) })] }))).toEqual({ ok: false, code: 'return_scheduled' });
  });

  it('conversa de hoje continua travando a sequência; só o retorno vencido a libera, sem afrouxar 3/dia nem bloqueio', async () => {
    const talk = (min: number) =>
      missed({ id: 'talk', metadata: null, created_at: ago(min), started_at: ago(min), answered_at: ago(min), duration_seconds: 180, status: 'connected', sdr_disposition: 'relevant_conversation' });
    expect(await gate(setup({ calls: [missed(), talk(120)] }))).toEqual({ ok: false, code: 'answered_today' });
    const due = [returnRow()];
    expect(await gate(setup({ calls: [missed(), talk(120)], scheduled_activities: due }))).toMatchObject({ ok: true });
    const third = missed({ id: 'm2', metadata: null, created_at: ago(180), started_at: ago(180) });
    expect(await gate(setup({ calls: [missed(), talk(120), third], scheduled_activities: due }))).toEqual({ ok: false, code: 'attempts' });
    const held = [{ org_id: ORG, lead_id: 'A', tipo: 'total' }];
    expect(await gate(setup({ calls: [missed(), talk(120)], scheduled_activities: due, contact_holds: held }))).toEqual({ ok: false, code: 'held' });
  });

  it('não combina com "Ligar de novo"', async () => {
    expect((await gate(setup(), { redialOf: 'prev' })).ok).toBe(false);
  });
});
