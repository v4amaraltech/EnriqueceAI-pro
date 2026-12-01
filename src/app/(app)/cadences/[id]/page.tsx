import { notFound } from 'next/navigation';

import { requireAuth } from '@/lib/auth/require-auth';

import { fetchCadenceDetail } from '@/features/cadences/actions/fetch-cadences';
import { fetchCadenceEnrollments } from '@/features/cadences/actions/manage-enrollments';
import { fetchCadenceMetrics } from '@/features/cadences/actions/fetch-interactions';
import { fetchLossReasonsForCadence } from '@/features/cadences/actions/fetch-loss-reasons';
import { fetchTemplates } from '@/features/templates/actions/fetch-templates';
import { AutoEmailBuilder } from '@/features/cadences/components/AutoEmailBuilder';
import { CadenceBuilder } from '@/features/cadences/components/CadenceBuilder';
import { TestModeBadge } from '@/features/cadences/components/TestModeBadge';

interface CadenceDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CadenceDetailPage({ params, searchParams }: CadenceDetailPageProps) {
  await requireAuth();
  const { id } = await params;
  const _sp = await searchParams;

  const [cadenceResult, templatesResult, metricsResult, enrollmentsResult, lossReasonsResult] = await Promise.all([
    fetchCadenceDetail(id),
    fetchTemplates({ per_page: 100 }),
    fetchCadenceMetrics(id),
    fetchCadenceEnrollments(id),
    fetchLossReasonsForCadence(),
  ]);

  if (!cadenceResult.success) {
    notFound();
  }

  const templates = templatesResult.success ? templatesResult.data.data : [];
  const metrics = metricsResult.success ? metricsResult.data : undefined;
  const enrollments = enrollmentsResult.success ? enrollmentsResult.data.data : [];
  const lossReasons = lossReasonsResult.success ? lossReasonsResult.data : [];

  // Route to appropriate builder based on cadence type
  const builder =
    cadenceResult.data.type === 'auto_email' ? (
      <AutoEmailBuilder cadence={cadenceResult.data} metrics={metrics} lossReasons={lossReasons} />
    ) : (
      <CadenceBuilder
        cadence={cadenceResult.data}
        templates={templates}
        metrics={metrics}
        enrollments={enrollments}
        lossReasons={lossReasons}
      />
    );

  if (!cadenceResult.data.test_mode) return builder;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm">
        <TestModeBadge />
        <span>Envio automático só para a equipe.</span>
      </div>
      {builder}
    </div>
  );
}
