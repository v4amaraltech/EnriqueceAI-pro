import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase, eqValue, type RecordedQuery } from './test-helpers';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => ({
    auth: {
      admin: {
        getUserById: vi.fn(() =>
          Promise.resolve({ data: { user: { email: 'sdr@x.com', user_metadata: { full_name: 'Ana SDR' } } } }),
        ),
      },
    },
  }),
}));
vi.mock('@/features/notifications/services/notification.service', () => ({
  createNotification: vi.fn(() => Promise.resolve({ id: 'n1' })),
  createNotificationsForOrgMembers: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/features/integrations/services/whatsapp-evolution.service', () => ({
  EvolutionWhatsAppService: { sendFromUserInstance: vi.fn() },
}));
vi.mock('@/features/integrations/services/whatsapp-credit.service', () => ({
  WhatsAppCreditService: { checkAndDeductCredit: vi.fn(() => Promise.resolve({ allowed: true })) },
}));
vi.mock('@/features/ai/services/ai.service', () => ({
  AIService: { personalizeMessage: vi.fn() },
}));
vi.mock('@/features/leads/actions/log-lead-event', () => ({ logLeadEvent: vi.fn() }));
vi.mock('@/features/leads/actions/mark-contacted', () => ({ markLeadContacted: vi.fn(() => Promise.resolve()) }));
vi.mock('@/features/cadences/services/cadence-end-loss.service', () => ({
  markLeadLostOnCadenceEnd: vi.fn(() => Promise.resolve({})),
}));

import { createNotification, createNotificationsForOrgMembers } from '@/features/notifications/services/notification.service';
import { AIService } from '@/features/ai/services/ai.service';
import { EvolutionWhatsAppService } from '@/features/integrations/services/whatsapp-evolution.service';

import { logLeadEvent } from '@/features/leads/actions/log-lead-event';

import { processSender, tripBrake, type InstanceRow } from './process-queue.service';

// Segunda-feira 10h BRT
const NOW = new Date('2026-11-09T13:00:00Z');
const SDR = 'sdr-1';
const ORG = 'org-1';

const instance = (over: Partial<InstanceRow> = {}): InstanceRow => ({
  id: 'inst-1',
  org_id: ORG,
  user_id: SDR,
  status: 'connected',
  auto_send_daily_limit: 30,
  auto_send_limit_changed_on: '2026-11-09',
  auto_send_next_at: null,
  auto_send_consecutive_failures: 0,
  auto_send_paused_at: null,
  ...over,
});

const ITEM = {
  id: 'item-1',
  org_id: ORG,
  sender_user_id: SDR,
  lead_id: 'lead-1',
  enrollment_id: 'enr-1',
  cadence_id: 'cad-1',
  step_id: 'step-2',
  attempts: 0,
};

interface Scenario {
  pendingItem?: typeof ITEM | null;
  sentTodayCounted?: number;
  leadRepliedEver?: boolean;
  repliedInCadence?: boolean;
  unanswered?: number;
  currentStep?: number;
  leadOwner?: string | null;
  slotFree?: boolean;
  pauseApplies?: boolean;
  /** Linhas de `contact_holds` devolvidas; `'erro'` = leitura falhou. */
  holds?: Array<{ tipo: string }> | 'erro';
  /** Motivos dos outros itens pendentes do número (para o aviso único). */
  otherReasons?: string[];
  deleteFails?: boolean;
  pauseEnrollmentFails?: boolean;
  aiPersonalization?: boolean;
  /** `test_mode` da cadência; `'erro'` = leitura falhou; `'sem-coluna'` = antes da migration. */
  testMode?: boolean | 'erro' | 'sem-coluna';
  /** Números das instâncias da org; `'erro'` = leitura falhou. */
  teamPhones?: string[] | 'erro';
}

