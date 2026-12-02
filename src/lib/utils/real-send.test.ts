import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@tests/mocks/postgrest-table';

import { fetchAutoEmailMetrics } from '@/features/cadences/actions/fetch-auto-email-metrics';
import { fetchCadencePerformance } from '@/features/cadences/actions/fetch-cadence-performance';
import { fetchStepAbMetrics } from '@/features/cadences/actions/fetch-step-ab-metrics';
import { checkStaleCadences } from '@/features/cadences/actions/stale-cadence-alert';
import { fetchLeadEnrollment } from '@/features/leads/actions/fetch-lead-enrollment';
import { fetchReportData } from '@/features/reports/actions/fetch-reports';
import { fetchResponseTimeData } from '@/features/reports/services/statistics.service';
import { fetchCadenceAnalyticsData } from '@/features/statistics/services/cadence-analytics.service';
import { fetchStepAnalyticsData } from '@/features/statistics/services/step-analytics.service';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { fetchDrilldownData } from '@/shared/actions/fetch-drilldown-data';

import { isRealSend } from './real-send';

vi.mock('@/lib/auth/get-org-id', () => ({ getAuthOrgIdResult: vi.fn() }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({
  createNotificationsForOrgMembers: vi.fn(),
}));
vi.mock('@/lib/auth/user-directory', () => ({
  resolveUserEmails: vi.fn(async () => new Map([['u1', 'sdr@exemplo.test']])),
}));

const CADENCE = '11111111-1111-4111-8111-111111111111';
const STEP = '22222222-2222-4222-8222-222222222222';
const NOW = new Date().toISOString();
const SINCE = new Date(Date.now() - 86_400_000).toISOString();
const UNTIL = new Date(Date.now() + 86_400_000).toISOString();

let seq = 0;
function row(lead: string, type: string, channel: string, createdAt = NOW) {
  seq += 1;
  return {
    id: `i-${String(seq).padStart(3, '0')}`,
    org_id: 'org-1',
    cadence_id: CADENCE,
    step_id: STEP,
    lead_id: lead,
    performed_by: 'u1',
    type,
    channel,
    created_at: createdAt,
    metadata: null,
    leads: { id: lead, razao_social: lead, nome_fantasia: lead, email: `${lead}@exemplo.test` },
    cadences: { id: CADENCE, name: 'Cadência fictícia' },
  };
}

/**
 * lead-a: 1 e-mail real, aberto. lead-b: só eventos de sistema. lead-c: 1 falha real.
 * Com a regra: 1 envio, 1 lead enviado, abertura 100% (sem ela: 3 envios, 50%).
 */
const interactions = [
  row('lead-a', 'sent', 'system'),
  row('lead-a', 'sent', 'email'),
  row('lead-a', 'opened', 'email'),
  row('lead-b', 'sent', 'system'),
  row('lead-b', 'sent', 'system'),
  row('lead-c', 'failed', 'email'),
];

function fakeDb(rows = interactions) {
  return createFakeSupabase({
    interactions: rows,
    cadences: [{ id: CADENCE, org_id: 'org-1', name: 'Cadência fictícia', type: 'auto_email', status: 'active', priority: null, deleted_at: null }],
    cadence_steps: [{ id: STEP, cadence_id: CADENCE, step_order: 1, channel: 'email', activity_name: null, ab_enabled: false, ab_winner_variant: null, ab_winner_at: null, ab_enabled_at: null }],
    cadence_enrollments: [],
    leads: ['lead-a', 'lead-b', 'lead-c'].map((id) => ({ id, org_id: 'org-1', status: 'new', created_at: SINCE, created_by: 'u1', deleted_at: null })),
    organization_members: [{ user_id: 'u1', org_id: 'org-1', status: 'active' }],
  }).client;
}

function signedIn(client = fakeDb()) {
  vi.mocked(getAuthOrgIdResult).mockResolvedValue({
    success: true,
    data: { orgId: 'org-1', userId: 'u1', role: 'manager', supabase: client },
  });
}

/** O banco de mentira não devolve `count` nem conhece `contains`: acrescenta os dois. */
function withCounts<C>(client: C): C {
  const original = client as unknown as { from: (table: string) => Record<string, unknown> };
  return {
    from: (table: string) => {
      const builder = original.from(table);
      const then = builder.then as (ok: (r: { data: unknown[] | null }) => unknown) => Promise<unknown>;
      builder.contains = () => builder;
      builder.then = (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        then((r) => ({ ...r, count: r.data?.length ?? 0 })).then(ok, ko);
      return builder;
    },
  } as unknown as C;
}

function unwrap<T>(result: { success: true; data: T } | { success: false; error: string }): T {
  if (!result.success) throw new Error(result.error);
  return result.data;
}

describe('isRealSend', () => {
  it('conta envios dos canais reais e ignora o evento de sistema', () => {
    for (const channel of ['email', 'whatsapp', 'phone', 'linkedin', 'research']) {
      expect(isRealSend({ type: 'sent', channel })).toBe(true);
    }
    expect(isRealSend({ type: 'sent', channel: 'system' })).toBe(false);
    expect(isRealSend({ type: 'opened', channel: 'email' })).toBe(false);
  });
});

describe('telas: evento de sistema não conta como envio; envio real conta', () => {
  beforeEach(() => signedIn());

  it('Lista E-mail Automático: Enviados, taxa de abertura e selo de saúde (14 dias)', async () => {
    const metrics = unwrap(await fetchAutoEmailMetrics([CADENCE]))[CADENCE]!;

    expect(metrics.sent).toBe(1);
    expect(metrics.openRate).toBe(100);
    expect(metrics.failed).toBe(1);
    // 1 falha em 2 tentativas reais (com eventos de sistema seria 1 em 5).
    expect(metrics.recentFailRate).toBe(50);
  });

  it('Detalhe da cadência: resumo e números por passo', async () => {
    const data = unwrap(await fetchCadencePerformance(CADENCE));

    expect(data.summary.sent).toBe(1);
    expect(data.summary.openRate).toBe(100);
    expect(data.steps[0]?.sent).toBe(1);
    expect(data.steps[0]?.openRate).toBe(100);
  });

  it('Teste A/B do passo', async () => {
    const data = unwrap(await fetchStepAbMetrics(STEP));

    expect(data.variant_a.sent).toBe(1);
    expect(data.variant_a.openRate).toBe(100);
  });

  it('Relatórios: cadência, SDR e geral', async () => {
    const client = fakeDb();
    // Quem inscreveu: sem isso o relatório por SDR não olha interação nenhuma.
    const original = (client as unknown as { from: (t: string) => unknown }).from;
    const enrollments = createFakeSupabase({
      cadence_enrollments: ['lead-a', 'lead-b'].map((lead_id) => ({ cadence_id: CADENCE, lead_id, status: 'active', enrolled_by: 'u1', enrolled_at: NOW })),
    }).client as unknown as { from: (t: string) => unknown };
    const selects: string[] = [];
    (client as unknown as { from: (t: string) => unknown }).from = (table: string) => {
      if (table === 'cadence_enrollments') return enrollments.from(table);
      const builder = original(table) as { select: (columns: string) => unknown };
      if (table === 'interactions') {
        const select = builder.select;
        builder.select = (columns: string) => {
          selects.push(columns);
          return select(columns);
        };
      }
      return builder;
    };
    signedIn(client);

    const data = unwrap(await fetchReportData('30d'));

    // O banco de mentira não recorta colunas: garante que o canal é pedido.
    expect(selects[0]).toContain('channel');
    expect(data.cadenceMetrics[0]).toMatchObject({ sent: 1, delivered: 1, openRate: 100 });
    expect(data.sdrMetrics[0]?.messagesSent).toBe(1);
    expect(data.overallMetrics.contacted).toBe(1);
  });

  // Só prova o filtro: o card conta leads distintos e a lista conta eventos,
  // então os dois números podem diferir.
  it('Relatórios: a lista aberta pelo card "Contactados" não traz evento de sistema', async () => {
    const data = unwrap(
      await fetchDrilldownData({ metric: 'overall_contacted', filters: { from: SINCE.slice(0, 10), to: UNTIL.slice(0, 10) }, page: 1 }),
    );

    expect(data.data).toHaveLength(1);
  });

  it('Relatórios: a lista de atividades por SDR não traz evento de sistema', async () => {
    const data = unwrap(
      await fetchDrilldownData({ metric: 'sdr_activities', filters: { from: SINCE.slice(0, 10), to: UNTIL.slice(0, 10) }, page: 1 }),
    );

    // E-mail enviado, abertura e falha; os 3 eventos de sistema ficam fora.
    expect(data.data).toHaveLength(3);
  });

  it('Ficha do lead: "Completado" e "Aberto" ignoram evento de sistema', async () => {
    const lead = '33333333-3333-4333-8333-333333333333';
    signedIn(
      withCounts(
        fakeDb([
          row(lead, 'sent', 'system'),
          row(lead, 'sent', 'system'),
          row(lead, 'sent', 'whatsapp'),
          row(lead, 'opened', 'email'),
          row(lead, 'replied', 'whatsapp'),
        ]),
      ),
    );

    const data = unwrap(await fetchLeadEnrollment(lead));

    expect(data.kpis).toEqual({ completed: 2, open: 1, conversations: 1 });
  });

  it.each([
    ['só evento de sistema: avisa que a cadência está parada', 'system', 1],
    ['com envio real: não avisa', 'email', 0],
  ])('Alerta de cadência parada, %s', async (_name, channel, alerted) => {
    // Relógio fixo numa quarta: em fim de semana ou feriado o alerta não roda.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00.000Z'));
    const client = createFakeSupabase({
      cadences: [{ id: CADENCE, org_id: 'org-1', name: 'Cadência fictícia', status: 'active' }],
      interactions: [row('lead-a', 'sent', channel, '2026-12-02T12:00:00.000Z')],
      cadence_enrollments: [{ id: 'e1', cadence_id: CADENCE, status: 'active', next_step_due: null }],
      notifications: [],
    }).client;
    vi.mocked(createServiceRoleClient).mockReturnValue(withCounts(client));

    const data = unwrap(await checkStaleCadences());

    vi.useRealTimers();
    expect(data.alerted).toBe(alerted);
  });

  it('Relatórios > tempo de resposta: evento de sistema não é o primeiro contato', async () => {
    const createdAt = new Date(Date.now() - 3 * 3_600_000).toISOString();
    const client = createFakeSupabase({
      leads: [{ id: 'lead-a', org_id: 'org-1', created_at: createdAt, deleted_at: null }],
      interactions: [
        row('lead-a', 'sent', 'system', createdAt), // "lead inscrito", no mesmo instante
        row('lead-a', 'sent', 'whatsapp'), // contato de verdade, 3 h depois
      ],
      cadences: [{ id: CADENCE, name: 'Cadência fictícia' }],
    }).client;

    const data = await fetchResponseTimeData(client, 'org-1', { periodStart: SINCE, periodEnd: UNTIL, thresholdMinutes: 60 });

    expect(data.overallCount).toBe(0);
    expect(data.byCadence[0]).toMatchObject({ leadsApproached: 1, withinThreshold: 0 });
  });

  it('Estatísticas > Cadências: total enviado e taxa de engajamento', async () => {
    const data = await fetchCadenceAnalyticsData(fakeDbWithEnrollment(), 'org-1', SINCE, UNTIL);

    expect(data.totalSent).toBe(1);
    expect(data.engagementRate).toBe(100);
  });

  it('Estatísticas > passos da cadência', async () => {
    const data = await fetchStepAnalyticsData(fakeDb(), 'org-1', CADENCE, SINCE, UNTIL);

    expect(data.totalSent).toBe(1);
    expect(data.steps[0]).toMatchObject({ sent: 1, openRate: 100 });
  });
});

function fakeDbWithEnrollment() {
  return createFakeSupabase({
    interactions,
    cadences: [{ id: CADENCE, org_id: 'org-1', name: 'Cadência fictícia', status: 'active', priority: null, deleted_at: null }],
    cadence_enrollments: [{ id: 'e1', cadence_id: CADENCE, lead_id: 'lead-a', current_step: 1, status: 'active', enrolled_by: 'u1' }],
    cadence_steps: [],
  }).client;
}
