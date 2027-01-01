import type { SupabaseClient } from '@supabase/supabase-js';

import type { FollowupBlockReason, FollowupChannel } from '@/features/calls/types/followup-draft.types';

import { updateCallMetadataKey } from './call-metadata-cas';

/** Registro do rascunho em `calls.metadata.followup_draft`. Gravação por "compara e troca" (`call-metadata-cas`). */

export const FOLLOWUP_METADATA_KEY = 'followup_draft';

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

/** `change` recebe o registro atual e devolve o novo, ou `null` para não gravar. */
export function updateFollowupRecord(
  db: SupabaseClient,
  scope: { callId: string; orgId: string },
  change: (current: FollowupRecord | null) => FollowupRecord | null,
) {
  return updateCallMetadataKey(db, { ...scope, key: FOLLOWUP_METADATA_KEY }, (metadata) => change(readRecord(metadata)));
}