function scenario(s: Scenario = {}) {
  const {
    pendingItem = ITEM,
    sentTodayCounted = 0,
    leadRepliedEver = false,
    repliedInCadence = false,
    unanswered = 0,
    currentStep = 2,
    leadOwner = SDR,
    slotFree = true,
    pauseApplies = true,
    holds = [],
    otherReasons = [],
    deleteFails = false,
    pauseEnrollmentFails = false,
    aiPersonalization = false,
    testMode = false,
    teamPhones = [],
  } = s;

  return createFakeSupabase((q: RecordedQuery) => {
    if (q.table === 'cadences') {
      if (testMode === 'erro') return { error: { message: 'timeout', code: '57014' } };
      if (testMode === 'sem-coluna') return { error: { message: 'column does not exist', code: '42703' } };
      return { data: { test_mode: testMode } };
    }
    if (q.table === 'whatsapp_instances' && q.op === 'select') {
      return teamPhones === 'erro' ? { error: { message: 'timeout' } } : { data: teamPhones.map((phone) => ({ phone })) };
    }
    if (q.table === 'contact_holds') {
      return holds === 'erro' ? { error: { message: 'timeout' } } : { data: holds.map((h) => ({ lead_id: 'lead-1', ...h })) };
    }
    if (q.table === 'whatsapp_send_queue' && q.op === 'delete' && deleteFails) return { error: { message: 'boom' } };
    if (q.table === 'cadence_enrollments' && q.op === 'update' && pauseEnrollmentFails) return { error: { message: 'boom' } };
    if (q.table === 'whatsapp_send_queue' && q.filters.some((f) => f[0] === 'ilike')) {
      return { data: otherReasons.map((reason) => ({ reason })) };
    }
    if (q.table === 'lead_contacts') return { data: [] };
    if (q.table === 'leads' && q.op === 'select' && !q.single) return { data: [] };
    if (q.table === 'whatsapp_send_queue') {
      if (q.op === 'select' && q.single) return { data: pendingItem };
      if (q.op === 'select') return { count: sentTodayCounted };
      if (q.op === 'update' && eqValue(q, 'status') === 'pending' && (q.payload as { status?: string }).status === 'sending') {
        return { data: [{ id: ITEM.id }] };
      }
      if (q.op === 'update') return { data: [{ id: ITEM.id }] };
    }
    if (q.table === 'whatsapp_instances' && q.op === 'update') {
      const p = q.payload as Record<string, unknown>;
      if ('auto_send_paused_at' in p) return { data: pauseApplies ? [{ id: 'inst-1' }] : [] };
      if ('auto_send_next_at' in p && q.filters.some((f) => f[0] === 'or')) return { data: slotFree ? [{ id: 'inst-1' }] : [] };
      return {};
    }
    if (q.table === 'interactions' && q.op === 'select') {
      const type = eqValue(q, 'type');
      if (type === 'replied' && eqValue(q, 'cadence_id')) return { data: repliedInCadence ? { id: 'r1' } : null };
      if (type === 'replied' && q.filters.some((f) => f[0] === 'order')) return { data: null };
      if (type === 'replied') return { data: leadRepliedEver ? { id: 'r0' } : null };
      if (type === 'sent') return { count: unanswered };
    }
    if (q.table === 'interactions' && q.op === 'insert') return { data: { id: 'int-1' } };
    if (q.table === 'cadence_enrollments') {
      return { data: { id: 'enr-1', status: 'active', current_step: currentStep, cadence: { status: 'active' } } };
    }
    if (q.table === 'cadence_steps') {
      return {
        data: {
          id: 'step-2',
          step_order: 2,
          template_id: 'tpl-1',
          template_id_b: null,
          ab_enabled: false,
          ab_distribution: 50,
          ab_winner_variant: null,
          ai_personalization: aiPersonalization,
        },
      };
    }
    if (q.table === 'leads' && q.op === 'select') {
      return {
        data: {
          id: 'lead-1',
          org_id: ORG,
          nome_fantasia: 'Acme',
          razao_social: 'Acme LTDA',
          cnpj: '00',
          email: null,
          telefone: '11999998888',
          porte: null,
          first_name: 'João',
          last_name: null,
          socios: null,
          phones: null,
          endereco: null,
          segmento: 'Indústria',
          assigned_to: leadOwner,
          whatsapp_invalid_at: null,
        },
      };
    }
    if (q.table === 'message_templates') return { data: { id: 'tpl-1', body: 'Oi {{primeiro_nome}}, aqui é {{nome_vendedor}}.' } };
    return {};
  });
}

const send = vi.mocked(EvolutionWhatsAppService.sendFromUserInstance);

beforeEach(() => {
  vi.clearAllMocks();
  send.mockResolvedValue({ success: true, messageId: 'wamid-1' });
});

const updatesOf = (queries: RecordedQuery[], table: string) =>
  queries.filter((q) => q.table === table && q.op === 'update').map((q) => q.payload as Record<string, unknown>);

