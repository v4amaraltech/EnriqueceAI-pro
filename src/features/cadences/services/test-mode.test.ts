import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type RecordedQuery,
  createFakeSupabase,
} from '@/features/whatsapp-auto-send/services/test-helpers';
import { resolveUserEmails } from '@/lib/auth/user-directory';

import { checkTestSend, loadTestCadences, refuseTestCadence } from './test-mode';

vi.mock('@/lib/auth/user-directory', () => ({ resolveUserEmails: vi.fn() }));

const MISSING = { message: 'column cadences.test_mode does not exist', code: '42703' };

interface State {
  cadence?: unknown;
  cadenceError?: { message: string; code?: string };
  membersError?: boolean;
  phones?: Array<string | null>;
}

function database(s: State = {}) {
  return createFakeSupabase((q: RecordedQuery) => {
    if (q.table === 'cadences') {
      if (s.cadenceError) return { error: s.cadenceError };
      return { data: 'cadence' in s ? s.cadence : { test_mode: true } };
    }
    if (q.table === 'organization_members') {
      return s.membersError
        ? { error: { message: 'timeout' } }
        : { data: [{ user_id: 'u1' }, { user_id: 'u2' }] };
    }
    if (q.table === 'whatsapp_instances') {
      return { data: (s.phones ?? []).map((phone) => ({ phone })) };
    }
    return {};
  });
}

const check = (
  destination: string | null,
  channel: 'email' | 'whatsapp' = 'email',
  s: State = {},
) =>
  checkTestSend(database(s).client, { orgId: 'org-1', cadenceId: 'cad-1', channel, destination });

beforeEach(() => {
  vi.mocked(resolveUserEmails).mockResolvedValue(
    new Map([
      ['u1', 'Gestor@Equipe.com'],
      ['u2', 'sdr@equipe.com'],
    ]),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('checkTestSend', () => {
  it('cadência fora do modo teste: libera sem ler a equipe', async () => {
    const db = database({ cadence: { test_mode: false } });
    const result = await checkTestSend(db.client, {
      orgId: 'org-1',
      cadenceId: 'cad-1',
      channel: 'email',
      destination: 'lead@acme.com',
    });
    expect(result).toEqual({ status: 'allow' });
    expect(db.queries.map((q) => q.table)).toEqual(['cadences']);
  });

  it('antes da migration: libera', async () => {
    expect(await check('lead@acme.com', 'email', { cadenceError: MISSING })).toEqual({
      status: 'allow',
    });
  });

  it.each([
    ['erro de leitura', { cadenceError: { message: 'timeout', code: '57014' } }],
    ['cadência não encontrada', { cadence: null }],
    ['erro ao ler os membros', { membersError: true }],
  ])('%s: não dá para saber', async (_caso, s) => {
    expect((await check('lead@acme.com', 'email', s)).status).toBe('error');
  });

  it.each(['gestor@equipe.com', ' SDR@Equipe.com '])('e-mail da equipe libera: %s', async (to) => {
    expect((await check(to)).status).toBe('allow');
  });

  it.each([
    'lead@acme.com',
    'sdr@equipe.com, lead@acme.com',
    'Lead <sdr@equipe.com>',
    'sdr@equipe.com.br',
    '',
    null,
  ])('destino fora da lista não recebe: %s', async (to) => {
    expect((await check(to)).status).toBe('blocked');
  });

  it('membro sem e-mail resolvido e destino não achado: erro, não "bloqueado"', async () => {
    vi.mocked(resolveUserEmails).mockResolvedValue(new Map([['u1', 'gestor@equipe.com']]));
    expect((await check('sdr@equipe.com')).status).toBe('error');
    expect((await check('gestor@equipe.com')).status).toBe('allow');
  });

  const team = { phones: ['5511900000001', null] };

  it.each(['11900000001', '+55 (11) 90000-0001', '551100000001'])(
    'número da equipe libera: %s',
    async (to) => {
      expect((await check(to, 'whatsapp', team)).status).toBe('allow');
    },
  );

  it.each(['11900000002', '21900000001', '900000001', '1234', null])(
    'número fora da lista não recebe: %s',
    async (to) => {
      expect((await check(to, 'whatsapp', team)).status).toBe('blocked');
    },
  );
});

describe('quem pode inscrever', () => {
  const rows = [
    { id: 'cad-1', test_mode: true },
    { id: 'cad-2', test_mode: false },
  ];

  it('lista só as de teste; antes da migration, nenhuma e `available` falso', async () => {
    const found = await loadTestCadences(database({ cadence: rows }).client, 'org-1');
    expect([...found.ids]).toEqual(['cad-1']);
    const before = await loadTestCadences(database({ cadenceError: MISSING }).client, 'org-1');
    expect(before).toMatchObject({ available: false, error: null });
    expect(before.ids.size).toBe(0);
  });

  it.each([
    ['sdr', 'cad-1', 'FORBIDDEN'],
    [undefined, 'cad-1', 'FORBIDDEN'],
    ['manager', 'cad-1', null],
    ['sdr', 'cad-2', null],
  ])('papel %s na %s', async (role, cadenceId, code) => {
    const db = database({ cadence: rows });
    const refusal = await refuseTestCadence(db.client, 'org-1', cadenceId, role);
    expect(refusal?.code ?? null).toBe(code);
  });

  it('não dá para conferir: recusa', async () => {
    const db = database({ cadenceError: { message: 'timeout' } });
    expect(await refuseTestCadence(db.client, 'org-1', 'cad-1', 'sdr')).toMatchObject({
      code: 'TEST_MODE_CHECK_FAILED',
    });
  });
});
