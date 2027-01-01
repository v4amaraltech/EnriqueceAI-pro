import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { isScopedFlagEnabled, type FlagScope } from '@/features/contact-engine/services/flag-scope.service';

import { type CustomFieldName, type LeadInsight, pickLeadInsights } from '../utils/lead-card-insights';

export const LEAD_INSIGHTS_FLAG_KEY = 'lead_card_insights_v1';

/** Linha ausente ou erro de leitura = desligada. */
export const isLeadInsightsEnabled = (scope: FlagScope) => isScopedFlagEnabled(LEAD_INSIGHTS_FLAG_KEY, scope);

/** Cliente do usuário (vale o RLS), sempre filtrando a organização. `null` = falha de leitura. */
export async function loadLeadInsights(supabase: SupabaseClient, orgId: string, leadId: string): Promise<LeadInsight[] | null> {
  const [fields, lead] = await Promise.all([
    from(supabase, 'custom_fields').select('id, field_name, field_type').eq('org_id', orgId).order('sort_order', { ascending: true }) as PromiseLike<{
      data: CustomFieldName[] | null;
      error: { message: string } | null;
    }>,
    from(supabase, 'leads').select('custom_field_values').eq('id', leadId).eq('org_id', orgId).is('deleted_at', null).maybeSingle() as PromiseLike<{
      data: { custom_field_values: Record<string, unknown> | null } | null;
      error: { message: string } | null;
    }>,
  ]);
  const error = fields.error ?? lead.error;
  if (error) {
    console.error('[lead-insights]', error.message);
    return null;
  }
  return pickLeadInsights(fields.data ?? [], lead.data?.custom_field_values ?? null);
}
