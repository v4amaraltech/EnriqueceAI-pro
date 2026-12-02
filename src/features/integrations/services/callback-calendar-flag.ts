import type { SupabaseClient } from '@supabase/supabase-js';

import type { FlagScope } from '@/features/contact-engine/services/flag-scope.service';
import { isScopedFlagEnabled } from '@/features/contact-engine/services/flag-scope.service';
import { from } from '@/lib/supabase/from';

/**
 * Sincronização do retorno agendado com o Google Agenda do SDR (Fase 3). Nasce DESLIGADA: linha ausente em `app_flags`,
 * erro de leitura ou org fora de `allow_org_ids` = desligada. Desligada, NADA muda: o caminho manual segue como era (evento
 * criado sem guardar o id) e a coluna `scheduled_activities.calendar_event_id` nem é lida nem escrita.
 */
export const CALLBACK_CALENDAR_FLAG = 'callback_calendar_sync_v1';

export async function isCallbackCalendarSyncEnabled(scope?: FlagScope): Promise<boolean> {
  try {
    return await isScopedFlagEnabled(CALLBACK_CALENDAR_FLAG, scope);
  } catch {
    return false;
  }
}

/**
 * CORTE POR DATA. Retornos criados ANTES de a chave ligar já têm evento no Google (id aleatório, não guardado): sincronizá-los
 * criaria um segundo evento. Por isso só retornos com `created_at >= since` entram na sincronização.
 *
 * Onde fica o corte: no campo `note` da PRÓPRIA linha da chave em `app_flags`, no formato `since=2026-12-03T12:00:00-03:00` (ISO completo COM fuso; qualquer outro formato = corte inválido) (um
 * único `INSERT`/`UPDATE` liga a chave e fixa o corte, sem migration, sem deploy e visível no banco). Variável de ambiente
 * exigiria redeploy no Coolify e não mostra a data no banco. Sem corte válido, `since` é `null` e a sincronização NÃO age em
 * retorno nenhum (falha segura).
 */
/** SÓ ISO 8601 completo com fuso (`Z` ou `±hh:mm`): o `new Date()` livre aceitaria "1", "2026", "03/12/2026" (formato americano) e hora sem fuso (fuso do servidor), e um corte digitado assim cairia no passado. */
const STRICT_ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function parseCallbackCalendarSince(note: string | null | undefined): Date | null {
  const match = /(?:^|\s)since=(\S+)/.exec(note ?? '');
  const text = match?.[1];
  if (!text || !STRICT_ISO_WITH_ZONE.test(text)) return null;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  // O JS "arruma" datas que não existem (31/02 vira 03/03, 24:00 vira o dia seguinte): confere os números escritos.
  const [y, mo, d, h, mi] = [text.slice(0, 4), text.slice(5, 7), text.slice(8, 10), text.slice(11, 13), text.slice(14, 16)].map(Number) as [number, number, number, number, number];
  const calendar = new Date(Date.UTC(y, mo - 1, d));
  const real = calendar.getUTCFullYear() === y && calendar.getUTCMonth() === mo - 1 && calendar.getUTCDate() === d;
  return real && h <= 23 && mi <= 59 ? date : null;
}

export interface CallbackCalendarConfig {
  /** Orgs com a chave ligada (`'all'` = ligada para todos). */
  orgIds: string[] | 'all';
  /** Corte por data (ver acima); `null` = sem corte válido. */
  since: Date | null;
}

/** Lê a linha da chave UMA vez. `null` = desligada, ausente ou erro de leitura. Nunca lança. */
export async function readCallbackCalendarConfig(db: SupabaseClient): Promise<CallbackCalendarConfig | null> {
  try {
    const { data, error } = (await from(db, 'app_flags')
      .select('enabled, allow_org_ids, note')
      .eq('key', CALLBACK_CALENDAR_FLAG)
      .limit(1)) as { data: Array<{ enabled: boolean; allow_org_ids: string[] | null; note: string | null }> | null; error: { message: string } | null };
    const row = data?.[0];
    if (error || !row) return null;
    const since = parseCallbackCalendarSince(row.note);
    if (row.enabled === true) return { orgIds: 'all', since };
    const orgIds = (row.allow_org_ids ?? []).filter(Boolean);
    return orgIds.length > 0 ? { orgIds, since } : null;
  } catch {
    return null;
  }
}
