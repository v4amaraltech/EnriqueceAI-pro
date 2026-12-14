'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { format } from 'date-fns';
import { CalendarIcon } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { Calendar } from '@/shared/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import type { TimelineEntry } from '@/features/cadences/cadences.contract';
import { Checkbox } from '@/shared/components/ui/checkbox';
import { listStandardFieldSettingsForMember } from '@/features/settings-prospecting/actions/standard-field-settings';
import type { CustomFieldRow } from '@/features/settings-prospecting/types/custom-field';
import type { StandardFieldSettingRow } from '@/features/settings-prospecting/actions/standard-field-settings';
import type { CrmProvider } from '@/features/integrations/types/crm';

import type { CallOptOutHold } from '@/features/contact-holds/utils/spoken-opt-out';

import { ContactHoldBanner } from './ContactHoldBanner';
import { CurrencyInput } from './CurrencyInput';
import type { LeadSourceOption } from '../actions/get-lead-source-options';
import { updateLead } from '../actions/update-lead';
import type { MissingRequiredField } from '../utils/required-field-validation';
import { getMissingRequiredFields } from '../utils/required-field-validation';
import { triggerLeadEnrichment, getLeadEnrichmentStatus } from '../actions/trigger-lead-enrichment';
import type { LeadEnrollmentData } from '../actions/fetch-lead-enrollment';
import { fetchCrmPipelines, fetchKommoUsers, fetchPipelineStages, markLeadAsWon, type CrmPipelinesEntry } from '../actions/lead-crm';
import { listClosers } from '@/features/settings-prospecting/actions/closers-crud';
import { fetchCloserFeedback, type CloserFeedbackData } from '../actions/fetch-closer-feedback';
import { resendCloserFeedback } from '../actions/resend-closer-feedback';
import { reassignCloser } from '../actions/reassign-closer';
import { resendMeetingBriefing } from '../actions/resend-meeting-briefing';
import { getDialerProvider } from '@/features/calls/actions/get-dialer-provider';
import { initiateCall } from '@/features/calls/actions/initiate-call';
import { setWebphoneCallContext } from '@/features/integrations/webphone/webphone-call-context';
import { cancelWebphoneDial, publishWebphoneDial, reserveWebphoneDial } from '@/features/integrations/webphone/webphone-dial-correlation';
import { contextForSuccessfulLeadCall } from './lead-dial-context';
import { getWebphoneState, prepareWebphoneMicForDial } from '@/features/integrations/webphone/webphone-client';
import {
  EXTENSION_OFF_HINT,
  canReceiveCalls,
  dialingBlockReason,
  webphoneEnabledHere,
} from '@/features/integrations/webphone/webphone-state';
import { buildContactPhones, type ResolvedPhone } from '@/features/activities/utils/resolve-whatsapp-phone';
import { listLeadContacts } from '../actions/lead-contacts';
import type { LeadContact } from '../types';
import { getMyWhatsAppCallStatus } from '@/features/whatsapp-calls/actions/get-my-call-status';
import { LeadWhatsAppCallDialog } from '@/features/whatsapp-calls/components/LeadWhatsAppCallDialog';

const FEEDBACK_RESULT_LABELS: Record<string, string> = {
  meeting_done: 'Reunião realizada',
  no_show: 'Não compareceu',
  rescheduled: 'Remarcou',
  disqualified: 'Desqualificada',
};

const QUALIFICACAO_LABELS: Record<string, string> = {
  bateu: 'Bateu',
  divergiu: 'Divergiu',
  nao_validado: 'Não deu pra validar',
};

