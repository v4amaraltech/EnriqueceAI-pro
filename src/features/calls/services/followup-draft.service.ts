import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { FollowupDraftError, generateFollowupDraft } from '@/features/ai/services/followup-draft.service';
import { readAiOutcome } from '@/features/calls/ai-outcome';
import { ENGINE_PROVIDER_QUALIFICATION, ENGINE_PROVIDER_TRANSCRIPT } from '@/features/calls/services/transcription-engine/constants';
import { checkManualSend } from '@/features/contact-holds/services/manual-send-guard';

import { FOLLOWUP_MESSAGES, type FollowupChannel, type FollowupDraftResult } from '@/features/calls/types/followup-draft.types';
import { isRealConversation, NON_CONVERSATION_DISPOSITIONS } from '../utils/real-conversation';

import { type CallAccessRow, type OutcomeActor, loadAccessibleCall } from './call-outcome.service';
import { type FollowupRecord, emptyRecord, hasDraft, readRecord, updateFollowupRecord } from './followup-draft-record';

/**
 * Rascunho de follow-up pós-conversa. Nada é enviado. Falha de leitura = não gera.
 * A posse é conferida com o cliente do usuário; o resto é lido com service role, sempre filtrando `org_id`.
 * Rascunho, tentativas, tokens e cópias ficam em `calls.metadata.followup_draft` (ver `followup-draft-record`).
 */

/** Chamadas à IA por ligação, contando falhas e respostas recusadas. */
export const FOLLOWUP_MAX_ATTEMPTS = 3;
/** Reserva mais velha que isto é de um pedido que morreu (a rota dura no máximo 60 s). */
const PENDING_TTL_MS = 60_000;

export interface FollowupDeps {
  /** Cliente do usuário (posse). */
  supabase: SupabaseClient;
  /** Service role. */
  db: SupabaseClient;
  actor: OutcomeActor;
  sdrFirstName: string | null;
  now?: () => Date;
}

interface LeadRow {
  nome_fantasia: string | null;
  razao_social: string | null;
  first_name: string | null;
  job_title: string | null;
  segmento: string | null;
  email: string | null;
  telefone: string | null;
}

interface CallExtraRow {
  status: string | null;
  contact_id: string | null;
  transcription: string | null;
}

interface QualificationRow {
  status: string;
  summary: string | null;
  next_step_suggestion: string | null;
  interest: string | null;
  objections: unknown;
}

type One<T> = { data: T | null; error: { message: string } | null };
type Many<T> = { data: T[] | null; error: { message: string } | null };

const NEXT_STEP: Record<string, string> = { meeting: 'agendar reunião', callback: 'ligar novamente' };
const INTEREST: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto' };
const OBJECTION: Record<string, string> = {
  price: 'preço',
  timing: 'momento',
  competitor: 'concorrente',
  no_need: 'sem necessidade',
  authority: 'sem poder de decisão',
};
const IN_PROGRESS: ReadonlySet<string> = new Set(['pending', 'processing']);

type Access = { call: CallAccessRow; lead: LeadRow; extra: CallExtraRow } | { result: FollowupDraftResult };

async function loadContext(deps: FollowupDeps, callId: string): Promise<Access> {
  const failed = (where: string, message: string): Access => {
    console.error(`[followup-draft] ${where}:`, message);
    return { result: { status: 'error', message: FOLLOWUP_MESSAGES.readFailed } };
  };

  const loaded = await loadAccessibleCall(deps.supabase, deps.actor, callId);
  if (!loaded) return { result: { status: 'disabled' } };
  if ('error' in loaded) return { result: { status: 'error', message: FOLLOWUP_MESSAGES.readFailed } };
  const { call } = loaded;
  if (!call.lead_id) return { result: { status: 'disabled' } };

  const [lead, extra] = await Promise.all([
    from(deps.db, 'leads')
      .select('nome_fantasia, razao_social, first_name, job_title, segmento, email, telefone')
      .eq('id', call.lead_id)
      .eq('org_id', deps.actor.orgId)
      .is('deleted_at', null)
      .maybeSingle() as PromiseLike<One<LeadRow>>,
    from(deps.db, 'calls').select('status, contact_id, transcription').eq('id', callId).eq('org_id', deps.actor.orgId).maybeSingle() as PromiseLike<One<CallExtraRow>>,
  ]);
  if (lead.error) return failed('leads', lead.error.message);
  if (extra.error || !extra.data) return failed('calls', extra.error?.message ?? 'sem linha');
  if (!lead.data) return { result: { status: 'disabled' } };
  return { call, lead: lead.data, extra: extra.data };
}

