import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createNotificationsForOrgMembers } from '@/features/notifications/services/notification.service';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { createFakeSupabase, makeRows } from '@tests/mocks/postgrest-table';

import { checkStaleCadences } from './stale-cadence-alert';

vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({
  createNotificationsForOrgMembers: vi.fn(),
}));

const CADENCE = 'cad-1';
type Row = Record<string, unknown>;

/** Instante no relógio de Brasília, como o banco devolve. */
const brt = (iso: string) => new Date(`${iso}-03:00`).toISOString();
const enrollment = (due: string | null, status = 'active', id = 'e1'): Row => ({
  id,
  cadence_id: CADENCE,
  status,
  next_step_due: due,
});
const interaction = (at: string, type = 'sent', channel = 'phone'): Row => ({
  id: `i-${at}`,
  cadence_id: CADENCE,
  type,
  channel,
  created_at: at,
});

interface Db {
  /** Campos a mais na cadência (ex.: `deleted_at`). */
  cadence?: Row;
  enrollments?: Row[];
  interactions?: Row[];
  holidays?: Row[];
  notifications?: Row[];
  /** Tabela cuja leitura falha. */
  broken?: string;
}

/** O banco de mentira não tem `contains` nem contagem: acrescenta os dois e a falha de leitura. */
function setup({
  cadence = {},
  enrollments = [],
  interactions = [],
  holidays = [],
  notifications = [],
  broken,
}: Db) {
  const fake = createFakeSupabase({
    cadences: [
      {
        id: CADENCE,
        org_id: 'org-1',
        name: 'Cadência fictícia',
        status: 'active',
        deleted_at: null,
        ...cadence,
      },
    ],
    cadence_enrollments: enrollments,
    interactions,
    business_holidays: holidays,
    notifications,
  });
  const original = fake.client as unknown as { from: (table: string) => Record<string, unknown> };
  vi.mocked(createServiceRoleClient).mockReturnValue({
    from: (table: string) => {
      const builder = original.from(table);
      const then = builder.then as (ok: (r: { data: Row[] | null }) => unknown) => Promise<unknown>;
      let wanted: Row | null = null;
      builder.contains = (_col: string, value: Row) => {
        wanted = value;
        return builder;
      };
      // A leitura paginada termina em `.range()`, que não passa pelo `then`.
      if (table === broken)
        builder.range = () => Promise.resolve({ data: null, error: { message: 'falhou' } });
      builder.then = (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        then((r) => {
          if (table === broken) return { data: null, count: null, error: { message: 'falhou' } };
          const data = (r.data ?? []).filter(
            (row) =>
              !wanted ||
              Object.entries(wanted).every(
                ([k, v]) => (row.metadata as Row | undefined)?.[k] === v,
              ),
          );
          return { ...r, data, count: data.length };
        }).then(ok, ko);
      return builder;
    },
  } as never);
  return fake;
}

async function run(db: Db) {
  setup(db);
  const result = await checkStaleCadences();
  if (!result.success) throw new Error(result.error);
  return result.data.alerted;
}

describe('checkStaleCadences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T10:00:00-03:00')); // quarta
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('inscrição esperando o próximo passo (07/12) não é cadência parada', async () => {
    const alerted = await run({
      enrollments: [enrollment(brt('2026-12-07T09:00:00'))],
      interactions: [interaction(brt('2026-11-26T10:00:00'))],
    });

    expect(alerted).toBe(0);
    expect(createNotificationsForOrgMembers).not.toHaveBeenCalled();
  });

  it('vencida há 2 dias úteis e sem atividade: avisa os gestores com texto coerente', async () => {
    const alerted = await run({
      enrollments: [
        enrollment(brt('2026-11-30T09:00:00')),
        enrollment(brt('2026-12-07T09:00:00'), 'active', 'e2'),
      ],
      interactions: [interaction(brt('2026-11-26T10:00:00'))],
    });

    expect(alerted).toBe(1);
    expect(createNotificationsForOrgMembers).toHaveBeenCalledWith({
      orgId: 'org-1',
      type: 'integration_error',
      title: 'Cadência parada — "Cadência fictícia"',
      body: 'A cadência "Cadência fictícia" tem 1 inscrição atrasada há 2 dias úteis ou mais e nenhuma atividade nos últimos 3 dias úteis. Verifique a fila de atividades ou a configuração da cadência.',
      resourceType: 'cadence',
      resourceId: CADENCE,
      metadata: { alert_type: 'stale_cadence', cadence_id: CADENCE },
      roleFilter: 'manager',
    });
  });

  it('vencida há só 1 dia útil: ainda não avisa', async () => {
    expect(await run({ enrollments: [enrollment(brt('2026-12-01T09:00:00'))] })).toBe(0);
  });

  it('inscrição ativa sem data do próximo passo avisa e diz isso no texto', async () => {
    expect(await run({ enrollments: [enrollment(null)] })).toBe(1);
    expect(vi.mocked(createNotificationsForOrgMembers).mock.calls[0]?.[0].body).toContain(
      '(1 sem data do próximo passo)',
    );
  });

  it.each([
    ['sent', 'phone'],
    ['failed', 'email'],
    ['opened', 'email'],
    ['replied', 'whatsapp'],
    ['bounced', 'email'],
  ])('atividade real recente (%s, %s) segura o alerta', async (type, channel) => {
    const alerted = await run({
      enrollments: [enrollment(brt('2026-11-20T09:00:00'))],
      interactions: [interaction(brt('2026-12-01T10:00:00'), type, channel)],
    });

    expect(alerted).toBe(0);
  });

  it('evento de sistema não é atividade, mesmo sendo o mais recente', async () => {
    const alerted = await run({
      enrollments: [enrollment(brt('2026-11-24T09:00:00'))],
      interactions: [
        interaction(brt('2026-11-24T10:00:00')),
        interaction(brt('2026-12-02T09:00:00'), 'sent', 'system'),
      ],
    });

    expect(alerted).toBe(1);
  });

  it('fim de semana não conta: venceu sexta, segunda ainda não avisa', async () => {
    vi.setSystemTime(new Date('2026-12-07T10:00:00-03:00'));

    expect(await run({ enrollments: [enrollment(brt('2026-12-04T09:00:00'))] })).toBe(0);
  });

  it('fim de semana não conta para a atividade: a de quinta ainda vale na terça', async () => {
    vi.setSystemTime(new Date('2026-12-08T10:00:00-03:00'));

    const alerted = await run({
      enrollments: [enrollment(brt('2026-11-30T09:00:00'))],
      interactions: [interaction(brt('2026-12-03T10:00:00'))],
    });

    expect(alerted).toBe(0);
  });

  it('feriado nacional não conta no atraso: venceu quinta antes do feriado, segunda ainda não avisa', async () => {
    vi.setSystemTime(new Date('2026-11-23T10:00:00-03:00')); // segunda; sexta 20/11 foi feriado

    expect(await run({ enrollments: [enrollment(brt('2026-11-19T09:00:00'))] })).toBe(0);
  });

  it('feriado cadastrado só na tabela do motor também não conta no atraso', async () => {
    const db = { enrollments: [enrollment(brt('2026-11-30T09:00:00'))] };

    expect(await run({ ...db, holidays: [{ holiday_date: '2026-12-01' }] })).toBe(0);
    expect(await run(db)).toBe(1);
  });

  it.each([
    ['feriado nacional em dia de semana', '2026-11-20T10:00:00-03:00', []],
    [
      'feriado só na tabela do motor',
      '2026-12-02T10:00:00-03:00',
      [{ holiday_date: '2026-12-02' }],
    ],
    ['sábado', '2026-11-21T10:00:00-03:00', []],
    ['domingo', '2026-11-22T10:00:00-03:00', []],
  ])(
    'execução em dia não útil (%s) não avisa, mesmo com atraso antigo',
    async (_name, today, holidays) => {
      vi.setSystemTime(new Date(today));

      const alerted = await run({
        enrollments: [enrollment(brt('2026-11-10T09:00:00'))],
        holidays,
      });

      expect(alerted).toBe(0);
      expect(createNotificationsForOrgMembers).not.toHaveBeenCalled();
    },
  );

  it('o que não foi avisado no feriado sai no dia útil seguinte', async () => {
    vi.setSystemTime(new Date('2026-11-23T10:00:00-03:00'));

    expect(await run({ enrollments: [enrollment(brt('2026-11-10T09:00:00'))] })).toBe(1);
  });

  it('cadência excluída (soft delete) com inscrição vencida não avisa', async () => {
    const alerted = await run({
      cadence: { deleted_at: brt('2026-11-25T10:00:00') },
      enrollments: [enrollment(brt('2026-11-20T09:00:00'))],
    });

    expect(alerted).toBe(0);
    expect(createNotificationsForOrgMembers).not.toHaveBeenCalled();
  });

  it('sem inscrição ativa não avisa', async () => {
    expect(await run({ enrollments: [enrollment(brt('2026-11-20T09:00:00'), 'paused')] })).toBe(0);
  });

  it('lê todas as inscrições, além do teto de 1.000 linhas do servidor', async () => {
    const enrollments = makeRows(1500, (i, id) =>
      enrollment(brt(i === 1499 ? '2026-11-20T09:00:00' : '2026-12-07T09:00:00'), 'active', id),
    );

    expect(await run({ enrollments })).toBe(1);
  });

  it('já avisou hoje: não repete', async () => {
    const alerted = await run({
      enrollments: [enrollment(brt('2026-11-20T09:00:00'))],
      notifications: [
        {
          type: 'integration_error',
          created_at: brt('2026-12-02T08:00:00'),
          metadata: { alert_type: 'stale_cadence', cadence_id: CADENCE },
        },
      ],
    });

    expect(alerted).toBe(0);
    expect(createNotificationsForOrgMembers).not.toHaveBeenCalled();
  });

  it('aviso de ontem não segura o de hoje', async () => {
    const alerted = await run({
      enrollments: [enrollment(brt('2026-11-20T09:00:00'))],
      notifications: [
        {
          type: 'integration_error',
          created_at: brt('2026-12-01T08:00:00'),
          metadata: { alert_type: 'stale_cadence', cadence_id: CADENCE },
        },
      ],
    });

    expect(alerted).toBe(1);
  });

  it.each(['interactions', 'cadence_enrollments'])(
    'falha ao ler %s não vira alerta falso',
    async (broken) => {
      setup({ enrollments: [enrollment(brt('2026-11-20T09:00:00'))], broken });

      const result = await checkStaleCadences();

      expect(result).toEqual({ success: true, data: { checked: 1, alerted: 0 } });
      expect(createNotificationsForOrgMembers).not.toHaveBeenCalled();
    },
  );
});
