'use server';

import { z } from 'zod';

import type { ActionResult } from '@/lib/actions/action-result';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { normalizePhone } from '@/lib/utils/phone';

import { initiateApi4ComCall } from '@/features/calls/actions/initiate-api4com-call';
import { mergeCallsMetadata } from '@/features/calls/services/merge-calls-metadata';
import { DISPOSITION_OPTIONS } from '@/features/calls/disposition';
import { sameDialedPhone } from '@/features/integrations/webphone/webphone-dial-correlation';

import type {
  AutoDialCarrierHangup,
  AutoDialAnsweredClassification,
  AutoDialBlockCode,
  AutoDialConcludeResult,
  AutoDialDialResult,
  AutoDialNextResult,
  AutoDialNoAnswerResult,
  AutoOutcomeRecordResult,
  AutoOutcomeUndoResult,
  DialHangupResult,
  WrongNumberResult,
} from '../auto-dial.types';
import type { CockpitViewer, NextCallCardData } from '../types';
import { isCallOutcomeAutoEnabled } from '../services/call-outcome-auto-flag';
import { isCockpitAutoDialEnabled, isCockpitAutoDialLive } from '../services/cockpit-auto-dial-flag';
import { isDialerPhoneRotationEnabled } from '../services/dialer-phone-rotation-flag';
import { resolveDialTarget } from '../services/dial-target.service';
import { clearLeadPhoneFlag, flagLeadPhone } from '../services/lead-phone-flags.service';
import { decidePhoneFlag, sanitizePhoneFlagReason, saysNumberNotExist } from '../utils/phone-flag-decision';
import { toDialDigits, isPhoneFlagged } from '../utils/dial-phones';
import { cancelMotorAutoOutcome, recordMotorAutoOutcome, undoMotorAutoOutcome } from '../services/cockpit-auto-outcome.service';
import {
  NOT_CONVERSATION_MAX_AGE_MS,
  classifyMotorAnsweredCall,
  concludeMotorCallExternally,
  confirmMotorOutcome,
  loadMotorCall,
  readMotorCarrierHangup,
  resolveMotorNoAnswer,
} from '../services/cockpit-auto-dial-outcome.service';
import { AUTO_DIAL_METADATA_KEY, checkDialGate, countMotorCallsToday, loadMotorHolidays, pickAutoDialLead } from '../services/cockpit-auto-dial.service';
import { armCockpitCallOutcome } from '../services/call-outcome.service';
import { loadLeadCardExtras } from '../services/cockpit-auto-dial-extras.service';
import { buildNextCallCardForLead } from '../services/next-call-card.service';
import { isInvalidNumberError } from '../utils/invalid-number';
import { DEFAULT_AUTO_DIAL_QUEUE } from '../utils/recovery-queue';
import { isDailyCapReached, isWithinDialWindow } from '../utils/auto-dial-rules';

/**
 * Actions do motor automático. Toda action começa por `getAuthOrgIdResult()` → Zod → flag, e as travas
 * (janela, teto, bloqueios, tentativas, dono, telefone) rodam NO SERVIDOR a cada discagem e falham fechadas.
 * O navegador só manda `leadId`/`callId`: telefone e dono nunca vêm dele.
 */

