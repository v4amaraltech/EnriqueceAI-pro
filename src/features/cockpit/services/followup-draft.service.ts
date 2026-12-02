import type { SupabaseClient } from '@supabase/supabase-js';

import { from } from '@/lib/supabase/from';

import { FollowupDraftError, generateFollowupDraft } from '@/features/ai/services/followup-draft.service';
import { readAiOutcome } from '@/features/calls/ai-outcome';
import { mergeCallsMetadata } from '@/features/calls/services/merge-calls-metadata';
import { ENGINE_PROVIDER_QUALIFICATION, ENGINE_PROVIDER_TRANSCRIPT } from '@/features/calls/services/transcription-engine/constants';
import { checkManualSend } from '@/features/contact-holds/services/manual-send-guard';

import { FOLLOWUP_MESSAGES, type FollowupBlockReason, type FollowupChannel, type FollowupDraftResult } from '../followup-draft.types';
import { isRealConversation, NON_CONVERSATION_DISPOSITIONS } from '../utils/real-conversation';

import { type CallAccessRow, type OutcomeActor, loadAccessibleCall } from './call-outcome.service';

/**
 * Rascunho de follow-up pós-conversa. Nada é enviado. Falha de leitura = não gera.
 * A posse é conferida com o cliente do usuário; o resto é lido com service role, sempre filtrando `org_id`.
 * Rascunho, tokens e cópias ficam em `calls.metadata.followup_draft`.
 */

export const FOLLOWUP_MAX_REGENERATIONS = 2;
export const FOLLOWUP_METADATA_KEY = 'followup_draft';

export interface FollowupDeps {
  /** Cliente do usuário (posse). */
  supabase: SupabaseClient;
  /** Service role. */
  db: SupabaseClient;
  actor: OutcomeActor;
  sdrFirstName: string | null;
  now?: () => Date;
}

