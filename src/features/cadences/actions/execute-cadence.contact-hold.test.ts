import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AIService } from '@/features/ai/services/ai.service';
import { EmailService } from '@/features/integrations/services/email.service';
import { logLeadEvent } from '@/features/leads/actions/log-lead-event';
import { createNotification } from '@/features/notifications/services/notification.service';
import {
  type RecordedQuery,
  createFakeSupabase,
  eqValue,
} from '@/features/whatsapp-auto-send/services/test-helpers';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { executePendingStepsCron } from './execute-cadence';

vi.hoisted(() => {
  process.env.CADENCE_SEND_DELAY_MS = '0';
});
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => ({
    auth: { admin: { getUserById: vi.fn(() => Promise.resolve({ data: { user: null } })) } },
  }),
}));
vi.mock('@/features/integrations/services/email.service', () => ({
  EmailService: { sendEmail: vi.fn() },
}));
vi.mock('@/features/ai/services/ai.service', () => ({
  AIService: { personalizeMessage: vi.fn(() => Promise.resolve({ body: 'Oi' })) },
}));
vi.mock('@/features/notifications/services/notification.service', () => ({
  createNotification: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/features/leads/actions/log-lead-event', () => ({ logLeadEvent: vi.fn() }));
vi.mock('@/features/leads/actions/mark-contacted', () => ({
  markLeadContacted: vi.fn(() => Promise.resolve()),
}));
vi.mock('../services/webhook-dispatch.service', () => ({ dispatchWebhookEvent: vi.fn() }));
vi.mock('../services/cadence-end-loss.service', () => ({ markLeadLostOnCadenceEnd: vi.fn() }));
vi.mock('../services/whatsapp-invalid-skip.service', () => ({
  skipWhatsAppStepsForInvalidLeads: vi.fn(),
  skipEmailStepsForBouncedLeads: vi.fn(),
}));

const ENROLLMENT = {
  id: 'enr-1',
  cadence_id: 'cad-1',
  lead_id: 'lead-1',
  current_step: 1,
  enrolled_by: 'sdr-1',
  lead: {
    id: 'lead-1',
    org_id: 'org-1',
    email: 'lead@acme.com',
    telefone: '11999998888',
    assigned_to: 'sdr-1',
    nome_fantasia: 'Acme',
  },
  cadence: { status: 'active', name: 'Auto', type: 'auto_email', created_by: 'gestor-1' },
};

function engine(holds: Array<{ tipo: string }> | 'erro', options: { pauseFails?: boolean } = {}) {
  const fake = createFakeSupabase((q: RecordedQuery) => {
    if (q.table === 'contact_holds') {
      return holds === 'erro'
        ? { error: { message: 'timeout' } }
        : { data: holds.map((h) => ({ lead_id: 'lead-1', ...h })) };
    }
    if (q.table === 'cadence_enrollments' && q.op === 'update' && options.pauseFails)
      return { error: { message: 'boom' } };
    if (q.table === 'leads' || q.table === 'lead_contacts') return { data: [] };
    if (q.table === 'cadence_enrollments' && q.op === 'select') {
      return { data: eqValue(q, 'cadence.type') === 'auto_email' ? [ENROLLMENT] : [] };
    }
    if (q.table === 'cadence_steps') {
      return {
        data: [
          {
            id: 'step-1',
            cadence_id: 'cad-1',
            step_order: 1,
            channel: 'email',
            template_id: 'tpl-1',
            ai_personalization: true,
          },
        ],
      };
    }
    if (q.table === 'message_templates')
      return { data: { id: 'tpl-1', body: 'Oi', subject: 'Assunto' } };
    if (q.table === 'cadences') return { data: { created_by: 'gestor-1' } };
    if (q.table === 'interactions' && q.op === 'insert') return { data: { id: 'int-1' } };
    return {};
  });
  fake.rpc.mockImplementation(((fn: string) =>
    Promise.resolve({
      data: fn === 'advance_enrollment_after_step' ? [{ completed: false }] : [],
      error: null,
    })) as never);
  vi.mocked(createServiceRoleClient).mockReturnValue(fake.client);
  return fake;
}

const writes = (queries: RecordedQuery[]) => queries.filter((q) => q.op !== 'select');

beforeEach(() => {
  vi.clearAllMocks();
  // Segunda-feira 10h BRT
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-09T13:00:00Z'));
  vi.mocked(EmailService.sendEmail).mockResolvedValue({ success: true, messageId: 'm1' });
});
afterEach(() => vi.useRealTimers());

describe('motor de cadência: bloqueio de contato no envio do e-mail', () => {
  it('sem bloqueio envia', async () => {
    engine([]);
    await executePendingStepsCron();
    expect(AIService.personalizeMessage).toHaveBeenCalledTimes(1);
    expect(EmailService.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('bloqueado: não monta template nem chama a IA, não grava "sent" e pausa sem data de retomada', async () => {
    const fake = engine([{ tipo: 'total' }]);
    const result = await executePendingStepsCron();
    expect(EmailService.sendEmail).not.toHaveBeenCalled();
    expect(fake.queries.some((q) => q.table === 'interactions' && q.op === 'insert')).toBe(false);
    expect(writes(fake.queries).map((q) => q.payload)).toEqual([
      { status: 'paused', scheduled_start_at: null },
    ]);
    expect(AIService.personalizeMessage).not.toHaveBeenCalled();
    expect(fake.queries.some((q) => q.table === 'message_templates')).toBe(false);
    expect(result).toMatchObject({ success: true, data: { sent: 0, skipped: 1 } });
  });

  it('pausa que falha: não envia, não diz que pausou e registra o erro', async () => {
    engine([{ tipo: 'total' }], { pauseFails: true });
    const result = await executePendingStepsCron();
    expect(EmailService.sendEmail).not.toHaveBeenCalled();
    expect(logLeadEvent).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      success: true,
      data: { skipped: 1, errors: [expect.stringContaining('a pausa falhou')] },
    });
  });

  it('erro ao ler o bloqueio: não envia e não escreve nada (tenta na próxima rodada)', async () => {
    const fake = engine('erro');
    const result = await executePendingStepsCron();
    expect(EmailService.sendEmail).not.toHaveBeenCalled();
    expect(writes(fake.queries)).toEqual([]);
    expect(result).toMatchObject({ success: true, data: { sent: 0, failed: 0, skipped: 1 } });
  });
});
