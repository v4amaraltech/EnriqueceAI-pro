import type { SupabaseClient } from '@supabase/supabase-js';

import { readScopedFlagState } from '@/features/contact-engine/services/flag-scope.service';
import {
  createNotification,
  createNotificationsForOrgMembers,
} from '@/features/notifications/services/notification.service';
import { from } from '@/lib/supabase/from';

import { WHATSAPP_REPLY_PAUSE_FLAG } from './constants';
import type { StoreResult } from './inbound';

/** Mensagem mais velha que isto é histórico (ex.: número reconectado): não mexe em nada. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Intervalo mínimo entre dois avisos ao gestor sobre o mesmo grupo de leads. */
const AMBIGUOUS_QUIET_MS = 24 * 60 * 60 * 1000;
/** Sem pausar nada, o dono recebe no máximo um aviso por lead neste intervalo. */
const OWNER_QUIET_MS = 24 * 60 * 60 * 1000;
/** Marca os avisos deste tratamento, para não confundir com o aviso de número ambíguo. */
const OWNER_NOTICE = 'lead_reply';
/** Violação de índice único: outra entrega da mesma mensagem gravou primeiro. */
const UNIQUE_VIOLATION = '23505';
/** Cadências da IA têm fluxo próprio de resposta: não são pausadas aqui. */
const AI_EXECUTOR = 'bdr_ai';

export interface InboundReplyInput {
  db: SupabaseClient;
  orgId: string;
  messageId: string;
  occurredAt: string | null;
  text: string;
  stored: StoreResult;
  now?: Date;
}

interface Target {
  id: string;
  cadence_id: string;
  cadence_name: string | null;
  status: string;
  scheduled_start_at: string | null;
}

/** Plano e andamento, guardados na própria interação: o reprocessamento completa só o que faltou. */
interface Progress {
  targets: Target[];
  owner: string | null;
  paused?: boolean;
  logged?: boolean;
  done?: boolean;
}

interface EnrollmentRow {
  id: string;
  cadence_id: string;
  status: string;
  scheduled_start_at: string | null;
  enrolled_at: string;
  enrolled_by: string | null;
  cadence: { name: string | null; executor: string | null } | null;
}

interface ReplyRow {
  id: string;
  lead_id: string;
  metadata: (Record<string, unknown> & { reply_pause?: Progress }) | null;
}

type DbError = { message: string; code?: string } | null;

/** Fila por lead (ou grupo de leads), na memória deste processo. */
const running = new Map<string, Promise<void>>();

/**
 * A Edge repete a entrega quando o app demora, às vezes com a primeira ainda rodando. A
 * repetição espera a sua vez e então roda: se a primeira terminou, não faz nada; se falhou,
 * completa o que faltou. Não vale entre dois processos (ex.: durante uma publicação).
 */
async function oneAtATime(key: string, task: () => Promise<void>): Promise<void> {
  const current = (running.get(key) ?? Promise.resolve()).catch(() => {}).then(task);
  running.set(key, current);
  try {
    await current;
  } finally {
    if (running.get(key) === current) running.delete(key);
  }
}

/** Só o passo e o código vão para o log: a mensagem do banco pode citar dado da conversa. */
function check(error: unknown, step: string): void {
  if (!error) return;
  console.error(
    `[whatsapp-reply] falha em ${step}:`,
    (error as { code?: string }).code ?? 'sem código',
  );
  throw new Error(`whatsapp-reply: ${step}`);
}

/**
 * Resposta do lead no WhatsApp: pausa as cadências humanas e avisa o dono.
 * Atrás da flag própria por org. Lança em qualquer erro, para a rota responder 500;
 * chamar de novo com a mesma mensagem completa o que faltou.
 */
export async function handleInboundReply(input: InboundReplyInput): Promise<void> {
  const { stored, orgId, messageId, occurredAt } = input;
  if (stored.kind !== 'matched' && stored.kind !== 'ambiguous') return;

  const flag = await readScopedFlagState(WHATSAPP_REPLY_PAUSE_FLAG, { orgId });
  if (flag === 'error') check({ code: 'flag' }, 'ler a flag');
  if (flag !== 'on') return;

  const now = input.now ?? new Date();
  const occurred = occurredAt ? Date.parse(occurredAt) : Number.NaN;
  if (!messageId || !Number.isFinite(occurred) || now.getTime() - occurred > MAX_AGE_MS) return;

  if (stored.kind === 'ambiguous') {
    const group = [...stored.leadIds].sort().join(',');
    return oneAtATime(`${orgId}:${group}`, () =>
      notifyAmbiguous(input.db, orgId, stored.leadIds, now),
    );
  }

  if (stored.record === 'skipped') return;
  if (stored.record === 'failed') check({ code: 'record' }, 'gravar a mensagem');
  const { leadId } = stored;
  await oneAtATime(`${orgId}:${leadId}`, () => pauseAndNotify(input, leadId, occurred, now));
}

