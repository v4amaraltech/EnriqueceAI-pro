import { beforeEach, describe, expect, it, vi } from 'vitest';

const scoped = vi.hoisted(() => ({ isScopedFlagEnabled: vi.fn() }));
vi.mock('@/features/contact-engine/services/flag-scope.service', () => scoped);

import type { SupabaseClient } from '@supabase/supabase-js';

import { CALLBACK_CALENDAR_FLAG, isCallbackCalendarSyncEnabled, parseCallbackCalendarSince, readCallbackCalendarConfig } from './callback-calendar-flag';

beforeEach(() => vi.clearAllMocks());

function db(result: { data?: unknown; error?: { message: string } | null } | (() => never)): SupabaseClient {
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.eq = () => b;
  b.limit = () => (typeof result === 'function' ? result() : Promise.resolve({ data: result.data ?? null, error: result.error ?? null }));
  return { from: () => b } as unknown as SupabaseClient;
}

describe('callback_calendar_sync_v1', () => {
  it('o nome é o combinado e a leitura passa o escopo da org', async () => {
    scoped.isScopedFlagEnabled.mockResolvedValue(true);
    expect(CALLBACK_CALENDAR_FLAG).toBe('callback_calendar_sync_v1');
    expect(await isCallbackCalendarSyncEnabled({ orgId: 'org-1', userId: 'u1' })).toBe(true);
    expect(scoped.isScopedFlagEnabled).toHaveBeenCalledWith('callback_calendar_sync_v1', { orgId: 'org-1', userId: 'u1' });
  });

  it('desligada (linha ausente / fora de allow_org_ids) e erro de leitura = desligada', async () => {
    scoped.isScopedFlagEnabled.mockResolvedValue(false);
    expect(await isCallbackCalendarSyncEnabled({ orgId: 'org-1' })).toBe(false);
    scoped.isScopedFlagEnabled.mockRejectedValue(new Error('timeout'));
    expect(await isCallbackCalendarSyncEnabled({ orgId: 'org-1' })).toBe(false);
  });
});

describe('corte por data (note da linha da chave)', () => {
  it('lê since=<ISO> da nota, com ou sem outros textos', () => {
    expect(parseCallbackCalendarSince('since=2026-12-03T12:00:00Z')?.toISOString()).toBe('2026-12-03T12:00:00.000Z');
    expect(parseCallbackCalendarSince('V4 primeiro since=2026-12-03T12:00:00Z ok')?.toISOString()).toBe('2026-12-03T12:00:00.000Z');
  });

  it('ausente, vazio ou inválido: null (sem corte = a sincronização não age)', () => {
    for (const note of [null, undefined, '', 'sem corte', 'since=', 'since=ontem', 'xsince=2026-12-03']) expect(parseCallbackCalendarSince(note)).toBeNull();
  });

  it('SÓ aceita ISO completo COM fuso: com Z e com offset', () => {
    expect(parseCallbackCalendarSince('since=2026-12-03T12:00:00Z')?.toISOString()).toBe('2026-12-03T12:00:00.000Z');
    expect(parseCallbackCalendarSince('since=2026-12-03T12:00:00-03:00')?.toISOString()).toBe('2026-12-03T15:00:00.000Z');
    expect(parseCallbackCalendarSince('since=2026-12-03T12:00:00+05:30')?.toISOString()).toBe('2026-12-03T06:30:00.000Z');
    expect(parseCallbackCalendarSince('since=2026-12-03T12:00:00.250Z')?.toISOString()).toBe('2026-12-03T12:00:00.250Z');
    expect(parseCallbackCalendarSince('since=2026-12-03T12:00Z')?.toISOString()).toBe('2026-12-03T12:00:00.000Z');
  });

  it.each([
    ['since=1', 'vira 2001 no new Date livre'],
    ['since=2026', 'vira 01/01/2026'],
    ['since=03/12/2026', 'formato americano (12/mar)'],
    ['since=2026-12-03T12:00:00', 'sem fuso usaria a hora local do servidor'],
    ['since=2026-12-03', 'só a data'],
    ['since=2026-12-03 12:00:00Z', 'espaço no lugar do T (o resto da nota seria cortado)'],
    ['since=2026-13-45T12:00:00Z', 'data que não existe'],
    ['since=2026-02-31T12:00:00Z', 'dia que não existe'],
    ['since=2026-12-03T24:00:00Z', 'hora 24 viraria o dia seguinte'],
    ['since=2026-12-03T12:60:00Z', 'minuto 60'],
    ['since=1700000000000', 'timestamp numérico'],
  ])('formato errado (%s: %s) = corte inválido = null', (note) => {
    expect(parseCallbackCalendarSince(note)).toBeNull();
  });
});

describe('readCallbackCalendarConfig', () => {
  it('ligada por org: devolve as orgs e o corte', async () => {
    const cfg = await readCallbackCalendarConfig(db({ data: [{ enabled: false, allow_org_ids: ['org-1', 'org-2'], note: 'since=2026-12-03T12:00:00Z' }] }));
    expect(cfg?.orgIds).toEqual(['org-1', 'org-2']);
    expect(cfg?.since?.toISOString()).toBe('2026-12-03T12:00:00.000Z');
  });

  it('enabled=true vale para todos; sem corte válido o since é null', async () => {
    expect(await readCallbackCalendarConfig(db({ data: [{ enabled: true, allow_org_ids: [], note: null }] }))).toEqual({ orgIds: 'all', since: null });
  });

  it('linha ausente, sem orgs, erro de leitura ou exceção: null (desligada), nunca lança', async () => {
    expect(await readCallbackCalendarConfig(db({ data: [] }))).toBeNull();
    expect(await readCallbackCalendarConfig(db({ data: [{ enabled: false, allow_org_ids: [], note: 'since=2026-12-03T12:00:00Z' }] }))).toBeNull();
    expect(await readCallbackCalendarConfig(db({ error: { message: 'x' } }))).toBeNull();
    expect(await readCallbackCalendarConfig(db((() => { throw new Error('rede'); }) as () => never))).toBeNull();
  });
});