type Guard = { allowed: FollowupChannel[]; blocked: FollowupRecord['blocked'] } | { error: true };

/**
 * Mesma regra do envio manual de conversa, por canal. O WhatsApp confere o número discado e o principal.
 * Canal sem destino (sem telefone ou sem e-mail) não tem rascunho.
 */
async function guardChannels(deps: FollowupDeps, call: CallAccessRow, lead: LeadRow): Promise<Guard> {
  const phones = [...new Set([call.destination, lead.telefone].map((p) => p?.trim() ?? '').filter((p) => p.replace(/\D/g, '').length >= 8))];
  const email = lead.email?.trim() ?? '';
  const targets: Array<[FollowupChannel, string[]]> = [
    ['whatsapp', phones],
    ['email', email.includes('@') ? [email] : []],
  ];
  const allowed: FollowupChannel[] = [];
  const blocked: FollowupRecord['blocked'] = {};
  for (const [channel, destinations] of targets) {
    if (destinations.length === 0) {
      blocked[channel] = 'no_destination';
      continue;
    }
    for (const destination of destinations) {
      const check = await checkManualSend(
        { orgId: deps.actor.orgId, leadId: call.lead_id as string, channel, destination, purpose: 'conversation' },
        deps.db,
      );
      if (check.status === 'error') return { error: true };
      if (check.status === 'blocked') {
        blocked[channel] = check.reason === 'contact_hold' || check.reason === 'email_suppressed' ? check.reason : 'blocked';
        break;
      }
    }
    if (!blocked[channel]) allowed.push(channel);
  }
  return { allowed, blocked };
}

function blockedResult(guard: Exclude<Guard, { error: true }>): FollowupDraftResult {
  const noDestination = guard.blocked.whatsapp === 'no_destination' && guard.blocked.email === 'no_destination';
  return { status: 'blocked', message: noDestination ? FOLLOWUP_MESSAGES.noDestination : FOLLOWUP_MESSAGES.blocked };
}

const limitReached: FollowupDraftResult = { status: 'limit', message: FOLLOWUP_MESSAGES.limit };

/** Entrega o rascunho salvo, escondendo o canal que ficou bloqueado depois de escrito. */
function toReady(record: FollowupRecord, guard: Exclude<Guard, { error: true }>, warning?: string): FollowupDraftResult {
  const whatsapp = guard.blocked.whatsapp ? null : record.whatsapp;
  const email = guard.blocked.email ? null : record.email;
  if (!whatsapp && !email) return blockedResult(guard);
  return {
    status: 'ready',
    whatsapp,
    email,
    missing: record.missing,
    blocked: guard.blocked,
    regenerationsLeft: Math.max(0, FOLLOWUP_MAX_ATTEMPTS - record.attempts),
    ...(warning ? { warning } : {}),
  };
}

/** Estado para a tela: só lê. Nunca chama a IA. */
export async function readFollowupDraft(deps: FollowupDeps, callId: string): Promise<FollowupDraftResult> {
  const context = await loadContext(deps, callId);
  if ('result' in context) return context.result;
  const record = readRecord(context.call.metadata);
  const exhausted = (record?.attempts ?? 0) >= FOLLOWUP_MAX_ATTEMPTS;
  if (!hasDraft(record)) return exhausted ? limitReached : { status: 'idle' };
  const guard = await guardChannels(deps, context.call, context.lead);
  if ('error' in guard) return { status: 'error', message: FOLLOWUP_MESSAGES.checkFailed };
  return toReady(record, guard);
}

type Material = { summary: string | null; nextStep: string | null; interest: string | null; objection: string | null; notes: string | null; transcript: string | null };

