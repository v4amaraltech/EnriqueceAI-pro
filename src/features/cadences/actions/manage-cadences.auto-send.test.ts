import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@/features/whatsapp-auto-send/services/test-helpers';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';

import { loadAutoSend } from '../services/auto-send';
import { enrollLeads, switchLeadsCadence } from './manage-cadences';

vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/features/leads/actions/log-lead-event', () => ({
  logLeadEvent: vi.fn(),
  logLeadEventBulk: vi.fn(),
}));
vi.mock('../services/auto-send', () => ({ loadAutoSend: vi.fn() }));

const AUTO = { email: true, whatsapp: false, firstStep: 1, immediate: true };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `L${i}`);

let db: ReturnType<typeof createFakeSupabase>;
const writes = () => db.queries.filter((q) => q.op !== 'select');
const sends = (on: boolean, error: string | null = null) =>
  vi.mocked(loadAutoSend).mockResolvedValue({ byId: new Map(on ? [['cad', AUTO]] : []), error });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db = createFakeSupabase((q) => {
    if (q.table === 'cadences') {
      return { data: { id: 'cad', name: 'C', status: 'active', type: 'auto_email' } };
    }
    if (q.table === 'leads') return { data: ids(60).map((id) => ({ id })) };
    return { data: [] };
  });
  vi.mocked(getAuthOrgIdResult).mockResolvedValue({
    success: true,
    data: { orgId: 'org-1', userId: 'u1', role: 'manager', supabase: db.client },
  } as never);
  sends(true);
});

const operations = [
  [
    'inscrever',
    (leads: string[], confirmAutoSend?: boolean) =>
      enrollLeads('cad', leads, 'active', { confirmAutoSend }),
  ],
  [
    'trocar cadência',
    (leads: string[], confirmAutoSend?: boolean) =>
      switchLeadsCadence('cad', leads, { confirmAutoSend }),
  ],
] as const;

describe.each(operations)('trava de envio automático ao %s', (_nome, run) => {
  it('sem confirmação: recusa sem escrever nada', async () => {
    const result = await run(ids(2));
    expect(result).toMatchObject({ success: false, code: 'AUTO_SEND_NOT_CONFIRMED' });
    expect(writes()).toEqual([]);
  });

  it('51 leads: recusa mesmo confirmado e sendo gestor, sem escrever nada', async () => {
    const result = await run(ids(51), true);
    expect(result).toMatchObject({ success: false, code: 'AUTO_SEND_LIMIT' });
    if (!result.success) expect(result.error).toContain('no máximo 50 leads');
    expect(writes()).toEqual([]);
  });

  it('50 confirmados: inscreve', async () => {
    const result = await run(ids(50), true);
    expect(result.success && result.data.enrolled).toBe(50);
  });

  it('não dá para conferir: recusa sem escrever nada', async () => {
    sends(false, 'boom');
    expect(await run(ids(1), true)).toMatchObject({ code: 'AUTO_SEND_CHECK_FAILED' });
    expect(writes()).toEqual([]);
  });

  it('cadência que não envia sozinha: sem confirmação e sem teto', async () => {
    sends(false);
    const result = await run(ids(60));
    expect(result.success && result.data.enrolled).toBe(60);
  });
});

describe('inscrição com início agendado', () => {
  const when = '2026-03-02T12:00:00.000Z';
  const enroll = () =>
    enrollLeads('cad', ['L1'], 'paused', { confirmAutoSend: true, scheduledStartAt: when });
  const enrollmentWrites = () => writes().filter((q) => q.table === 'cadence_enrollments');
  const inserted = () => enrollmentWrites().find((q) => q.op === 'insert')!.payload;

  it('nasce pausada e com a data no mesmo insert', async () => {
    await enroll();
    expect(inserted()).toMatchObject({ status: 'paused', scheduled_start_at: when });
  });

  it('a data manda mesmo se pedirem "active"', async () => {
    await enrollLeads('cad', ['L1'], 'active', { confirmAutoSend: true, scheduledStartAt: when });
    expect(inserted()).toMatchObject({ status: 'paused', scheduled_start_at: when });
  });

  it('insert que falha: nada fica inscrito nem é ativado depois', async () => {
    db = createFakeSupabase((q) => {
      if (q.table === 'cadences') return { data: { id: 'cad', name: 'C', status: 'active' } };
      if (q.table === 'leads') return { data: [{ id: 'L1' }] };
      if (q.table === 'cadence_enrollments' && q.op === 'insert')
        return { error: { message: 'x' } };
      return { data: [] };
    });
    vi.mocked(getAuthOrgIdResult).mockResolvedValue({
      success: true,
      data: { orgId: 'org-1', userId: 'u1', role: 'sdr', supabase: db.client },
    } as never);
    const result = await enroll();
    expect(result.success && result.data.enrolled).toBe(0);
    expect(enrollmentWrites().filter((q) => q.op === 'insert')).toHaveLength(1);
    expect(JSON.stringify(enrollmentWrites().map((q) => q.payload))).not.toContain('"active"');
  });

  it('sem data: igual a antes', async () => {
    await enrollLeads('cad', ['L1'], 'active', { confirmAutoSend: true });
    expect(inserted()).toMatchObject({ status: 'active' });
    expect(inserted()).not.toHaveProperty('scheduled_start_at');
  });
});