const uuid = z.string().uuid();
const queueSchema = z.enum(['normal', 'recovery']).default(DEFAULT_AUTO_DIAL_QUEUE);
const nextSchema = z.object({
  /** Fila do motor: 'normal' (padrão) ou 'recovery' (perdidos). */
  queue: queueSchema,
  excludeLeadIds: z.array(uuid).max(2000).default([]),
  /** Leads cujo número do indicado a operadora recusou nesta sessão: o cartão volta ao principal. */
  ignoreContactLeadIds: z.array(uuid).max(2000).optional(),
  /** Só do modo simulado: tentativas de mentira desta sessão (não há linha em `calls`). */
  simulatedAttempts: z.record(uuid, z.array(z.string().datetime()).max(10)).optional(),
});
const dialSchema = z.object({
  leadId: uuid,
  queue: queueSchema,
  /** O modo que a página/hook ACREDITA estar (true = ligação real). Se o servidor decidir outro, recusa sem discar. */
  expectLive: z.boolean(),
  /** Contato que o cartão mostra (null = telefone principal). Só conferência: o número nunca vem do navegador. */
  expectContactId: uuid.nullable().optional(),
  /** Dígitos do indicado que o cartão mostra. Só conferência (nunca é discado nem vai para log). */
  expectContactPhone: z.string().max(40).optional(),
  /** Número do indicado recusado: ligar para o principal. Só pode levar ao telefone do próprio lead. */
  ignoreContact: z.boolean().optional(),
  /** "Ligar de novo": a ligação anterior que caiu. O servidor confere antes de aceitar. */
  redialOf: uuid.optional(),
  /** Sequência: a ligação não atendida que esta continua. O servidor confere antes de dispensar o intervalo de 1 h. */
  continueOf: uuid.optional(),
  /** Número que o cartão mostra na religação ou na sequência. Só conferência (nunca é discado nem vai para log). */
  expectPhone: z.string().max(40).optional(),
});
const callSchema = z.object({ callId: uuid });
const noAnswerSchema = z.object({ callId: uuid, notConversation: z.boolean().optional(), bySdr: z.boolean().optional() });
const concludeSchema = z.object({ callId: uuid, kind: z.enum(['scheduled', 'lost', 'callback', 'referred']) });
const confirmSchema = z.object({
  callId: uuid,
  // `referred_contact` é só do Cockpit: aceito aqui sem entrar em DISPOSITION_OPTIONS (seletores das outras telas).
  disposition: z.enum(['referred_contact', ...DISPOSITION_OPTIONS.map((o) => o.value)] as [string, ...string[]]),
  notes: z.string().max(5000).optional(),
});

/** O motor só trabalha na PRÓPRIA carteira do usuário logado (gestor também: nunca na de outro SDR). */
function selfViewer(auth: { orgId: string; userId: string; role: string }): CockpitViewer {
  return {
    viewerId: auth.userId,
    orgId: auth.orgId,
    isManager: auth.role === 'manager',
    targetUserId: auth.userId,
    targetName: '',
    sdrOptions: [],
  };
}

/** `getNextAutoDialCardAction`: próximo lead elegível agora, já com o cartão montado. */
export async function getNextAutoDialCardAction(input: unknown): Promise<ActionResult<AutoDialNextResult>> {
  const parsed = nextSchema.safeParse(input ?? {});
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId } = auth.data;
  const scope = { orgId, userId };
  if (!(await isCockpitAutoDialEnabled(scope))) return { success: true, data: { status: 'disabled' } };

  const now = new Date();
  const client = createServiceRoleClient();
  // Feriados: lista nacional fixa UNIDA à tabela `business_holidays` (C-1); erro de leitura = só a lista fixa.
  const window = isWithinDialWindow(now, await loadMotorHolidays(client));
  if (!window.allowed) return { success: true, data: { status: 'blocked', code: window.code as AutoDialBlockCode } };

  const motorCalls = await countMotorCallsToday(client, orgId, userId, now);
  if (motorCalls === null) return { success: false, error: 'Falha ao conferir o teto do dia' };
  if (isDailyCapReached(motorCalls)) return { success: true, data: { status: 'blocked', code: 'daily_cap' } };

  const viewer = selfViewer(auth.data);
  const picked = await pickAutoDialLead({
    viewer,
    now,
    excludeLeadIds: parsed.data.excludeLeadIds,
    simulatedAttempts: parsed.data.simulatedAttempts,
    queue: parsed.data.queue,
    client,
  });
  if (picked.kind === 'error') return { success: false, error: 'Falha ao escolher o próximo lead' };
  if (picked.kind === 'empty') return { success: true, data: { status: 'empty' } };
  if (picked.kind === 'waiting') return { success: true, data: { status: 'waiting', until: picked.until } };

  // Recuperação: o rótulo "Sem leads quentes, mostrando frio" é da fila normal; aqui o cartão não leva selo de frio/quente.
  const card = await buildNextCallCardForLead({
    viewer,
    leadId: picked.leadId,
    now,
    ranked: picked.result,
    tier: parsed.data.queue === 'recovery' ? undefined : picked.tier,
    ...(parsed.data.ignoreContactLeadIds?.includes(picked.leadId) ? { ignoreContact: true } : {}),
  });
  if (card.status === 'error') return { success: false, error: card.error };
  if (card.status === 'disabled') return { success: true, data: { status: 'disabled' } };
  if (card.status === 'empty') return { success: true, data: { status: 'empty' } };
  // Contexto extra do painel (origem, motivo e notas da perda, último SDR). Falha de leitura não bloqueia: vira null.
  const leadCardExtras = await loadLeadCardExtras({ client, orgId, leadId: picked.leadId, currentUserId: userId });
  // Fase 5: com a rotação ligada o cartão mostra o número que o motor VAI discar (o mesmo que o portão escolhe) e o rótulo.
  const rotationOn = await isDialerPhoneRotationEnabled(scope).catch(() => false);
  const finalCard = rotationOn ? await withDialTarget(card.data, { client, orgId, now }) : card.data;
  return {
    success: true,
    data: {
      status: 'ok',
      card: finalCard,
      tier: picked.tier,
      live: await isCockpitAutoDialLive(scope),
      leadCardExtras,
      queue: parsed.data.queue,
      // "IA registrou" liga por org (call_outcome_auto_v1); desligada ou erro de leitura = o campo nem existe.
      ...((await isCallOutcomeAutoEnabled(scope).catch(() => false)) ? { autoOutcome: true } : {}),
      // "Número errado" por número liga por org (dialer_phone_rotation_v1); desligada ou erro de leitura = o campo nem existe.
      ...(rotationOn ? { phoneFlags: true } : {}),
    },
  };
}