/** O que se sabe da conversa. Resumo do motor, senão o da IA da ligação; transcrição só sem resumo. */
async function loadMaterial(deps: FollowupDeps, call: CallAccessRow, extra: CallExtraRow): Promise<Material | 'not_ready' | 'error'> {
  const { data: rows, error } = (await from(deps.db, 'call_qualifications')
    .select('status, summary, next_step_suggestion, interest, objections')
    .eq('org_id', deps.actor.orgId)
    .eq('call_id', call.id)
    .eq('provider', ENGINE_PROVIDER_QUALIFICATION)
    .order('updated_at', { ascending: false })
    .limit(1)) as Many<QualificationRow>;
  if (error) {
    console.error('[followup-draft] call_qualifications:', error.message);
    return 'error';
  }
  const q = rows?.[0] ?? null;
  const done = q?.status === 'completed' ? q : null;
  const summary = done?.summary?.trim() || readAiOutcome(call.metadata)?.summary?.trim() || null;
  const notes = call.notes?.trim() || null;

  let transcript: string | null = null;
  if (!summary) {
    // Resumo a caminho: esperar é melhor (e manda menos dado) do que usar a transcrição.
    if ((q && IN_PROGRESS.has(q.status)) || IN_PROGRESS.has(call.transcription_status ?? '')) return 'not_ready';
    const { data: transcripts, error: transcriptError } = (await from(deps.db, 'call_transcripts_v2')
      .select('text')
      .eq('org_id', deps.actor.orgId)
      .eq('call_id', call.id)
      .eq('provider', ENGINE_PROVIDER_TRANSCRIPT)
      .eq('status', 'completed')
      .limit(1)) as Many<{ text: string | null }>;
    if (transcriptError) {
      console.error('[followup-draft] call_transcripts_v2:', transcriptError.message);
      return 'error';
    }
    transcript = transcripts?.[0]?.text?.trim() || extra.transcription?.trim() || null;
    if (!transcript && !notes) return 'not_ready';
  }

  const objections = done?.objections as { main_type?: string } | null | undefined;
  return {
    summary,
    notes,
    transcript,
    nextStep: NEXT_STEP[done?.next_step_suggestion ?? ''] ?? null,
    interest: INTEREST[done?.interest ?? ''] ?? null,
    objection: OBJECTION[objections?.main_type ?? ''] ?? null,
  };
}

const isPending = (record: FollowupRecord, now: Date) => Boolean(record.pending && now.getTime() - Date.parse(record.pending.since) < PENDING_TTL_MS);

type Reservation = { id: string } | { refused: 'limit' | 'busy' | 'ready'; record: FollowupRecord } | { failed: true };

/** Conta a tentativa ANTES de chamar a IA. Dois pedidos ao mesmo tempo: só um consegue reservar. */
async function reserveAttempt(deps: FollowupDeps, callId: string, regenerate: boolean): Promise<Reservation> {
  const id = crypto.randomUUID();
  const now = deps.now?.() ?? new Date();
  let refused: { refused: 'limit' | 'busy' | 'ready'; record: FollowupRecord } | null = null;
  const outcome = await updateFollowupRecord(deps.db, { callId, orgId: deps.actor.orgId }, (current) => {
    const record = current ?? emptyRecord();
    const why = isPending(record, now) ? 'busy' : hasDraft(record) && !regenerate ? 'ready' : record.attempts >= FOLLOWUP_MAX_ATTEMPTS ? 'limit' : null;
    refused = why ? { refused: why, record } : null;
    return why ? null : { ...record, attempts: record.attempts + 1, pending: { id, since: now.toISOString() } };
  });
  if (outcome === 'saved') return { id };
  return outcome === 'unchanged' && refused ? refused : { failed: true };
}

/** Fecha a reserva em cima do registro atual (cópias feitas no meio ficam). Devolve o registro gravado. */
async function settle(deps: FollowupDeps, callId: string, id: string, change: (current: FollowupRecord) => Partial<FollowupRecord>): Promise<FollowupRecord | null> {
  let written: FollowupRecord | null = null;
  const outcome = await updateFollowupRecord(deps.db, { callId, orgId: deps.actor.orgId }, (current) => {
    const record = current ?? emptyRecord();
    written = { ...record, ...change(record), pending: record.pending?.id === id ? null : record.pending };
    return written;
  });
  return outcome === 'saved' ? written : null;
}

/** Resposta quando não dá (ou não precisa) chamar a IA. */
function refusal(why: 'limit' | 'busy' | 'ready', record: FollowupRecord, guard: Exclude<Guard, { error: true }>): FollowupDraftResult {
  if (why === 'ready') return toReady(record, guard);
  const message = why === 'limit' ? FOLLOWUP_MESSAGES.limit : FOLLOWUP_MESSAGES.busy;
  if (hasDraft(record)) return toReady(record, guard, message);
  return why === 'limit' ? limitReached : { status: 'not_ready', message };
}

