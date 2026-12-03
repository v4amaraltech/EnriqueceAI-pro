import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

/** `%`, `_` e `\` têm sentido especial no ILIKE: o e-mail é procurado literalmente. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Este e-mail pediu descadastro (`email_suppressions`) na org? Sem diferenciar maiúsculas nem espaços.
 * LANÇA em erro de leitura: quem chama decide (o envio manual falha fechado).
 */
export async function isEmailSuppressed(db: SupabaseClient, orgId: string, email: string): Promise<boolean> {
  const wanted = email.trim().toLowerCase();
  if (!wanted) return false;
  const { data, error } = (await from(db, 'email_suppressions')
    .select('email')
    .eq('org_id', orgId)
    .ilike('email', escapeLike(wanted))
    .limit(1)) as unknown as { data: Array<{ email: string }> | null; error: { message: string } | null };
  if (error || !data) throw new Error(error?.message ?? 'supressão sem dados');
  return data.some((row) => row.email.trim().toLowerCase() === wanted);
}
