'use client';

import { useCallback, useEffect, useState } from 'react';

import { ChevronDown, Minus } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { Button } from '@/shared/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/shared/components/ui/sheet';
import { Textarea } from '@/shared/components/ui/textarea';

import { ActivityPhonePanel, type CallState } from '@/features/activities/components/ActivityPhonePanel';
import { ReturnContactLoading, ReturnContactNotice } from '@/features/activities/components/ReturnContactNotice';
import { returnTaskPhones, useReturnContact } from '@/features/activities/hooks/useReturnContact';
import type { PendingActivity } from '@/features/activities/types';
import { getAllLeadPhones } from '@/features/activities/utils/resolve-whatsapp-phone';
import type { DialerProvider } from '@/features/calls/types/dialer-provider';

import { useMeetingPrefill } from '../hooks/use-meeting-prefill';
import { callNoteKey, readCallNote, writeCallNote } from '../utils/call-note-draft';
import { usefulCallScript, type CallHistoryEntry } from '../utils/call-history';
import { leadCardFromActivity } from '../utils/lead-card';

import { CallLeadCard } from './CallLeadCard';
import { CallMeetingConfirmDialog, CallMeetingWeekDialog, type MeetingChoice, type SchedulingPreview } from './CallMeetingDialogs';
import { CallHistoryList } from './CallHistoryList';
import { LeadCardInsights } from './LeadCardInsights';
import { useLeadHistory } from './use-lead-history';

const STATUS_LABEL: Record<string, string> = {
  new: 'Novo',
  contacted: 'Contatado',
  qualified: 'Qualificado',
  won: 'Ganho',
  unqualified: 'Não qualificado',
  archived: 'Arquivado',
};

const ENRICHMENT_LABEL: Record<string, string> = {
  pending: 'Pendente',
  enriching: 'Enriquecendo',
  enriched: 'Enriquecido',
  enrichment_failed: 'Falhou',
  not_found: 'Não encontrado',
};

interface CallSidePanelProps {
  activity: PendingActivity;
  dialerProvider?: DialerProvider;
  minimized: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  onClose: () => void;
  onMarkDone: (notes: string) => void;
  onLeadLost: () => void;
  onScheduled: () => void;
  onCallStateChange?: (state: CallState) => void;
  history?: CallHistoryEntry[];
  schedulingPreview?: SchedulingPreview;
  /** Fixture visual: não origina ligação nem abre diálogos que gravam lead. */
  previewOnly?: boolean;
  /**
   * Flag `call_lead_card_v1`. Desligada: o meio do painel fica exatamente como
   * hoje. Ligada: o cartão substitui a lista de fatos e o histórico recolhe.
   */
  leadCardEnabled?: boolean;
  /** Relógio do cartão (tempo de perda). Ausente = agora. */
  cardNow?: Date;
  /** "Agendar reunião" preenchido pela ligação. Só o Cockpit passa (a tela de Atividades fica como está). */
  meetingPrefill?: boolean;
  /** Mostra Tier, faturamento, gaps e oportunidades. Só o Cockpit passa (a tela de Atividades fica como está). */
  showInsights?: boolean;
}

