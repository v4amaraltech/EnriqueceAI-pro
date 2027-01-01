import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import type { AutoOutcomeWritten } from '../utils/auto-outcome';

/**
 * Reverte o que o MOTOR gravou depois do registro da IA, e SÓ o que ainda for exatamente o que ele gravou:
 *  - `calls.sdr_disposition` (UPDATE com a condição `sdr_disposition = <valor gravado>`);
 *  - a nota padrão de "não atendeu" em `calls.notes` e em `interactions.message_content` (só se o texto ainda for o padrão).
 * Nota digitada pelo SDR, ou desfecho que o SDR trocou, nunca é apagado.
 */
export async function revertMotorWrites(
  supabase: SupabaseClient,
  input: { orgId: string; callId: string; leadId: string | null; written: AutoOutcomeWritten },
): Promise<{ clearedDisposition: boolean; clearedNote: boolean; error: boolean }> {
  const { orgId, callId, leadId, written } = input;
  let error = false;
  let clearedDisposition = false;
  let clearedNote = false;

  const disp = (await from(supabase, 'calls')
    .update({ sdr_disposition: null })
    .eq('id', callId)
    .eq('org_id', orgId)
    .eq('sdr_disposition', written.disposition)
    .select('id')) as { data: Array<{ id: string }> | null; error: { message: string } | null };
  if (disp.error) error = true;
  else clearedDisposition = (disp.data?.length ?? 0) > 0;

  if (written.note) {
    const note = written.note;
    const notes = (await from(supabase, 'calls')
      .update({ notes: null })
      .eq('id', callId)
      .eq('org_id', orgId)
      .eq('notes', note)
      .select('id')) as { data: Array<{ id: string }> | null; error: { message: string } | null };
    if (notes.error) error = true;
    else clearedNote = (notes.data?.length ?? 0) > 0;

    if (leadId) {
      const found = (await from(supabase, 'interactions')
        .select('id, metadata, message_content')
        .eq('lead_id', leadId)
        .eq('channel', 'phone')
        .contains('metadata', { callId })
        .limit(1)
        .maybeSingle()) as { data: { id: string; metadata: Record<string, unknown> | null; message_content: string | null } | null; error?: { message: string } | null };
      const row = found.data;
      if (found.error) error = true;
      else if (row && row.message_content === note) {
        const meta = { ...(row.metadata ?? {}) };
        if (meta.webphone_notes === note) delete meta.webphone_notes;
        const upd = (await from(supabase, 'interactions')
          .update({ message_content: null, metadata: meta } as Record<string, unknown>)
          .eq('id', row.id)
          .eq('message_content', note)) as { error: { message: string } | null };
        if (upd.error) error = true;
      }
    }
  }
  return { clearedDisposition, clearedNote, error };
}
