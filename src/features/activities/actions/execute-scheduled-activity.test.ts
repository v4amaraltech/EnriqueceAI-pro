import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({ writes: [] as Array<{ table: string; op: string; values: Record<string, unknown>; eq: Record<string, unknown> }>, events: [] as Array<Record<string, unknown>> }));

function makeClient() {
  return {
    from: (table: string) => {
      const eq: Row = {};
      let pending: { op: 'insert' | 'update'; values: Row } | null = null;
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'neq', 'limit']) b[m] = () => b;
      b.eq = (c: string, v: unknown) => {
        eq[c] = v;
        return b;
      };
      b.insert = (values: Row) => {
        pending = { op: 'insert', values };
        state.writes.push({ table, op: 'insert', values, eq });
        return b;
      };
      b.update = (values: Row) => {
        pending = { op: 'update', values };
        state.writes.push({ table, op: 'update', values, eq });
        return b;
      };
      const result = () => {
        if (table === 'organization_members') return { data: { org_id: 'org-1', role: 'sdr' }, error: null };
        if (pending?.op === 'insert' && table === 'interactions') return { data: { id: 'int-1' }, error: null };
        return { data: null, error: null };
      };
      b.single = () => Promise.resolve(result());
      b.maybeSingle = () => Promise.resolve(result());
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko);
      return b;
    },
  };
}

