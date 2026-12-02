import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';
import { getAppUrl } from '@/lib/utils/app-url';

import {
  CalendarConflictError,
  CalendarEventGoneError,
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarConnectionWith,
  updateCalendarEvent,
  type CreateEventInput,
} from './calendar.service';
import { readCallbackCalendarConfig } from './callback-calendar-flag';

/**
 * Retorno agendado ↔ Google Agenda do SDR (Fase 3, PR-A2).
 *
 * Uma coluna (`scheduled_activities.calendar_event_id`) + id de evento DETERMINÍSTICO ('ret' + id do retorno sem hífens):
 * criar duas vezes é impossível (o Google devolve 409 para o mesmo id e tratamos como "já existe"). O evento é só do SDR:
 * SEM convidados e com `sendUpdates='none'` ao criar, alterar e apagar. Falha do Google NUNCA desfaz o retorno: nada aqui
 * lança; o erro vai para o log `[callback-calendar]` e a coluna fica como estava (a rotina tenta de novo).
 *
 * A coluna só é lida/escrita por este módulo, que só é chamado com a chave `callback_calendar_sync_v1` ligada. Se a coluna
 * não existir (migration ainda não aplicada, erro 42703) é falha segura: `column_missing`, log e nada mais.
 * O client recebido deve ser service role (lê a conexão do Google do dono do retorno).
 */

const EVENT_DURATION_MS = 15 * 60 * 1000;
/** Retorno vencido há mais que isto não ganha evento novo. */
export const CALENDAR_SYNC_STALE_MS = 60 * 60 * 1000;
/** Teto de operações no Google por rodada da rotina (cabe nos 15 s do pg_net). */
export const CALENDAR_SYNC_MAX_OPERATIONS = 10;
/** Candidatos por consulta. A fila já vem filtrada no SQL (org com a chave + SDR com Google), então nada "preso" ocupa a janela. */
const CANDIDATE_WINDOW = 100;
/** Item que falhou só é tentado de novo depois deste tempo (o `updated_at` é renovado na falha). */
export const CALENDAR_SYNC_RETRY_AFTER_MS = 10 * 60 * 1000;
/** SDRs por consulta (`.in()` curto, nunca gigante). */
const USER_CHUNK = 50;
const UNDEFINED_COLUMN = '42703';

/** Id determinístico do evento do retorno (base32hex em minúsculas: `a-v` e `0-9`). */
export function returnEventId(activityId: string): string {
  return `ret${activityId.replace(/-/g, '').toLowerCase()}`;
}

/** Id da recriação (evento apagado no Google): `<base>r1`, `<base>r2`… determinístico, nunca repete o id apagado. */
export function nextReturnEventId(activityId: string, currentId: string | null): string {
  const base = returnEventId(activityId);
  const match = currentId?.startsWith(base) ? /^r(\d+)$/.exec(currentId.slice(base.length)) : null;
  return `${base}r${match ? Number(match[1]) + 1 : 1}`;
}

type DbError = { code?: string; message?: string } | null;
const isMissingColumn = (error: DbError | undefined) =>
  Boolean(error && (error.code === UNDEFINED_COLUMN || (/calendar_event_id/i.test(error.message ?? '') && /does not exist/i.test(error.message ?? ''))));

interface ActivityRow {
  id: string;
  org_id: string;
  lead_id: string;
  user_id: string;
  channel: string;
  call_provider: string | null;
  scheduled_at: string;
  notes: string | null;
  status: string;
  kind: string | null;
  created_at: string;
  calendar_event_id: string | null;
}

export type SyncResult =
  | { status: 'created' | 'updated' | 'recreated' | 'exists' | 'removed' }
  | { status: 'skipped_no_google' | 'skipped' | 'skipped_old' | 'nothing_to_remove' | 'column_missing' | 'failed' };

const ACTIVITY_COLUMNS = 'id, org_id, lead_id, user_id, channel, call_provider, scheduled_at, notes, status, kind, created_at, calendar_event_id';

async function loadActivity(db: SupabaseClient, activityId: string, orgId?: string): Promise<{ row: ActivityRow | null; error: DbError }> {
  let query = from(db, 'scheduled_activities' as never).select(ACTIVITY_COLUMNS).eq('id', activityId);
  // Quem chama com a org da sessão não consegue mexer em retorno de outra org por UUID.
  if (orgId) query = query.eq('org_id', orgId);
  const { data, error } = (await query.maybeSingle()) as { data: ActivityRow | null; error: DbError };
  return { row: data, error };
}