async function pauseAndNotify(
  input: InboundReplyInput,
  leadId: string,
  occurred: number,
  now: Date,
): Promise<void> {
  const { db, orgId, messageId, text } = input;

  const { data: lead, error: leadError } = (await from(db, 'leads')
    .select('id, nome_fantasia, razao_social, first_name, assigned_to')
    .eq('id', leadId)
    .eq('org_id', orgId)
    .maybeSingle()) as {
    data: {
      nome_fantasia: string | null;
      razao_social: string | null;
      first_name: string | null;
      assigned_to: string | null;
    } | null;
    error: DbError;
  };
  check(leadError, 'ler o lead');
  if (!lead) return;

  const findReply = async () => {
    const { data, error } = (await from(db, 'interactions')
      .select('id, lead_id, metadata')
      .eq('org_id', orgId)
      .eq('type', 'replied')
      .eq('external_id', messageId)
      .maybeSingle()) as { data: ReplyRow | null; error: DbError };
    check(error, 'ler a resposta');
    return data;
  };
  /** De outro lead, ou já tratada até o fim: nada a fazer. */
  const settled = (row: ReplyRow | null) =>
    !!row && (row.lead_id !== leadId || !!row.metadata?.reply_pause?.done);

  let existing = await findReply();
  if (settled(existing)) return;

  let progress =
    existing?.metadata?.reply_pause ?? (await planFor(db, leadId, lead.assigned_to, occurred));

  if (!existing) {
    // Sem cadence_id de propósito: com ele, o motor e a fila encerrariam a inscrição quando o
    // SDR retomasse, e a pausa deixaria de ser reversível.
    const { data: created, error } = (await from(db, 'interactions')
      .insert({
        org_id: orgId,
        lead_id: leadId,
        channel: 'whatsapp',
        type: 'replied',
        message_content: text || null,
        external_id: messageId,
        metadata: { detected_by: 'evolution_messages_webhook', reply_pause: progress },
      } as Record<string, unknown>)
      .select('id')
      .single()) as { data: { id: string } | null; error: DbError };
    if (error?.code === UNIQUE_VIOLATION) {
      // Entrega simultânea: relê a linha da outra e segue com o andamento dela.
      existing = await findReply();
      if (!existing) check(error, 'gravar a resposta');
      if (settled(existing)) return;
      progress = existing!.metadata?.reply_pause ?? progress;
    } else {
      check(error ?? (created ? null : { code: 'sem linha' }), 'gravar a resposta');
      existing = {
        id: created!.id,
        lead_id: leadId,
        metadata: { detected_by: 'evolution_messages_webhook', reply_pause: progress },
      };
    }
  }

  const interactionId = existing!.id;
  const needsPlan = !existing!.metadata?.reply_pause;
  let metadata: Record<string, unknown> = { ...existing!.metadata, reply_pause: progress };

  const save = async (patch: Partial<Progress>) => {
    Object.assign(progress, patch);
    metadata = { ...metadata, reply_pause: { ...progress } };
    const { error } = await from(db, 'interactions')
      .update({ metadata } as Record<string, unknown>)
      .eq('id', interactionId);
    check(error, 'guardar o andamento');
  };
  if (needsPlan) await save({});

  const ids = progress.targets.map((t) => t.id);
  if (!progress.paused && ids.length > 0) {
    await pauseEnrollments(db, ids);
    await save({ paused: true });
  }

  if (!progress.logged && ids.length > 0) {
    const names = progress.targets.map((t) => t.cadence_name ?? 'Cadência').join(', ');
    const { error } = await from(db, 'interactions').insert({
      org_id: orgId,
      lead_id: leadId,
      cadence_id: progress.targets.length === 1 ? progress.targets[0]!.cadence_id : null,
      channel: 'system',
      type: 'sent',
      message_content: `Cadência pausada — o lead respondeu no WhatsApp (${names}).`,
      performed_by: null,
      metadata: {
        system_event: 'cadence_paused',
        reason: 'lead respondeu no WhatsApp',
        auto: true,
        // Como cada inscrição estava, para dar para desfazer.
        previous: progress.targets.map((t) => ({
          enrollment_id: t.id,
          status: t.status,
          scheduled_start_at: t.scheduled_start_at,
        })),
      },
    } as Record<string, unknown>);
    check(error, 'gravar o evento');
    await save({ logged: true });
  }

  // Pausou: sempre avisa. Só conversa: não avisa de novo a cada mensagem.
  if (
    progress.owner &&
    (ids.length > 0 || !(await noticedRecently(db, orgId, progress.owner, leadId, now)))
  ) {
    const name = lead.nome_fantasia ?? lead.razao_social ?? lead.first_name ?? 'lead';
    const preview =
      text.length > 100 ? `${text.slice(0, 100)}...` : text || 'Enviou uma mensagem no WhatsApp.';
    await createNotification({
      org_id: orgId,
      user_id: progress.owner,
      type: 'whatsapp_reply',
      title: `Resposta WhatsApp: ${name}`,
      body: ids.length > 0 ? `Cadência pausada. ${preview}` : preview,
      resource_type: 'lead',
      resource_id: leadId,
      metadata: { message_id: messageId, kind: OWNER_NOTICE },
    });
  }
  await save({ done: true });
}

