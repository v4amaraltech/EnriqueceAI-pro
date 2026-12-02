import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockSupabaseFrom, resetMocks } from '@tests/mocks/supabase';
const mockFrom = mockSupabaseFrom as any;

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() =>
    Promise.resolve({ from: mockFrom }),
  ),
}));

vi.mock('@/lib/auth/require-auth', () => ({
  requireAuth: vi.fn(() => Promise.resolve({ id: 'user-1', email: 'test@test.com' })),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/supabase/service', () => ({
  createServiceRoleClient: vi.fn(),
}));

const mockCreateNotifications = vi.fn().mockResolvedValue(undefined);
const mockCreateNotification = vi.fn().mockResolvedValue(undefined);
vi.mock('@/features/notifications/services/notification.service', () => ({
  createNotificationsForOrgMembers: (...args: unknown[]) => mockCreateNotifications(...args),
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

const mockEnrollLeads = vi.fn();
vi.mock('@/features/cadences/actions/manage-cadences', () => ({
  enrollLeads: (...args: unknown[]) => mockEnrollLeads(...args),
}));

const mockEnrichLeadAction = vi.fn();
vi.mock('./enrich-lead', () => ({
  enrichLeadAction: (...args: unknown[]) => mockEnrichLeadAction(...args),
}));

const mockLoadCadenceAutoSend = vi.fn();
vi.mock('@/features/cadences/services/auto-send', () => ({
  loadCadenceAutoSend: (...args: unknown[]) => mockLoadCadenceAutoSend(...args),
}));

const mockRefuseTestCadence = vi.fn();
vi.mock('@/features/cadences/services/test-mode', () => ({
  refuseTestCadence: (...args: unknown[]) => mockRefuseTestCadence(...args),
}));

import { revalidatePath } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { applyFitScores } from '../services/apply-fit-score.service';
import { createLead } from './create-lead';

vi.mock('../services/apply-fit-score.service', () => ({ applyFitScores: vi.fn() }));

// --- Chain helpers ---

function makeOrgMemberChain(orgId: string | null) {
  const singleMock = vi.fn().mockResolvedValue({ data: orgId ? { org_id: orgId } : null });
  const eqStatusMock = vi.fn().mockReturnValue({ single: singleMock });
  const eqUserMock = vi.fn().mockReturnValue({ eq: eqStatusMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqUserMock });
  return { select: selectMock };
}

function makeAssigneeChain(found: boolean) {
  const singleMock = vi.fn().mockResolvedValue({ data: found ? { user_id: 'user-2' } : null });
  const eqStatusMock = vi.fn().mockReturnValue({ single: singleMock });
  const eqOrgMock = vi.fn().mockReturnValue({ eq: eqStatusMock });
  const eqUserMock = vi.fn().mockReturnValue({ eq: eqOrgMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqUserMock });
  return { select: selectMock };
}

function makeInsertChain(leadId: string | null, error: { message: string } | null = null) {
  const singleMock = vi.fn().mockResolvedValue({
    data: leadId ? { id: leadId } : null,
    error,
  });
  const selectMock = vi.fn().mockReturnValue({ single: singleMock });
  const insertMock = vi.fn().mockReturnValue({ select: selectMock });
  return { insert: insertMock };
}

function makeSubscriptionChain(planId: string | null) {
  const maybeSingleMock = vi.fn().mockResolvedValue({ data: planId ? { plan_id: planId } : null });
  const eqOrgMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqOrgMock });
  return { select: selectMock };
}

function makePlanChain(maxLeads: number) {
  const singleMock = vi.fn().mockResolvedValue({ data: { max_leads: maxLeads } });
  const eqIdMock = vi.fn().mockReturnValue({ single: singleMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqIdMock });
  return { select: selectMock };
}

function makeLeadCountChain(count: number) {
  const isMock = vi.fn().mockResolvedValue({ count });
  const eqOrgMock = vi.fn().mockReturnValue({ is: isMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqOrgMock });
  return { select: selectMock };
}

function makeDuplicateCheckChain(existing: { id: string; first_name: string; last_name: string | null } | null) {
  const maybeSingleMock = vi.fn().mockResolvedValue({ data: existing });
  const isMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
  const ilikeEmailMock = vi.fn().mockReturnValue({ is: isMock });
  const eqOrgMock = vi.fn().mockReturnValue({ ilike: ilikeEmailMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqOrgMock });
  return { select: selectMock };
}

// Phone duplicate check: select → eq(org_id) → is(deleted_at) → not(telefone,is,null)
// (awaited array; a comparação por dígitos é feita em JS na action)
function makePhoneCheckChain(existing: Array<{ id: string; telefone: string | null; first_name: string | null; last_name: string | null }> = []) {
  const notMock = vi.fn().mockResolvedValue({ data: existing });
  const isMock = vi.fn().mockReturnValue({ not: notMock });
  const eqOrgMock = vi.fn().mockReturnValue({ is: isMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqOrgMock });
  return { select: selectMock };
}

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
const CADENCE_UUID = '660e8400-e29b-41d4-a716-446655440000';

const validInput = {
  first_name: 'João',
  last_name: 'Silva',
  email: 'joao@empresa.com',
  telefone: '11999999999',
  empresa: 'Acme Ltda',
  job_title: 'Gerente Comercial',
  segmento: 'Tecnologia',
  lead_source: 'outbound',
  assigned_to: VALID_UUID,
};

describe('createLead', () => {
  beforeEach(() => {
    resetMocks();
    mockCreateNotifications.mockClear();
    mockEnrollLeads.mockClear();
    mockRefuseTestCadence.mockReset().mockResolvedValue(null);
    mockLoadCadenceAutoSend.mockReset().mockResolvedValue({ autoSend: null, error: null });
    mockEnrollLeads.mockResolvedValue({ success: true, data: { enrolled: 1, errors: [] } });
    mockEnrichLeadAction.mockResolvedValue({ success: true, data: undefined });
    // As checagens de duplicata rodam com service role (para ver a org inteira,
    // não só os leads visíveis sob RLS). Aponta o service client para o mesmo
    // mockFrom, preservando a sequência de callCount dos testes.
    vi.mocked(createServiceRoleClient).mockReturnValue({ from: mockFrom } as never);
  });

  it('should create a lead with all required fields', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null); // skip limit check
      if (callCount === 3) return makeAssigneeChain(true);
      if (callCount === 4) return makeDuplicateCheckChain(null);
      if (callCount === 5) return makePhoneCheckChain();
      return makeInsertChain('new-lead-id');
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.id).toBe('new-lead-id');
    }
    expect(revalidatePath).toHaveBeenCalledWith('/leads');
    expect(applyFitScores).toHaveBeenCalledWith(expect.anything(), 'org-1', ['new-lead-id']);
    // Enrichment via CNPJ is only triggered for CSV imports, not manual creation
    expect(mockEnrichLeadAction).not.toHaveBeenCalled();
    expect(mockEnrollLeads).not.toHaveBeenCalled();
  });

  describe('cadência que envia sozinha', () => {
    const inserts = vi.fn();
    beforeEach(() => {
      inserts.mockClear();
      let callCount = 0;
      mockFrom.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return makeOrgMemberChain('org-1');
        if (callCount === 2) return makeSubscriptionChain(null);
        if (callCount === 3) return makeAssigneeChain(true);
        if (callCount === 4) return makeDuplicateCheckChain(null);
        if (callCount === 5) return makePhoneCheckChain();
        inserts();
        return makeInsertChain('new-lead-id');
      });
    });

    it.each([
      ['sem confirmação', { autoSend: { email: true }, error: null }, 'Confirme o envio'],
      ['sem conseguir conferir', { autoSend: null, error: 'boom' }, 'Não foi possível conferir'],
    ])('%s: recusa antes de criar o lead', async (_caso, check, message) => {
      mockLoadCadenceAutoSend.mockResolvedValue(check);
      const result = await createLead({ ...validInput, cadence_id: CADENCE_UUID });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error).toContain(message);
      expect(inserts).not.toHaveBeenCalled();
      expect(mockEnrollLeads).not.toHaveBeenCalled();
    });

    it('confirmado no formulário: cria e inscreve com a confirmação', async () => {
      mockLoadCadenceAutoSend.mockResolvedValue({ autoSend: { email: true }, error: null });
      const result = await createLead({
        ...validInput,
        cadence_id: CADENCE_UUID,
        confirm_auto_send: true,
      });
      expect(result.success).toBe(true);
      expect(mockEnrollLeads).toHaveBeenCalledWith(CADENCE_UUID, ['new-lead-id'], 'active', {
        confirmAutoSend: true,
      });
    });
  });

  it('cadência de teste e quem não é gestor: recusa antes de criar o lead', async () => {
    mockRefuseTestCadence.mockResolvedValue({ success: false, error: 'Só o gestor.', code: 'FORBIDDEN' });
    mockFrom.mockImplementation(() => {
      const call = mockFrom.mock.calls.length;
      if (call === 1) return makeOrgMemberChain('org-1');
      if (call === 2) return makeSubscriptionChain(null);
      if (call === 3) return makeAssigneeChain(true);
      if (call === 4) return makeDuplicateCheckChain(null);
      return makePhoneCheckChain();
    });
    mockFrom.mockClear();
    const result = await createLead({ ...validInput, cadence_id: CADENCE_UUID });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toBe('Só o gestor. O lead não foi criado.');
    expect(mockFrom).toHaveBeenCalledTimes(5);
    expect(mockEnrollLeads).not.toHaveBeenCalled();
  });

  it('should enroll in cadence with immediate mode', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      if (callCount === 3) return makeAssigneeChain(true);
      if (callCount === 4) return makeDuplicateCheckChain(null);
      if (callCount === 5) return makePhoneCheckChain();
      return makeInsertChain('new-lead-id');
    });

    const result = await createLead({
      ...validInput,
      cadence_id: CADENCE_UUID,
      enrollment_mode: 'immediate',
    });

    expect(result.success).toBe(true);
    expect(mockEnrollLeads).toHaveBeenCalledWith(CADENCE_UUID, ['new-lead-id'], 'active', {
      confirmAutoSend: false,
    });
  });

  describe('início agendado', () => {
    const scheduledDate = '2026-03-01T09:00:00.000Z';
    const updateMock = vi.fn();
    const scheduled = () =>
      createLead({
        ...validInput,
        cadence_id: CADENCE_UUID,
        enrollment_mode: 'scheduled',
        scheduled_start: scheduledDate,
      });

    beforeEach(() => {
      updateMock.mockClear();
      let callCount = 0;
      mockFrom.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return makeOrgMemberChain('org-1');
        if (callCount === 2) return makeSubscriptionChain(null);
        if (callCount === 3) return makeAssigneeChain(true);
        if (callCount === 4) return makeDuplicateCheckChain(null);
        if (callCount === 5) return makePhoneCheckChain();
        if (callCount === 6) return makeInsertChain('new-lead-id');
        return { update: updateMock };
      });
    });

    it('a inscrição já nasce pausada com a data, sem gravar nada depois', async () => {
      const result = await scheduled();
      expect(result).toEqual({ success: true, data: { id: 'new-lead-id' } });
      expect(mockEnrollLeads).toHaveBeenCalledTimes(1);
      expect(mockEnrollLeads).toHaveBeenCalledWith(CADENCE_UUID, ['new-lead-id'], 'paused', {
        confirmAutoSend: false,
        scheduledStartAt: scheduledDate,
      });
      expect(updateMock).not.toHaveBeenCalled();
    });

    it.each([
      ['recusa', () => mockEnrollLeads.mockResolvedValue({ success: false, error: 'Recusado.' })],
      [
        'insert que falha',
        () =>
          mockEnrollLeads.mockResolvedValue({
            success: true,
            data: { enrolled: 0, errors: ['x'] },
          }),
      ],
      ['exceção', () => mockEnrollLeads.mockRejectedValue(new Error('boom'))],
    ])('%s: o lead fica, o usuário é avisado e não há 2ª tentativa', async (_caso, arrange) => {
      arrange();
      const result = await scheduled();
      expect(result.success && result.data.id).toBe('new-lead-id');
      expect(result.success && result.data.warning).toContain('não foi agendado');
      expect(mockEnrollLeads).toHaveBeenCalledTimes(1);
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('sem a data: recusa antes de criar o lead', async () => {
      const result = await createLead({
        ...validInput,
        cadence_id: CADENCE_UUID,
        enrollment_mode: 'scheduled',
      });
      expect(result.success).toBe(false);
      expect(mockFrom).toHaveBeenCalledTimes(5);
      expect(mockEnrollLeads).not.toHaveBeenCalled();
    });
  });

  it('should return error when org not found', async () => {
    mockFrom.mockImplementation(() => makeOrgMemberChain(null));

    const result = await createLead(validInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Organização não encontrada');
    }
  });

  it('should return error when assigned_to is not in org', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      return makeAssigneeChain(false);
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Responsável não pertence à organização');
    }
  });

  it('should return error when lead with same email already exists', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      if (callCount === 3) return makeAssigneeChain(true);
      return makeDuplicateCheckChain({ id: 'existing-id', first_name: 'Maria', last_name: 'Santos' });
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('Já existe um lead com o email');
      expect(result.error).toContain('Maria Santos');
    }
  });

  it('traduz o 23505 do índice único de email em mensagem clara (rede de segurança)', async () => {
    // A checagem passa (não vê o dup — ex.: lead de outro SDR sob RLS 'own'),
    // mas o INSERT bate no índice único org-wide. Deve virar mensagem específica,
    // não o genérico "Erro ao criar lead".
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      if (callCount === 3) return makeAssigneeChain(true);
      if (callCount === 4) return makeDuplicateCheckChain(null);
      if (callCount === 5) return makePhoneCheckChain();
      return makeInsertChain(null, { code: '23505', message: 'duplicate key value' } as never);
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Já existe um lead com este email nesta organização.');
    }
  });

  it('should return error for invalid input (missing required fields)', async () => {
    const result = await createLead({ assigned_to: VALID_UUID });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBeTruthy();
    }
  });

  it('should succeed even when enrollment fails', async () => {
    mockEnrollLeads.mockRejectedValue(new Error('Enrollment error'));

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      if (callCount === 3) return makeAssigneeChain(true);
      if (callCount === 4) return makeDuplicateCheckChain(null);
      if (callCount === 5) return makePhoneCheckChain();
      return makeInsertChain('new-lead-id');
    });

    const result = await createLead({
      ...validInput,
      cadence_id: CADENCE_UUID,
    });

    expect(result.success).toBe(true);
  });

  it('should succeed even when enrichment fails', async () => {
    mockEnrichLeadAction.mockRejectedValue(new Error('Enrichment error'));

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      if (callCount === 3) return makeAssigneeChain(true);
      if (callCount === 4) return makeDuplicateCheckChain(null);
      if (callCount === 5) return makePhoneCheckChain();
      return makeInsertChain('new-lead-id');
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(true);
  });

  it('should return error when DB insert fails', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      if (callCount === 3) return makeAssigneeChain(true);
      if (callCount === 4) return makeDuplicateCheckChain(null);
      if (callCount === 5) return makePhoneCheckChain();
      return makeInsertChain(null, { message: 'Insert failed' });
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Erro ao criar lead');
    }
  });

  it('should return LEAD_LIMIT_REACHED when max_leads exceeded', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain('plan-1');
      if (callCount === 3) return makePlanChain(100);
      return makeLeadCountChain(100); // at limit
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe('LEAD_LIMIT_REACHED');
      expect(result.error).toContain('100/100');
    }
  });

  it('should allow creation when under lead limit', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain('plan-1');
      if (callCount === 3) return makePlanChain(100);
      if (callCount === 4) return makeLeadCountChain(50); // under limit
      if (callCount === 5) return makeAssigneeChain(true);
      if (callCount === 6) return makeDuplicateCheckChain(null);
      if (callCount === 7) return makePhoneCheckChain();
      return makeInsertChain('new-lead-id');
    });

    const result = await createLead(validInput);

    expect(result.success).toBe(true);
  });

  it('should pass is_inbound flag through', async () => {
    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return makeOrgMemberChain('org-1');
      if (callCount === 2) return makeSubscriptionChain(null);
      if (callCount === 3) return makeAssigneeChain(true);
      if (callCount === 4) return makeDuplicateCheckChain(null);
      if (callCount === 5) return makePhoneCheckChain();
      return makeInsertChain('new-lead-id');
    });

    const result = await createLead({ ...validInput, is_inbound: true });

    expect(result.success).toBe(true);
  });

  describe('lead threshold alerts', () => {
    function makeServiceSupabase(existingNotification: unknown) {
      const maybeSingleMock = vi.fn().mockResolvedValue({ data: existingNotification });
      const limitMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
      const containsMock = vi.fn().mockReturnValue({ limit: limitMock });
      const ltMock = vi.fn().mockReturnValue({ contains: containsMock });
      const gteMock = vi.fn().mockReturnValue({ lt: ltMock });
      const eqTypeMock = vi.fn().mockReturnValue({ gte: gteMock });
      const eqOrgMock = vi.fn().mockReturnValue({ eq: eqTypeMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqOrgMock });
      const notifChain = { select: selectMock };
      // O service client agora atende DOIS papéis: dedup do alerta ('notifications')
      // e as checagens de duplicata ('leads'). Roteia por tabela — 'leads' segue o
      // mockFrom sequencial dos testes; 'notifications' usa a chain de dedup.
      return {
        from: vi.fn((table: string) => (table === 'notifications' ? notifChain : mockFrom(table))),
      };
    }

    it('should fire 80% threshold alert when crossing threshold', async () => {
      // 79 leads, max 100 → threshold=80. After creation: 80 → crosses
      let callCount = 0;
      mockFrom.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return makeOrgMemberChain('org-1');
        if (callCount === 2) return makeSubscriptionChain('plan-1');
        if (callCount === 3) return makePlanChain(100);
        if (callCount === 4) return makeLeadCountChain(79);
        if (callCount === 5) return makeAssigneeChain(true);
        if (callCount === 6) return makeDuplicateCheckChain(null);
        if (callCount === 7) return makePhoneCheckChain();
        return makeInsertChain('new-lead-id');
      });

      // Dedup: no existing notification
      vi.mocked(createServiceRoleClient).mockReturnValue(
        makeServiceSupabase(null) as never,
      );

      await createLead(validInput);
      await new Promise((r) => setTimeout(r, 50));

      expect(mockCreateNotifications).toHaveBeenCalledWith(
        expect.objectContaining({
          orgId: 'org-1',
          type: 'usage_limit_alert',
          metadata: expect.objectContaining({ channel: 'leads', used: 80, limit: 100 }),
          roleFilter: 'manager',
        }),
      );
    });

    it('should NOT fire alert when below threshold', async () => {
      // 50 leads, max 100 → threshold=80. After creation: 51 < 80 → no alert
      let callCount = 0;
      mockFrom.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return makeOrgMemberChain('org-1');
        if (callCount === 2) return makeSubscriptionChain('plan-1');
        if (callCount === 3) return makePlanChain(100);
        if (callCount === 4) return makeLeadCountChain(50);
        if (callCount === 5) return makeAssigneeChain(true);
        if (callCount === 6) return makeDuplicateCheckChain(null);
        if (callCount === 7) return makePhoneCheckChain();
        return makeInsertChain('new-lead-id');
      });

      await createLead(validInput);
      await new Promise((r) => setTimeout(r, 50));

      expect(mockCreateNotifications).not.toHaveBeenCalled();
    });

    it('should NOT fire alert when already above threshold', async () => {
      // 85 leads, max 100 → threshold=80. 85 >= 80 already → no crossing
      let callCount = 0;
      mockFrom.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return makeOrgMemberChain('org-1');
        if (callCount === 2) return makeSubscriptionChain('plan-1');
        if (callCount === 3) return makePlanChain(100);
        if (callCount === 4) return makeLeadCountChain(85);
        if (callCount === 5) return makeAssigneeChain(true);
        if (callCount === 6) return makeDuplicateCheckChain(null);
        if (callCount === 7) return makePhoneCheckChain();
        return makeInsertChain('new-lead-id');
      });

      await createLead(validInput);
      await new Promise((r) => setTimeout(r, 50));

      expect(mockCreateNotifications).not.toHaveBeenCalled();
    });

    it('should deduplicate: skip alert if already sent today', async () => {
      // Crosses threshold
      let callCount = 0;
      mockFrom.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return makeOrgMemberChain('org-1');
        if (callCount === 2) return makeSubscriptionChain('plan-1');
        if (callCount === 3) return makePlanChain(100);
        if (callCount === 4) return makeLeadCountChain(79);
        if (callCount === 5) return makeAssigneeChain(true);
        if (callCount === 6) return makeDuplicateCheckChain(null);
        if (callCount === 7) return makePhoneCheckChain();
        return makeInsertChain('new-lead-id');
      });

      // Dedup: notification already exists
      vi.mocked(createServiceRoleClient).mockReturnValue(
        makeServiceSupabase({ id: 'existing-notif' }) as never,
      );

      await createLead(validInput);
      await new Promise((r) => setTimeout(r, 50));

      expect(mockCreateNotifications).not.toHaveBeenCalled();
    });

    it('should NOT fire alert when no subscription found', async () => {
      // No subscription → hasLimitInfo stays false → no alert
      let callCount = 0;
      mockFrom.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return makeOrgMemberChain('org-1');
        if (callCount === 2) return makeSubscriptionChain(null);
        if (callCount === 3) return makeAssigneeChain(true);
        if (callCount === 4) return makeDuplicateCheckChain(null);
        if (callCount === 5) return makePhoneCheckChain();
        return makeInsertChain('new-lead-id');
      });

      await createLead(validInput);
      await new Promise((r) => setTimeout(r, 50));

      expect(mockCreateNotifications).not.toHaveBeenCalled();
    });
  });
});
