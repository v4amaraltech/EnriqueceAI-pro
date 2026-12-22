import { AlertTriangle } from 'lucide-react';

import { isManager } from '@/lib/auth/require-manager';
import { requireAuth } from '@/lib/auth/require-auth';

import { EmptyState } from '@/shared/components/EmptyState';

import { fetchActiveCadences } from '@/features/leads/actions/fetch-active-cadences';
import { fetchDistinctCanais, fetchDistinctCnaes, fetchLeads, fetchLeadStatusCounts, fetchLossReasonsForFilter } from '@/features/leads/actions/fetch-leads';
import { getLeadSourceOptions } from '@/features/leads/actions/get-lead-source-options';
import { fetchLeadsCadenceInfo } from '@/features/leads/actions/fetch-leads-cadence-info';
import { fetchOrgMembersAuth } from '@/features/leads/actions/fetch-org-members';
import { fetchUserMap } from '@/features/leads/actions/fetch-user-map';
import { LeadListView } from '@/features/leads/components/LeadListView';

interface LeadsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LeadsPage({ searchParams }: LeadsPageProps) {
  const [user, canFilterByOwner] = await Promise.all([requireAuth(), isManager()]);

  const params = await searchParams;

  // Build filters from URL search params
  const filters: Record<string, unknown> = {};
  if (params.status) filters.status = params.status;
  if (params.enrichment_status) filters.enrichment_status = params.enrichment_status;
  if (params.porte) filters.porte = params.porte;
  if (params.cnae) filters.cnae = params.cnae;
  if (params.uf) filters.uf = params.uf;
  if (params.lead_source) filters.lead_source = params.lead_source;
  // SDR não filtra por responsável: a tela já mostra só os leads dele.
  if (params.assigned_to && canFilterByOwner) filters.assigned_to = params.assigned_to;
  if (params.cadence_id) filters.cadence_id = params.cadence_id;
  if (params.canal) filters.canal = params.canal;
  if (params.loss_reason_id) filters.loss_reason_id = params.loss_reason_id;
  if (params.no_show) filters.no_show = params.no_show;
  if (params.search) filters.search = params.search;
  if (params.created_period) filters.created_period = params.created_period;
  if (params.created_from) filters.created_from = params.created_from;
  if (params.created_to) filters.created_to = params.created_to;
  if (params.page) filters.page = params.page;
  if (params.per_page) filters.per_page = params.per_page;
  if (params.sort_by) filters.sort_by = params.sort_by;
  if (params.sort_dir) filters.sort_dir = params.sort_dir;

  const hasFilters = !!(params.status || params.enrichment_status || params.porte || params.cnae || params.uf || params.lead_source || params.canal || (canFilterByOwner && params.assigned_to) || params.cadence_id || params.loss_reason_id || params.no_show || params.search || params.created_period || params.created_from || params.created_to);

  // Filter options, counts and members don't depend on the lead page — start
  // them together with fetchLeads instead of waiting for it (they used to run
  // only after the list came back).
  const independent = Promise.all([
    fetchOrgMembersAuth(),
    fetchLeadStatusCounts(),
    fetchActiveCadences(),
    fetchDistinctCnaes(),
    getLeadSourceOptions(),
    fetchDistinctCanais(),
    fetchLossReasonsForFilter(),
  ]);
  // Handled up front so a rejection while fetchLeads is still running isn't
  // reported as unhandled; the real await below still sees it.
  independent.catch(() => undefined);

  const result = await fetchLeads(filters);

  if (!result.success) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Erro ao carregar leads"
        description={result.error}
      />
    );
  }

  // Only these depend on the page of leads
  const leadIds = result.data.data.map((l) => l.id);
  const uniqueUserIds = [...new Set(
    result.data.data
      .flatMap((l) => [l.assigned_to, l.created_by])
      .filter((id): id is string => id !== null && id !== undefined),
  )];

  const [
    [cadenceResult, userMapResult],
    [membersResult, statusCountsResult, cadencesResult, cnaesResult, leadSourceOptions, canaisResult, lossReasonsResult],
  ] = await Promise.all([
    Promise.all([fetchLeadsCadenceInfo(leadIds), fetchUserMap(uniqueUserIds)]),
    independent,
  ]);
  const cadenceInfo = cadenceResult.success ? cadenceResult.data : {};
  const userMap = userMapResult.success ? userMapResult.data : {};
  const members = membersResult.success ? membersResult.data : [];
  const statusCounts = statusCountsResult.success ? statusCountsResult.data : undefined;
  const cadences = cadencesResult.success ? cadencesResult.data : [];
  const cnaes = cnaesResult.success ? cnaesResult.data : [];
  const canalOptions = canaisResult.success ? canaisResult.data : [];
  const lossReasons = lossReasonsResult.success ? lossReasonsResult.data : [];

  return (
    <LeadListView
      result={result.data}
      hasFilters={hasFilters}
      cadenceInfo={cadenceInfo}
      userMap={userMap}
      currentUserId={user.id}
      members={members}
      canFilterByOwner={canFilterByOwner}
      statusCounts={statusCounts}
      cadences={cadences}
      cnaes={cnaes}
      leadSourceOptions={leadSourceOptions}
      canalOptions={canalOptions}
      lossReasons={lossReasons}
    />
  );
}