describe('processSender', () => {
  it('envia pelo número do SDR, grava na timeline como automático e avança a cadência (critérios 1, 10, 16)', async () => {
    const fake = scenario();
    const outcome = await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance());

    expect(outcome).toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);
    const args = send.mock.calls[0]![1];
    expect(args).toMatchObject({ orgId: ORG, userId: SDR, to: '11999998888', body: 'Oi João, aqui é Ana SDR.' });
    expect(args.delayMs).toBeGreaterThanOrEqual(3_000);
    expect(args.delayMs).toBeLessThanOrEqual(8_000);

    const insert = fake.queries.find((q) => q.table === 'interactions' && q.op === 'insert');
    expect(insert?.payload).toMatchObject({
      channel: 'whatsapp',
      type: 'sent',
      step_id: 'step-2',
      performed_by: SDR,
      metadata: { auto_send: true, queue_item_id: 'item-1' },
    });
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual(
      expect.objectContaining({ status: 'sent', external_id: 'wamid-1', counts_toward_limit: true }),
    );
    expect(fake.rpc).toHaveBeenCalledWith('advance_enrollment_after_step', {
      p_enrollment_id: 'enr-1',
      p_executed_step_id: 'step-2',
      p_performed_by: SDR,
    });
  });

  it('para no limite diário e não reserva a vez do número (critério 3)', async () => {
    const fake = scenario({ sentTodayCounted: 30 });
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('blocked');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'whatsapp_instances')).toEqual([]);
  });

  it('lead que já respondeu no WhatsApp passa mesmo com o limite cheio e não conta (critério 3)', async () => {
    const fake = scenario({ sentTodayCounted: 30, leadRepliedEver: true });
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('sent');
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual(
      expect.objectContaining({ status: 'sent', counts_toward_limit: false }),
    );
  });

  it('respeita o intervalo: com o próximo envio no futuro, não envia (critério 4)', async () => {
    const fake = scenario();
    const outcome = await processSender(
      fake.client,
      NOW,
      { userId: SDR, orgId: ORG },
      instance({ auto_send_next_at: '2026-11-09T13:04:00Z' }),
    );
    expect(outcome).toBe('blocked');
    expect(send).not.toHaveBeenCalled();
  });

  it('outra rodada já reservou a vez: não envia em dobro', async () => {
    const fake = scenario({ slotFree: false });
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('busy');
    expect(send).not.toHaveBeenCalled();
  });

  it('SDR sem número próprio: nada sai por outro número, itens voltam para a fila manual e o SDR é avisado (critério 5)', async () => {
    const fake = scenario();
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, undefined)).toBe('not_sent');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toEqual([{ status: 'failed', reason: 'no_instance' }]);
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ user_id: SDR }));
  });

  it('número desconectado aciona o freio (critérios 5 e 6)', async () => {
    const fake = scenario();
    expect(
      await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance({ status: 'disconnected' })),
    ).toBe('paused');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'whatsapp_instances')).toContainEqual(
      expect.objectContaining({ auto_send_pause_reason: 'WhatsApp desconectado', auto_send_daily_limit: 20 }),
    );
  });

  it('número pausado não envia nada', async () => {
    const fake = scenario();
    expect(
      await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance({ auto_send_paused_at: '2026-11-09T12:00:00Z' })),
    ).toBe('paused');
    expect(send).not.toHaveBeenCalled();
  });

  it('inscrição que andou de passo cancela o item e devolve a vez do número', async () => {
    const fake = scenario({ currentStep: 3 });
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('canceled');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual({ status: 'canceled', reason: 'stale' });
    // devolve auto_send_next_at ao valor anterior
    expect(updatesOf(fake.queries, 'whatsapp_instances')).toContainEqual({ auto_send_next_at: null });
  });

  it('lead que respondeu na cadência cancela o envio (critério 7)', async () => {
    const fake = scenario({ repliedInCadence: true });
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('canceled');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual({ status: 'canceled', reason: 'replied' });
  });

  it('lead trocou de dono: o item passa para a fila do novo SDR', async () => {
    const fake = scenario({ leadOwner: 'sdr-2' });
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('canceled');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual(
      expect.objectContaining({ status: 'pending', sender_user_id: 'sdr-2' }),
    );
  });

  it('3 mensagens sem resposta: pula o passo, registra e avança (critério 8)', async () => {
    const fake = scenario({ unanswered: 3 });
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('skipped');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual({ status: 'skipped', reason: 'max_unanswered' });
    const system = fake.queries.find((q) => q.table === 'interactions' && q.op === 'insert');
    expect(system?.payload).toMatchObject({ channel: 'system', metadata: { system_event: 'step_skipped_auto' } });
    expect(fake.rpc).toHaveBeenCalledWith('advance_enrollment_after_step', expect.anything());
  });

  it('destino sem WhatsApp: marca o lead como "Não é WhatsApp" e não conta como falha do número', async () => {
    send.mockResolvedValue({ success: false, error: 'Esse número não está cadastrado no WhatsApp' });
    const fake = scenario();
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('attempted');
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual({ status: 'failed', reason: 'invalid_number' });
    expect(updatesOf(fake.queries, 'leads')).toContainEqual(expect.objectContaining({ whatsapp_invalid_at: expect.any(String) }));
    expect(updatesOf(fake.queries, 'whatsapp_instances').some((p) => 'auto_send_consecutive_failures' in p)).toBe(false);
  });

  it('3ª falha seguida no número aciona o freio (critério 6)', async () => {
    send.mockResolvedValue({ success: false, error: 'Evolution API error: 500' });
    const fake = scenario();
    expect(
      await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance({ auto_send_consecutive_failures: 2 })),
    ).toBe('attempted');
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual(
      expect.objectContaining({ status: 'pending' }),
    );
    expect(updatesOf(fake.queries, 'whatsapp_instances')).toContainEqual(
      expect.objectContaining({ auto_send_pause_reason: '3 falhas seguidas de envio' }),
    );
  });

  it('Evolution informa sessão caída: item volta para a fila e o número pausa', async () => {
    send.mockResolvedValue({ success: false, code: 'disconnected', error: 'WhatsApp do SDR não está conectado' });
    const fake = scenario();
    expect(await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance())).toBe('not_sent');
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual({ status: 'pending', attempts: 0 });
    expect(updatesOf(fake.queries, 'whatsapp_instances')).toContainEqual(
      expect.objectContaining({ auto_send_pause_reason: 'WhatsApp desconectado' }),
    );
  });
});

