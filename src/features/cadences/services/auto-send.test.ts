import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@/features/whatsapp-auto-send/services/test-helpers';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { loadAutoSend } from './auto-send';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));

const step = (over: Record<string, unknown> = {}) => ({
  cadence_id: 'c1',
  step_order: 1,
  channel: 'phone',
  auto_send: false,
  template_id: null,
  delay_days: 0,
  delay_hours: 0,
  ...over,
});
const email = (order: number) => step({ step_order: order, channel: 'email' });
const autoWhats = (over: Record<string, unknown> = {}) =>
  step({ channel: 'whatsapp', auto_send: true, template_id: 't1', ...over });
const STANDARD = { id: 'c1', type: 'standard', executor: 'sdr' };

function steps(rows: unknown[], error?: string) {
  return createFakeSupabase(() => (error ? { error: { message: error } } : { data: rows })).client;
}

let flagQueries: number;
function flag(data: Record<string, unknown> | null, error?: string) {
  const fake = createFakeSupabase(() => {
    flagQueries += 1;
    return error ? { error: { message: error } } : { data };
  });
  vi.mocked(createServiceRoleClient).mockReturnValue(fake.client as never);
}
const info = async (rows: unknown[], cadence: typeof STANDARD = STANDARD) =>
  (await loadAutoSend(steps(rows), 'org-1', [cadence])).byId.get('c1') ?? null;

beforeEach(() => {
  flagQueries = 0;
  flag({ enabled: false, allow_org_ids: ['org-1'] });
});

describe('loadAutoSend', () => {
  it('auto_email envia sozinha, sem depender da flag', async () => {
    flag(null);
    expect(await info([email(1)], { ...STANDARD, type: 'auto_email' })).toEqual({
      email: true,
      whatsapp: false,
      firstStep: 1,
      immediate: true,
    });
    expect(flagQueries).toBe(0);
  });

  it('WhatsApp automático com template, no passo 1', async () => {
    expect(await info([autoWhats()])).toMatchObject({
      whatsapp: true,
      email: false,
      immediate: true,
    });
  });

  it.each([
    ['sem auto_send', autoWhats({ auto_send: false })],
    ['sem template', autoWhats({ template_id: null })],
    ['só ligação', step()],
  ])('não envia: %s', async (_caso, row) => {
    expect(await info([row])).toBeNull();
    expect(flagQueries).toBe(0);
  });

  it('cadência da IA não entra na fila do app', async () => {
    expect(await info([autoWhats(), email(2)], { ...STANDARD, executor: 'bdr_ai' })).toBeNull();
  });

  it('e-mail em cadência mista ligada para a org: etapa do primeiro envio', async () => {
    expect(await info([step(), email(3)])).toEqual({
      email: true,
      whatsapp: false,
      firstStep: 3,
      immediate: false,
    });
  });

  it('passo 1 com prazo não é imediato', async () => {
    expect(await info([autoWhats({ delay_days: 2 })])).toMatchObject({ immediate: false });
  });

  it.each([
    ['sem linha', null],
    ['outra org', { enabled: false, allow_org_ids: ['org-2'] }],
  ])('e-mail com a flag desligada (%s): não envia', async (_caso, row) => {
    flag(row);
    expect(await info([email(1)])).toBeNull();
  });

  it('não dá para ler a flag ou os passos: devolve erro, não "não envia"', async () => {
    flag(null, 'sem acesso');
    expect((await loadAutoSend(steps([email(1)]), 'org-1', [STANDARD])).error).toBe('sem acesso');
    expect((await loadAutoSend(steps([], 'boom'), 'org-1', [STANDARD])).error).toBe('boom');
  });
});