/**
 * `dialAutoLeadAction`: confere TODAS as travas e disca. Sem `cockpit_auto_dial_live` (lida aqui, no servidor)
 * devolve `simulated` e NÃO chama a API4COM nem cria linha em `calls`. Com as 3 flags, usa o discador existente do
 * Cockpit (`initiateApi4ComCall`), marca a ligação como do motor (conta no teto) e arma o resultado da IA.
 */
export async function dialAutoLeadAction(input: unknown): Promise<ActionResult<AutoDialDialResult>> {
  const parsed = dialSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, role, supabase } = auth.data;

  const now = new Date();
  const { ignoreContact, redialOf, continueOf, expectPhone } = parsed.data;
  const gate = await checkDialGate({ orgId, userId, leadId: parsed.data.leadId, now, queue: parsed.data.queue, ignoreContact, ...(redialOf ? { redialOf } : {}), ...(continueOf ? { continueOf } : {}) });
  if (!gate.ok) return { success: true, data: { status: 'refused', code: gate.code } };

  // A página e o servidor precisam concordar no modo (simulado/real) ANTES de qualquer ligação: se as flags mudaram
  // com a página aberta, recusa e pede para recarregar (nada é discado).
  if (gate.live !== parsed.data.expectLive) return { success: true, data: { status: 'refused', code: 'live_mismatch' } };

  // O cartão tem de mostrar o número que será discado: se o retorno venceu ou o contato mudou depois de montado, recusa.
  const { expectContactId, expectContactPhone } = parsed.data;
  // Religação e sequência: o número é o da ligação anterior; se o cartão mostra outro, o webphone não reconheceria a chamada.
  // Com a rotação ligada (o portão devolve `phoneLabel`) a discagem normal também confere: o cartão mostra o número escolhido
  // e o webphone é reservado com ele.
  if ((redialOf || continueOf || gate.phoneLabel !== undefined) && expectPhone !== undefined && !sameDialedPhone(expectPhone, gate.phone)) {
    return { success: true, data: { status: 'refused', code: 'card_changed' } };
  }
  if (
    (expectContactId !== undefined && expectContactId !== (gate.contactId ?? null)) ||
    // Telefone do indicado editado depois de montado o cartão: o webphone espera o número antigo.
    (expectContactPhone !== undefined && normalizePhone(expectContactPhone) !== normalizePhone(gate.phone))
  ) {
    return { success: true, data: { status: 'refused', code: 'card_changed' } };
  }

  // Sem a 3ª flag: simulado. NADA de rede, NADA em `calls`.
  if (!gate.live) return { success: true, data: { status: 'simulated', attemptNo: gate.attemptNo } };

  const result = await initiateApi4ComCall({
    phone: gate.phone,
    leadId: gate.leadId,
    ...(gate.contactId ? { contactId: gate.contactId } : {}),
  });
  if (!result.success) {
    if (result.code === 'ramal_busy') return { success: true, data: { status: 'ramal_busy', error: result.error } };
    // A-D12: número inválido (422) pula o lead em vez de pausar o motor. Só dá para reconhecer pela mensagem.
    if (isInvalidNumberError(result.error)) {
      // Fase 5: a operadora recusou o número (422): marca como inválido para o motor não insistir. Só com a flag; erro de
      // gravação (inclusive tabela ausente) nunca muda o retorno ao navegador.
      if (await isDialerPhoneRotationEnabled({ orgId, userId }).catch(() => false)) {
        // O reconhecimento é por texto: guarda a mensagem recebida (sem telefone/e-mail, até 200 caracteres) para medir falso positivo.
        const reason = sanitizePhoneFlagReason(result.error);
        console.warn(`[dial-422] lead=${gate.leadId} marcando número como inválido: ${reason ?? '(sem mensagem)'}`);
        const service = createServiceRoleClient();
        const flagged = await flagLeadPhone(service, { orgId, leadId: gate.leadId, phone: gate.phone, status: 'invalid', source: 'operator_422', userId, reason }).catch(() => null);
        // Rotação: sobrando outro número discável, o lead NÃO sai da sessão (a próxima tentativa usa o outro número).
        if (flagged && (flagged.status === 'flagged' || flagged.status === 'exists') && (await hasOtherDialableNumber(service, orgId, gate.leadId, new Date()))) {
          return { success: true, data: { status: 'invalid_number', error: result.error, otherNumbersAvailable: true } };
        }
      }
      return { success: true, data: { status: 'invalid_number', error: result.error, ...(gate.contactId ? { contactRefused: true } : {}) } };
    }
    return { success: false, error: result.error };
  }
  const { callId, api4comId } = result.data;

  // Marca a ligação como do motor: o teto de 400/dia conta só estas (C-2). Falha aqui não desfaz a ligação (já foi feita);
  // tenta de novo uma vez. Se ainda falhar, essa ligação não entra no teto, mas o motor SEGUE e confirm/conclude/não atendeu
  // aceitam a ligação do próprio usuário criada há pouco mesmo sem o marcador.
  const marker = { [AUTO_DIAL_METADATA_KEY]: { attempt_no: gate.attemptNo, started_at: now.toISOString(), ...(redialOf ? { redial_of: redialOf } : {}), ...(continueOf ? { sequence_of: continueOf } : {}) } };
  let marked = await mergeCallsMetadata(supabase, callId, marker, { orgId });
  if (marked.error) marked = await mergeCallsMetadata(supabase, callId, marker, { orgId });
  if (marked.error) console.error('[cockpit-auto-dial] marcador do motor:', marked.error);

  // A IA sugere o desfecho (hold_low_confidence); falha ao armar não afeta a ligação.
  await armCockpitCallOutcome(supabase, { orgId, userId, isManager: role === 'manager' }, callId).catch(() => undefined);

  return { success: true, data: { status: 'dialed', callId, providerCallId: api4comId, attemptNo: gate.attemptNo } };
}