async function noticedRecently(
  db: SupabaseClient,
  orgId: string,
  userId: string,
  leadId: string,
  now: Date,
): Promise<boolean> {
  const { data, error } = (await from(db, 'notifications')
    .select('id')
    .eq('org_id', orgId)
    .eq('user_id', userId)
    .eq('type', 'whatsapp_reply')
    .eq('resource_id', leadId)
    .eq('metadata->>kind', OWNER_NOTICE)
    .gte('created_at', new Date(now.getTime() - OWNER_QUIET_MS).toISOString())
    .limit(1)) as { data: Array<{ id: string }> | null; error: DbError };
  check(error, 'ler avisos anteriores');
  return !!data?.length;
}

/** Inscrições a pausar (as que já existiam quando a mensagem chegou) e quem avisar. */
async function planFor(
  db: SupabaseClient,
  leadId: string,
  assignedTo: string | null,
  occurred: number,
): Promise<Progress> {
  const { data, error } = (await from(db, 'cadence_enrollments')
    .select(
      'id, cadence_id, status, scheduled_start_at, enrolled_at, enrolled_by, cadence:cadences(name, executor)',
    )
    .eq('lead_id', leadId)
    .in('status', ['active', 'paused'])
    .order('enrolled_at', { ascending: false })) as {
    data: EnrollmentRow[] | null;
    error: DbError;
  };
  check(error, 'ler as inscrições');

  const human = (data ?? []).filter((e) => e.cadence?.executor !== AI_EXECUTOR);
  const targets = human
    // Pausada com data volta sozinha pelo motor; pausada sem data já está parada.
    .filter((e) => e.status === 'active' || e.scheduled_start_at !== null)
    .filter((e) => Date.parse(e.enrolled_at) <= occurred)
    .map((e) => ({
      id: e.id,
      cadence_id: e.cadence_id,
      cadence_name: e.cadence?.name ?? null,
      status: e.status,
      scheduled_start_at: e.scheduled_start_at,
    }));
  return { targets, owner: assignedTo ?? human.find((e) => e.enrolled_by)?.enrolled_by ?? null };
}

async function pauseEnrollments(db: SupabaseClient, ids: string[]): Promise<void> {
  const { error: pauseError } = await from(db, 'cadence_enrollments')
    .update({ status: 'paused', scheduled_start_at: null } as Record<string, unknown>)
    .in('id', ids)
    .eq('status', 'active');
  check(pauseError, 'pausar a inscrição');

  const { error: dateError } = await from(db, 'cadence_enrollments')
    .update({ scheduled_start_at: null } as Record<string, unknown>)
    .in('id', ids)
    .eq('status', 'paused')
    .not('scheduled_start_at', 'is', null);
  check(dateError, 'tirar a retomada automática');

  // Item pendente de inscrição pausada seria cancelado pela fila e o passo nunca voltaria
  // (um item por inscrição + passo). Apagado, ele é enfileirado de novo se o SDR retomar.
  const { error: queueError } = await from(db, 'whatsapp_send_queue' as never)
    .delete()
    .in('enrollment_id', ids)
    .eq('status', 'pending');
  check(queueError, 'limpar a fila');
}

/** Número em mais de um lead: não dá para saber de quem é. Só o gestor é avisado, sem número nem texto. */
async function notifyAmbiguous(
  db: SupabaseClient,
  orgId: string,
  leadIds: string[],
  now: Date,
): Promise<void> {
  const sorted = [...leadIds].sort();
  const leadKey = sorted.join(',');
  const { data, error } = (await from(db, 'notifications')
    .select('id')
    .eq('org_id', orgId)
    .eq('type', 'whatsapp_reply')
    .eq('metadata->>lead_key', leadKey)
    .gte('created_at', new Date(now.getTime() - AMBIGUOUS_QUIET_MS).toISOString())
    .limit(1)) as { data: Array<{ id: string }> | null; error: DbError };
  check(error, 'ler avisos anteriores');
  if (data?.length) return;

  await createNotificationsForOrgMembers({
    orgId,
    type: 'whatsapp_reply',
    title: 'Resposta de WhatsApp sem lead definido',
    body: `Chegou uma resposta de um número que está em ${sorted.length} leads. Nenhuma cadência foi pausada: confira os cadastros.`,
    resourceType: 'lead',
    resourceId: sorted[0],
    metadata: { lead_key: leadKey },
    roleFilter: 'manager',
  });
}
