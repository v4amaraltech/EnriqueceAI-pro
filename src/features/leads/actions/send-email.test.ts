import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ writes: [] as Array<{ table: string; op: string }> }));
function client() {
  return {
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'neq', 'limit']) b[m] = () => b;
      for (const op of ['insert', 'update']) b[op] = () => (state.writes.push({ table, op }), b);
      const result = () => (table === 'organization_members' ? { data: { org_id: 'org-1', role: 'sdr' }, error: null } : { data: { id: 'int-1' }, error: null });
      b.single = () => Promise.resolve(result());
      b.maybeSingle = b.single;
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko);
      return b;
    },
  };
}
const c = client();
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: vi.fn(async () => c) }));
vi.mock('@/lib/auth/require-auth', () => ({ requireAuth: vi.fn(async () => ({ id: 'user-1', email: 'x@x.com' })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('./mark-contacted', () => ({ markLeadContacted: vi.fn(async () => undefined) }));
vi.mock('@/features/lead-messages/record', () => ({ recordLeadMessage: vi.fn(async () => undefined) }));
const mail = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock('@/features/integrations/services/email.service', () => ({ EmailService: mail }));
const guard = vi.hoisted(() => ({ checkManualSend: vi.fn() }));
vi.mock('@/features/contact-holds/services/manual-send-guard', () => guard);

import { sendManualEmail } from './send-email';

const LEAD = '22222222-2222-4222-8222-222222222222';
const input = { to: 'contato@exemplo.com', subject: 'Assunto', body: 'Texto' };

beforeEach(() => {
  state.writes.length = 0;
  vi.clearAllMocks();
  guard.checkManualSend.mockResolvedValue({ status: 'allow' });
  mail.sendEmail.mockResolvedValue({ success: true, messageId: 'm-1' });
});

describe('sendManualEmail — e-mail da ficha respeita o bloqueio', () => {
  it.each([
    [{ status: 'blocked', reason: 'contact_hold', code: 'CONTACT_BLOCKED', message: 'Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi enviado.' }],
    [{ status: 'blocked', reason: 'email_suppressed', code: 'CONTACT_BLOCKED', message: 'Envio bloqueado: este e-mail pediu descadastro. Nada foi enviado.' }],
    [{ status: 'error', code: 'SEND_CHECK_FAILED', message: 'Não foi possível conferir se este contato pode receber mensagens. Nada foi enviado. Tente de novo em instantes.' }],
  ])('%j: recusa SEM gravar interação e SEM enviar', async (verdict) => {
    guard.checkManualSend.mockResolvedValue(verdict);
    const r = await sendManualEmail(LEAD, input);
    expect(r).toEqual({ success: false, error: verdict.message, code: verdict.code });
    expect(state.writes.filter((w) => w.table === 'interactions')).toHaveLength(0);
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it('é CONVERSA: o guarda recebe purpose "conversation", a org da sessão e o destino digitado', async () => {
    await sendManualEmail(LEAD, input);
    expect(guard.checkManualSend).toHaveBeenCalledWith({ orgId: 'org-1', leadId: LEAD, channel: 'email', destination: 'contato@exemplo.com', purpose: 'conversation' });
  });

  it('liberado: grava a interação, envia e confirma (envio normal continua funcionando)', async () => {
    const r = await sendManualEmail(LEAD, input);
    expect(r).toEqual({ success: true, data: { messageId: 'm-1' } });
    expect(state.writes.some((w) => w.table === 'interactions' && w.op === 'insert')).toBe(true);
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('campos vazios continuam sendo recusados antes de qualquer conferência', async () => {
    expect(await sendManualEmail(LEAD, { ...input, to: '' })).toMatchObject({ success: false, error: 'Preencha todos os campos' });
    expect(guard.checkManualSend).not.toHaveBeenCalled();
  });
});