/** FR-6/FR-7: depois de uma ligação do motor sem atendimento. Só a 3ª tentativa do dia grava `no_answer`. */
export async function resolveAutoDialNoAnswerAction(input: unknown): Promise<ActionResult<AutoDialNoAnswerResult>> {
  const parsed = noAnswerSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCockpitAutoDialEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  // "IA registrou" ligado para a org: o serviço anota o que o motor gravou, para o Desfazer reverter. Desligado: igual a hoje.
  const trackAutoOutcome = await isCallOutcomeAutoEnabled({ orgId, userId }).catch(() => false);
  const r = await resolveMotorNoAnswer({ supabase, orgId, userId, callId: parsed.data.callId, now: new Date(), notConversation: parsed.data.notConversation, ...(parsed.data.bySdr ? { bySdr: true } : {}), ...(trackAutoOutcome ? { trackAutoOutcome: true } : {}) });
  if (r.status === 'error') return { success: false, error: 'Falha ao registrar a ligação não atendida' };
  return { success: true, data: r };
}

/** PR-B: a ligação atendida CONVERSOU? Só quem conversou mostra as três ações; o resto volta para a fila. */
export async function classifyAutoDialAnsweredAction(input: unknown): Promise<ActionResult<AutoDialAnsweredClassification>> {
  const parsed = callSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCockpitAutoDialEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  const r = await classifyMotorAnsweredCall({ supabase, orgId, userId, callId: parsed.data.callId });
  if (r.status === 'error') return { success: false, error: 'Falha ao classificar a ligação atendida' };
  return { success: true, data: r };
}

