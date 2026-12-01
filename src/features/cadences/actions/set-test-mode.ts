'use server';

import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@/lib/actions/action-result';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';

/** Colunas inexistentes: 42703 (Postgres) ou PGRST204 (PostgREST, na escrita). */
const MISSING_COLUMN = new Set(['42703', 'PGRST204']);

export async function setCadenceTestMode(
  cadenceId: string,
  testMode: boolean,
): Promise<ActionResult<{ testMode: boolean }>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, role, supabase } = auth.data;
  if (role !== 'manager') {
    return { success: false, error: 'Só o gestor liga ou desliga o modo teste', code: 'FORBIDDEN' };
  }

  const { data, error } = (await from(supabase, 'cadences')
    .update({ test_mode: testMode === true } as Record<string, unknown>)
    .eq('id', cadenceId)
    .eq('org_id', orgId)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle()) as {
    data: { id: string } | null;
    error: { message: string; code?: string } | null;
  };

  if (error?.code && MISSING_COLUMN.has(error.code)) {
    return { success: false, error: 'O modo teste ainda não está disponível no banco.' };
  }
  if (error) {
    console.error('[setCadenceTestMode] update failed:', error.message);
    return { success: false, error: 'Erro ao mudar o modo teste' };
  }
  if (!data) return { success: false, error: 'Cadência não encontrada' };

  revalidatePath('/cadences');
  return { success: true, data: { testMode: testMode === true } };
}
