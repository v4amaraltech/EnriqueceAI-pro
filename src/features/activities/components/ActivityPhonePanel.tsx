'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';

import Image from 'next/image';

import { Phone, PhoneCall, PhoneOff, User } from 'lucide-react';
import { toast } from 'sonner';

import { classifyWebphoneCall } from '@/features/calls/actions/classify-webphone-call';
import { hangupCall, initiateCall } from '@/features/calls/actions/initiate-call';
import { mapDispositionToAction } from '@/features/calls/disposition';
import { useCallHangupDetection } from '@/features/calls/hooks/use-call-hangup-detection';
import type { CallDisposition } from '@/features/calls/types';
import type { DialerProvider } from '@/features/calls/types/dialer-provider';
import { usePostCallSuggestion } from '@/features/calls/use-post-call-suggestion';
import { useApi4ComWebphone } from '@/features/integrations/webphone/useApi4ComWebphone';
import { useWebphoneCallContext } from '@/features/integrations/webphone/useWebphoneCallContext';
import { useWebphoneCallOutcome } from '@/features/integrations/webphone/useWebphoneLeadAnswer';
import {
  clearWebphoneCallContext,
  notesRevisionForSubmit,
  onWebphoneConcludeRequested,
  releaseWebphoneCallOwner,
  setWebphoneCallContext,
} from '@/features/integrations/webphone/webphone-call-context';
import {
  getWebphoneState,
  hangupCall as hangupWebphoneLeg,
  prepareWebphoneMicForDial,
} from '@/features/integrations/webphone/webphone-client';
import {
  cancelWebphoneDial,
  publishWebphoneDial,
  reserveWebphoneDial,
} from '@/features/integrations/webphone/webphone-dial-correlation';
import {
  effectiveCallSeconds,
  leadAnsweredByServer,
  leadConnected,
} from '@/features/integrations/webphone/webphone-lead-answer';
import { integratedSessionEndedThisDial } from '@/features/integrations/webphone/webphone-session-end';
import {
  canReceiveCalls,
  dialingBlockReason,
  webphoneUsableAfterMicGesture,
  EXTENSION_OFF_HINT,
  webphoneEnabledHere,
} from '@/features/integrations/webphone/webphone-state';
import { markMeetingNoShow } from '@/features/leads/actions/lead-noshow';
import { formatDuration } from '@/lib/utils/format';
import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';

import { scheduleActivity } from '../actions/schedule-activity';
import type { CallAttempt } from '../types/call-attempt';
import { MAX_CALL_ATTEMPTS, formatAggregatedNotes } from '../types/call-attempt';
import { formatResumeDate } from '../utils/callback-resume';
import type { ResolvedPhone } from '../utils/resolve-whatsapp-phone';
import { CallResultModal, type CallReturnSchedule } from './CallResultModal';
import { DockMicControl } from './DockMicControl';

export type CallState = 'idle' | 'calling' | 'connected' | 'ended';

/** Espera máxima pela resposta da operadora antes de abrir o Resultado mesmo assim. */
export const OPERATOR_CONFIRM_MAX_WAIT_MS = 15_000;

interface ActivityPhonePanelProps {
  leadName: string;
  leadId: string;
  leadEmail?: string | null;
  leadFirstName?: string | null;
  phoneNumber: string | null;
  phones: ResolvedPhone[];
  isSending: boolean;
  onMarkDone: (notes: string) => void;
  onLeadLost?: () => void;
  /** When true, shows a "No-show" button (lead has a scheduled meeting). */
  canMarkNoShow?: boolean;
  activityName?: string | null;
  callScript?: string | null;
  dialerProvider?: DialerProvider;
  /** Passo de cadência da atividade (ausente em atividade avulsa/agendada). */
  cadenceStep?: { enrollmentId: string; stepId: string };
  /**
   * `stage` é o painel largo da gaveta. `dock` é a faixa compacta do cockpit:
   * status, cronômetro, microfone e desligar, sem o botão central da API4COM.
   */
  layout?: 'stage' | 'dock';
  /** Anotações digitadas ao lado da ligação. Entram no resultado junto com as do webphone. */
  companionNotes?: string;
  onCallStateChange?: (state: CallState) => void;
  /** Fixture visual: o botão existe, mas não origina chamada. */
  callsDisabled?: boolean;
}