export interface FollowupRecord {
  v: 1;
  generated_at: string | null;
  model: string | null;
  tokens_in: number;
  tokens_out: number;
  regenerations: number;
  whatsapp: string | null;
  email: { subject: string; body: string } | null;
  missing: string[];
  blocked: Partial<Record<FollowupChannel, FollowupBlockReason>>;
  copied: { whatsapp_at?: string; email_at?: string };
  error?: string | null;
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

function readRecord(metadata: unknown): FollowupRecord | null {
  const raw = (metadata as Record<string, unknown> | null)?.[FOLLOWUP_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return null;
  return { ...emptyRecord(), ...(raw as Partial<FollowupRecord>) };
}

function emptyRecord(): FollowupRecord {
  return { v: 1, generated_at: null, model: null, tokens_in: 0, tokens_out: 0, regenerations: 0, whatsapp: null, email: null, missing: [], blocked: {}, copied: {} };
}

const hasDraft = (record: FollowupRecord | null): record is FollowupRecord => Boolean(record && (record.whatsapp || record.email));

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

/** Mesma regra do envio manual de conversa, por canal. O WhatsApp confere o número discado e o principal. */
async function guardChannels(deps: FollowupDeps, call: CallAccessRow, lead: LeadRow): Promise<Guard> {
  const phones = [...new Set([call.destination, lead.telefone].map((p) => p?.trim() ?? '').filter(Boolean))];
  const targets: Array<[FollowupChannel, string[]]> = [
    ['whatsapp', phones.length > 0 ? phones : ['']],
    ['email', [lead.email ?? '']],
  ];
  const allowed: FollowupChannel[] = [];
  const blocked: FollowupRecord['blocked'] = {};
  for (const [channel, destinations] of targets) {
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

/** Entrega o rascunho salvo, escondendo o canal que ficou bloqueado depois de escrito. */
function toReady(record: FollowupRecord, guard: Exclude<Guard, { error: true }>, warning?: string): FollowupDraftResult {
  const whatsapp = guard.blocked.whatsapp ? null : record.whatsapp;
  const email = guard.blocked.email ? null : record.email;
  if (!whatsapp && !email) return { status: 'blocked', message: FOLLOWUP_MESSAGES.blocked };
  return {
    status: 'ready',
    whatsapp,
    email,
    missing: record.missing,
    blocked: guard.blocked,
    regenerationsLeft: Math.max(0, FOLLOWUP_MAX_REGENERATIONS - record.regenerations),
    ...(warning ? { warning } : {}),
  };
}

/** Estado para a tela: só lê. Nunca chama a IA. */
export async function readFollowupDraft(deps: FollowupDeps, callId: string): Promise<FollowupDraftResult> {
  const context = await loadContext(deps, callId);
  if ('result' in context) return context.result;
  const record = readRecord(context.call.metadata);
  if (!hasDraft(record)) return { status: 'idle' };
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

/**
 * Cópias marcadas ENQUANTO a IA escrevia (a rota não espera na fila das ações): relê antes de gravar por cima.
 */
async function latestCopied(deps: FollowupDeps, callId: string, fallback: FollowupRecord['copied']): Promise<FollowupRecord['copied']> {
  const { data, error } = (await from(deps.db, 'calls').select('metadata').eq('id', callId).eq('org_id', deps.actor.orgId).maybeSingle()) as One<{ metadata: unknown }>;
  if (error || !data) return fallback;
  return { ...fallback, ...(readRecord(data.metadata)?.copied ?? {}) };
}

async function save(deps: FollowupDeps, callId: string, record: FollowupRecord): Promise<boolean> {
  const saved = await mergeCallsMetadata(deps.db, callId, { [FOLLOWUP_METADATA_KEY]: record }, { orgId: deps.actor.orgId });
  if (saved.error || !saved.updated) {
    console.error('[followup-draft] metadata:', saved.error ?? 'nada atualizado');
    return false;
  }
  return true;
}

export async function writeFollowupDraft(deps: FollowupDeps, callId: string, regenerate: boolean): Promise<FollowupDraftResult> {
  const context = await loadContext(deps, callId);
  if ('result' in context) return context.result;
  const { call, lead, extra } = context;

  const previous = readRecord(call.metadata);
  const guard = await guardChannels(deps, call, lead);
  if ('error' in guard) return { status: 'error', message: FOLLOWUP_MESSAGES.checkFailed };
  if (hasDraft(previous) && (!regenerate || previous.regenerations >= FOLLOWUP_MAX_REGENERATIONS)) return toReady(previous, guard);
  if (guard.allowed.length === 0) return { status: 'blocked', message: FOLLOWUP_MESSAGES.blocked };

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

  const base = previous ?? emptyRecord();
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
    const record: FollowupRecord = {
      ...base,
      generated_at: (deps.now?.() ?? new Date()).toISOString(),
      model: draft.model,
      tokens_in: base.tokens_in + draft.tokensIn,
      tokens_out: base.tokens_out + draft.tokensOut,
      regenerations: hasDraft(previous) ? previous.regenerations + 1 : 0,
      whatsapp: draft.whatsapp,
      email: draft.email,
      missing: draft.missing,
      blocked: guard.blocked,
      error: null,
    };
    record.copied = await latestCopied(deps, callId, base.copied);
    if (!(await save(deps, callId, record))) return { status: 'error', message: FOLLOWUP_MESSAGES.saveFailed };
    return toReady(record, guard);
  } catch (err) {
    if (!(err instanceof FollowupDraftError)) throw err;
    console.error('[followup-draft] ia:', err.message.slice(0, 200));
    await save(deps, callId, {
      ...base,
      copied: await latestCopied(deps, callId, base.copied),
      tokens_in: base.tokens_in + err.tokensIn,
      tokens_out: base.tokens_out + err.tokensOut,
      blocked: guard.blocked,
      error: err.message.slice(0, 200),
    });
    return hasDraft(previous) ? toReady(previous, guard, FOLLOWUP_MESSAGES.aiFailed) : { status: 'error', message: FOLLOWUP_MESSAGES.aiFailed };
  }
}

/** Registra a primeira cópia de cada canal (medição). */
export async function markFollowupDraftCopied(deps: FollowupDeps, callId: string, channel: FollowupChannel): Promise<boolean> {
  const loaded = await loadAccessibleCall(deps.supabase, deps.actor, callId);
  if (!loaded || 'error' in loaded) return false;
  const record = readRecord(loaded.call.metadata);
  if (!record?.[channel]) return false;
  const key = `${channel}_at` as const;
  if (record.copied[key]) return true;
  return save(deps, callId, { ...record, copied: { ...record.copied, [key]: (deps.now?.() ?? new Date()).toISOString() } });
}