/** A escuta ao vivo desligou esta ligação (caixa postal / não atendeu / número inexistente)? Lê só a marca `auto_hangup`. */
export async function getAutoDialCarrierHangupAction(input: unknown): Promise<ActionResult<AutoDialCarrierHangup>> {
  const parsed = callSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCockpitAutoDialEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  const r = await readMotorCarrierHangup({ supabase, orgId, userId, callId: parsed.data.callId });
  if (r.status === 'error') return { success: false, error: 'Falha ao ler a ligação' };
  return { success: true, data: r };
}

/** FR-9: o SDR confirma o desfecho da ligação atendida. Não avança a cadência. */
export async function confirmAutoDialOutcomeAction(input: unknown): Promise<ActionResult<{ confirmed: true }>> {
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCockpitAutoDialEnabled({ orgId, userId }))) return { success: false, error: 'Discagem desligada' };

  const r = await confirmMotorOutcome({
    supabase,
    orgId,
    userId,
    callId: parsed.data.callId,
    disposition: parsed.data.disposition as Parameters<typeof confirmMotorOutcome>[0]['disposition'],
    notes: parsed.data.notes,
  });
  if (r.status === 'refused') return { success: false, error: 'Ligação não encontrada' };
  if (r.status === 'error') return { success: false, error: 'Falha ao registrar o desfecho' };
  return { success: true, data: { confirmed: true } };
}

/**
 * O SDR agendou reunião ou desqualificou pelo painel durante a ligação do motor: dá à ligação o desfecho mínimo
 * (sem pedir o Confirmar e sem avançar cadência). Só ligação do PRÓPRIO usuário e marcada pelo motor.
 */
export async function concludeAutoDialCallAction(input: unknown): Promise<ActionResult<AutoDialConcludeResult>> {
  const parsed = concludeSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCockpitAutoDialEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  const r = await concludeMotorCallExternally({ supabase, orgId, userId, callId: parsed.data.callId, kind: parsed.data.kind });
  if (r.status === 'error') return { success: false, error: 'Falha ao registrar o desfecho da ligação' };
  return { success: true, data: r };
}

/**
 * "IA registrou": grava o marcador quando a escuta/regra do motor tem base (máquina com confiança alta). Com a flag
 * desligada recusa sem tocar em nada. Conversa, confiança baixa e atendida curta devolvem `none` e não gravam.
 */
export async function recordAutoDialAutoOutcomeAction(input: unknown): Promise<ActionResult<AutoOutcomeRecordResult>> {
  const parsed = callSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCallOutcomeAutoEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  const r = await recordMotorAutoOutcome({ supabase, orgId, userId, callId: parsed.data.callId, now: new Date() });
  if (r.status === 'error') return { success: false, error: 'Falha ao registrar o resultado da IA' };
  return { success: true, data: r };
}

/** Desfazer o registro da IA (até 30 min, uma vez). Só limpa o desfecho que a própria IA/motor gravou. */
export async function undoAutoDialAutoOutcomeAction(input: unknown): Promise<ActionResult<AutoOutcomeUndoResult>> {
  const parsed = callSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCallOutcomeAutoEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  const r = await undoMotorAutoOutcome({ supabase, orgId, userId, callId: parsed.data.callId, now: new Date() });
  if (r.status === 'error') return { success: false, error: 'Falha ao desfazer o registro da IA' };
  return { success: true, data: r };
}