export function ActivityPhonePanel({
  leadName,
  leadId,
  leadEmail,
  leadFirstName,
  phoneNumber,
  phones,
  isSending,
  onMarkDone,
  onLeadLost,
  canMarkNoShow,
  activityName,
  callScript,
  dialerProvider = 'api4com',
  cadenceStep,
  layout = 'stage',
  companionNotes,
  onCallStateChange,
  callsDisabled = false,
}: ActivityPhonePanelProps) {
  // Use first resolved phone or fallback to lead.telefone
  const initialPhone = phones[0]?.formatted ?? phoneNumber ?? '';
  const [selectedPhone, setSelectedPhone] = useState(initialPhone);
  const [availablePhones, setAvailablePhones] = useState(phones);
  const [callState, setCallState] = useState<CallState>('idle');
  const [dialStartedAt, setDialStartedAt] = useState<number | null>(null);
  const [providerCallId, setProviderCallId] = useState<string | null>(null);
  const [callId, setCallId] = useState<string | null>(null);
  const [callStatus, setCallStatus] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsed;
  const [callDuration, setCallDuration] = useState(0);
  // O lead atendeu? Vem do webhook da API4COM (answered_at / hangup_cause). O
  // tempo medido na tela conta a perna do ramal — que o webphone atende na
  // hora —, então sozinho dizia "Atendida" até em número alterado/caixa postal.
  // Com o modal aberto, acompanha o servidor: a duração da tela é a da perna
  // do ramal (02:27 num correio de voz de 02:06), e o desfecho automático
  // chega depois. Sem duração no servidor, vale a medida da tela.
  const outcome = useWebphoneCallOutcome(callState === 'ended' ? callId : null);
  const leadAnswer = outcome.leadAnswer;
  // API4COM: só o webhook diz que o lead atendeu (a locução da operadora toca
  // na perna do ramal, que já está atendida).
  const callConnected =
    dialerProvider === 'api4com'
      ? leadAnsweredByServer(leadAnswer)
      : leadConnected(leadAnswer, callDuration > 0);
  const resultSeconds = effectiveCallSeconds(
    leadAnswer,
    outcome.durationSeconds > 0 ? outcome.durationSeconds : callDuration,
  );
  const suggestion = usePostCallSuggestion({
    callId,
    connected: callConnected,
    enabled: callState === 'ended',
  });
  // API4COM: o modal espera a operadora dizer se o lead atendeu. Sem isso ele
  // abria como "Não atendida" (versão curta) e, segundos depois, virava a
  // versão completa sozinho quando o webhook chegava — parecia um segundo
  // modal (20/11/2026). Teto de espera para não prender o SDR se o webhook atrasar.
  const [confirmGiveUpCallId, setConfirmGiveUpCallId] = useState<string | null>(null);
  const waitingOperator =
    dialerProvider === 'api4com' &&
    callState === 'ended' &&
    callId !== null &&
    leadAnswer === 'unknown' &&
    confirmGiveUpCallId !== callId;
  useEffect(() => {
    if (!waitingOperator || !callId) return;
    const id = callId;
    const timer = window.setTimeout(() => setConfirmGiveUpCallId(id), OPERATOR_CONFIRM_MAX_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [waitingOperator, callId]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isPending, startTransition] = useTransition();
  // Synchronous guard against double-clicks. useTransition's isPending only
  // flips on the next render, so two clicks fired before React reconciles
  // (~16ms apart) both pass disabled={isPending}=false. Rafael's ramal alone
  // produced 45 phantom duplicates this way in 7 days — calls separated by
  // <5s with both supposedly answered, which is physically impossible.
  const inFlightRef = useRef(false);
  const [attempts, setAttempts] = useState<CallAttempt[]>([]);
  // Webphone no navegador (bloco 2): quando registrado nesta aba, a ligação
  // toca aqui e a extensão do Chrome não é necessária.
  const webphone = useApi4ComWebphone();
  const webphoneReady = canReceiveCalls(webphone);
  const usesWebphone = webphoneEnabledHere(webphone);
  // Para os avisos da tela: microfone ainda não pedido conta como webphone
  // ativo (o clique em Ligar pede no mesmo gesto).
  const webphoneUsable = webphoneUsableAfterMicGesture(webphone);
  // Anotações digitadas no painel flutuante do webphone (bloco 3): entram
  // pré-preenchidas no modal de resultado desta tarefa.
  const { notes: webphoneNotes } = useWebphoneCallContext();

  const currentAttemptNumber = attempts.length + 1;
  const canRetry = currentAttemptNumber < MAX_CALL_ATTEMPTS;
  const hasAnyPhone = selectedPhone !== '';
  // Qual contato (lead_contacts) dono do número escolhido — para registrar na
  // ligação. null quando o número é de sócio/enriquecido (sem contato).
  const selectedContactId =
    availablePhones.find((p) => p.formatted === selectedPhone)?.contactId ?? null;

  // Timer for call duration
  useEffect(() => {
    if (callState === 'calling' || callState === 'connected') {
      const id = setInterval(() => setElapsed((prev) => prev + 1), 1000);
      timerRef.current = id;
      return () => clearInterval(id);
    }
    return undefined;
  }, [callState]);

  // Quando o lead é editado em outro painel (ex.: o SDR adiciona um telefone que
  // faltava), re-busca a lista de telefones para o discador refletir o número novo
  // sem precisar sair e voltar da tarefa. Espelha o refetch já feito no retry
  // pós-ligação (handleRetryAttempt); sem isto, availablePhones fica congelado no
  // mount (useState(phones) só lê o argumento na primeira render).
  useEffect(() => {
    function handleLeadUpdated(e: Event) {
      const detail = (e as CustomEvent<{ leadId?: string }>).detail;
      if (detail?.leadId !== leadId) return;
      import('@/features/leads/actions/fetch-lead-phones')
        .then(({ fetchLeadPhones }) =>
          fetchLeadPhones(leadId).then((result) => {
            if (result.success && result.data.length > 0) {
              setAvailablePhones(result.data);
              const first = result.data[0];
              // Só assume o primeiro número se ainda não havia seleção (caso do bug:
              // lead sem telefone). Não sobrescreve uma escolha manual do SDR.
              if (first) setSelectedPhone((prev) => (prev === '' ? first.formatted : prev));
            }
          }),
        )
        .catch(() => {});
    }
    window.addEventListener('lead:updated', handleLeadUpdated);
    return () => window.removeEventListener('lead:updated', handleLeadUpdated);
  }, [leadId]);

  async function handleInitiateCall() {
    if (callsDisabled) {
      toast.message('Fixture de teste: nenhuma ligação é originada.');
      return;
    }
    if (!selectedPhone) return;
    if (inFlightRef.current) return;
    // No mesmo gesto: acorda os AudioContext e, se o microfone ainda não foi
    // pedido nesta aba, pede agora. A trava de clique duplo só é armada depois,
    // para um "não concedido" não deixar o botão preso.
    const pendingMic = prepareWebphoneMicForDial();
    if (pendingMic) {
      const micBlock = await pendingMic;
      if (micBlock) {
        toast.error(micBlock, { duration: 6000 });
        return;
      }
      if (inFlightRef.current) return;
    }
    const blocked = dialingBlockReason(pendingMic ? getWebphoneState() : webphone);
    if (blocked) {
      toast.error(blocked, { duration: 6000 });
      return;
    }
    inFlightRef.current = true;
    setDialStartedAt(Date.now());

    setElapsed(0);
    const reserved = reserveWebphoneDial(selectedPhone);
    startTransition(async () => {
      setCallState('calling');

      const result = await initiateCall({
        provider: dialerProvider,
        phone: selectedPhone,
        leadId,
        contactId: selectedContactId,
      });

      if (!result.success) {
        cancelWebphoneDial(reserved.token);
        // Show backend error if present, otherwise generic guidance
        const errorMsg =
          result.error ||
          (webphoneReady
            ? 'Não foi possível iniciar a ligação. Tente novamente.'
            : usesWebphone
              ? EXTENSION_OFF_HINT
              : 'Verifique se a extensão API4COM está aberta e tente novamente.');
        console.error('[ActivityPhonePanel] initiateCall failed:', result.error);
        toast.error(errorMsg, { duration: 8000 });
        setCallState('idle');
        setDialStartedAt(null);
        inFlightRef.current = false;
        return;
      }

      setCallId(result.data.callId);
      setProviderCallId(result.data.providerCallId);
      // Se o ramal já caiu enquanto o POST /calls respondia, não reabre "Em chamada".
      setCallState((prev) => (prev === 'ended' ? 'ended' : 'connected'));
      inFlightRef.current = false;

      // Contexto para o painel flutuante do webphone (lead, linha em `calls`).
      // Este painel continua dono do resultado enquanto estiver montado.
      publishWebphoneDial(reserved.seq, () =>
        setWebphoneCallContext({
          callId: result.data.callId,
          providerCallId: result.data.providerCallId,
          leadId,
          leadName,
          phone: selectedPhone,
          ownerHandlesResult: true,
          dialToken: reserved.token,
        }),
      );
    });
  }

  function handleHangup() {
    setCallDuration(elapsed);
    // A perna SIP precisa cair na hora. Só o hangup da API4COM deixava o
    // dock em "Chamando o lead" se o clique viesse deste painel.
    void hangupWebphoneLeg();

    if (!providerCallId) {
      setCallState('ended');
      return;
    }

    startTransition(async () => {
      const result = await hangupCall(dialerProvider, providerCallId ?? undefined);
      if (!result.success) {
        toast.error(result.error);
      }
      setCallState('ended');
    });
  }

  function buildCurrentAttempt(attemptNotes: string): CallAttempt {
    return {
      attemptNumber: currentAttemptNumber,
      phone: selectedPhone,
      status: callStatus,
      notes: attemptNotes,
      durationSeconds: resultSeconds,
    };
  }

  function handleRetryAttempt(attemptNotes: string) {
    const attempt = buildCurrentAttempt(attemptNotes);
    const previousCallId = callId;
    const previousSeconds = resultSeconds;

    setAttempts((prev) => [...prev, attempt]);
    setCallStatus('');
    setCallState('idle');
    setCallId(null);
    setProviderCallId(null);
    setElapsed(0);
    setCallDuration(0);

    // Re-disca na hora: o SDR liga várias vezes até conectar sem fechar o modal e
    // reclicar no botão. A nova discagem gera um callId novo, então cada
    // tentativa vira um registro distinto.
    //
    // A discagem sai ANTES de gravar a tentativa anterior e de buscar os
    // telefones: o Next manda as Server Actions uma por vez, em fila. Com a
    // gravação na frente, o `initiateCall` esperava e o ramal levava ~10 s
    // para tocar no "Ligar de novo".
    void handleInitiateCall();

    // Persist notes + duration. Call status (significant/not_connected/etc)
    // is owned by the API4COM webhook now — we don't pass it here.
    if (previousCallId) {
      const notesRev = notesRevisionForSubmit(previousCallId, attemptNotes);
      classifyWebphoneCall({
        callId: previousCallId,
        clientDurationSeconds: previousSeconds,
        notes: attemptNotes || undefined,
        notesRev: attemptNotes.trim() ? notesRev : undefined,
        leadId,
      }).catch((err: unknown) =>
        console.error('[ActivityPhonePanel] classifyWebphoneCall failed:', err),
      );
      clearWebphoneCallContext(previousCallId);
    }

    // Re-fetch lead phones in case new ones were added during the call
    import('@/features/leads/actions/fetch-lead-phones')
      .then(({ fetchLeadPhones }) =>
        fetchLeadPhones(leadId).then((result) => {
          if (result.success && result.data.length > 0) {
            setAvailablePhones(result.data);
          }
        }),
      )
      .catch(() => {});
  }

  function handleSubmitResult(
    resultNotes: string,
    returnSchedule: CallReturnSchedule | null,
    outcome: CallDisposition,
  ) {
    const allAttempts = [...attempts, buildCurrentAttempt(resultNotes)];
    const aggregatedNotes = formatAggregatedNotes(allAttempts);

    // `calls.status` continua sendo do webhook do API4COM (medição objetiva).
    // O desfecho do SDR vai para `calls.sdr_outcome`, em coluna separada.
    if (callId) {
      const notesRev = notesRevisionForSubmit(callId, resultNotes);
      classifyWebphoneCall({
        callId,
        sdrOutcome: outcome,
        clientDurationSeconds: resultSeconds,
        notes: resultNotes || undefined,
        notesRev: resultNotes.trim() ? notesRev : undefined,
        leadId,
      }).catch((err: unknown) =>
        console.error('[ActivityPhonePanel] classifyWebphoneCall failed:', err),
      );
    }

    // "Pediu para ligar depois": agenda o retorno e pausa a cadência até o dia
    // útil seguinte a ele — senão os próximos toques caíam na fila antes do
    // retorno combinado (caso Épou Store, 09/out/2026).
    if (returnSchedule) {
      scheduleActivity({
        leadId,
        channel: returnSchedule.channel,
        callProvider: returnSchedule.callProvider,
        scheduledAt: returnSchedule.scheduledAt,
        notes: resultNotes ? `Retorno: ${resultNotes}` : undefined,
        pauseCadenceUntilReturn: true,
        executedStep: cadenceStep,
      })
        .then((r) => {
          if (r.success && r.data.cadencePausedUntil) {
            toast.info(`Cadência pausada até ${formatResumeDate(r.data.cadencePausedUntil)}`);
          }
        })
        .catch((err) => console.error('[ActivityPhonePanel] scheduleActivity failed:', err));
    }

    // "Falha técnica" registra a ligação e devolve a tarefa à fila. Concluir
    // aqui avançaria a cadência e tiraria a atividade pendente.
    if (mapDispositionToAction(outcome) !== 'none') {
      onMarkDone(aggregatedNotes);
    }
    if (callId) clearWebphoneCallContext(callId);
    setCallStatus('');
    setCallState('idle');
    setDialStartedAt(null);
    setCallId(null);
    setProviderCallId(null);
    setElapsed(0);
    setCallDuration(0);
    setAttempts([]);
  }

  function handleDismissModal() {
    // Keep previous attempts when dismissing (user might want to retry)
    if (callId) clearWebphoneCallContext(callId);
    setCallState('idle');
    setDialStartedAt(null);
    setCallStatus('');
    setCallId(null);
    setProviderCallId(null);
    setElapsed(0);
    setCallDuration(0);
  }

  function handleMarkNoShow() {
    startTransition(async () => {
      const result = await markMeetingNoShow(leadId);
      if (result.success) {
        toast.success('No-show registrado — follow-up criado na fila do SDR');
        handleDismissModal();
      } else {
        toast.error(result.error);
      }
    });
  }

  const isInCall = callState === 'calling' || callState === 'connected';

  const handleRemoteHangup = useCallback((durationSeconds: number) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setCallDuration(durationSeconds);
    setCallState('ended');
  }, []);

  useCallHangupDetection({
    callId,
    isActive: isInCall,
    onHangup: handleRemoteHangup,
  });

  // BYE do ramal nesta aba: o webhook pode ainda não ter atualizado a linha.
  // Sessão anterior a este clique não encerra a chamada nova.
  const browserCallEnded = integratedSessionEndedThisDial(webphone.call, dialStartedAt);
  useEffect(() => {
    if (browserCallEnded && isInCall) handleRemoteHangup(elapsedRef.current);
  }, [browserCallEnded, isInCall, handleRemoteHangup]);

  // "Concluir" no painel flutuante do webphone: abre o modal de resultado
  // daqui (com as anotações de lá) sem esperar o webhook chegar pelo Realtime.
  useEffect(() => {
    if (!callId) return;
    return onWebphoneConcludeRequested((detail) => {
      if (detail.callId === callId) handleRemoteHangup(detail.durationSeconds);
    });
  }, [callId, handleRemoteHangup]);

  // Se o SDR sair desta tela no meio da ligação, o painel flutuante assume o
  // resultado (abre o CallResultModal dele ao concluir).
  const activeCallIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeCallIdRef.current = isInCall || callState === 'ended' ? callId : null;
  }, [callId, callState, isInCall]);
  useEffect(
    () => () => {
      if (activeCallIdRef.current) releaseWebphoneCallOwner(activeCallIdRef.current);
    },
    [],
  );

  useEffect(() => {
    onCallStateChange?.(callState);
  }, [callState, onCallStateChange]);

  const resultNotes = mergeCallNotes(companionNotes, webphoneNotes);
  const resultModal = (
    <CallResultModal
      open={callState === 'ended' && !waitingOperator}
      callId={callId}
      hangupCause={outcome.hangupCause}
      onClose={handleDismissModal}
      leadName={leadName}
      leadId={leadId}
      leadEmail={leadEmail}
      leadFirstName={leadFirstName}
      phoneLabel={selectedPhone}
      durationSeconds={resultSeconds}
      connected={callConnected}
      suggestion={suggestion}
      initialNotes={resultNotes}
      isSending={isSending || isPending}
      onRetry={canRetry ? handleRetryAttempt : undefined}
      onMarkNoShow={canMarkNoShow ? handleMarkNoShow : undefined}
      onLeadLost={
        onLeadLost
          ? () => {
              handleDismissModal();
              onLeadLost();
            }
          : undefined
      }
      onConclude={({ notes, returnSchedule, outcome }) =>
        handleSubmitResult(notes, returnSchedule, outcome)
      }
    />
  );

  if (layout === 'dock') {
    const statusLabel =
      callState === 'calling'
        ? 'Chamando'
        : callState === 'connected'
          ? 'Em chamada'
          : callState === 'ended'
            ? waitingOperator
              ? 'Confirmando com a operadora…'
              : 'Encerrada'
            : 'Pronta para ligar';
    return (
      <div data-testid="call-dock-controls" className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold tabular-nums">
              {hasAnyPhone ? selectedPhone : 'Sem telefone'}
            </p>
            <p className="text-muted-foreground text-xs" data-testid="call-status">
              {statusLabel}
              {dialerProvider === 'api4com' ? ' · API4COM' : ''}
              {isInCall ? ` · tentativa ${currentAttemptNumber}` : ''}
            </p>
          </div>
          {isInCall && (
            <p
              className="font-mono text-sm tabular-nums"
              aria-live="polite"
              data-testid="call-timer"
            >
              {formatDuration(elapsed)}
            </p>
          )}
          <DockMicControl
            webphoneReady={webphoneReady}
            sipCall={webphone.call}
            dockInCall={isInCall}
          />
          {callState === 'idle' && hasAnyPhone && (
            <button
              type="button"
              onClick={() => void handleInitiateCall()}
              disabled={isPending}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm disabled:opacity-50"
              aria-label="Ligar"
            >
              <Phone className="h-4 w-4" />
            </button>
          )}
          {isInCall && (
            <button
              type="button"
              onClick={handleHangup}
              disabled={isPending}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600 text-white shadow-sm disabled:opacity-50"
              aria-label="Encerrar ligação"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          )}
        </div>
        {availablePhones.length > 1 && (
          <Select value={selectedPhone} onValueChange={setSelectedPhone} disabled={isInCall}>
            <SelectTrigger aria-label="Telefone da ligação">
              <SelectValue placeholder="Selecione um telefone..." />
            </SelectTrigger>
            <SelectContent>
              {availablePhones.map((p) => (
                <SelectItem key={p.raw} value={p.formatted}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {!webphoneUsable && dialerProvider === 'api4com' && callState === 'idle' && (
          <p className="text-muted-foreground text-[11px]">
            {usesWebphone
              ? `O webphone desta aba não está verde. ${EXTENSION_OFF_HINT}`
              : 'A ligação segue pela API4COM. A extensão atende o ramal.'}
          </p>
        )}
        {attempts.length > 0 && (
          <ul className="text-muted-foreground space-y-0.5 text-[11px]">
            {attempts.map((a) => (
              <li key={a.attemptNumber}>
                Tentativa {a.attemptNumber}: {a.status}
                {a.notes ? ` — ${a.notes}` : ''}
              </li>
            ))}
          </ul>
        )}
        {resultModal}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* API4COM: webphone desta aba ou lembrete da extensão */}
      {dialerProvider === 'api4com' &&
        callState === 'idle' &&
        (webphoneUsable ? (
          <div className="mb-3 flex items-center gap-3 rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-2.5">
            <Image
              src="/logos/api4com-logo.png"
              alt="API4COM"
              width={24}
              height={24}
              className="shrink-0 rounded"
            />
            <p className="text-xs text-green-700 dark:text-green-400">
              <strong>Webphone ativo nesta aba.</strong> A ligação toca e é atendida aqui mesmo —
              mantenha a extensão do Chrome fechada.
            </p>
          </div>
        ) : (
          <div className="mb-3 flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5">
            <Image
              src="/logos/api4com-logo.png"
              alt="API4COM"
              width={24}
              height={24}
              className="shrink-0 rounded"
            />
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {usesWebphone ? (
                <>O webphone desta aba não está verde. {EXTENSION_OFF_HINT}</>
              ) : (
                <>
                  Certifique-se de que a <strong>extensão API4COM (webphone)</strong> está aberta no
                  navegador antes de ligar.
                </>
              )}
            </p>
          </div>
        ))}

      {/* Origem / Destino header */}
      <div className="flex items-start justify-between rounded-lg border border-[var(--border)] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--muted)]">
            <User className="h-5 w-5 text-[var(--muted-foreground)] dark:text-[var(--foreground)]" />
          </div>
          <div>
            <p className="text-xs text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
              Origem
            </p>
            <p className="text-sm font-medium">Sua linha</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div>
            <p className="text-right text-xs text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
              Destino
            </p>
            <p className="text-sm font-medium">{leadName}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-500/10">
            <PhoneCall className="h-5 w-5 text-green-500" />
          </div>
        </div>
      </div>

      {/* Phone selector — show when multiple phones or retrying */}
      {availablePhones.length > 0 && (availablePhones.length > 1 || attempts.length > 0) && (
        <div className="mt-4 space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
            Selecionar telefone
          </Label>
          <Select value={selectedPhone} onValueChange={setSelectedPhone} disabled={isInCall}>
            <SelectTrigger>
              <SelectValue placeholder="Selecione um telefone..." />
            </SelectTrigger>
            <SelectContent>
              {availablePhones.map((p) => (
                <SelectItem key={p.raw} value={p.formatted}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Call script / Roteiro */}
      {callScript && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 p-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
            {activityName ?? 'Roteiro da Ligação'}
          </p>
          <p className="whitespace-pre-wrap text-sm">{callScript}</p>
        </div>
      )}

      {/* Previous attempts summary */}
      {attempts.length > 0 && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-amber-500/5 p-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Tentativas anteriores ({attempts.length})
          </p>
          {attempts.map((a) => (
            <p
              key={a.attemptNumber}
              className="text-xs text-[var(--muted-foreground)] dark:text-[var(--foreground)]"
            >
              #{a.attemptNumber} — {a.phone} — [{a.status}] {a.notes ? `${a.notes} ` : ''}(
              {a.durationSeconds}s)
            </p>
          ))}
        </div>
      )}

      {/* Call section — centered */}
      <div className="flex flex-1 flex-col items-center justify-center py-8">
        {hasAnyPhone ? (
          <>
            {/* Attempt indicator */}
            <p className="mb-2 text-xs font-medium text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
              Tentativa {currentAttemptNumber} de {MAX_CALL_ATTEMPTS}
            </p>

            <p className="mb-1 text-2xl font-bold tabular-nums tracking-wide">{selectedPhone}</p>

            {/* Timer display during call */}
            {isInCall && (
              <p className="mb-2 font-mono text-lg tabular-nums text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
                {formatDuration(elapsed)}
              </p>
            )}

            {/* Call action buttons */}
            <div className="mt-3 flex items-center gap-4">
              {callState === 'idle' && (
                <button
                  onClick={() => void handleInitiateCall()}
                  disabled={isPending}
                  className={`flex h-16 w-16 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:opacity-50 ${dialerProvider === 'api4com' ? 'bg-gradient-to-br from-cyan-400 to-blue-600' : 'bg-green-600 text-white hover:bg-green-500'}`}
                  title="Ligar via API4COM"
                >
                  {dialerProvider === 'api4com' ? (
                    <Image
                      src="/logos/api4com-logo.png"
                      alt="API4COM"
                      width={40}
                      height={40}
                      className="rounded-full brightness-0 invert"
                    />
                  ) : (
                    <Phone className="h-7 w-7" />
                  )}
                </button>
              )}

              {callState === 'calling' && (
                <>
                  <div
                    className={`flex h-16 w-16 animate-pulse items-center justify-center rounded-full shadow-lg ${dialerProvider === 'api4com' ? 'bg-gradient-to-br from-cyan-400 to-blue-600' : 'bg-yellow-500 text-white'}`}
                  >
                    {dialerProvider === 'api4com' ? (
                      <Image
                        src="/logos/api4com-logo.png"
                        alt="API4COM"
                        width={40}
                        height={40}
                        className="rounded-full brightness-0 invert"
                      />
                    ) : (
                      <Phone className="h-7 w-7" />
                    )}
                  </div>
                  <button
                    onClick={handleHangup}
                    disabled={isPending}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow transition-transform hover:scale-105 hover:bg-red-500 active:scale-95"
                    title="Desligar"
                  >
                    <PhoneOff className="h-5 w-5" />
                  </button>
                </>
              )}

              {callState === 'connected' && (
                <button
                  onClick={handleHangup}
                  disabled={isPending}
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-transform hover:scale-105 hover:bg-red-500 active:scale-95"
                  title="Desligar"
                >
                  <PhoneOff className="h-7 w-7" />
                </button>
              )}
            </div>

            <p className="mt-2 text-xs text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
              {callState === 'idle' && 'Clique para ligar via API4COM'}
              {callState === 'calling' && 'Chamando...'}
              {callState === 'connected' && 'Em chamada'}
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
            Sem telefone cadastrado para este lead.
          </p>
        )}
      </div>

      {resultModal}
    </div>
  );
}

function mergeCallNotes(companion?: string, webphone?: string): string {
  const parts = [companion?.trim(), webphone?.trim()].filter((part): part is string =>
    Boolean(part),
  );
  return [...new Set(parts)].join('\n');
}
