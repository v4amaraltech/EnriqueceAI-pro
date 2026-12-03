import { from } from '@/lib/supabase/from';
import { createServerSupabaseClient } from '@/lib/supabase/server';

import { type CallOptOutHold, SPOKEN_OPT_OUT_ORIGIN } from '@/features/contact-holds/utils/spoken-opt-out';

/** Bloqueio vindo de pedido de saída falado, para a faixa da ficha. A RLS limita à organização. */
export async function fetchCallOptOutHold(leadId: string): Promise<CallOptOutHold | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = (await from(supabase, 'contact_holds')
    .select('id, created_at')
    .eq('lead_id', leadId)
    .like('origem', `${SPOKEN_OPT_OUT_ORIGIN.replace(/_/g, '\\_')}%`)
    .limit(1)) as { data: Array<{ id: string; created_at: string }> | null; error: { message: string } | null };
  if (error) console.error('[call-opt-out-hold]', error.message);
  const row = data?.[0];
  return row ? { id: row.id, createdAt: row.created_at } : null;
}
