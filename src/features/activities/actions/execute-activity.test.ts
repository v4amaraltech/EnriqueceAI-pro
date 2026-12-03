import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockSupabase, mockSupabaseFrom, resetMocks } from '@tests/mocks/supabase';
const mockFrom = mockSupabaseFrom as ReturnType<typeof vi.fn>;

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => Promise.resolve(mockSupabase)),
}));

vi.mock('@/lib/auth/require-auth', () => ({
  requireAuth: vi.fn(() => Promise.resolve({ id: 'user-1', email: 'test@test.com' })),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

const mockSendEmail = vi.fn();
vi.mock('@/features/integrations/services/email.service', () => ({
  EmailService: {
    sendEmail: (...args: unknown[]) => mockSendEmail(...args),
  },
}));

const mockCheckAndDeductCredit = vi.fn();
vi.mock('@/features/integrations/services/whatsapp-credit.service', () => ({
  WhatsAppCreditService: {
    checkAndDeductCredit: (...args: unknown[]) => mockCheckAndDeductCredit(...args),
  },
}));

const mockSendWhatsApp = vi.fn();
vi.mock('@/features/integrations/services/whatsapp.service', () => ({
  WhatsAppService: {
    sendMessage: (...args: unknown[]) => mockSendWhatsApp(...args),
  },
}));

const mockCheckManualSend = vi.fn();
vi.mock('@/features/contact-holds/services/manual-send-guard', () => ({
  checkManualSend: (...args: unknown[]) => mockCheckManualSend(...args),
}));
vi.mock('@/lib/supabase/service', () => ({
  createServiceRoleClient: vi.fn(() => mockSupabase),
}));
const mockLogLeadEvent = vi.fn();
vi.mock('@/features/leads/actions/log-lead-event', () => ({
  logLeadEvent: (...args: unknown[]) => mockLogLeadEvent(...args),
}));

import { executeActivity } from './execute-activity';
import type { ExecuteActivityInput } from '../types';

// Por padrão o guarda libera (envio normal); os testes de bloqueio trocam o retorno.
beforeEach(() => {
  mockCheckManualSend.mockReset();
  mockCheckManualSend.mockResolvedValue({ status: 'allow' });
  mockLogLeadEvent.mockReset();
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

// Schema now requires UUIDs for the id fields (enrollmentId/cadenceId/stepId/
// leadId/orgId/templateId). Use real UUIDs so safeParse passes.
const ENROLLMENT_ID = '11111111-1111-1111-1111-111111111111';
const CADENCE_ID = '22222222-2222-2222-2222-222222222222';
const STEP_ID = '33333333-3333-3333-3333-333333333333';
const LEAD_ID = '44444444-4444-4444-4444-444444444444';
const ORG_ID = '55555555-5555-5555-5555-555555555555';
const TEMPLATE_ID = '66666666-6666-6666-6666-666666666666';

const baseInput: ExecuteActivityInput = {
  enrollmentId: ENROLLMENT_ID,
  cadenceId: CADENCE_ID,
  stepId: STEP_ID,
  leadId: LEAD_ID,
  orgId: ORG_ID,
  cadenceCreatedBy: 'user-1',
  channel: 'email',
  to: 'contato@abc.com',
  subject: 'Olá Empresa ABC',
  body: '<p>Corpo do email</p>',
  aiGenerated: false,
  templateId: TEMPLATE_ID,
};

const whatsappInput: ExecuteActivityInput = {
  ...baseInput,
  channel: 'whatsapp',
  to: '5511999887766',
  subject: '',
  body: 'Olá, tudo bem?',
};

// ---------------------------------------------------------------------------
// Chain mock factory
// ---------------------------------------------------------------------------

function createChainMock(finalResult: unknown) {
  const chain: Record<string, unknown> = {};
  const chainable = ['select', 'insert', 'update', 'eq', 'neq', 'gt', 'gte', 'lt', 'is', 'in', 'order', 'limit'];
  for (const m of chainable) chain[m] = vi.fn().mockReturnValue(chain);
  chain.single = vi.fn().mockImplementation(() => Promise.resolve(finalResult));
  chain.maybeSingle = vi.fn().mockImplementation(() => Promise.resolve(finalResult));
  chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(finalResult).then(resolve, reject);
  return chain;
}

// Org-member chain consumed first by getAuthOrgIdResult().
function orgMemberChain() {
  return createChainMock({ data: { org_id: 'org-1' }, error: null });
}

/**
 * Route `from()` calls by table. `interactions` is queried multiple times in a
 * fixed order (idempotency → insert → external update / failed update); pass a
 * sequence so each successive `interactions` call gets the next result. Any
 * unspecified table resolves to { data: null }.
 */
function wireMocks(opts: {
  interactions: unknown[];
  whatsappConnection?: unknown; // result of whatsapp_connections lookup
  executedStep?: unknown;
  currentEnrollment?: unknown;
  nextStep?: unknown;
}) {
  const interactionsQueue = [...opts.interactions];
  mockFrom.mockImplementation((table: string) => {
    switch (table) {
      case 'organization_members':
        return orgMemberChain();
      case 'interactions': {
        const next = interactionsQueue.length > 0 ? interactionsQueue.shift() : { data: null };
        return createChainMock(next);
      }
      case 'whatsapp_connections':
        return createChainMock(opts.whatsappConnection ?? { data: null });
      case 'cadence_steps':
        // Two reads use single (executedStep) / maybeSingle (nextStep). Return a
        // chain whose single resolves executedStep and maybeSingle resolves
        // nextStep so both reads get correct shapes regardless of order.
        return cadenceStepsChain(opts.executedStep ?? { data: { step_order: 1 } }, opts.nextStep ?? { data: null });
      case 'cadence_enrollments':
        return createChainMock(opts.currentEnrollment ?? { data: { current_step: 1 } });
      case 'leads':
        return createChainMock({ data: null }); // markLeadContacted (fire-and-forget)
      default:
        return createChainMock({ data: null });
    }
  });
}

function cadenceStepsChain(singleResult: unknown, maybeSingleResult: unknown) {
  const chain = createChainMock({ data: null });
  chain.single = vi.fn().mockImplementation(() => Promise.resolve(singleResult));
  chain.maybeSingle = vi.fn().mockImplementation(() => Promise.resolve(maybeSingleResult));
  return chain;
}

// ---------------------------------------------------------------------------
// Tests — Email (existing)
// ---------------------------------------------------------------------------

describe('executeActivity — email channel', () => {
  beforeEach(() => {
    resetMocks();
    mockSendEmail.mockReset();
    mockSendWhatsApp.mockReset();
    mockCheckAndDeductCredit.mockReset();
  });

  it('should reconcile (advance) and return success if interaction already exists', async () => {
    // idempotency lookup returns an existing interaction → não barra mais:
    // reconcilia o avanço via RPC (caso o avanço anterior tenha falhado e
    // deixado o enrollment preso) e retorna sucesso, sem reenviar.
    wireMocks({ interactions: [{ data: { id: 'existing-int' } }] });

    const result = await executeActivity(baseInput);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.interactionId).toBe('existing-int');
    }
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockSupabase.rpc).toHaveBeenCalledWith(
      'advance_enrollment_after_step',
      expect.objectContaining({ p_enrollment_id: ENROLLMENT_ID, p_executed_step_id: STEP_ID }),
    );
  });

  it('idempotência ignora eventos system (step_skipped não é execução)', async () => {
    wireMocks({ interactions: [{ data: { id: 'existing-int' } }] });

    await executeActivity(baseInput);

    const idx = mockFrom.mock.calls.findIndex((c) => c[0] === 'interactions');
    const idempotency = mockFrom.mock.results[idx]!.value as Record<string, ReturnType<typeof vi.fn>>;
    expect(idempotency.neq).toHaveBeenCalledWith('channel', 'system');
  });

  it('should return error if interaction insert fails', async () => {
    // idempotency → null, insert → null (failure to record)
    wireMocks({ interactions: [{ data: null }, { data: null }] });

    const result = await executeActivity(baseInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Falha ao registrar interação');
    }
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('should send email, record interaction, and advance step on success', async () => {
    mockSendEmail.mockResolvedValue({
      success: true,
      messageId: 'gmail-msg-123',
    });

    wireMocks({
      // idempotency → null, insert → { id: int-1 }, external-id update → null
      interactions: [{ data: null }, { data: { id: 'int-1' } }, { data: null }],
      executedStep: { data: { step_order: 1 } },
      currentEnrollment: { data: { current_step: 1 } },
      nextStep: { data: { step_order: 2 } },
    });

    const result = await executeActivity(baseInput);

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.interactionId).toBe('int-1');

    expect(mockSendEmail).toHaveBeenCalledWith(
      'user-1',
      ORG_ID,
      {
        to: 'contato@abc.com',
        subject: 'Olá Empresa ABC',
        htmlBody: '<p>Corpo do email</p>',
      },
      'int-1',
      mockSupabase,
    );

    // O avanço agora é atômico via RPC (não mais via reads/updates separados).
    expect(mockSupabase.rpc).toHaveBeenCalledWith(
      'advance_enrollment_after_step',
      expect.objectContaining({ p_enrollment_id: ENROLLMENT_ID, p_executed_step_id: STEP_ID }),
    );
  });

  it('should mark enrollment completed when no next step exists', async () => {
    mockSendEmail.mockResolvedValue({ success: true, messageId: 'msg-2' });

    wireMocks({
      interactions: [{ data: null }, { data: { id: 'int-2' } }, { data: null }],
      executedStep: { data: { step_order: 3 } },
      currentEnrollment: { data: { current_step: 3 } },
      nextStep: { data: null }, // no next step → enrollment completed
    });

    const result = await executeActivity(baseInput);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.interactionId).toBe('int-2');
    }
  });

  it('should return error and mark interaction failed when email send fails', async () => {
    mockSendEmail.mockResolvedValue({
      success: false,
      error: 'Token expired',
    });

    // idempotency → null, insert → { id: int-3 }, failed-update → null
    wireMocks({ interactions: [{ data: null }, { data: { id: 'int-3' } }, { data: null }] });

    const result = await executeActivity(baseInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('Token expired');
    }
  });
});

// ---------------------------------------------------------------------------
// Tests — WhatsApp channel
// ---------------------------------------------------------------------------

describe('executeActivity — whatsapp channel', () => {
  beforeEach(() => {
    resetMocks();
    mockSendEmail.mockReset();
    mockSendWhatsApp.mockReset();
    mockCheckAndDeductCredit.mockReset();
  });

  it('should return error when no WhatsApp credits', async () => {
    mockCheckAndDeductCredit.mockResolvedValue({
      allowed: false,
      error: 'Sem plano WhatsApp ativo',
    });

    wireMocks({
      // idempotency → null, insert → { id }, failed-update (no-credit) → null
      interactions: [{ data: null }, { data: { id: 'int-wa-1' } }, { data: null }],
      whatsappConnection: { data: { id: 'wac-1' } },
    });

    const result = await executeActivity(whatsappInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('WhatsApp');
    }
    expect(mockSendWhatsApp).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('should send WhatsApp message and record interaction on success', async () => {
    mockCheckAndDeductCredit.mockResolvedValue({
      allowed: true,
      used: 11,
      limit: 500,
      isOverage: false,
    });

    mockSendWhatsApp.mockResolvedValue({
      success: true,
      messageId: 'wamid.123',
    });

    wireMocks({
      interactions: [{ data: null }, { data: { id: 'int-wa-2' } }, { data: null }],
      whatsappConnection: { data: { id: 'wac-1' } }, // Meta connection present → uses WhatsAppService
      executedStep: { data: { step_order: 1 } },
      currentEnrollment: { data: { current_step: 1 } },
      nextStep: { data: { step_order: 2 } },
    });

    const result = await executeActivity(whatsappInput);

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.interactionId).toBe('int-wa-2');
    expect(mockSendWhatsApp).toHaveBeenCalledWith(
      ORG_ID,
      { to: '5511999887766', body: 'Olá, tudo bem?' },
      mockSupabase,
    );
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('manualSend: registra como enviado sem disparar pela API nem debitar crédito', async () => {
    wireMocks({
      // idempotency → null, insert → { id }
      interactions: [{ data: null }, { data: { id: 'int-wa-manual' } }],
      whatsappConnection: { data: { id: 'wac-1' } },
    });

    const result = await executeActivity({ ...whatsappInput, manualSend: true });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.interactionId).toBe('int-wa-manual');
    }
    expect(mockCheckAndDeductCredit).not.toHaveBeenCalled();
    expect(mockSendWhatsApp).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
    // Avança a cadência normalmente
    expect(mockSupabase.rpc).toHaveBeenCalledWith(
      'advance_enrollment_after_step',
      expect.objectContaining({ p_enrollment_id: ENROLLMENT_ID, p_executed_step_id: STEP_ID }),
    );
  });

  it('manualSend: grava metadata.manual_send=true na interaction do canal do passo', async () => {
    const insertChain = createChainMock({ data: { id: 'int-wa-manual-2' } });
    let interactionsCall = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'organization_members') return orgMemberChain();
      if (table === 'interactions') {
        interactionsCall += 1;
        return interactionsCall === 1 ? createChainMock({ data: null }) : insertChain;
      }
      return createChainMock({ data: null });
    });

    const result = await executeActivity({ ...whatsappInput, manualSend: true });

    expect(result.success).toBe(true);
    expect(insertChain.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'whatsapp',
        type: 'sent',
        metadata: expect.objectContaining({ manual_send: true }),
      }),
    );
  });

  it('manualSend: não exige destinatário', async () => {
    wireMocks({ interactions: [{ data: null }, { data: { id: 'int-wa-manual-3' } }] });

    const result = await executeActivity({ ...whatsappInput, to: '', manualSend: true });

    expect(result.success).toBe(true);
    expect(mockSendWhatsApp).not.toHaveBeenCalled();
  });

  it('should return error and mark interaction failed when WhatsApp send fails', async () => {
    mockCheckAndDeductCredit.mockResolvedValue({
      allowed: true,
      used: 100,
      limit: 500,
      isOverage: false,
    });

    mockSendWhatsApp.mockResolvedValue({
      success: false,
      error: 'Connection not found',
    });

    wireMocks({
      interactions: [{ data: null }, { data: { id: 'int-wa-3' } }, { data: null }],
      whatsappConnection: { data: { id: 'wac-1' } }, // Meta connection → WhatsAppService used
    });

    const result = await executeActivity(whatsappInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('Connection not found');
    }
  });
});