async function saveEventId(db: SupabaseClient, row: ActivityRow, eventId: string | null): Promise<boolean> {
  const { error } = (await from(db, 'scheduled_activities' as never)
    .update({ calendar_event_id: eventId } as Record<string, unknown>)
    .eq('id', row.id)
    .eq('org_id', row.org_id)) as { error: DbError };
  if (error) {
    console.error(`[callback-calendar] activity=${row.id} não consegui gravar calendar_event_id:`, error.message);
    return false;
  }
  return true;
}

const CHANNEL_LABELS: Record<string, string> = { phone: 'Ligação', whatsapp: 'WhatsApp', email: 'Email', linkedin: 'LinkedIn', research: 'Pesquisa' };
const channelLabel = (channel: string, callProvider: string | null) =>
  channel === 'phone' && callProvider === 'whatsapp' ? 'Ligação (WhatsApp)' : (CHANNEL_LABELS[channel] ?? channel);

async function buildEvent(db: SupabaseClient, row: ActivityRow): Promise<CreateEventInput> {
  const { data: lead } = (await from(db, 'leads')
    .select('nome_fantasia, razao_social, first_name, last_name')
    .eq('id', row.lead_id)
    .eq('org_id', row.org_id)
    .maybeSingle()) as { data: { nome_fantasia: string | null; razao_social: string | null; first_name: string | null; last_name: string | null } | null };
  const leadName = lead?.nome_fantasia ?? lead?.razao_social ?? ([lead?.first_name, lead?.last_name].filter(Boolean).join(' ') || 'Lead');

  const start = new Date(row.scheduled_at);
  const summary = row.notes ? `Retorno agendado\n\n${row.notes}` : 'Retorno agendado via EnriqueceAI';
  const leadUrl = new URL(`/leads/${row.lead_id}`, getAppUrl()).toString();

  return {
    title: `${channelLabel(row.channel, row.call_provider)}: ${leadName}`,
    description: `${summary}\n\nAbrir o lead: ${leadUrl}`,
    startTime: start.toISOString(),
    endTime: new Date(start.getTime() + EVENT_DURATION_MS).toISOString(),
    // Sem telefone nem e-mail do lead, sem convidados, e o Google nunca avisa ninguém.
    sendUpdates: 'none',
    extendedProperties: { scheduled_activity_id: row.id, source: 'enriqueceai_return' },
  };
}

/**
 * Cria o evento do retorno (id determinístico) ou, se a coluna já guarda um id, ajusta o horário/conteúdo (PATCH). Evento
 * apagado no Google (404/410/cancelado) é recriado com um id novo derivado. Só retorno PENDENTE. Nunca lança.
 */
export async function syncReturnEvent(db: SupabaseClient, activityId: string, options: { orgId?: string } = {}): Promise<SyncResult> {
  try {
    const { row, error } = await loadActivity(db, activityId, options.orgId);
    if (isMissingColumn(error)) {
      console.error('[callback-calendar] coluna calendar_event_id ausente (migration não aplicada): nada feito');
      return { status: 'column_missing' };
    }
    if (error || !row) {
      console.error(`[callback-calendar] activity=${activityId} não lido:`, error?.message ?? 'não encontrado');
      return { status: 'failed' };
    }
    // Só retorno PENDENTE (a tarefa "Definir destino" do robô, kind limbo_followup, não vai para a agenda).
    if (row.status !== 'pending' || (row.kind ?? 'return') !== 'return') return { status: 'skipped' };

    // CORTE POR DATA: retorno criado antes da chave já tem evento antigo (id aleatório, não guardado) e continua como hoje; a
    // sincronização não cria um 2º evento nem mexe no horário dele. Sem corte configurado, não age em retorno nenhum.
    const config = await readCallbackCalendarConfig(db);
    // `!(>=)` e não `<`: data ilegível (NaN) PULA em vez de passar (falha segura).
    if (!config?.since || !(Date.parse(row.created_at) >= config.since.getTime())) return { status: 'skipped_old' };

    const connection = await getCalendarConnectionWith(db, row.user_id, row.org_id);
    if (!connection) return { status: 'skipped_no_google' };

    const input = await buildEvent(db, row);

    if (row.calendar_event_id) {
      try {
        await updateCalendarEvent(connection, row.calendar_event_id, input);
        return { status: 'updated' };
      } catch (err) {
        if (!(err instanceof CalendarEventGoneError)) throw err;
        // Apagado no Google: recria com o id seguinte (o id apagado não pode ser reutilizado).
        const newId = nextReturnEventId(row.id, row.calendar_event_id);
        try {
          await createCalendarEvent(connection, { ...input, eventId: newId });
        } catch (createErr) {
          if (!(createErr instanceof CalendarConflictError)) throw createErr;
        }
        await saveEventId(db, row, newId);
        return { status: 'recreated' };
      }
    }

    const eventId = returnEventId(row.id);
    let status: 'created' | 'exists' = 'created';
    try {
      await createCalendarEvent(connection, { ...input, eventId });
    } catch (err) {
      // 409: o evento deste retorno já existe (criado antes de a coluna ser gravada): só guarda o id.
      if (!(err instanceof CalendarConflictError)) throw err;
      status = 'exists';
    }
    await saveEventId(db, row, eventId);
    return { status };
  } catch (err) {
    console.error(`[callback-calendar] activity=${activityId} falhou:`, err instanceof Error ? err.message : err);
    return { status: 'failed' };
  }
}