/** "dd/mm HH:mm" em BRT do início da reunião que segura o envio do feedback. */
function formatScheduledFor(iso: string | undefined): string {
  if (!iso) return 'reunião';
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const DIVERGENCIA_LABELS: Record<string, string> = {
  verba: 'Verba',
  decisor: 'Decisor',
  dor: 'Dor',
  timing: 'Timing',
  dados_cadastrais: 'Dados cadastrais',
};
import type { LeadRow } from '../types';
import { CadenceProgressBar } from './CadenceProgressBar';
import { EnrollInCadenceDialog } from './EnrollInCadenceDialog';
import { LeadDetailHeader } from './LeadDetailHeader';
import { LeadDetailSidebar } from './LeadDetailSidebar';
import { LeadDetailTabs } from './LeadDetailTabs';
import { MarkLeadLostDialog } from './MarkLeadLostDialog';
import { SendEmailDialog } from './SendEmailDialog';

interface LeadDetailLayoutProps {
  lead: LeadRow;
  timeline: TimelineEntry[];
  enrollmentData: LeadEnrollmentData;
  customFieldDefs?: CustomFieldRow[];
  leadSourceOptions?: LeadSourceOption[];
  jobTitleOptions?: { value: string; label: string }[];
  standardFieldSettings?: StandardFieldSettingRow[];
  isManager?: boolean;
  channelChatEnabled?: boolean;
  senderName?: string;
  /** Bloqueio vindo de pedido de saída falado numa ligação. */
  callOptOutHold?: CallOptOutHold | null;
}

export function LeadDetailLayout({ lead, timeline, enrollmentData, customFieldDefs, leadSourceOptions, jobTitleOptions, standardFieldSettings, isManager = false, channelChatEnabled = false, senderName, callOptOutHold }: LeadDetailLayoutProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Dialog state
  const [showLostDialog, setShowLostDialog] = useState(false);
  const [showSendEmail, setShowSendEmail] = useState(false);
  const [showEnrollCadence, setShowEnrollCadence] = useState(false);
  const [showMeeting, setShowMeeting] = useState(false);
  const [isCalling, setIsCalling] = useState(false);
  const [isEnriching, setIsEnriching] = useState(false);
  // Múltiplos contatos: para escolher pra quem ligar no botão "Ligar".
  const [contacts, setContacts] = useState<LeadContact[]>([]);
  const [showCallChooser, setShowCallChooser] = useState(false);
  const [canWhatsAppCall, setCanWhatsAppCall] = useState(false);
  const [showWhatsAppCall, setShowWhatsAppCall] = useState(false);
  // Synchronous guard: setIsCalling only flips on next render, so a fast
  // double-click slips both calls through and the API4COM ends up with two
  // identical originate requests in <5s.
  const inFlightRef = useRef(false);


  // Won dialog state
  const [showWonDialog, setShowWonDialog] = useState(false);
  const [sendToCrm, setSendToCrm] = useState(false);
  const [crmConnections, setCrmConnections] = useState<CrmPipelinesEntry[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<CrmProvider | null>(null);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [stages, setStages] = useState<Array<{ id: string; name: string }>>([]);
  const [loadingPipelines, setLoadingPipelines] = useState(false);
  const [loadingStages, setLoadingStages] = useState(false);

  // Kommo responsible user
  const [kommoUsers, setKommoUsers] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [selectedKommoUserId, setSelectedKommoUserId] = useState<string | null>(null);
  const [loadingKommoUsers, setLoadingKommoUsers] = useState(false);
  // Lista de usuários do Kommo falhou (ou veio vazia): o servidor resolve o
  // responsável pelo e-mail do closer (crm-responsible.ts) — só avisamos.
  const [kommoUsersUnavailable, setKommoUsersUnavailable] = useState(false);

  // Closer feedback
  const [closerFeedback, setCloserFeedback] = useState<CloserFeedbackData | null>(null);
  const [isResendingFeedback, setIsResendingFeedback] = useState(false);

  // Manager-only closer reassignment
  const [editorClosers, setEditorClosers] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedCloserId, setSelectedCloserId] = useState<string>(lead.closer_id ?? '');
  const [isReassigning, setIsReassigning] = useState(false);

  // Rebusca o estado do feedback do closer (nome/respondido) do banco. É a fonte
  // do texto "Aguardando feedback de {closer}". Precisa ser chamada após trocar
  // o closer — senão o texto fica preso no closer antigo (router.refresh() só
  // reidrata o server component, não este estado de cliente).
  const loadCloserFeedback = useCallback(() => {
    if (lead.status === 'qualified' || lead.status === 'won') {
      fetchCloserFeedback(lead.id).then((result) => {
        setCloserFeedback(result.success && result.data ? result.data : null);
      });
    }
  }, [lead.id, lead.status]);

  useEffect(() => {
    loadCloserFeedback();
  }, [loadCloserFeedback]);

  useEffect(() => {
    if (!isManager) return;
    listClosers().then((result) => {
      if (result.success) setEditorClosers(result.data.map((c) => ({ id: c.id, name: c.name })));
    });
  }, [isManager]);

  // Keep the selector in sync after a reassignment refreshes the lead.
  useEffect(() => {
    setSelectedCloserId(lead.closer_id ?? '');
  }, [lead.closer_id]);

  // Habilita a opção "Ligar via WhatsApp" no botão Ligar só se o SDR logado tem
  // um número WhatsApp pareado e conectado (pareamento é feito pelo gestor).
  useEffect(() => {
    getMyWhatsAppCallStatus().then((result) => {
      if (result.success) setCanWhatsAppCall(result.data.paired);
    });
  }, []);

  const handleResendFeedback = useCallback(() => {
    setIsResendingFeedback(true);
    resendCloserFeedback({ leadId: lead.id })
      .then((res) => {
        if (!res.success) {
          toast.error(res.error);
          return;
        }
        const { email, whatsapp, whatsappError, whatsappSkipReason, scheduledFor } = res.data;
        if (email === 'scheduled') {
          toast.info(`Feedback agendado para depois da reunião (${formatScheduledFor(scheduledFor)})`);
          loadCloserFeedback();
          return;
        }
        const parts: string[] = [];
        parts.push(email === 'sent' ? 'Email enviado' : 'Email falhou');
        if (whatsapp === 'sent') parts.push('WhatsApp enviado');
        else if (whatsapp === 'failed') parts.push(`WhatsApp falhou${whatsappError ? ` (${whatsappError})` : ''}`);
        else if (whatsappSkipReason === 'no_phone') parts.push('WhatsApp pulado (closer sem telefone)');
        else if (whatsappSkipReason === 'invalid_phone') parts.push('WhatsApp pulado (telefone inválido)');
        const message = parts.join(' · ');
        if (email === 'sent' && whatsapp !== 'failed') {
          toast.success(message);
        } else {
          toast.warning(message);
        }
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'Erro ao reenviar feedback');
      })
      .finally(() => setIsResendingFeedback(false));
  }, [lead.id, loadCloserFeedback]);

  // Manager action: reassign closer (if changed) then notify the right person —
  // resend feedback (if a request was pending) and/or briefing (if meeting upcoming).
  const handleCloserAction = useCallback(() => {
    if (!selectedCloserId) return;
    setIsReassigning(true);
    (async () => {
      try {
        // Same closer → just resend the pending feedback.
        if (selectedCloserId === lead.closer_id) {
          const fb = await resendCloserFeedback({ leadId: lead.id });
          if (!fb.success) {
            toast.error(fb.error);
            return;
          }
          if (fb.data.email === 'scheduled') {
            toast.info(`Feedback agendado para depois da reunião (${formatScheduledFor(fb.data.scheduledFor)})`);
            loadCloserFeedback();
            return;
          }
          toast.success(
            fb.data.whatsapp === 'sent'
              ? 'Feedback reenviado por email e WhatsApp.'
              : 'Feedback reenviado por email.',
          );
          return;
        }

        const r = await reassignCloser({ leadId: lead.id, newCloserId: selectedCloserId });
        if (!r.success) {
          toast.error(r.error);
          return;
        }

        const parts: string[] = [`Closer atualizado para ${r.data.closerName}.`];
        if (r.data.feedbackReassigned) {
          const fb = await resendCloserFeedback({ leadId: lead.id });
          parts.push(
            fb.success
              ? fb.data.email === 'scheduled'
                ? `Feedback agendado para depois da reunião (${formatScheduledFor(fb.data.scheduledFor)}).`
                : fb.data.whatsapp === 'sent'
                  ? 'Feedback reenviado por email e WhatsApp.'
                  : 'Feedback reenviado por email.'
              : `Falha ao reenviar feedback: ${fb.error}`,
          );
        }
        if (r.data.meetingInFuture) {
          const br = await resendMeetingBriefing({ leadId: lead.id });
          parts.push(br.success ? 'Briefing reenviado.' : `Falha ao reenviar briefing: ${br.error}`);
        }
        toast.success(parts.join(' '));
        // Reidrata o texto "Aguardando feedback de {closer}" com o novo closer
        // (o banco já foi atualizado; router.refresh() não re-executa esta busca).
        loadCloserFeedback();
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao atualizar closer');
      } finally {
        setIsReassigning(false);
      }
    })();
  }, [selectedCloserId, lead.id, lead.closer_id, router, loadCloserFeedback]);

  // Won dialog — closer info & selection
  const [_wonCloserName, setWonCloserName] = useState<string | null>(null);
  const [wonClosers, setWonClosers] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [selectedWonCloserId, setSelectedWonCloserId] = useState<string | null>(lead.closer_id ?? null);

  // Won dialog — required fields validation
  const [wonMissingFields, setWonMissingFields] = useState<MissingRequiredField[]>([]);
  const [wonFieldValues, setWonFieldValues] = useState<Record<string, string>>({});
  const [loadingRequiredFields, setLoadingRequiredFields] = useState(false);

  // Carrega os contatos do lead (para o seletor de "pra quem ligar") e reflete
  // edições feitas no painel (lead:updated).
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void listLeadContacts(lead.id).then((r) => {
        if (!cancelled && r.success) setContacts(r.data);
      });
    };
    load();
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ leadId?: string }>).detail;
      if (!detail?.leadId || detail.leadId === lead.id) load();
    };
    window.addEventListener('lead:updated', onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('lead:updated', onUpdated);
    };
  }, [lead.id]);

  const callPhones = buildContactPhones(contacts, {
    socios: lead.socios,
    phones: lead.phones,
    telefone: lead.telefone,
  });


  const dialPhone = useCallback(async (phone: string, contactId: string | null) => {
    if (!phone) {
      toast.error('Lead não possui telefone cadastrado');
      return;
    }
    if (inFlightRef.current) return;
    // Microfone ainda não pedido nesta aba: pede no mesmo clique, antes de
    // armar a trava (um "não concedido" não deixa o botão preso).
    const pendingMic = prepareWebphoneMicForDial();
    if (pendingMic) {
      const micBlock = await pendingMic;
      if (micBlock) {
        toast.error(micBlock, { duration: 6000 });
        return;
      }
      if (inFlightRef.current) return;
    }
    inFlightRef.current = true;
    setIsCalling(true);
    const reserved = reserveWebphoneDial(phone);
    try {
      const providerResult = await getDialerProvider();
      if (!providerResult.success || !providerResult.data.provider) {
        // Fallback to native tel: link if no dialer configured
        cancelWebphoneDial(reserved.token);
        window.open(`tel:${phone}`, '_self');
        return;
      }
      const webphoneState = getWebphoneState();
      const blocked = dialingBlockReason(webphoneState);
      if (blocked) {
        cancelWebphoneDial(reserved.token);
        toast.error(blocked, { duration: 6000 });
        return;
      }
      const webphoneReady = canReceiveCalls(webphoneState);
      const usesWebphone = webphoneEnabledHere(webphoneState);
      const result = await initiateCall({ provider: providerResult.data.provider, phone, leadId: lead.id, contactId });
      if (!result.success) {
        // Não publica contexto: o resultado pendente da ligação anterior fica na tela.
        cancelWebphoneDial(reserved.token);
        toast.error(
          result.error ??
            (webphoneReady
              ? 'Erro ao iniciar ligação.'
              : usesWebphone
                ? `Erro ao iniciar ligação. ${EXTENSION_OFF_HINT}`
                : 'Erro ao iniciar ligação. Verifique se a extensão API4COM está aberta.'),
        );
        return;
      }
      // Esta tela não tem modal de resultado: o painel flutuante do webphone
      // assume o desfecho e as anotações ao concluir (bloco 3).
      const nextContext = contextForSuccessfulLeadCall(
        result,
        { id: lead.id, nome_fantasia: lead.nome_fantasia, razao_social: lead.razao_social },
        phone,
        reserved.token,
      );
      if (nextContext) publishWebphoneDial(reserved.seq, () => setWebphoneCallContext(nextContext));
      const startedMessage = webphoneReady
        ? 'Ligação iniciada — atendendo nesta aba.'
        : usesWebphone
          ? `Ligação iniciada. Se o webphone não atender: ${EXTENSION_OFF_HINT}`
          : 'Ligação iniciada — certifique-se de que a extensão API4COM está aberta para atender.';
      toast(startedMessage, {
        icon: '📞',
        duration: 5000,
      });
    } catch {
      cancelWebphoneDial(reserved.token);
      toast.error('Erro ao iniciar ligação. Tente novamente.');
    } finally {
      setIsCalling(false);
      inFlightRef.current = false;
    }
  }, [lead.id, lead.nome_fantasia, lead.razao_social]);

  const handleCall = useCallback(async () => {
    // Com mais de um número, abre o seletor pra o SDR escolher de quem é o
    // telefone (ex.: ligar pro sócio vs a responsável). Com um só, disca direto.
    if (callPhones.length > 1) {
      setShowCallChooser(true);
      return;
    }
    const only = callPhones[0];
    await dialPhone(only?.formatted ?? lead.telefone ?? '', only?.contactId ?? null);
  }, [callPhones, dialPhone, lead.telefone]);

  // Enrichment via the n8n automation (Receita + Maps + Meta/Google Ads + Apollo
  // + phone). It's async (~40-120s): dispatch, then poll enrichment_status until
  // it flips to 'enriched'. Not a useTransition — the poll outlives a transition.
  const handleEnrich = useCallback(() => {
    // Anchor pre-check mirrors the backend so the SDR gets instant feedback.
    if (!lead.cnpj && !lead.website) {
      toast.warning('Cadastre o CNPJ ou o site do lead para enriquecer.');
      return;
    }
    if (isEnriching) return;
    setIsEnriching(true);
    (async () => {
      try {
        const dispatch = await triggerLeadEnrichment(lead.id);
        if (!dispatch.success) {
          toast.error(dispatch.error);
          return;
        }
        toast('Enriquecimento iniciado — leva de 1 a 2 minutos.', { icon: '✨', duration: 5000 });

        // Poll until enriched (40 × 4s ≈ 2.7min ceiling).
        let enriched = false;
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const statusResult = await getLeadEnrichmentStatus(lead.id);
          if (statusResult.success && statusResult.data.status === 'enriched') {
            enriched = true;
            break;
          }
        }

        router.refresh();
        if (enriched) {
          toast.success('Lead enriquecido!');
        } else {
          toast.info('Enriquecimento em processamento — atualize a página em instantes.');
        }
      } catch {
        toast.error('Falha ao enriquecer o lead.');
      } finally {
        setIsEnriching(false);
      }
    })();
  }, [lead.id, lead.cnpj, lead.website, isEnriching, router]);

  const handleOpenLostDialog = useCallback(() => {
    setShowLostDialog(true);
  }, []);


  const loadStages = useCallback(async (provider: CrmProvider, pipelineId: string, preferredStageId?: string | null) => {
    setLoadingStages(true);
    setStages([]);
    setSelectedStageId(null);
    const result = await fetchPipelineStages(provider, pipelineId);
    setLoadingStages(false);
    if (result.success) {
      setStages(result.data);
      if (preferredStageId && result.data.some((st) => st.id === preferredStageId)) {
        setSelectedStageId(preferredStageId);
      } else if (result.data.length === 1) {
        setSelectedStageId(result.data[0]!.id);
      }
    } else {
      toast.error(result.error);
    }
  }, []);

  const activeCrmConnection = crmConnections.find((c) => c.provider === selectedProvider);
  const lockedToDefaults = Boolean(
    activeCrmConnection?.defaultPipelineId &&
      activeCrmConnection.defaultStageId &&
      activeCrmConnection.pipelines.some((p) => p.id === activeCrmConnection.defaultPipelineId),
  );

  // Responsável no Kommo = o closer da reunião (casado por e-mail). Roda quando
  // a lista de usuários chega ou o closer muda; o SDR ainda pode trocar.
  useEffect(() => {
    if (!selectedWonCloserId || kommoUsers.length === 0) return;
    const closerEmail = wonClosers.find((c) => c.id === selectedWonCloserId)?.email?.trim().toLowerCase();
    if (!closerEmail) return;
    const match = kommoUsers.find((u) => u.email?.trim().toLowerCase() === closerEmail);
    if (match) setSelectedKommoUserId(match.id);
  }, [selectedWonCloserId, kommoUsers, wonClosers]);

  // Funil/etapa padrão da conexão: quando configurados, o Ganho usa sempre eles
  // (não há mais escolha manual — caso MILPAPER, card caiu em outro funil).
  // Sem padrão, cai no comportamento antigo (auto-seleciona se só há 1 funil).
  const preselectPipeline = useCallback((conn: CrmPipelinesEntry) => {
    if (conn.defaultPipelineId && conn.pipelines.some((p) => p.id === conn.defaultPipelineId)) {
      setSelectedPipelineId(conn.defaultPipelineId);
      void loadStages(conn.provider, conn.defaultPipelineId, conn.defaultStageId);
    } else if (conn.pipelines.length === 1) {
      const pipeline = conn.pipelines[0]!;
      setSelectedPipelineId(pipeline.id);
      void loadStages(conn.provider, pipeline.id);
    }
  }, [loadStages]);

  const handleOpenWonDialog = useCallback(async () => {
    setShowWonDialog(true);
    setSendToCrm(false);
    setSelectedProvider(null);
    setSelectedPipelineId(null);
    setSelectedStageId(null);
    setStages([]);
    setCrmConnections([]);
    setWonMissingFields([]);
    setWonFieldValues({});
    setWonCloserName(null);
    setWonClosers([]);
    setSelectedWonCloserId(lead.closer_id ?? null);
    setLoadingPipelines(true);
    setLoadingRequiredFields(true);

    const [pipelinesResult, stdSettingsResult, closersResult] = await Promise.all([
      fetchCrmPipelines(),
      listStandardFieldSettingsForMember(),
      listClosers(),
    ]);

    // Load closers list for selector
    if (closersResult.success) {
      setWonClosers(closersResult.data);
      // If lead already has closer, show its name
      if (lead.closer_id) {
        const closer = closersResult.data.find((c) => c.id === lead.closer_id);
        if (closer) setWonCloserName(`${closer.name} (${closer.email})`);
      }
    }

    setLoadingPipelines(false);
    setKommoUsers([]);
    setSelectedKommoUserId(null);
    setKommoUsersUnavailable(false);
    if (pipelinesResult.success && pipelinesResult.data.connections.length > 0) {
      setCrmConnections(pipelinesResult.data.connections);
      const firstConn = pipelinesResult.data.connections[0]!;
      setSelectedProvider(firstConn.provider);
      setSendToCrm(true);
      preselectPipeline(firstConn);
      // Load Kommo users if Kommo is connected
      if (firstConn.provider === 'kommo' || pipelinesResult.data.connections.some((c) => c.provider === 'kommo')) {
        // Enquanto carrega, o botão "Confirmar ganho" fica travado (ver
        // DialogFooter): confirmar antes da lista chegar gravava crm_options
        // sem responsável e o Kommo atribuía o card ao dono do token
        // (NEXT360, 29/10). Se a lista falhar, libera e o servidor resolve.
        setLoadingKommoUsers(true);
        fetchKommoUsers()
          .then((r) => {
            if (r.success && r.data.length > 0) setKommoUsers(r.data);
            else setKommoUsersUnavailable(true);
          })
          .catch(() => setKommoUsersUnavailable(true))
          .finally(() => setLoadingKommoUsers(false));
      }
    }

    if (stdSettingsResult.success) {
      const missing = getMissingRequiredFields(lead, customFieldDefs ?? [], stdSettingsResult.data, 'won');
      setWonMissingFields(missing);
    }
    setLoadingRequiredFields(false);
  }, [preselectPipeline, lead, customFieldDefs]);

  const handleConfirmWon = useCallback(() => {
    startTransition(async () => {
      // Save required field values before marking as won
      if (wonMissingFields.length > 0 && Object.keys(wonFieldValues).length > 0) {
        const standardUpdates: Record<string, unknown> = {};
        const customUpdates: Record<string, string> = {};

        for (const field of wonMissingFields) {
          const value = wonFieldValues[field.key];
          if (!value) continue;
          if (field.isCustom) {
            customUpdates[field.key] = value;
          } else {
            standardUpdates[field.key] = value;
          }
        }

        const updates: Record<string, unknown> = { ...standardUpdates };
        if (Object.keys(customUpdates).length > 0) {
          updates.custom_field_values = {
            ...(lead.custom_field_values ?? {}),
            ...customUpdates,
          };
        }

        if (Object.keys(updates).length > 0) {
          const updateResult = await updateLead(lead.id, updates);
          if (!updateResult.success) {
            toast.error(updateResult.error);
            return;
          }
        }
      }

      // Save closer_id if selected (and different from current)
      if (selectedWonCloserId && selectedWonCloserId !== lead.closer_id) {
        await updateLead(lead.id, { closer_id: selectedWonCloserId });
      }

      const crmOptions = sendToCrm && selectedProvider && selectedPipelineId && selectedStageId
        ? {
            provider: selectedProvider,
            pipelineId: selectedPipelineId,
            stageId: selectedStageId,
            responsibleUserId: selectedProvider === 'kommo' && selectedKommoUserId ? selectedKommoUserId : undefined,
          }
        : undefined;

      const result = await markLeadAsWon(lead.id, crmOptions);
      if (result.success) {
        if (result.data.dealCreated) {
          toast.success('Lead marcado como ganho e enviado ao CRM');
        } else if (result.data.crmDeferred) {
          toast.success('Lead marcado como ganho — vai para o CRM quando o closer confirmar a reunião');
        } else {
          toast.success('Lead marcado como ganho');
        }
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
    setShowWonDialog(false);
  }, [lead.id, lead.closer_id, sendToCrm, selectedProvider, selectedPipelineId, selectedStageId, selectedWonCloserId, selectedKommoUserId, router, wonMissingFields, wonFieldValues, lead.custom_field_values]);

  return (
    <div className="space-y-4">
      <LeadDetailHeader
        lead={lead}
        onShowEmail={() => setShowSendEmail(true)}
        onShowCadence={() => setShowEnrollCadence(true)}
        onShowMeeting={() => setShowMeeting(true)}
        onShowLost={handleOpenLostDialog}
        onShowWon={handleOpenWonDialog}
        onEnrich={handleEnrich}
        onCall={handleCall}
        onWhatsAppCall={() => setShowWhatsAppCall(true)}
        canWhatsAppCall={canWhatsAppCall}
        isEnriching={isEnriching}
        isCalling={isCalling}
      />

      {callOptOutHold && <ContactHoldBanner hold={callOptOutHold} isManager={isManager} />}

      <LeadWhatsAppCallDialog
        lead={lead}
        open={showWhatsAppCall}
        onOpenChange={setShowWhatsAppCall}
      />

      <Dialog open={showCallChooser} onOpenChange={setShowCallChooser}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ligar para qual contato?</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {callPhones.map((p: ResolvedPhone, i: number) => (
              <button
                key={`${p.raw}-${i}`}
                type="button"
                disabled={isCalling}
                onClick={() => {
                  setShowCallChooser(false);
                  void dialPhone(p.formatted, p.contactId ?? null);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-left text-sm transition-colors hover:border-[var(--primary)] hover:bg-[var(--muted)] disabled:opacity-50"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {p.contactName ?? 'Número do lead'}
                    {p.contactRole ? <span className="text-[var(--muted-foreground)]"> · {p.contactRole}</span> : null}
                  </span>
                  <span className="block truncate text-xs text-[var(--muted-foreground)]">{p.formatted}</span>
                </span>
                <span className="shrink-0 text-xs text-[var(--primary)]">Ligar</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {enrollmentData.enrollments.length > 0 && (
        <div className="rounded-lg border bg-[var(--card)] divide-y divide-[var(--border)]">
          {enrollmentData.enrollments.map((enr) => (
            enr.steps.length > 0 && (
              <CadenceProgressBar
                key={enr.cadence_name}
                steps={enr.steps}
                cadenceName={enr.cadence_name}
              />
            )
          ))}
        </div>
      )}

      {/* Closer feedback card */}
      {closerFeedback && closerFeedback.responded_at && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
          <h3 className="text-sm font-semibold mb-3">Feedback do Closer</h3>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">Closer</p>
              <p className="font-medium">{closerFeedback.closer_name}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">Resultado</p>
              <p className="font-medium">{closerFeedback.result ? (FEEDBACK_RESULT_LABELS[closerFeedback.result] ?? closerFeedback.result) : '-'}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--muted-foreground)]">A qualificação bateu?</p>
              {closerFeedback.result === 'meeting_done' && closerFeedback.qualificacao_aderente ? (
                <p className="font-medium">
                  {QUALIFICACAO_LABELS[closerFeedback.qualificacao_aderente] ?? closerFeedback.qualificacao_aderente}
                  {closerFeedback.qualificacao_aderente === 'divergiu' && closerFeedback.divergencias?.length ? (
                    <span className="block text-xs font-normal text-red-600 dark:text-red-400">
                      não conferiu: {closerFeedback.divergencias.map((d) => DIVERGENCIA_LABELS[d] ?? d).join(', ')}
                    </span>
                  ) : null}
                </p>
              ) : (
                <p className="font-medium text-[var(--muted-foreground)]">—</p>
              )}
            </div>
          </div>
          {closerFeedback.result === 'meeting_done' && closerFeedback.decisor_presente !== null ? (
            <div className="mt-3 pt-3 border-t border-[var(--border)]">
              <p className="text-xs text-[var(--muted-foreground)] mb-1">Decisor na call</p>
              <p className={`font-medium ${closerFeedback.decisor_presente ? '' : 'text-red-600 dark:text-red-400'}`}>
                {closerFeedback.decisor_presente ? 'Sim' : 'Não'}
              </p>
            </div>
          ) : null}
          {closerFeedback.result === 'meeting_done' && closerFeedback.oportunidade_qualificada !== null ? (
            <div className="mt-3 pt-3 border-t border-[var(--border)]">
              <p className="text-xs text-[var(--muted-foreground)] mb-1">Oportunidade Qualificada (SAO)</p>
              <p className={`font-medium ${closerFeedback.oportunidade_qualificada ? '' : 'text-red-600 dark:text-red-400'}`}>
                {closerFeedback.oportunidade_qualificada ? 'Qualificada' : 'Não qualificada'}
              </p>
            </div>
          ) : null}
          {closerFeedback.result === 'meeting_done' && closerFeedback.rating ? (
            <div className="mt-3 pt-3 border-t border-[var(--border)]">
              <p className="text-xs text-[var(--muted-foreground)] mb-1">Chance de fechar <span className="font-normal">(leitura do closer)</span></p>
              <p className="font-medium text-primary">{'★'.repeat(closerFeedback.rating)}{'☆'.repeat(5 - closerFeedback.rating)}</p>
            </div>
          ) : null}
          {closerFeedback.comment && (
            <div className="mt-3 pt-3 border-t border-[var(--border)]">
              <p className="text-xs text-[var(--muted-foreground)] mb-1">Observações</p>
              <p className="text-sm">{closerFeedback.comment}</p>
            </div>
          )}
        </div>
      )}
      {!isManager && closerFeedback && !closerFeedback.responded_at && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 dark:border-yellow-900 dark:bg-yellow-950 p-3 flex items-center justify-between gap-3">
          <p className="text-sm text-yellow-800 dark:text-yellow-200">
            {closerFeedback.sent_at ? (
              <>Aguardando feedback do closer <strong>{closerFeedback.closer_name}</strong></>
            ) : (
              <>Feedback de <strong>{closerFeedback.closer_name}</strong> será enviado após a reunião</>
            )}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={handleResendFeedback}
            disabled={isResendingFeedback}
          >
            {isResendingFeedback ? 'Reenviando…' : 'Reenviar feedback'}
          </Button>
        </div>
      )}

      {/* Manager-only: reassign the closer and resend feedback/briefing to the
          right person — for when the closer who booked/won the meeting isn't
          the one who actually ran it. */}
      {isManager && lead.closer_id && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Closer responsável</p>
              {closerFeedback && !closerFeedback.responded_at ? (
                <p className="text-xs text-yellow-700 dark:text-yellow-300">
                  {closerFeedback.sent_at ? (
                    <>Aguardando feedback de <strong>{closerFeedback.closer_name}</strong></>
                  ) : (
                    <>Feedback de <strong>{closerFeedback.closer_name}</strong> será enviado após a reunião</>
                  )}
                </p>
              ) : closerFeedback?.responded_at ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  Feedback já respondido por {closerFeedback.closer_name}
                </p>
              ) : (
                <p className="text-xs text-[var(--muted-foreground)]">
                  Trocar o closer reenvia feedback/briefing para o novo responsável.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {editorClosers.length > 0 ? (
                <Select value={selectedCloserId || undefined} onValueChange={setSelectedCloserId}>
                  <SelectTrigger className="h-9 w-[200px]">
                    <SelectValue placeholder="Selecione um closer..." />
                  </SelectTrigger>
                  <SelectContent>
                    {editorClosers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-xs text-[var(--muted-foreground)]">Nenhum closer cadastrado</span>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={handleCloserAction}
                disabled={
                  isReassigning ||
                  !selectedCloserId ||
                  (selectedCloserId === lead.closer_id && !(closerFeedback && !closerFeedback.responded_at))
                }
              >
                {isReassigning
                  ? 'Enviando…'
                  : selectedCloserId !== lead.closer_id
                    ? 'Trocar e reenviar'
                    : 'Reenviar feedback'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-6 min-w-0">
        <LeadDetailSidebar lead={lead} enrollmentData={enrollmentData} timeline={timeline} customFieldDefs={customFieldDefs} leadSourceOptions={leadSourceOptions} jobTitleOptions={jobTitleOptions} standardFieldSettings={standardFieldSettings} />
        <LeadDetailTabs lead={lead} timeline={timeline} showMeeting={showMeeting} onShowMeetingChange={setShowMeeting} channelChatEnabled={channelChatEnabled} senderName={senderName} />
      </div>

      {/* Loss reason dialog */}
      <MarkLeadLostDialog
        leadId={lead.id}
        open={showLostDialog}
        onOpenChange={setShowLostDialog}
        onSuccess={() => router.refresh()}
      />


      {/* Won dialog */}
      <Dialog open={showWonDialog} onOpenChange={setShowWonDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl">Marcar lead como ganho</DialogTitle>
          </DialogHeader>
          <div className="space-y-5">
            {/* Closer selector */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Closer (quem recebe o lead)</Label>
              {wonClosers.length > 0 ? (
                <Select
                  value={selectedWonCloserId ?? 'none'}
                  onValueChange={(v) => setSelectedWonCloserId(v === 'none' ? null : v)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione um closer..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum closer</SelectItem>
                    {wonClosers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-sm text-[var(--muted-foreground)]">
                  Nenhum closer cadastrado. Cadastre em Ajustes &gt; Closers.
                </p>
              )}
            </div>
            {loadingPipelines ? (
              <p className="text-sm text-[var(--muted-foreground)] dark:text-[var(--foreground)]">Carregando funis do CRM...</p>
            ) : crmConnections.length > 0 ? (
              <>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="send-to-crm"
                    checked={sendToCrm}
                    onCheckedChange={(checked) => {
                      setSendToCrm(checked === true);
                      if (!checked) {
                        setSelectedPipelineId(null);
                        setSelectedStageId(null);
                      }
                    }}
                  />
                  <Label htmlFor="send-to-crm" className="text-sm font-semibold">
                    Enviar ao CRM
                  </Label>
                </div>
                {sendToCrm && (
                  <>
                    <div className="space-y-2">
                      <Label className="text-sm font-semibold">CRM</Label>
                      {crmConnections.length > 1 ? (
                        <Select
                          value={selectedProvider ?? undefined}
                          onValueChange={(value) => {
                            const provider = value as CrmProvider;
                            setSelectedProvider(provider);
                            setSelectedPipelineId(null);
                            setSelectedStageId(null);
                            setStages([]);
                            const conn = crmConnections.find((c) => c.provider === provider);
                            if (conn) preselectPipeline(conn);
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Selecione o CRM" />
                          </SelectTrigger>
                          <SelectContent>
                            {crmConnections.map((conn) => (
                              <SelectItem key={conn.provider} value={conn.provider}>
                                {({ pipedrive: 'Pipedrive', hubspot: 'HubSpot', rdstation: 'RD Station', kommo: 'KommoCRM' } as Record<string, string>)[conn.provider] ?? conn.provider}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : selectedProvider && (
                        <p className="text-sm text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
                          {({ pipedrive: 'Pipedrive', hubspot: 'HubSpot', rdstation: 'RD Station', kommo: 'KommoCRM' } as Record<string, string>)[selectedProvider] ?? selectedProvider}
                        </p>
                      )}
                    </div>
                    {selectedProvider && lockedToDefaults && (
                      <div className="space-y-1 rounded-md border border-[var(--border)] p-3">
                        <p className="text-sm">
                          <span className="font-semibold">Funil:</span>{' '}
                          {activeCrmConnection?.pipelines.find((p) => p.id === selectedPipelineId)?.name ?? '—'}
                          {' · '}
                          <span className="font-semibold">Etapa:</span>{' '}
                          {loadingStages ? 'carregando...' : (stages.find((st) => st.id === selectedStageId)?.name ?? '—')}
                        </p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {selectedWonCloserId
                            ? 'Funil padrão do CRM. O card é criado quando o closer confirmar a reunião no feedback.'
                            : 'Funil padrão do CRM.'}
                        </p>
                      </div>
                    )}
                    {selectedProvider && !lockedToDefaults && (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold">Funil</Label>
                        <Select
                          value={selectedPipelineId ?? undefined}
                          onValueChange={(value) => {
                            setSelectedPipelineId(value);
                            setSelectedStageId(null);
                            if (selectedProvider) {
                              void loadStages(selectedProvider, value);
                            }
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Selecione o funil" />
                          </SelectTrigger>
                          <SelectContent>
                            {crmConnections
                              .find((c) => c.provider === selectedProvider)
                              ?.pipelines.map((pipeline) => (
                                <SelectItem key={pipeline.id} value={pipeline.id}>
                                  {pipeline.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {selectedPipelineId && !lockedToDefaults && (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold">Etapa</Label>
                        {loadingStages ? (
                          <p className="text-sm text-[var(--muted-foreground)] dark:text-[var(--foreground)]">Carregando etapas...</p>
                        ) : (
                          <Select
                            value={selectedStageId ?? undefined}
                            onValueChange={setSelectedStageId}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Selecione a etapa" />
                            </SelectTrigger>
                            <SelectContent>
                              {stages.map((stage) => (
                                <SelectItem key={stage.id} value={stage.id}>
                                  {stage.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    )}
                    {selectedProvider === 'kommo' && selectedPipelineId && (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold">Responsável no Kommo</Label>
                        {loadingKommoUsers ? (
                          <p className="text-sm text-[var(--muted-foreground)] dark:text-[var(--foreground)]">Carregando usuários...</p>
                        ) : kommoUsers.length > 0 ? (
                          <Select
                            value={selectedKommoUserId ?? undefined}
                            onValueChange={setSelectedKommoUserId}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Selecione o responsável" />
                            </SelectTrigger>
                            <SelectContent>
                              {kommoUsers.map((user) => (
                                <SelectItem key={user.id} value={user.id}>
                                  {user.name} ({user.email})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <p className="text-sm text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
                            {kommoUsersUnavailable
                              ? 'Não foi possível carregar os usuários do Kommo. O responsável do card será o closer da reunião (definido automaticamente ao enviar).'
                              : 'Nenhum usuário encontrado'}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            ) : (
              <p className="text-sm text-[var(--muted-foreground)] dark:text-[var(--foreground)]">
                {'Nenhum CRM conectado. O lead será marcado como ganho sem enviar ao CRM.'}
              </p>
            )}

            {/* Required fields */}
            {loadingRequiredFields ? (
              <p className="text-sm text-[var(--muted-foreground)]">Verificando campos obrigatórios...</p>
            ) : wonMissingFields.length > 0 && (
              <div className="space-y-3 rounded-lg border border-[var(--border)] p-4">
                <p className="text-sm font-semibold">Preencha os campos obrigatórios</p>
                {wonMissingFields.map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <Label className="text-xs text-[var(--muted-foreground)]">{field.label}</Label>
                    {field.fieldType === 'select' && field.options ? (
                      <Select
                        value={wonFieldValues[field.key] ?? ''}
                        onValueChange={(value) => setWonFieldValues((prev) => ({ ...prev, [field.key]: value }))}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder={`Selecione ${field.label.toLowerCase()}`} />
                        </SelectTrigger>
                        <SelectContent>
                          {field.options.map((opt) => (
                            <SelectItem key={opt} value={opt}>
                              {opt}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : field.fieldType === 'date' ? (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="outline" className="w-full justify-start text-left font-normal">
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {wonFieldValues[field.key]
                              ? format(new Date(wonFieldValues[field.key]!), 'dd/MM/yyyy')
                              : `Selecione ${field.label.toLowerCase()}`}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={wonFieldValues[field.key] ? new Date(wonFieldValues[field.key]!) : undefined}
                            onSelect={(date) => setWonFieldValues((prev) => ({
                              ...prev,
                              [field.key]: date ? date.toISOString().split('T')[0]! : '',
                            }))}
                          />
                        </PopoverContent>
                      </Popover>
                    ) : field.fieldType === 'datetime' ? (
                      <Input
                        type="datetime-local"
                        placeholder={field.label}
                        value={wonFieldValues[field.key] ?? ''}
                        onChange={(e) => setWonFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      />
                    ) : field.fieldType === 'textarea' ? (
                      <textarea
                        placeholder={field.label}
                        value={wonFieldValues[field.key] ?? ''}
                        onChange={(e) => setWonFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        className="w-full rounded-md border bg-transparent px-3 py-2 text-sm placeholder:text-[var(--muted-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] min-h-[80px] resize-y"
                      />
                    ) : field.fieldType === 'currency' ? (
                      <CurrencyInput
                        value={wonFieldValues[field.key] ?? ''}
                        onChange={(raw) => setWonFieldValues((prev) => ({ ...prev, [field.key]: raw }))}
                        placeholder={field.label}
                      />
                    ) : (
                      <Input
                        type={field.fieldType === 'number' ? 'number' : 'text'}
                        placeholder={field.label}
                        value={wonFieldValues[field.key] ?? ''}
                        onChange={(e) => setWonFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setShowWonDialog(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-green-600 hover:bg-green-700"
              onClick={handleConfirmWon}
              disabled={
                isPending
                || (sendToCrm && (!selectedPipelineId || !selectedStageId))
                || (sendToCrm && selectedProvider === 'kommo' && loadingKommoUsers)
                || loadingRequiredFields
                || wonMissingFields.some((f) => !wonFieldValues[f.key]?.trim())
              }
            >
              Confirmar ganho
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send Email Dialog */}
      <SendEmailDialog
        open={showSendEmail}
        onOpenChange={setShowSendEmail}
        leadId={lead.id}
        leadEmail={lead.email}
      />

      {/* Enroll in Cadence Dialog */}
      <EnrollInCadenceDialog
        open={showEnrollCadence}
        onOpenChange={setShowEnrollCadence}
        leadIds={[lead.id]}
      />
    </div>
  );
}