describe('tripBrake', () => {
  it('avisa SDR e gestores só na primeira vez que pausa (critério 6)', async () => {
    const first = scenario({ pauseApplies: true });
    await tripBrake(first.client, instance(), NOW, 'teste');
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotificationsForOrgMembers).toHaveBeenCalledWith(expect.objectContaining({ roleFilter: 'manager' }));

    vi.clearAllMocks();
    const again = scenario({ pauseApplies: false });
    await tripBrake(again.client, instance(), NOW, 'teste');
    expect(createNotification).not.toHaveBeenCalled();
    expect(createNotificationsForOrgMembers).not.toHaveBeenCalled();
  });

  it('volta o limite um degrau (critério 9)', async () => {
    const fake = scenario();
    await tripBrake(fake.client, instance({ auto_send_daily_limit: 50 }), NOW, 'teste');
    expect(updatesOf(fake.queries, 'whatsapp_instances')).toContainEqual(
      expect.objectContaining({ auto_send_daily_limit: 40, auto_send_limit_changed_on: '2026-11-09' }),
    );
  });
});

describe('bloqueio de contato no envio', () => {
  const run = async (s: Scenario) => {
    const fake = scenario(s);
    fake.rpc.mockImplementation((() => Promise.resolve({ data: [], error: null })) as never);
    const outcome = await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance());
    return { fake, outcome };
  };

  it.each(['total', 'prospeccao'])('bloqueio %s: não envia, pausa a inscrição sem data e tira o item da fila', async (tipo) => {
    const { fake, outcome } = await run({ holds: [{ tipo }] });
    expect(outcome).toBe('canceled');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'cadence_enrollments')).toContainEqual({ status: 'paused', scheduled_start_at: null });
    expect(fake.queries.some((q) => q.table === 'whatsapp_send_queue' && q.op === 'delete')).toBe(true);
    expect(fake.queries.some((q) => q.table === 'interactions' && q.op === 'insert')).toBe(false);
    const holdsQuery = fake.queries.find((q) => q.table === 'contact_holds')!;
    expect(holdsQuery.filters).toContainEqual(['in', 'tipo', ['total', 'prospeccao']]);
  });

  const queueUpdates = (fake: ReturnType<typeof scenario>) => updatesOf(fake.queries, 'whatsapp_send_queue');
  const failed = (n: number) => ({ status: 'pending', attempts: 0, reason: `hold_check_failed:${n}`, created_at: NOW.toISOString() });

  it('erro de leitura: não envia, vai para o fim da fila sem gastar tentativa e nada vira enviado', async () => {
    const { fake, outcome } = await run({ holds: 'erro' });
    expect(outcome).toBe('not_sent');
    expect(send).not.toHaveBeenCalled();
    expect(queueUpdates(fake)).toContainEqual(failed(1));
    expect(queueUpdates(fake).some((u) => u.status === 'sent')).toBe(false);
    expect(updatesOf(fake.queries, 'cadence_enrollments')).toEqual([]);
    expect(fake.queries.some((q) => q.op === 'delete')).toBe(false);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('na terceira falha do item avisa SDR e gestores, uma vez por número', async () => {
    const third = { pendingItem: { ...ITEM, reason: 'hold_check_failed:2' }, holds: 'erro' as const };
    const { fake } = await run(third);
    expect(queueUpdates(fake)).toContainEqual(failed(3));
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotificationsForOrgMembers).toHaveBeenCalledTimes(1);

    vi.mocked(createNotification).mockClear();
    await run({ ...third, otherReasons: ['hold_check_failed:5'] });
    expect(createNotification).not.toHaveBeenCalled();
  });

  it.each([
    ['bloqueado', [{ tipo: 'total' }]],
    ['erro de leitura', 'erro' as const],
  ])('%s: não monta o template nem chama a IA', async (_caso, holds) => {
    const { fake } = await run({ holds, aiPersonalization: true });
    expect(AIService.personalizeMessage).not.toHaveBeenCalled();
    expect(fake.queries.some((q) => q.table === 'message_templates')).toBe(false);
  });

  it('sem bloqueio a IA é chamada (garante que o teste acima enxerga a geração)', async () => {
    await run({ aiPersonalization: true });
    expect(AIService.personalizeMessage).toHaveBeenCalledTimes(1);
  });

  it('pausa que falha: não envia e o item vai para o fim da fila', async () => {
    const { fake, outcome } = await run({ holds: [{ tipo: 'total' }], pauseEnrollmentFails: true });
    expect(outcome).toBe('not_sent');
    expect(send).not.toHaveBeenCalled();
    expect(queueUpdates(fake)).toContainEqual({ status: 'pending', attempts: 0, reason: 'contact_hold', created_at: NOW.toISOString() });
    expect(fake.queries.some((q) => q.op === 'delete')).toBe(false);
  });

  it('apagar o item falha: fica cancelado, nunca preso em "sending"', async () => {
    const { fake, outcome } = await run({ holds: [{ tipo: 'total' }], deleteFails: true });
    expect(outcome).toBe('canceled');
    expect(queueUpdates(fake)).toContainEqual({ status: 'canceled', reason: 'contact_hold' });
  });
});

