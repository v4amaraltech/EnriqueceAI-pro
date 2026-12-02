import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import type { FollowupBlockReason, FollowupChannel } from '../followup-draft.types';

/**
 * Registro do rascunho em `calls.metadata.followup_draft`.
 *
 * Toda gravação é "compara e troca": relê a linha, aplica a mudança em cima do que está lá AGORA e só grava se
 * `updated_at` não mudou (todo UPDATE em `calls` muda a coluna, pelo gatilho `set_updated_at`). Perdeu a corrida:
 * relê e tenta de novo. Assim a reserva de tentativa vale entre pedidos simultâneos, sem migration, e nenhuma chave
 * gravada por outro escritor se perde.
 */

export const FOLLOWUP_METADATA_KEY = 'followup_draft';
const WRITE_TRIES = 5;

export interface FollowupRecord {
  v: 1;
  generated_at: string | null;
  model: string | null;
  tokens_in: number;
  tokens_out: number;
  /** Chamadas à IA reservadas nesta ligação, incluídas as que falharam ou tiveram a resposta recusada. */
  attempts: number;
  regenerations: number;
  /** Reserva em andamento: quem é e desde quando. */
  pending: { id: string; since: string } | null;
  whatsapp: string | null;
  email: { subject: string; body: string } | null;
  missing: string[];
  blocked: Partial<Record<FollowupChannel, FollowupBlockReason>>;
  copied: { whatsapp_at?: string; email_at?: string };
  error?: string | null;
}

export function emptyRecord(): FollowupRecord {
  return { v: 1, generated_at: null, model: null, tokens_in: 0, tokens_out: 0, attempts: 0, regenerations: 0, pending: null, whatsapp: null, email: null, missing: [], blocked: {}, copied: {} };
}

export const hasDraft = (record: FollowupRecord | null): record is FollowupRecord => Boolean(record && (record.whatsapp || record.email));

export function readRecord(metadata: unknown): FollowupRecord | null {
  const raw = (metadata as Record<string, unknown> | null)?.[FOLLOWUP_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return null;
  const record = { ...emptyRecord(), ...(raw as Partial<FollowupRecord>) };
  // Registro anterior ao teto não tem `attempts`: conta o que dá para saber.
  if (typeof (raw as Partial<FollowupRecord>).attempts !== 'number') {
    record.attempts = record.whatsapp || record.email ? 1 + record.regenerations : record.error ? 1 : 0;
  }
  return record;
}

/**
 * `change` recebe o registro atual e devolve o novo, ou `null` para não gravar (`unchanged`). Pode rodar mais de uma
 * vez. `failed` = erro de leitura/escrita ou corrida perdida em todas as tentativas.
 */
export async function updateFollowupRecord(
  db: SupabaseClient,
  scope: { callId: string; orgId: string },
  change: (current: FollowupRecord | null) => FollowupRecord | null,
): Promise<'saved' | 'unchanged' | 'failed'> {
  const fail = (reason: string) => {
    console.error('[followup-draft] metadata:', reason);
    return 'failed' as const;
  };
  for (let i = 0; i < WRITE_TRIES; i++) {
    const read = (await from(db, 'calls').select('metadata, updated_at').eq('id', scope.callId).eq('org_id', scope.orgId).maybeSingle()) as {
      data: { metadata: Record<string, unknown> | null; updated_at: string } | null;
      error: { message: string } | null;
    };
    if (read.error || !read.data) return fail(read.error?.message ?? 'ligação não encontrada');
    const next = change(readRecord(read.data.metadata));
    if (!next) return 'unchanged';
    const written = (await from(db, 'calls')
      .update({ metadata: { ...(read.data.metadata ?? {}), [FOLLOWUP_METADATA_KEY]: next } })
      .eq('id', scope.callId)
      .eq('org_id', scope.orgId)
      .eq('updated_at', read.data.updated_at)
      .select('id')) as { data: Array<{ id: string }> | null; error: { message: string } | null };
    if (written.error) return fail(written.error.message);
    if (written.data && written.data.length > 0) return 'saved';
  }
  return fail('linha mudou em todas as tentativas');
}
