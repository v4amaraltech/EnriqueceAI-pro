import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { LIVE_AMD_ACTIVITY_MODEL } from '@/features/calls/live-amd-next-activity';
import { OPENROUTER_BASE_URL, openRouterHeaders } from '@/features/calls/services/openrouter-client';
import { ENGINE_PROVIDER_QUALIFICATION, ENGINE_PROVIDER_TRANSCRIPT } from '@/features/calls/services/transcription-engine/constants';

import type { MeetingPrefillResult } from '@/features/calls/types/meeting-prefill.types';
import { buildMeetingPrefillMessages, validateMeetingWhen, validateSpokenEmail } from '../utils/meeting-prefill';
import { isRealConversation } from '../utils/real-conversation';

import { updateCallMetadataKey } from './call-metadata-cas';
import { loadMotorHolidays } from './cockpit-auto-dial.service';

/**
 * "Agendar reunião" já preenchido. Só LÊ a transcrição. No máximo UMA chamada à IA por ligação; o resultado (data,
 * hora, tokens) fica em `calls.metadata.meeting_prefill`. O e-mail dito NÃO é gravado: fica só na memória do servidor
 * por um tempo, para o convite. Qualquer falha = `none` (diálogo como sempre).
 */

export const MEETING_PREFILL_KEY = 'meeting_prefill';
/** Mesmo modelo barato que o projeto já usa na ligação, pela mesma chave do OpenRouter. */
export const MEETING_PREFILL_MODEL = LIVE_AMD_ACTIVITY_MODEL;
const TIMEOUT_MS = 30_000;
const CALL_WINDOW_MS = 12 * 3_600_000;
const PENDING_TTL_MS = 60_000;
const EMAIL_TTL_MS = 2 * 3_600_000;

export interface PrefillDeps {
  /** Service role; toda consulta filtra a organização. */
  db: SupabaseClient;
  actor: { orgId: string; userId: string; isManager: boolean };
  now?: () => Date;
}

export interface PrefillRecord {
  v: 1;
  status: 'pending' | 'done' | 'failed';
  since: string;
  date: string | null;
  time: string | null;
  email_found: boolean;
  model: string;
  tokens_in: number;
  tokens_out: number;
  used_date?: boolean;
}

interface CallRow {
  id: string;
  status: string | null;
  answered_at: string | null;
  duration_seconds: number | null;
  sdr_disposition: string | null;
  transcription: string | null;
  started_at: string;
  metadata: Record<string, unknown> | null;
}

type Many<T> = { data: T[] | null; error: { message: string } | null };

const emails = new Map<string, { email: string; until: number }>();
export const clearPrefillEmails = () => emails.clear();

function recallEmail(callId: string, now: number): string | null {
  for (const [id, entry] of emails) if (entry.until <= now) emails.delete(id);
  return emails.get(callId)?.email ?? null;
}

const readRecord = (metadata: unknown) => ((metadata as Record<string, unknown> | null)?.[MEETING_PREFILL_KEY] as PrefillRecord | undefined) ?? null;

/**
 * A ligação MAIS RECENTE com este lead (do próprio SDR; gestor vê a da organização), e só se for uma conversa já
 * encerrada. Em curso, ou seguida de outra tentativa: nada, para não sugerir o combinado de uma ligação anterior.
 */
async function latestCall(deps: PrefillDeps, leadId: string, now: Date): Promise<CallRow | null> {
  let query = from(deps.db, 'calls')
    .select('id, status, answered_at, duration_seconds, sdr_disposition, transcription, started_at, metadata')
    .eq('org_id', deps.actor.orgId)
    .eq('lead_id', leadId)
    .gte('started_at', new Date(now.getTime() - CALL_WINDOW_MS).toISOString());
  if (!deps.actor.isManager) query = query.eq('user_id', deps.actor.userId);
  const { data, error } = (await query.order('started_at', { ascending: false }).limit(1)) as Many<CallRow>;
  if (error) throw new Error(`calls: ${error.message}`);
  const call = data?.[0];
  return call && (call.duration_seconds ?? 0) > 0 && isRealConversation(call) ? call : null;
}

async function loadMaterial(deps: PrefillDeps, call: CallRow): Promise<{ transcript: string; summary: string | null } | null> {
  const [transcripts, qualifications] = await Promise.all([
    from(deps.db, 'call_transcripts_v2').select('text').eq('org_id', deps.actor.orgId).eq('call_id', call.id).eq('provider', ENGINE_PROVIDER_TRANSCRIPT).eq('status', 'completed').limit(1) as PromiseLike<Many<{ text: string | null }>>,
    from(deps.db, 'call_qualifications').select('summary').eq('org_id', deps.actor.orgId).eq('call_id', call.id).eq('provider', ENGINE_PROVIDER_QUALIFICATION).eq('status', 'completed').limit(1) as PromiseLike<Many<{ summary: string | null }>>,
  ]);
  const error = transcripts.error ?? qualifications.error;
  if (error) throw new Error(`transcrição: ${error.message}`);
  const transcript = transcripts.data?.[0]?.text?.trim() || call.transcription?.trim();
  return transcript ? { transcript, summary: qualifications.data?.[0]?.summary?.trim() || null } : null;
}