describe('processSender: cadência em modo teste', () => {
  const run = async (s: Scenario) => {
    const fake = scenario({ aiPersonalization: true, ...s });
    const outcome = await processSender(fake.client, NOW, { userId: SDR, orgId: ORG }, instance());
    return { fake, outcome };
  };
  const wrote = (queries: RecordedQuery[], table: string, op: RecordedQuery['op']) =>
    queries.filter((q) => q.table === table && q.op === op);

  it.each([
    ['sem instâncias na lista', []],
    ['só outros números', ['5511900000001', '5521999998888']],
  ])('número do lead fora da lista (%s) nunca recebe: pausa e registra o motivo', async (_caso, teamPhones) => {
    const { fake, outcome } = await run({ testMode: true, teamPhones });
    expect(outcome).toBe('canceled');
    expect(send).not.toHaveBeenCalled();
    expect(AIService.personalizeMessage).not.toHaveBeenCalled();
    expect(wrote(fake.queries, 'interactions', 'insert')).toEqual([]);
    expect(updatesOf(fake.queries, 'cadence_enrollments')).toEqual([{ status: 'paused', scheduled_start_at: null }]);
    expect(wrote(fake.queries, 'whatsapp_send_queue', 'delete')).toHaveLength(1);
    expect(vi.mocked(logLeadEvent).mock.calls[0]![1]).toMatchObject({
      event: 'cadence_paused',
      message: expect.stringContaining('modo teste'),
      metadata: { reason: 'test_mode' },
    });
  });

  it.each([
    ['erro ao ler a cadência', { testMode: 'erro' as const }],
    ['erro ao ler as instâncias', { testMode: true, teamPhones: 'erro' as const }],
  ])('%s: não envia, não pausa e o item volta para a fila', async (_caso, s) => {
    const { fake, outcome } = await run(s);
    expect(outcome).toBe('not_sent');
    expect(send).not.toHaveBeenCalled();
    expect(updatesOf(fake.queries, 'cadence_enrollments')).toEqual([]);
    expect(updatesOf(fake.queries, 'whatsapp_send_queue')).toContainEqual(
      expect.objectContaining({ status: 'pending', reason: 'test_mode_check_failed' }),
    );
  });

  it.each(['11999998888', '5511999998888', '551199998888'])(
    'número da equipe (%s) recebe, com ou sem 55 e nono dígito',
    async (phone) => {
      const { outcome } = await run({ testMode: true, teamPhones: [phone] });
      expect(outcome).toBe('sent');
    },
  );

  it('antes da migration (coluna ausente): envia como sempre', async () => {
    const { outcome } = await run({ testMode: 'sem-coluna' });
    expect(outcome).toBe('sent');
  });
});