// ---------------------------------------------------------------------------
// Envio manual respeita o bloqueio de contato (A: compor, B: "Enviado manualmente")
// ---------------------------------------------------------------------------

describe('executeActivity — guarda de envio manual', () => {
  const blocked = (over: Record<string, unknown> = {}) => ({
    status: 'blocked',
    reason: 'contact_hold',
    code: 'CONTACT_BLOCKED',
    message: 'Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi enviado.',
    ownLead: true,
    ...over,
  });

  /** Quantas vezes o código tentou gravar/atualizar `interactions` (a leitura de idempotência não conta). */
  function interactionWrites() {
    return mockFrom.mock.results
      .map((r, i) => ({ table: mockFrom.mock.calls[i]![0] as string, chain: r.value as Record<string, ReturnType<typeof vi.fn>> }))
      .filter((c) => c.table === 'interactions')
      .filter((c) => c.chain.insert?.mock.calls.length || c.chain.update?.mock.calls.length);
  }
  /** Filtros `eq` usados no UPDATE da inscrição (prova o escopo da pausa). */
  function pauseFilters(): Array<[string, unknown]> {
    return mockFrom.mock.results
      .map((r, i) => ({ table: mockFrom.mock.calls[i]![0] as string, chain: r.value as Record<string, ReturnType<typeof vi.fn>> }))
      .filter((c) => c.table === 'cadence_enrollments' && c.chain.update?.mock.calls.length)
      .flatMap((c) => c.chain.eq!.mock.calls as Array<[string, unknown]>);
  }
  function enrollmentPauses() {
    return mockFrom.mock.results
      .map((r, i) => ({ table: mockFrom.mock.calls[i]![0] as string, chain: r.value as Record<string, ReturnType<typeof vi.fn>> }))
      .filter((c) => c.table === 'cadence_enrollments' && c.chain.update?.mock.calls.length)
      .map((c) => c.chain.update!.mock.calls[0]![0]);
  }

  beforeEach(() => {
    resetMocks();
    mockSendEmail.mockReset();
    mockSendWhatsApp.mockReset();
    mockCheckAndDeductCredit.mockReset();
  });

  it.each([
    ['compor e-mail', baseInput],
    ['compor WhatsApp', whatsappInput],
    ['"Enviado manualmente" e-mail', { ...baseInput, manualSend: true }],
    ['"Enviado manualmente" WhatsApp', { ...whatsappInput, manualSend: true }],
  ])('%s bloqueado: NADA é gravado nem enviado e a inscrição é pausada sem data', async (_name, input) => {
    wireMocks({ interactions: [{ data: null }, { data: { id: 'int-1' } }] });
    mockCheckManualSend.mockResolvedValue(blocked());

    const result = await executeActivity(input);

    expect(result).toEqual({ success: false, error: 'Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi enviado.', code: 'CONTACT_BLOCKED' });
    expect(interactionWrites()).toHaveLength(0);
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockSendWhatsApp).not.toHaveBeenCalled();
    expect(mockCheckAndDeductCredit).not.toHaveBeenCalled();
    expect(mockSupabase.rpc).not.toHaveBeenCalledWith('advance_enrollment_after_step', expect.anything());
    expect(enrollmentPauses()).toEqual([{ status: 'paused', scheduled_start_at: null }]);
    expect(mockLogLeadEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ event: 'cadence_paused', leadId: LEAD_ID, metadata: expect.objectContaining({ enrollment_id: ENROLLMENT_ID, manual: true }) }));
  });

  it('o guarda recebe a org da SESSÃO (não a do input), o destino, o passo de cadência e o registro manual', async () => {
    wireMocks({ interactions: [{ data: null }, { data: null }] });
    await executeActivity({ ...whatsappInput, manualSend: true, orgId: ORG_ID });
    expect(mockCheckManualSend).toHaveBeenCalledWith({
      orgId: 'org-1', // a do membro logado, não ORG_ID do input
      leadId: LEAD_ID,
      channel: 'whatsapp',
      destination: '5511999887766',
      purpose: 'cadence',
      cadenceId: CADENCE_ID,
      registerOnly: true,
    });
  });

  it('descadastro de e-mail: mesmo caminho (pausa, nada gravado)', async () => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue(blocked({ reason: 'email_suppressed', message: 'Envio bloqueado: este e-mail pediu descadastro. Nada foi enviado.' }));
    const result = await executeActivity(baseInput);
    expect(result).toMatchObject({ success: false, code: 'CONTACT_BLOCKED', error: 'Envio bloqueado: este e-mail pediu descadastro. Nada foi enviado.' });
    expect(enrollmentPauses()).toHaveLength(1);
    expect(interactionWrites()).toHaveLength(0);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('[M3] a pausa é escopada pela org da SESSÃO (além de inscrição, lead, cadência e status ativo)', async () => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue(blocked());
    await executeActivity({ ...baseInput, orgId: ORG_ID });
    const f = pauseFilters();
    expect(f).toContainEqual(['org_id', 'org-1']); // da sessão, não ORG_ID do input
    expect(f).toContainEqual(['id', ENROLLMENT_ID]);
    expect(f).toContainEqual(['lead_id', LEAD_ID]);
    expect(f).toContainEqual(['cadence_id', CADENCE_ID]);
    expect(f).toContainEqual(['status', 'active']);
    expect(f).not.toContainEqual(['org_id', ORG_ID]);
  });

  it.each(['contact_hold', 'prospecting_hold'])('[M1] %s de OUTRO lead no mesmo telefone/e-mail: barra o envio mas NÃO pausa a inscrição', async (reason) => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue(blocked({ reason, ownLead: false }));
    const result = await executeActivity(whatsappInput);
    expect(result).toMatchObject({ success: false, code: 'CONTACT_BLOCKED' });
    expect(enrollmentPauses()).toHaveLength(0);
    expect(mockLogLeadEvent).not.toHaveBeenCalled();
    expect(interactionWrites()).toHaveLength(0);
    expect(mockSendWhatsApp).not.toHaveBeenCalled();
  });

  it.each(['contact_hold', 'prospecting_hold'])('[M1] %s do PRÓPRIO lead: barra e pausa', async (reason) => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue(blocked({ reason, ownLead: true }));
    expect(await executeActivity(whatsappInput)).toMatchObject({ success: false, code: 'CONTACT_BLOCKED' });
    expect(enrollmentPauses()).toEqual([{ status: 'paused', scheduled_start_at: null }]);
  });

  it('[M1] descadastro do próprio destino pausa como antes (mesmo sem ownLead)', async () => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue(blocked({ reason: 'email_suppressed', ownLead: undefined }));
    await executeActivity(baseInput);
    expect(enrollmentPauses()).toHaveLength(1);
  });

  it('prospeccao (já respondeu/reunião): a cadência para, inscrição pausada', async () => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue(blocked({ reason: 'prospecting_hold' }));
    expect((await executeActivity(whatsappInput))).toMatchObject({ success: false, code: 'CONTACT_BLOCKED' });
    expect(enrollmentPauses()).toHaveLength(1);
  });

  it('modo teste: nada gravado, NÃO pausa (o passo continua pendente) e o código é próprio', async () => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue(blocked({ reason: 'test_mode', code: 'TEST_MODE_BLOCKED', message: 'Esta cadência está em modo teste: só envia para números e e-mails da equipe. Nada foi enviado.' }));
    const result = await executeActivity(baseInput);
    expect(result).toMatchObject({ success: false, code: 'TEST_MODE_BLOCKED' });
    expect(enrollmentPauses()).toHaveLength(0);
    expect(interactionWrites()).toHaveLength(0);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('falha ao conferir: FALHA FECHADA — nada gravado/enviado, não pausa, atividade volta à fila', async () => {
    wireMocks({ interactions: [{ data: null }] });
    mockCheckManualSend.mockResolvedValue({ status: 'error', code: 'SEND_CHECK_FAILED', message: 'Não foi possível conferir se este contato pode receber mensagens. Nada foi enviado. Tente de novo em instantes.' });
    const result = await executeActivity(whatsappInput);
    expect(result).toMatchObject({ success: false, code: 'SEND_CHECK_FAILED' });
    expect(enrollmentPauses()).toHaveLength(0);
    expect(interactionWrites()).toHaveLength(0);
    expect(mockSendWhatsApp).not.toHaveBeenCalled();
  });

  it('idempotência intacta: passo já executado reconcilia sem consultar o guarda', async () => {
    wireMocks({ interactions: [{ data: { id: 'existing-int' } }] });
    const result = await executeActivity(baseInput);
    expect(result.success).toBe(true);
    expect(mockCheckManualSend).not.toHaveBeenCalled();
  });

  it('canais sem envio externo (ligação, pesquisa) não passam pelo guarda', async () => {
    wireMocks({ interactions: [{ data: null }, { data: null }, { data: { id: 'int-9' } }] }); // idempotência, reuso de ligação, insert
    const result = await executeActivity({ ...baseInput, channel: 'phone', to: '' });
    expect(result.success).toBe(true);
    expect(mockCheckManualSend).not.toHaveBeenCalled();
  });

  it('liberado: o fluxo atual segue (grava, envia e avança)', async () => {
    mockSendEmail.mockResolvedValue({ success: true, messageId: 'm-1', threadId: 't-1', rfcMessageId: 'r-1' });
    wireMocks({ interactions: [{ data: null }, { data: { id: 'int-1' } }, { data: null }] });
    const result = await executeActivity(baseInput);
    expect(result).toEqual({ success: true, data: { interactionId: 'int-1' } });
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    expect(enrollmentPauses()).toHaveLength(0);
  });
});