/** O hook desistiu de mostrar o "IA registrou" (demora ou mudança de fluxo): marca como não mostrado, para não contar. */
export async function cancelAutoDialAutoOutcomeAction(input: unknown): Promise<ActionResult<{ cancelled: boolean }>> {
  const parsed = callSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isCallOutcomeAutoEnabled({ orgId, userId }))) return { success: true, data: { cancelled: false } };

  const r = await cancelMotorAutoOutcome({ supabase, orgId, userId, callId: parsed.data.callId, now: new Date() });
  if (r.status === 'error') return { success: false, error: 'Falha ao cancelar o registro da IA' };
  return { success: true, data: { cancelled: r.status === 'cancelled' } };
}

/** Telefone principal do lead (para a escolha do número). `null` = sem principal ou falha de leitura (a rotação segue pelos outros). */
async function loadLeadTelefone(client: ReturnType<typeof createServiceRoleClient>, orgId: string, leadId: string): Promise<string | null> {
  const { data } = (await from(client, 'leads').select('telefone').eq('id', leadId).eq('org_id', orgId).maybeSingle()) as { data: { telefone: string | null } | null };
  return data?.telefone ?? null;
}

/** Sobra algum número do lead que o motor possa discar agora? (marcas, teto por número e bloqueio de contato valem.) */
async function hasOtherDialableNumber(client: ReturnType<typeof createServiceRoleClient>, orgId: string, leadId: string, now: Date): Promise<boolean> {
  try {
    const resolved = await resolveDialTarget({ client, orgId, leadId, now, telefone: await loadLeadTelefone(client, orgId, leadId) });
    return resolved.status === 'ok';
  } catch {
    return false;
  }
}

/**
 * Cartão com o número que o motor vai discar (rotação): troca o telefone do cartão pelo escolhido (a religação e a
 * sequência conferem o número do cartão com o da ligação) e põe o rótulo. Sem número discável ou com erro: cartão como veio.
 */
async function withDialTarget(
  card: NextCallCardData,
  deps: { client: ReturnType<typeof createServiceRoleClient>; orgId: string; now: Date },
) {
  try {
    // Retorno com contato indicado (com telefone e contactId): o cartão fica como está (o número é o do indicado; a rotação
    // não interfere). Indicado sem telefone válido ou recusado vem com contactId nulo: o portão rotaciona, então o cartão também.
    if (card.callbackContact?.contactId) return card;
    const ctx = card.context;
    const resolved = await resolveDialTarget({
      client: deps.client,
      orgId: deps.orgId,
      leadId: ctx.leadId,
      now: deps.now,
      telefone: await loadLeadTelefone(deps.client, deps.orgId, ctx.leadId),
    });
    if (resolved.status !== 'ok') return card;
    return {
      ...card,
      context: { ...ctx, decisionMaker: { ...ctx.decisionMaker, phone: resolved.target.phone } },
      dialTarget: { label: resolved.target.label, flaggedCount: resolved.target.flaggedCount },
    };
  } catch {
    return card;
  }
}

/** Ligação do próprio usuário, do motor e recente (a mesma janela do "Não foi conversa"). */
async function loadOwnRecentMotorCall(input: { supabase: Parameters<typeof loadMotorCall>[0]; orgId: string; userId: string; callId: string }) {
  const call = await loadMotorCall(input.supabase, input.orgId, input.userId, input.callId);
  if (call === 'error' || !call || !call.lead_id) return null;
  const createdMs = call.created_at ? Date.parse(call.created_at) : Number.NaN;
  if (!Number.isFinite(createdMs) || Date.now() - createdMs > NOT_CONVERSATION_MAX_AGE_MS) return null;
  return call;
}

/**
 * Botão "Número errado" do SDR: marca o número DESTA ligação como `wrong_person` (vale só para o lead). Só ligação própria,
 * do motor e recente; o número vem da linha da ligação no servidor, nunca do navegador. Flag desligada = recusa.
 */