export async function writeFollowupDraft(deps: FollowupDeps, callId: string, regenerate: boolean): Promise<FollowupDraftResult> {
  const context = await loadContext(deps, callId);
  if ('result' in context) return context.result;
  const { call, lead, extra } = context;

  const previous = readRecord(call.metadata);
  const guard = await guardChannels(deps, call, lead);
  if ('error' in guard) return { status: 'error', message: FOLLOWUP_MESSAGES.checkFailed };
  if (hasDraft(previous) && !regenerate) return toReady(previous, guard);
  if (previous && previous.attempts >= FOLLOWUP_MAX_ATTEMPTS) return refusal('limit', previous, guard);
  if (guard.allowed.length === 0) return blockedResult(guard);

  if (!isRealConversation({ ...call, status: extra.status })) {
    if (call.sdr_disposition && NON_CONVERSATION_DISPOSITIONS.has(call.sdr_disposition)) {
      return { status: 'not_conversation', message: FOLLOWUP_MESSAGES.notConversation };
    }
    // Sem desfecho ainda: a operadora ou o registro podem não ter chegado.
    if (!call.sdr_disposition) return { status: 'not_ready', message: FOLLOWUP_MESSAGES.notReady };
  }

  const material = await loadMaterial(deps, call, extra);
  if (material === 'error') return { status: 'error', message: FOLLOWUP_MESSAGES.readFailed };
  if (material === 'not_ready') return { status: 'not_ready', message: FOLLOWUP_MESSAGES.notReady };

  const reservation = await reserveAttempt(deps, callId, regenerate);
  if ('failed' in reservation) return { status: 'error', message: FOLLOWUP_MESSAGES.saveFailed };
  if ('refused' in reservation) return refusal(reservation.refused, reservation.record, guard);

  // Ligação para um contato indicado: o nome e o cargo do lead seriam de outra pessoa.
  const toContact = Boolean(extra.contact_id);
  try {
    const draft = await generateFollowupDraft({
      channels: guard.allowed,
      company: lead.nome_fantasia ?? lead.razao_social,
      contactFirstName: toContact ? null : lead.first_name,
      contactRole: toContact ? null : lead.job_title,
      segment: lead.segmento,
      sdrFirstName: deps.sdrFirstName,
      ...material,
    });
    const record = await settle(deps, callId, reservation.id, (current) => ({
      generated_at: (deps.now?.() ?? new Date()).toISOString(),
      model: draft.model,
      tokens_in: current.tokens_in + draft.tokensIn,
      tokens_out: current.tokens_out + draft.tokensOut,
      regenerations: hasDraft(current) ? current.regenerations + 1 : 0,
      whatsapp: draft.whatsapp,
      email: draft.email,
      missing: draft.missing,
      blocked: guard.blocked,
      error: null,
    }));
    if (!record) return { status: 'error', message: FOLLOWUP_MESSAGES.saveFailed };
    return toReady(record, guard);
  } catch (err) {
    if (!(err instanceof FollowupDraftError)) throw err;
    console.error('[followup-draft] ia:', err.message.slice(0, 200));
    const record = await settle(deps, callId, reservation.id, (current) => ({
      tokens_in: current.tokens_in + err.tokensIn,
      tokens_out: current.tokens_out + err.tokensOut,
      blocked: guard.blocked,
      error: err.message.slice(0, 200),
    }));
    const exhausted = (record?.attempts ?? 0) >= FOLLOWUP_MAX_ATTEMPTS;
    if (hasDraft(record)) return toReady(record, guard, exhausted ? FOLLOWUP_MESSAGES.limit : FOLLOWUP_MESSAGES.aiFailed);
    return exhausted ? limitReached : { status: 'error', message: FOLLOWUP_MESSAGES.aiFailed };
  }
}

/** Registra a primeira cópia de cada canal (medição). Muda só `copied`, em cima do registro atual. */
export async function markFollowupDraftCopied(deps: FollowupDeps, callId: string, channel: FollowupChannel): Promise<boolean> {
  const loaded = await loadAccessibleCall(deps.supabase, deps.actor, callId);
  if (!loaded || 'error' in loaded) return false;
  const key = `${channel}_at` as const;
  let already = false;
  const outcome = await updateFollowupRecord(deps.db, { callId, orgId: deps.actor.orgId }, (record) => {
    already = Boolean(record?.copied[key]);
    if (!record?.[channel] || already) return null;
    return { ...record, copied: { ...record.copied, [key]: (deps.now?.() ?? new Date()).toISOString() } };
  });
  return outcome === 'saved' || (outcome === 'unchanged' && already);
}