/** Apaga o evento do retorno (sem avisar ninguém; 404/410 = já não existe) e zera a coluna. Nunca lança. */
export async function removeReturnEvent(db: SupabaseClient, activityId: string): Promise<SyncResult> {
  try {
    const { row, error } = await loadActivity(db, activityId);
    if (isMissingColumn(error)) return { status: 'column_missing' };
    if (error || !row) return { status: 'failed' };
    if (!row.calendar_event_id) return { status: 'nothing_to_remove' };

    const connection = await getCalendarConnectionWith(db, row.user_id, row.org_id);
    // Sem Google conectado agora: mantém a coluna; a rotina tenta de novo quando voltar.
    if (!connection) return { status: 'skipped_no_google' };

    await deleteCalendarEvent(connection, row.calendar_event_id, { sendUpdates: 'none', notFoundOk: true });
    await saveEventId(db, row, null);
    return { status: 'removed' };
  } catch (err) {
    console.error(`[callback-calendar] activity=${activityId} remoção falhou:`, err instanceof Error ? err.message : err);
    return { status: 'failed' };
  }
}

export interface CallbackCalendarSyncSummary {
  created: number;
  updated: number;
  removed: number;
  skipped_no_google: number;
  failed: number;
  /** A coluna não existe (migration ainda não aplicada): a rodada não fez nada. */
  column_missing: boolean;
}

/**
 * Rede de segurança (a cada ~10 min): apaga o evento de retorno CANCELADO e cria o de retorno PENDENTE sem evento. A fila já
 * sai filtrada NO SQL: só orgs com a chave (`app_flags.allow_org_ids`), só SDRs com Google conectado, só retornos criados a
 * partir do corte por data e só itens que não falharam há menos de 10 minutos (a falha renova `updated_at`). Assim nada
 * "preso" (org sem chave, SDR desconectado, erro persistente) ocupa a janela e trava quem vem atrás. No máximo `limit`
 * operações no Google por rodada. Concluído/expirado: o evento fica (histórico do dia). Sem corte válido, nada é criado.
 */
