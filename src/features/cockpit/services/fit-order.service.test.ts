import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@tests/mocks/postgrest-table';

import { createServiceRoleClient } from '@/lib/supabase/service';

import type { PendingActivity } from '@/features/activities/types';

import { applyCockpitFitOrder } from './fit-order.service';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));

/** Quarta, 02/12/2026, 14:00 BRT. */
const NOW = new Date('2026-12-02T17:00:00Z');
const TODAY = '2026-12-02T12:00:00Z';

function task(id: string, options: { tier?: string; fit?: number; due?: string; inbound?: boolean; lead?: string; kind?: PendingActivity['scheduledKind']; scheduled?: boolean } = {}) {
  return {
    enrollmentId: options.scheduled ? `scheduled:${id}` : id,
    stepId: id,
    nextStepDue: options.due ?? TODAY,
    scheduledKind: options.kind,
    lead: { id: options.lead ?? id, is_inbound: options.inbound ?? false, fit_score: options.fit ?? null, custom_field_values: options.tier ? { 'cf-tier': options.tier } : null },
  } as unknown as PendingActivity;
}

function database(flag: { org?: string[]; users?: string[] } | null = { org: ['org-1'] }, fields = [{ id: 'cf-tier', org_id: 'org-1', system_key: 'tier_output' }]) {
  const fake = createFakeSupabase({
    app_flags: flag ? [{ key: 'cockpit_fit_order_v1', enabled: false, allow_org_ids: flag.org ?? [], allow_user_ids: flag.users ?? [] }] : [],
    custom_fields: fields,
  });
  vi.mocked(createServiceRoleClient).mockReturnValue(fake.client as never);
}

const apply = (list: PendingActivity[]) => applyCockpitFitOrder(list, { orgId: 'org-1', userId: 'user-1' }, NOW);
const ids = async (list: PendingActivity[]) => (await apply(list)).map((a) => a.stepId);

describe('ordem da fila de tarefas por tier/fit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    database();
  });

  it('linha ausente na app_flags: devolve a mesma lista', async () => {
    database(null);
    const list = [task('a', { tier: 'Tiny' }), task('b', { tier: 'Large' })];
    expect(await apply(list)).toBe(list);
  });

  it('organização fora da lista: igual', async () => {
    database({ org: ['org-2'] });
    expect(await ids([task('a', { tier: 'Tiny' }), task('b', { tier: 'Large' })])).toEqual(['a', 'b']);
  });

  it('ordena por tier e depois fit; "Não ICP" por último; empate mantém a ordem', async () => {
    const list = [task('naoicp', { tier: 'Não ICP', fit: 99 }), task('sem'), task('small', { tier: 'Small' }), task('large', { tier: 'Large', fit: 1 }), task('large+', { tier: 'Large', fit: 5 }), task('sem2'), task('semfit', { fit: 0 })];
    expect(await ids(list)).toEqual(['large+', 'large', 'small', 'semfit', 'sem', 'sem2', 'naoicp']);
  });

  it('retorno, atrasada e inbound não saem do lugar', async () => {
    const list = [
      task('inbound', { inbound: true }),
      task('atrasada', { due: '2026-11-27T12:00:00Z' }),
      task('fraco', { tier: 'Tiny' }),
      task('retorno', { kind: 'return' }),
      task('agendada', { scheduled: true }),
      task('forte', { tier: 'Enterprise' }),
    ];
    expect(await ids(list)).toEqual(['inbound', 'atrasada', 'forte', 'retorno', 'agendada', 'fraco']);
  });

  it('passos do mesmo lead seguem juntos; lead com um passo atrasado fica inteiro no lugar', async () => {
    const list = [
      task('f1', { lead: 'F', tier: 'Tiny' }),
      task('f2', { lead: 'F', tier: 'Tiny' }),
      task('x1', { lead: 'X', due: '2026-11-27T12:00:00Z' }),
      task('x2', { lead: 'X' }),
      task('g1', { lead: 'G', tier: 'Large' }),
    ];
    expect(await ids(list)).toEqual(['g1', 'f1', 'x1', 'x2', 'f2']);
  });

  it('sem campo de tier ordena só pelo fit', async () => {
    database({ org: ['org-1'] }, []);
    expect(await ids([task('a', { tier: 'Large', fit: 1 }), task('b', { fit: 7 })])).toEqual(['b', 'a']);
  });

  it('falha de leitura: lista como veio', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(createServiceRoleClient).mockImplementation(() => {
      throw new Error('sem chave');
    });
    const list = [task('a'), task('b', { fit: 9 })];
    expect(await apply(list)).toBe(list);
  });
});