async function askModel(messages: ReturnType<typeof buildMeetingPrefillMessages>) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY não configurada');
  const response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: openRouterHeaders(apiKey),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({ model: MEETING_PREFILL_MODEL, temperature: 0, max_tokens: 1500, reasoning: { effort: 'minimal' }, response_format: { type: 'json_object' }, messages }),
  });
  // Só o código: o corpo do erro pode repetir a transcrição.
  if (!response.ok) throw new Error(`OpenRouter ${response.status}`);
  const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  return { content: payload.choices?.[0]?.message?.content ?? '', tokensIn: payload.usage?.prompt_tokens ?? 0, tokensOut: payload.usage?.completion_tokens ?? 0 };
}

function parse(content: string): Record<string, unknown> | null {
  try {
    const json: unknown = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1));
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Confere de novo na leitura: uma data guardada pode já ter passado. */
async function toResult(deps: PrefillDeps, call: CallRow, record: PrefillRecord, email: string | null, now: Date): Promise<MeetingPrefillResult> {
  const when = validateMeetingWhen(record, now, await loadMotorHolidays(deps.db));
  return when.date || email ? { status: 'ready', callId: call.id, callAt: call.started_at, ...when, email, source: 'ia' } : { status: 'none' };
}

export async function getMeetingPrefill(deps: PrefillDeps, leadId: string): Promise<MeetingPrefillResult> {
  const now = deps.now?.() ?? new Date();
  try {
    const call = await latestCall(deps, leadId, now);
    if (!call) return { status: 'none' };
    const stored = readRecord(call.metadata);
    const fresh = (r: PrefillRecord) => r.status === 'pending' && now.getTime() - Date.parse(r.since) < PENDING_TTL_MS;
    if (stored) {
      if (stored.status === 'done') return toResult(deps, call, stored, recallEmail(call.id, now.getTime()), now);
      return fresh(stored) ? { status: 'pending' } : { status: 'none' };
    }

    // Antes da transcrição nada é gasto.
    const material = await loadMaterial(deps, call);
    if (!material) return { status: 'pending' };

    const scope = { callId: call.id, orgId: deps.actor.orgId, key: MEETING_PREFILL_KEY };
    const reserved: PrefillRecord = { v: 1, status: 'pending', since: now.toISOString(), date: null, time: null, email_found: false, model: MEETING_PREFILL_MODEL, tokens_in: 0, tokens_out: 0 };
    const reservation = await updateCallMetadataKey(deps.db, scope, (metadata) => (readRecord(metadata) ? null : reserved));
    if (reservation !== 'saved') return reservation === 'unchanged' ? { status: 'pending' } : { status: 'none' };

    let record: PrefillRecord = { ...reserved, status: 'failed' };
    let email: string | null = null;
    try {
      const answer = await askModel(buildMeetingPrefillMessages({ callAt: new Date(call.started_at), ...material }));
      record = { ...record, tokens_in: answer.tokensIn, tokens_out: answer.tokensOut };
      const json = parse(answer.content);
      if (json) {
        email = validateSpokenEmail(json.email, material.transcript);
        record = { ...record, status: 'done', ...validateMeetingWhen(json, now, await loadMotorHolidays(deps.db)), email_found: Boolean(email) };
        if (email) emails.set(call.id, { email, until: now.getTime() + EMAIL_TTL_MS });
      }
    } catch (err) {
      console.error('[meeting-prefill] ia:', err instanceof Error ? err.message.slice(0, 120) : 'erro');
    }
    await updateCallMetadataKey(deps.db, scope, () => record);
    return record.status === 'done' ? toResult(deps, call, record, email, now) : { status: 'none' };
  } catch (err) {
    console.error('[meeting-prefill]', err instanceof Error ? err.message.slice(0, 120) : 'erro');
    return { status: 'none' };
  }
}

/** O SDR agendou no horário sugerido (medição). */
export async function markMeetingPrefillUsed(deps: PrefillDeps, callId: string): Promise<boolean> {
  let query = from(deps.db, 'calls').select('id').eq('id', callId).eq('org_id', deps.actor.orgId);
  if (!deps.actor.isManager) query = query.eq('user_id', deps.actor.userId);
  const { data } = (await query.maybeSingle()) as { data: { id: string } | null };
  if (!data) return false;
  const outcome = await updateCallMetadataKey(deps.db, { callId, orgId: deps.actor.orgId, key: MEETING_PREFILL_KEY }, (metadata) => {
    const record = readRecord(metadata);
    return record?.date && !record.used_date ? { ...record, used_date: true } : null;
  });
  return outcome === 'saved';
}