const client = makeClient();
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: vi.fn(async () => client) }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn(() => client) }));
vi.mock('@/lib/auth/require-auth', () => ({ requireAuth: vi.fn(async () => ({ id: 'user-1', email: 'x@x.com' })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/features/leads/actions/mark-contacted', () => ({ markLeadContacted: vi.fn(async () => undefined) }));
vi.mock('@/features/leads/actions/log-lead-event', () => ({ logLeadEvent: vi.fn(async (_c: unknown, p: Record<string, unknown>) => void state.events.push(p)) }));
vi.mock('@/features/lead-messages/record', () => ({ recordLeadMessage: vi.fn(async () => undefined) }));
const email = vi.hoisted(() => ({ sendEmail: vi.fn() }));
const wa = vi.hoisted(() => ({ sendMessage: vi.fn(), credit: vi.fn(), evo: vi.fn() }));
vi.mock('@/features/integrations/services/email.service', () => ({ EmailService: { sendEmail: email.sendEmail } }));
vi.mock('@/features/integrations/services/whatsapp.service', () => ({ WhatsAppService: { sendMessage: wa.sendMessage } }));
vi.mock('@/features/integrations/services/whatsapp-evolution.service', () => ({ EvolutionWhatsAppService: { sendMessage: wa.evo } }));
vi.mock('@/features/integrations/services/whatsapp-credit.service', () => ({ WhatsAppCreditService: { checkAndDeductCredit: wa.credit } }));
const guard = vi.hoisted(() => ({ checkManualSend: vi.fn() }));
vi.mock('@/features/contact-holds/services/manual-send-guard', () => guard);

import { executeScheduledActivity } from './execute-scheduled-activity';

const SCHEDULED = '11111111-1111-4111-8111-111111111111';
const LEAD = '22222222-2222-4222-8222-222222222222';
const base = { scheduledActivityId: SCHEDULED, leadId: LEAD, channel: 'whatsapp', to: '5511999887766', subject: '', body: 'Olá', aiGenerated: false };
const interactionWrites = () => state.writes.filter((w) => w.table === 'interactions');
const cancelled = () => state.writes.filter((w) => w.table === 'scheduled_activities' && w.values.status === 'cancelled');
const completed = () => state.writes.filter((w) => w.table === 'scheduled_activities' && w.values.status === 'completed');
const blocked = (over: Row = {}) => ({ status: 'blocked', reason: 'contact_hold', code: 'CONTACT_BLOCKED', message: 'Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi enviado.', ...over });

beforeEach(() => {
  state.writes.length = 0;
  state.events.length = 0;
  vi.clearAllMocks();
  guard.checkManualSend.mockResolvedValue({ status: 'allow' });
  wa.credit.mockResolvedValue({ allowed: true });
  wa.evo.mockResolvedValue({ success: true, messageId: 'wa-1' });
  email.sendEmail.mockResolvedValue({ success: true, messageId: 'm-1' });
});

describe('executeScheduledActivity — retorno agendado respeita o bloqueio', () => {
  it.each([
    ['WhatsApp', base],
    ['e-mail', { ...base, channel: 'email', to: 'contato@exemplo.com', subject: 'Assunto' }],
    ['"Enviado manualmente"', { ...base, manualSend: true }],
  ])('%s com bloqueio TOTAL: retorno CANCELADO, nada gravado nem enviado', async (_n, input) => {
    guard.checkManualSend.mockResolvedValue(blocked());
    const r = await executeScheduledActivity(input);
    expect(r).toEqual({ success: false, error: 'Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi enviado.', code: 'CONTACT_BLOCKED' });
    expect(cancelled()).toHaveLength(1);
    expect(cancelled()[0]!.eq).toMatchObject({ id: SCHEDULED, status: 'pending' });
    expect(interactionWrites()).toHaveLength(0);
    expect(completed()).toHaveLength(0);
    expect(wa.evo).not.toHaveBeenCalled();
    expect(wa.credit).not.toHaveBeenCalled();
    expect(email.sendEmail).not.toHaveBeenCalled();
    expect(state.events).toEqual([expect.objectContaining({ event: 'scheduled_activity_cancelled', leadId: LEAD, metadata: expect.objectContaining({ scheduled_activity_id: SCHEDULED }) })]);
  });

  it('e-mail descadastrado: cancelado do mesmo jeito', async () => {
    guard.checkManualSend.mockResolvedValue(blocked({ reason: 'email_suppressed' }));
    const r = await executeScheduledActivity({ ...base, channel: 'email', to: 'contato@exemplo.com', subject: 'x' });
    expect(r).toMatchObject({ success: false, code: 'CONTACT_BLOCKED' });
    expect(cancelled()).toHaveLength(1);
  });

  it('falha ao conferir: FALHA FECHADA — nada gravado e o retorno continua pendente (não cancela)', async () => {
    guard.checkManualSend.mockResolvedValue({ status: 'error', code: 'SEND_CHECK_FAILED', message: 'Não foi possível conferir se este contato pode receber mensagens. Nada foi enviado. Tente de novo em instantes.' });
    const r = await executeScheduledActivity(base);
    expect(r).toMatchObject({ success: false, code: 'SEND_CHECK_FAILED' });
    expect(cancelled()).toHaveLength(0);
    expect(interactionWrites()).toHaveLength(0);
    expect(wa.evo).not.toHaveBeenCalled();
  });

  it('é CONVERSA: o guarda é chamado com purpose "conversation" (prospeccao NÃO bloqueia) e sem cadenceId', async () => {
    await executeScheduledActivity(base);
    expect(guard.checkManualSend).toHaveBeenCalledWith({ orgId: 'org-1', leadId: LEAD, channel: 'whatsapp', destination: '5511999887766', purpose: 'conversation', registerOnly: false });
  });

  it('liberado (inclusive prospeccao, que o guarda libera para conversa): envia, grava e conclui o retorno', async () => {
    const r = await executeScheduledActivity(base);
    expect(r).toEqual({ success: true, data: { interactionId: 'int-1' } });
    expect(wa.evo).toHaveBeenCalledTimes(1);
    expect(interactionWrites().some((w) => w.op === 'insert')).toBe(true);
    expect(completed()).toHaveLength(1);
    expect(cancelled()).toHaveLength(0);
  });

  it('canais sem envio externo (ligação) não passam pelo guarda', async () => {
    const r = await executeScheduledActivity({ ...base, channel: 'phone', to: '' });
    expect(r.success).toBe(true);
    expect(guard.checkManualSend).not.toHaveBeenCalled();
  });
});
