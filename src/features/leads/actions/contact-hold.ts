'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import type { ActionResult } from '@/lib/actions/action-result';
import { requireAuthWithMember } from '@/lib/auth/require-auth-with-member';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { SPOKEN_OPT_OUT_ORIGIN } from '@/features/contact-holds/utils/spoken-opt-out';

import { logLeadEvent } from './log-lead-event';

const schema = z.object({ holdId: z.string().uuid() });

/** Só gestor. Só desfaz bloqueio criado por pedido de saída falado; os demais seguem sem desbloqueio pela tela. */
export async function removeContactHoldAction(input: { holdId: string }): Promise<ActionResult<{ leadId: string }>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Bloqueio inválido.' };
  const { userId, orgId, role } = await requireAuthWithMember();
  if (role !== 'manager') return { success: false, error: 'Só um gestor pode desbloquear.' };

  const db = createServiceRoleClient();
  const { data, error } = (await from(db, 'contact_holds')
    .delete()
    .eq('id', parsed.data.holdId)
    .eq('org_id', orgId)
    .like('origem', `${SPOKEN_OPT_OUT_ORIGIN.replace(/_/g, '\\_')}%`)
    .select('lead_id, origem')) as { data: Array<{ lead_id: string; origem: string }> | null; error: { message: string } | null };
  if (error) {
    console.error('[contact-hold] não desbloqueado:', error.message);
    return { success: false, error: 'Não foi possível desbloquear. Tente de novo.' };
  }
  const removed = data?.[0];
  if (!removed) return { success: false, error: 'Bloqueio não encontrado. Atualize a página.' };

  await logLeadEvent(db, {
    orgId,
    leadId: removed.lead_id,
    userId,
    event: 'contact_hold_removed',
    message: 'Contato desbloqueado pelo gestor.',
    metadata: { origem: removed.origem },
  });
  revalidatePath(`/leads/${removed.lead_id}`);
  return { success: true, data: { leadId: removed.lead_id } };
}