export function CallSidePanel({
  activity,
  dialerProvider,
  minimized,
  onMinimize,
  onRestore,
  onClose,
  onMarkDone,
  onLeadLost,
  onScheduled,
  onCallStateChange,
  history,
  schedulingPreview,
  previewOnly = false,
  leadCardEnabled = false,
  cardNow,
  meetingPrefill = false,
  showInsights = false,
}: CallSidePanelProps) {
  const lead = activity.lead;
  const company = lead.nome_fantasia ?? lead.razao_social ?? lead.cnpj;
  const contact = [lead.first_name, lead.last_name].filter(Boolean).join(' ') || 'Sem contato';
  const noteKey = callNoteKey(activity.enrollmentId, activity.stepId);
  const [notes, setNotes] = useState(() => readCallNote(noteKey));
  const [callState, setCallState] = useState<CallState>('idle');
  const [weekOpen, setWeekOpen] = useState(false);
  const [weekSession, setWeekSession] = useState(0);
  const [choice, setChoice] = useState<MeetingChoice | null>(null);
  const meeting = useMeetingPrefill(lead.id, meetingPrefill && !previewOnly);
  const script = usefulCallScript(activity.callScript);
  const timeline = useLeadHistory(lead.id, history);
  const returnContact = useReturnContact(activity);
  const indicated = returnContact.contact?.phone ? returnContact.contact : null;
  const inCall = callState === 'calling' || callState === 'connected';

  useEffect(() => {
    setNotes(readCallNote(noteKey));
  }, [noteKey]);

  const handleState = useCallback((state: CallState) => {
    setCallState(state);
    onCallStateChange?.(state);
  }, [onCallStateChange]);

  function updateNotes(value: string) {
    setNotes(value);
    writeCallNote(noteKey, value);
  }

  function requestClose() {
    if (inCall) return;
    onClose();
  }

  const resolvedEmail = (lead.socios ?? []).flatMap((socio) => socio.emails ?? []).sort((a, b) => a.ranking - b.ranking)[0]?.email ?? lead.email;
  const leadCard = leadCardEnabled ? leadCardFromActivity(activity, resolvedEmail, cardNow) : null;
  const dayLabel = activity.stepDay ? `Dia ${activity.stepDay}` : null;
  const facts = leadCard
    ? null
    : [
        ['Origem', [lead.lead_source, lead.canal].filter(Boolean).join(' · ') || 'sem origem'],
        ['Etapa', lead.status ? (STATUS_LABEL[lead.status] ?? lead.status) : 'sem etapa'],
        ['Cadência', [activity.cadenceName, dayLabel, `tarefa ${activity.stepOrder}/${activity.totalSteps}`].filter(Boolean).join(' · ')],
        ['Enriquecimento', lead.enrichment_status ? (ENRICHMENT_LABEL[lead.enrichment_status] ?? lead.enrichment_status) : 'sem dado'],
        ['Segmento', lead.segmento || 'sem dado'],
        ['Porte', lead.porte || 'sem dado'],
        ['E-mail', resolvedEmail || 'sem dado'],
        ['Site', lead.website || 'sem dado'],
      ];

  return (
    <>
    <Sheet open={!minimized} onOpenChange={(next) => { if (!next) requestClose(); }}>
    <SheetContent
      side="right"
      forceMount
      aria-label="Contexto da ligação"
      data-testid="call-side-panel"
      data-slot="call-side-panel"
      className={cn('w-full gap-0 p-0 sm:max-w-[480px]', minimized && 'hidden')}
      onInteractOutside={(event) => { if (inCall) event.preventDefault(); }}
      onEscapeKeyDown={(event) => { if (inCall) event.preventDefault(); }}
    >
      <SheetHeader className="border-b pr-16 text-left">
        <SheetTitle className="truncate text-base">{company}</SheetTitle>
        <SheetDescription className="truncate">
          {indicated ? `${indicated.name} · ${indicated.phone}` : `${contact}${lead.telefone ? ` · ${lead.telefone}` : ''}`}
        </SheetDescription>
        <Button type="button" size="icon" variant="ghost" className="absolute top-3 right-12 h-7 w-7" aria-label="Minimizar painel" onClick={onMinimize}>
          <Minus className="h-4 w-4" />
        </Button>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b px-4 py-3">
          <ReturnContactNotice contact={returnContact.contact} failed={returnContact.failed} />
          {returnContact.ready ? (
            <ActivityPhonePanel
              layout="dock"
              leadName={company}
              leadId={lead.id}
              leadEmail={resolvedEmail}
              leadFirstName={lead.primeiro_nome ?? lead.first_name}
              phoneNumber={lead.telefone}
              phones={returnTaskPhones(activity, getAllLeadPhones(lead), returnContact.contact)}
              isSending={false}
              onMarkDone={onMarkDone}
              onLeadLost={onLeadLost}
              canMarkNoShow={Boolean(lead.meeting_scheduled_at)}
              dialerProvider={dialerProvider}
              companionNotes={notes}
              onCallStateChange={handleState}
              callsDisabled={previewOnly}
              cadenceStep={activity.enrollmentId.startsWith('scheduled:') ? undefined : { enrollmentId: activity.enrollmentId, stepId: activity.stepId }}
            />
          ) : (
            <ReturnContactLoading />
          )}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {leadCard ? (
            <CallLeadCard model={leadCard} />
          ) : (
            <dl className="space-y-1.5 text-xs">
              {facts?.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {showInsights && !previewOnly && <LeadCardInsights leadId={lead.id} />}

          {script && (
            <section>
              <h3 className="text-xs font-semibold">Contexto do passo</h3>
              <p className="mt-1 whitespace-pre-wrap text-xs">{script}</p>
            </section>
          )}

          {leadCard ? (
            <details data-testid="call-history-collapse" className="rounded-md border px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold">Histórico</summary>
              <CallHistoryList timeline={timeline} />
            </details>
          ) : (
            <section aria-label="Histórico de contatos">
              <h3 className="text-xs font-semibold">Histórico</h3>
              <CallHistoryList timeline={timeline} />
            </section>
          )}
        </div>

        <div className="mt-auto space-y-2 border-t px-4 py-4">
          <label className="block text-xs font-medium" htmlFor="call-notes">Anotações</label>
          <Textarea
            id="call-notes"
            value={notes}
            onChange={(event) => updateNotes(event.target.value)}
            placeholder="O que o lead disse. A nota fica nesta tarefa se você fechar o painel."
            className="min-h-16 text-xs"
          />
          <div className="flex flex-col gap-2">
            <Button type="button" className="h-9 w-full" onClick={() => { meeting.request(); setWeekSession((session) => session + 1); setWeekOpen(true); }} disabled={inCall}>
              Agendar reunião
            </Button>
            <Button type="button" variant="outline" className="h-9 w-full" onClick={previewOnly ? () => toast.message('Fixture de teste: nada é registrado.') : onLeadLost} disabled={inCall}>
              Desqualificar
            </Button>
          </div>
        </div>
      </div>
    </SheetContent>
    </Sheet>
    {minimized && (
      <button type="button" onClick={onRestore} className="bg-background fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-full border px-3 py-2 text-sm shadow-lg" aria-label="Restaurar painel">
        <ChevronDown className="h-4 w-4" />
        {company}
      </button>
    )}

      <CallMeetingWeekDialog
        key={weekSession}
        open={weekOpen}
        onOpenChange={setWeekOpen}
        preview={schedulingPreview}
        initialDate={meeting.prefill?.date}
        initialTime={meeting.prefill?.time}
        sourceCallAt={meeting.prefill?.callAt}
        onChoose={(next) => {
          setChoice(next);
          setWeekOpen(false);
        }}
      />
      {choice && (
      <CallMeetingConfirmDialog
        key={`${choice.start.toISOString()}:${choice.closer.id}`}
        open
        choice={choice}
        leadId={lead.id}
        leadName={company}
        leadEmail={resolvedEmail}
        preview={schedulingPreview}
        spokenEmail={meeting.prefill?.email}
        sourceCallAt={meeting.prefill?.callAt}
        onOpenChange={(open) => {
          if (!open) setChoice(null);
        }}
        onScheduled={() => {
          meeting.markUsed(choice.start);
          onScheduled();
        }}
      />
      )}
    </>
  );
}
