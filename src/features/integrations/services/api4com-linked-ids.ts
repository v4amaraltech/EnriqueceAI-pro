// Quais ids de ligação da API4COM já estão ligados a uma linha de `calls`?
//
// Uma linha guarda o id do provedor em `metadata.api4com_call_id` (primário) e,
// quando o provedor devolveu um segundo id para a mesma ligação, em
// `metadata.alt_api4com_ids[]` (ver `linkProviderIdToMetadata`). O webhook e o
// reconcile já olham os dois; a rotina back-associate olhava só o primário e
// refazia a busca de candidatos para eventos que já estavam resolvidos.
//
// Este módulo responde "quais destes ids já estão ligados?" em LOTE, sem uma
// ida ao banco por evento e sem `.in()` gigante (limite de URL do PostgREST).
import type { SupabaseClient } from '@supabase/supabase-js';

import { chunkedIn } from '@/lib/supabase/chunked-in';
import { from } from '@/lib/supabase/from';
import type { Database } from '@/lib/supabase/types';

/** Ids do provedor por consulta `.in()`: ids da API4COM são longos, a URL tem teto de 4-8 KB. */
export const LINKED_IDS_CHUNK_SIZE = 50;
/** Folga antes do início da janela: a ligação local começa perto do evento, não exatamente nele. */
export const ALT_IDS_WINDOW_MARGIN_MS = 15 * 60 * 1000;
const ALT_IDS_PAGE_SIZE = 1000;
const ALT_IDS_MAX_PAGES = 20;

/**
 * Subconjunto de `providerIds` que já está ligado a alguma ligação.
 *
 * - Primário: consulta por `.in()` em pedaços de `LINKED_IDS_CHUNK_SIZE`.
 * - Alternativo: uma leitura paginada das ligações da janela que têm
 *   `alt_api4com_ids` (poucas por hora), comparada em memória.
 *
 * Falha de leitura nunca derruba a rotina: o id fica "não ligado" e o evento
 * segue para a busca de candidatos, que só casa linhas com `api4com_call_id`
 * nulo (comportamento anterior).
 */
export async function findLinkedProviderIds(
  supabase: SupabaseClient<Database>,
  providerIds: readonly string[],
  windowStart: Date,
): Promise<Set<string>> {
  const wanted = new Set(providerIds);
  const linked = new Set<string>();
  if (wanted.size === 0) return linked;

  const primaryRows = await chunkedIn<{ api4com_call_id: string | null }>(
    [...wanted],
    (chunk) =>
      from(supabase, 'calls')
        .select('api4com_call_id:metadata->>api4com_call_id')
        .in('metadata->>api4com_call_id', chunk) as unknown as PromiseLike<{
        data: { api4com_call_id: string | null }[] | null;
        error: unknown;
      }>,
    LINKED_IDS_CHUNK_SIZE,
  );
  for (const row of primaryRows) {
    if (row.api4com_call_id && wanted.has(row.api4com_call_id)) linked.add(row.api4com_call_id);
  }

  const since = new Date(windowStart.getTime() - ALT_IDS_WINDOW_MARGIN_MS).toISOString();
  for (let page = 0; page < ALT_IDS_MAX_PAGES; page++) {
    const { data } = (await from(supabase, 'calls')
      .select('alt_ids:metadata->alt_api4com_ids')
      .gte('started_at', since)
      .not('metadata->alt_api4com_ids', 'is', null)
      .order('started_at', { ascending: true })
      .order('id', { ascending: true })
      .range(page * ALT_IDS_PAGE_SIZE, (page + 1) * ALT_IDS_PAGE_SIZE - 1)) as {
      data: { alt_ids: unknown }[] | null;
    };
    const rows = data ?? [];
    for (const row of rows) {
      if (!Array.isArray(row.alt_ids)) continue;
      for (const id of row.alt_ids) if (typeof id === 'string' && wanted.has(id)) linked.add(id);
    }
    if (rows.length < ALT_IDS_PAGE_SIZE) break;
  }

  return linked;
}
