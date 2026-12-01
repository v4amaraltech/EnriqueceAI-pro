import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchActiveCadences } from '@/features/leads/actions/fetch-active-cadences';
import {
  type RecordedQuery,
  createFakeSupabase,
} from '@/features/whatsapp-auto-send/services/test-helpers';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';

import { loadAutoSend, loadCadenceAutoSend } from '../services/auto-send';
import { TEST_MODE_QUESTION } from '../utils/test-mode';
import { activateCadence, enrollLeads, switchLeadsCadence } from './manage-cadences';
import { setCadenceTestMode } from './set-test-mode';

vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/features/leads/actions/log-lead-event', () => ({
  logLeadEvent: vi.fn(),
  logLeadEventBulk: vi.fn(),
}));
vi.mock('../services/auto-send', () => ({ loadAutoSend: vi.fn(), loadCadenceAutoSend: vi.fn() }));

const AUTO = { email: true, whatsapp: false, firstStep: 1, immediate: true };
const MISSING = { message: 'column does not exist', code: '42703' };

let db: ReturnType<typeof createFakeSupabase>;
const writes = () => db.queries.filter((q) => q.op !== 'select');

function as(role: 'manager' | 'sdr', { missingColumn = false, inTest = true } = {}) {
  db = createFakeSupabase((q: RecordedQuery) => {
    if (q.table === 'cadences') {
      if (q.op === 'update') {
        return missingColumn && 'test_mode' in (q.payload as object)
          ? { error: { message: 'x', code: 'PGRST204' } }
          : { data: { id: 'cad', status: 'active' } };
      }
      if (q.single) return { data: { id: 'cad', name: 'C', status: 'active', type: 'standard' } };
      if (missingColumn) return { error: MISSING };
      return {
        data: [
          { id: 'cad', name: 'Teste', total_steps: 2, test_mode: inTest },
          { id: 'real', name: 'Real', total_steps: 2, test_mode: false },
        ],
      };
    }
    if (q.table === 'cadence_steps') return { count: 3 };
    if (q.table === 'leads') return { data: [{ id: 'L1' }] };
    return { data: [] };
  });
  vi.mocked(getAuthOrgIdResult).mockResolvedValue({
    success: true,
    data: { orgId: 'org-1', userId: 'u1', role, supabase: db.client },
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadAutoSend).mockResolvedValue({ byId: new Map(), error: null });
  vi.mocked(loadCadenceAutoSend).mockResolvedValue({ autoSend: AUTO, error: null });
});

describe('inscrição em cadência de teste', () => {
  it.each([
    ['inscrever', () => enrollLeads('cad', ['L1'])],
    ['trocar cadência', () => switchLeadsCadence('cad', ['L1'])],
  ])('SDR ao %s: recusa sem escrever nada', async (_nome, run) => {
    as('sdr');
    expect(await run()).toMatchObject({ success: false, code: 'FORBIDDEN' });
    expect(writes()).toEqual([]);
  });

  it('gestor inscreve', async () => {
    as('manager');
    const result = await enrollLeads('cad', ['L1']);
    expect(result.success && result.data.enrolled).toBe(1);
  });

  it('SDR não vê a cadência de teste na lista; gestor vê', async () => {
    as('sdr');
    const sdr = await fetchActiveCadences();
    expect(sdr.success && sdr.data.map((c) => c.id)).toEqual(['real']);
    as('manager');
    const manager = await fetchActiveCadences();
    expect(manager.success && manager.data.map((c) => c.id)).toEqual(['cad', 'real']);
  });
});

describe('ativar cadência que envia sozinha', () => {
  const updates = () => writes().map((q) => q.payload);

  it.each([undefined, false, true])(
    'já em teste (resposta %s): não pergunta e não mexe no modo',
    async (testMode) => {
      as('manager');
      expect((await activateCadence('cad', { testMode })).success).toBe(true);
      expect(updates()).toEqual([{ status: 'active' }]);
    },
  );

  it('gestor sem responder: pergunta e não ativa', async () => {
    as('manager', { inTest: false });
    expect(await activateCadence('cad')).toMatchObject({ code: TEST_MODE_QUESTION });
    expect(writes()).toEqual([]);
  });

  it.each([true, false])('com a resposta %s: ativa gravando o modo', async (testMode) => {
    as('manager', { inTest: false });
    expect((await activateCadence('cad', { testMode })).success).toBe(true);
    expect(updates()).toEqual([{ status: 'active', test_mode: testMode }]);
  });

  it.each([
    ['cadência sem envio automático', 'manager' as const, false, null],
    ['quem não é gestor', 'sdr' as const, false, AUTO],
    ['antes da migration', 'manager' as const, true, AUTO],
  ])('%s: ativa como antes, sem pergunta', async (_caso, role, missingColumn, autoSend) => {
    as(role, { missingColumn, inTest: false });
    vi.mocked(loadCadenceAutoSend).mockResolvedValue({ autoSend, error: null });
    expect((await activateCadence('cad')).success).toBe(true);
    expect(updates()).toEqual([{ status: 'active' }]);
  });
});

describe('ligar e desligar o modo teste', () => {
  it('só o gestor', async () => {
    as('sdr');
    expect(await setCadenceTestMode('cad', false)).toMatchObject({ code: 'FORBIDDEN' });
    expect(writes()).toEqual([]);
    as('manager');
    expect((await setCadenceTestMode('cad', false)).success).toBe(true);
    expect(writes().map((q) => q.payload)).toEqual([{ test_mode: false }]);
  });

  it('antes da migration: mensagem clara', async () => {
    as('manager', { missingColumn: true });
    const result = await setCadenceTestMode('cad', true);
    expect(!result.success && result.error).toContain('ainda não está disponível');
  });
});
