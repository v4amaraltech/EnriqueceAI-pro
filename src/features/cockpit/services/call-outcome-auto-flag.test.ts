import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createServiceRoleClient } from '@/lib/supabase/service';

import { makeAutoDialClient, type AutoDialDb, type Row } from './auto-dial.testkit';
import { CALL_OUTCOME_AUTO_FLAG, isCallOutcomeAutoEnabled } from './call-outcome-auto-flag';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));

const ORG = 'org-1';
const OTHER_ORG = 'org-2';
const USER = 'user-1';
const scope = { orgId: ORG, userId: USER };
const row = (key: string, over: Row = {}): Row => ({ key, enabled: false, allow_org_ids: [ORG], allow_user_ids: [], ...over });

function flagsByKey(rows: Row[], fail = false) {
  const db: AutoDialDb = { tables: { app_flags: rows }, failReads: new Set(fail ? ['app_flags'] : []), reads: [], writes: [], rpc: vi.fn() };
  const base = makeAutoDialClient(db);
  const client = {
    ...base,
    from: (t: string) => {
      const b = base.from(t) as Record<string, unknown>;
      let key: unknown;
      const origEq = b.eq as (c: string, v: unknown) => unknown;
      b.eq = (c: string, v: unknown) => {
        if (c === 'key') key = v;
        return origEq(c, v);
      };
      const origThen = b.then as (ok: (v: { data: Row[] }) => unknown, ko: (e: unknown) => unknown) => Promise<unknown>;
      b.then = (ok: (v: { data: Row[] }) => unknown, ko: (e: unknown) => unknown) => origThen((r) => ok({ ...r, data: (r.data ?? []).filter((x) => x.key === key) }), ko);
      return b;
    },
  };
  vi.mocked(createServiceRoleClient).mockReturnValue(client as never);
}

const motor = [row('call_cockpit_outcomes'), row('cockpit_auto_dial')];

beforeEach(() => vi.clearAllMocks());

describe('flag call_outcome_auto_v1', () => {
  it('o nome é o combinado', () => {
    expect(CALL_OUTCOME_AUTO_FLAG).toBe('call_outcome_auto_v1');
  });

  it('linha ausente = desligada (mesmo com o motor ligado)', async () => {
    flagsByKey(motor);
    expect(await isCallOutcomeAutoEnabled(scope)).toBe(false);
  });

  it('erro de leitura = desligada', async () => {
    flagsByKey([...motor, row(CALL_OUTCOME_AUTO_FLAG)], true);
    expect(await isCallOutcomeAutoEnabled(scope)).toBe(false);
  });

  it('exige o motor do Cockpit ligado', async () => {
    flagsByKey([row(CALL_OUTCOME_AUTO_FLAG)]);
    expect(await isCallOutcomeAutoEnabled(scope)).toBe(false);
    flagsByKey([row(CALL_OUTCOME_AUTO_FLAG), row('call_cockpit_outcomes')]);
    expect(await isCallOutcomeAutoEnabled(scope)).toBe(false);
  });

  it('liga só para a org em allow_org_ids', async () => {
    flagsByKey([...motor, row(CALL_OUTCOME_AUTO_FLAG)]);
    expect(await isCallOutcomeAutoEnabled(scope)).toBe(true);
    expect(await isCallOutcomeAutoEnabled({ orgId: OTHER_ORG, userId: 'x' })).toBe(false);
  });

  it('sem escopo (nenhuma org) não liga', async () => {
    flagsByKey([...motor, row(CALL_OUTCOME_AUTO_FLAG)]);
    expect(await isCallOutcomeAutoEnabled(undefined)).toBe(false);
  });
});
