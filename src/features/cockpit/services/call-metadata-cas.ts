import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

/**
 * "Compara e troca" numa chave de `calls.metadata`: relê a linha, aplica a mudança em cima do que está lá AGORA e só
 * grava se `updated_at` não mudou (todo UPDATE em `calls` muda a coluna, pelo gatilho `set_updated_at`). Perdeu a
 * corrida: relê e tenta de novo. Serve de reserva entre pedidos simultâneos, sem migration, e nenhuma chave gravada
 * por outro escritor se perde.
 */
const WRITE_TRIES = 5;

/**
 * `change` recebe o metadata atual e devolve o novo valor da chave, ou `null` para não gravar (`unchanged`). Pode rodar
 * mais de uma vez. `failed` = erro de leitura/escrita ou corrida perdida em todas as tentativas.
 */
export async function updateCallMetadataKey(
  db: SupabaseClient,
  scope: { callId: string; orgId: string; key: string },
  change: (metadata: Record<string, unknown> | null) => unknown,
): Promise<'saved' | 'unchanged' | 'failed'> {
  const fail = (reason: string) => {
    console.error(`[${scope.key}] metadata:`, reason);
    return 'failed' as const;
  };
  for (let i = 0; i < WRITE_TRIES; i++) {
    const read = (await from(db, 'calls').select('metadata, updated_at').eq('id', scope.callId).eq('org_id', scope.orgId).maybeSingle()) as {
      data: { metadata: Record<string, unknown> | null; updated_at: string } | null;
      error: { message: string } | null;
    };
    if (read.error || !read.data) return fail(read.error?.message ?? 'ligação não encontrada');
    const next = change(read.data.metadata);
    if (!next) return 'unchanged';
    const written = (await from(db, 'calls')
      .update({ metadata: { ...(read.data.metadata ?? {}), [scope.key]: next } })
      .eq('id', scope.callId)
      .eq('org_id', scope.orgId)
      .eq('updated_at', read.data.updated_at)
      .select('id')) as { data: Array<{ id: string }> | null; error: { message: string } | null };
    if (written.error) return fail(written.error.message);
    if (written.data && written.data.length > 0) return 'saved';
  }
  return fail('linha mudou em todas as tentativas');
}