export async function markWrongNumberAction(input: unknown): Promise<ActionResult<WrongNumberResult>> {
  const parsed = callSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isDialerPhoneRotationEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  const call = await loadOwnRecentMotorCall({ supabase, orgId, userId, callId: parsed.data.callId });
  if (!call?.lead_id) return { success: true, data: { status: 'refused' } };
  const phone = call.destination;

  const r = await flagLeadPhone(supabase, { orgId, leadId: call.lead_id, phone, status: 'wrong_person', source: 'sdr', callId: call.id, userId });
  if (r.status === 'flagged' || r.status === 'exists') {
    // Depois da marca: sobra outro número discável? (o toast só promete "os outros números seguem" se sobrar)
    const othersAvailable = await hasOtherDialableNumber(createServiceRoleClient(), orgId, call.lead_id, new Date());
    return { success: true, data: r.status === 'flagged' ? { status: 'flagged', flagId: r.flagId, othersAvailable } : { status: 'exists', othersAvailable } };
  }
  return { success: false, error: 'Falha ao marcar o número como errado' };
}

/** Desfaz a marca "Número errado" (quem marcou ou o gestor, pela RLS). */
export async function clearPhoneFlagAction(input: unknown): Promise<ActionResult<{ cleared: boolean }>> {
  const parsed = z.object({ flagId: uuid }).safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isDialerPhoneRotationEnabled({ orgId, userId }))) return { success: true, data: { cleared: false } };

  const r = await clearLeadPhoneFlag(supabase, { orgId, flagId: parsed.data.flagId, userId });
  if (r.status === 'error') return { success: false, error: 'Falha ao desfazer a marca do número' };
  return { success: true, data: { cleared: r.status === 'cleared' } };
}

/**
 * Fim de uma ligação do motor: marca o número SOZINHO só por sinal forte de que ele não existe (`UNALLOCATED_NUMBER`,
 * `INVALID_NUMBER_FORMAT`, ou escuta "número não existe" já confirmada em outra ligação ao mesmo número). Caixa postal, não
 * atendeu, ocupado e `NUMBER_CHANGED` nunca marcam. Tudo lido da linha da ligação no servidor.
 */
export async function recordDialHangupAction(input: unknown): Promise<ActionResult<DialHangupResult>> {
  const parsed = callSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;
  if (!(await isDialerPhoneRotationEnabled({ orgId, userId }))) return { success: true, data: { status: 'refused' } };

  const call = await loadOwnRecentMotorCall({ supabase, orgId, userId, callId: parsed.data.callId });
  if (!call?.lead_id) return { success: true, data: { status: 'refused' } };

  const service = createServiceRoleClient();
  let prior = false;
  if (saysNumberNotExist(call.metadata)) {
    // Confirmação pela escuta: outra ligação (últimos 30 dias) a este MESMO número, com a mesma previsão.
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data } = (await from(service, 'calls')
      .select('id, destination, metadata')
      .eq('org_id', orgId)
      .eq('lead_id', call.lead_id)
      .neq('id', call.id)
      .gte('created_at', since)) as { data: Array<{ id: string; destination: string | null; metadata: unknown }> | null };
    prior = (data ?? []).some(
      (c) =>
        isPhoneFlagged(c.destination, [toDialDigits(call.destination) ?? '']) &&
        saysNumberNotExist(c.metadata), // a anterior também precisa ter o piso de confiança
    );
  }

  const decision = decidePhoneFlag({ hangupCause: call.hangup_cause, metadata: call.metadata, priorNotExistSameNumber: prior });
  if (!decision) return { success: true, data: { status: 'none' } };

  const reason = decision.source === 'operator_hangup' ? (call.hangup_cause ?? null) : 'escuta: número não existe (confirmada)';
  const r = await flagLeadPhone(service, { orgId, leadId: call.lead_id, phone: call.destination, status: decision.status, source: decision.source, callId: call.id, userId, reason });
  if (r.status === 'flagged' || r.status === 'exists') return { success: true, data: { status: 'flagged', source: decision.source } };
  return { success: true, data: { status: 'none' } };
}
