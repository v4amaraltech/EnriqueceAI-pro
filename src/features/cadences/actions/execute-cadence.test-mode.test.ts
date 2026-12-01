import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AIService } from '@/features/ai/services/ai.service';
import { EmailService } from '@/features/integrations/services/email.service';
import { logLeadEvent } from '@/features/leads/actions/log-lead-event';
import {
  type RecordedQuery,
  createFakeSupabase,
} from '@/features/whatsapp-auto-send/services/test-helpers';
import { eqValue } from '@/features/whatsapp-auto-send/services/test-helpers';
import { resolveUserEmails } from '@/lib/auth/user-directory';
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
vi.mock('@/lib/auth/user-directory', () => ({ resolveUserEmails: vi.fn() }));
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

type TestMode = boolean | 'erro' | 'sem-coluna';

function engine(testMode: TestMode, to: string) {
  const enrollment = {
    id: 'enr-1',
    cadence_id: 'cad-1',
    lead_id: 'lead-1',
    current_step: 1,
    lead: {
      id: 'lead-1',
      org_id: 'org-1',
      email: to,
      telefone: null,
      assigned_to: 'sdr-1',
      nome_fantasia: 'Empresa Fictícia',
    },
    cadence: { status: 'active', name: 'Auto', type: 'auto_email', created_by: 'gestor-1' },
  };
  const fake = createFakeSupabase((q: RecordedQuery) => {
    if (q.table === 'cadence_enrollments' && q.op === 'select') {
      return { data: eqValue(q, 'cadence.type') === 'auto_email' ? [enrollment] : [] };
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
    if (q.table === 'cadences') {
      if (testMode === 'erro') return { error: { message: 'timeout', code: '57014' } };
      if (testMode === 'sem-coluna') return { error: { message: 'no column', code: '42703' } };
      return { data: { created_by: 'gestor-1', test_mode: testMode } };
    }
    if (q.table === 'organization_members') return { data: [{ user_id: 'u1' }] };
    if (q.table === 'message_templates')
      return { data: { id: 'tpl-1', body: 'Oi', subject: 'Assunto' } };
    if (q.table === 'interactions' && q.op === 'insert') return { data: { id: 'int-1' } };
    if (q.table === 'leads' || q.table === 'lead_contacts' || q.table === 'contact_holds')
      return { data: [] };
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
  vi.useFakeTimers({ toFake: ['Date'] });
  // Segunda-feira 10h BRT
  vi.setSystemTime(new Date('2026-11-09T13:00:00Z'));
  vi.mocked(EmailService.sendEmail).mockResolvedValue({ success: true, messageId: 'm1' });
  vi.mocked(resolveUserEmails).mockResolvedValue(new Map([['u1', 'sdr@equipe.com']]));
});
afterEach(() => vi.useRealTimers());

describe('motor de e-mail: cadência em modo teste', () => {
  it('destino fora da lista nunca recebe: pausa sem retomada e registra o motivo', async () => {
    const fake = engine(true, 'lead@acme.com');
    await executePendingStepsCron();
    expect(EmailService.sendEmail).not.toHaveBeenCalled();
    expect(AIService.personalizeMessage).not.toHaveBeenCalled();
    expect(writes(fake.queries).map((q) => [q.table, q.payload])).toEqual([
      ['cadence_enrollments', { status: 'paused', scheduled_start_at: null }],
    ]);
    expect(vi.mocked(logLeadEvent).mock.calls[0]![1]).toMatchObject({
      event: 'cadence_paused',
      message: expect.stringContaining('modo teste'),
    });
  });

  it('erro ao conferir: não envia, não grava nada e tenta depois', async () => {
    const fake = engine('erro', 'sdr@equipe.com');
    const result = await executePendingStepsCron();
    expect(EmailService.sendEmail).not.toHaveBeenCalled();
    expect(writes(fake.queries)).toEqual([]);
    expect(result.success && result.data.errors.join()).toContain('modo teste');
  });

  it.each<[string, TestMode, string]>([
    ['destino da equipe em teste', true, 'sdr@equipe.com'],
    ['cadência fora do teste', false, 'lead@acme.com'],
    ['antes da migration', 'sem-coluna', 'lead@acme.com'],
  ])('%s: envia', async (_caso, testMode, to) => {
    engine(testMode, to);
    await executePendingStepsCron();
    expect(EmailService.sendEmail).toHaveBeenCalledTimes(1);
  });
});