export async function runCallbackCalendarSync(
  db: SupabaseClient,
  now: Date,
  options: { limit?: number } = {},
): Promise<CallbackCalendarSyncSummary> {
  const limit = options.limit ?? CALENDAR_SYNC_MAX_OPERATIONS;
  const summary: CallbackCalendarSyncSummary = { created: 0, updated: 0, removed: 0, skipped_no_google: 0, failed: 0, column_missing: false };

  const config = await readCallbackCalendarConfig(db);
  if (!config) return summary;

  // SDRs com Google conectado nas orgs com a chave.
  let connections = from(db, 'calendar_connections').select('user_id').eq('status', 'connected');
  if (config.orgIds !== 'all') connections = connections.in('org_id', config.orgIds);
  const { data: connected, error: connectionsError } = (await connections) as { data: Array<{ user_id: string }> | null; error: DbError };
  if (connectionsError || !connected) {
    console.error('[callback-calendar] conexões do Google:', connectionsError?.message ?? 'sem dados');
    return summary;
  }
  const userIds = [...new Set(connected.map((c) => c.user_id))];
  if (userIds.length === 0) return summary;

  const retryBefore = new Date(now.getTime() - CALENDAR_SYNC_RETRY_AFTER_MS).toISOString();
  const staleAfter = new Date(now.getTime() - CALENDAR_SYNC_STALE_MS).toISOString();
  let operations = 0;

  const record = (result: SyncResult) => {
    if (result.status === 'created' || result.status === 'exists' || result.status === 'recreated') summary.created++;
    else if (result.status === 'updated') summary.updated++;
    else if (result.status === 'removed') summary.removed++;
    else if (result.status === 'skipped_no_google') summary.skipped_no_google++;
    else if (result.status === 'failed') summary.failed++;
    else if (result.status === 'column_missing') summary.column_missing = true;
    // `skipped`, `skipped_old` e `nothing_to_remove`: nada a contar.
  };
  const spends = (result: SyncResult) => ['created', 'exists', 'recreated', 'updated', 'removed', 'failed'].includes(result.status);

  /** Falhou: renova `updated_at` para o item só voltar à fila depois do tempo de espera (não trava os de trás). */
  const backOff = async (item: { id: string; org_id: string }) => {
    await from(db, 'scheduled_activities' as never)
      .update({ updated_at: now.toISOString() } as Record<string, unknown>)
      .eq('id', item.id)
      .eq('org_id', item.org_id);
  };
  const handle = async (item: { id: string; org_id: string }, run: () => Promise<SyncResult>) => {
    const result = await run();
    record(result);
    // Falha OU "sem Google" (conexão marcada como conectada mas sem token utilizável): o item espera, não volta toda rodada.
    if (result.status === 'failed' || result.status === 'skipped_no_google') await backOff(item);
    if (spends(result)) operations++;
  };
  // O builder do PostgREST é frouxo aqui (`from()` do projeto); tipar o encadeamento estoura a profundidade do TypeScript.
  const scoped = (query: any, chunk: string[]): any => {
    const byUser = query.in('user_id', chunk);
    return config.orgIds === 'all' ? byUser : byUser.in('org_id', config.orgIds);
  };

  for (let i = 0; i < userIds.length; i += USER_CHUNK) {
    const chunk = userIds.slice(i, i + USER_CHUNK);

    // 1) Cancelados que ainda têm evento.
    const removeQueue = (await scoped(
      from(db, 'scheduled_activities' as never)
        .select('id, org_id')
        .eq('status', 'cancelled')
        .not('calendar_event_id', 'is', null)
        .lte('updated_at', retryBefore),
      chunk,
    )
      .order('updated_at', { ascending: true })
      .limit(CANDIDATE_WINDOW)) as { data: Array<{ id: string; org_id: string }> | null; error: DbError };
    if (isMissingColumn(removeQueue.error)) {
      console.error('[callback-calendar] coluna calendar_event_id ausente (migration não aplicada): rodada vazia');
      return { ...summary, column_missing: true };
    }
    if (removeQueue.error) console.error('[callback-calendar] fila de remoção:', removeQueue.error.message);
    for (const item of removeQueue.data ?? []) {
      if (operations >= limit) return summary;
      await handle(item, () => removeReturnEvent(db, item.id));
    }

    // 2) Pendentes sem evento criados a partir do corte (retorno de ligação/WhatsApp/e-mail...; `kind = 'return'`) e ainda
    //    não vencidos há mais de 1 h. Sem corte válido, esta fila nem é consultada.
    if (!config.since) continue;
    const missingQueue = (await scoped(
      from(db, 'scheduled_activities' as never)
        .select('id, org_id')
        .eq('status', 'pending')
        .eq('kind', 'return')
        .is('calendar_event_id', null)
        .gt('scheduled_at', staleAfter)
        .gte('created_at', config.since.toISOString())
        .lte('updated_at', retryBefore),
      chunk,
    )
      .order('scheduled_at', { ascending: true })
      .limit(CANDIDATE_WINDOW)) as { data: Array<{ id: string; org_id: string }> | null; error: DbError };
    if (isMissingColumn(missingQueue.error)) return { ...summary, column_missing: true };
    if (missingQueue.error) console.error('[callback-calendar] fila de criação:', missingQueue.error.message);
    for (const item of missingQueue.data ?? []) {
      if (operations >= limit) return summary;
      await handle(item, () => syncReturnEvent(db, item.id));
    }
  }

  return summary;
}
