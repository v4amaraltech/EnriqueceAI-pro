'use client';

import { useEffect, useState } from 'react';

import { Copy, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';

import { markFollowupDraftCopiedAction } from '../actions/followup-draft';
import { FOLLOWUP_MESSAGES, type FollowupBlockReason, type FollowupChannel, type FollowupDraftResult } from '../followup-draft.types';
import { fetchFollowupDraft, requestFollowupDraft } from '../hooks/followup-draft-client';

interface Props {
  /** Ligação com conversa que originou o follow-up. */
  callId: string;
  /** Nome da empresa, quando o painel aparece fora do cartão do lead. */
  leadName?: string;
}

const CHANNEL_LABEL: Record<FollowupChannel, string> = { whatsapp: 'WhatsApp', email: 'E-mail' };

function blockedText(channel: FollowupChannel, reason: FollowupBlockReason): string {
  if (reason === 'no_destination') return channel === 'email' ? 'Sem e-mail no cadastro: sem rascunho de e-mail.' : 'Sem telefone: sem rascunho de WhatsApp.';
  if (reason === 'email_suppressed') return 'E-mail descadastrado: sem rascunho de e-mail.';
  return `${CHANNEL_LABEL[channel]} bloqueado para este contato: sem rascunho de ${CHANNEL_LABEL[channel]}.`;
}

/**
 * "Escrever follow-up com IA": só sob clique, só para copiar. Com a flag `followup_draft_v1` desligada não
 * renderiza nada. Monte com `key={callId}`.
 */
export function FollowupDraftPanel({ callId, leadName }: Props) {
  const [result, setResult] = useState<FollowupDraftResult | null>(null);
  const [writing, setWriting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Falha (`null`): sem saber se está ligada, não mostra nada.
    void fetchFollowupDraft(callId).then((next) => {
      if (!cancelled) setResult(next);
    });
    return () => {
      cancelled = true;
    };
  }, [callId]);

  async function write(regenerate: boolean) {
    setWriting(true);
    const next = await requestFollowupDraft(callId, regenerate);
    // Um "Escrever de novo" que falha não apaga o rascunho que está na tela.
    setResult((previous) =>
      next ?? (previous?.status === 'ready' ? { ...previous, warning: FOLLOWUP_MESSAGES.aiFailed } : { status: 'error', message: FOLLOWUP_MESSAGES.aiFailed }),
    );
    setWriting(false);
  }

  async function copy(channel: FollowupChannel, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      toast.error('Não consegui copiar. Selecione o texto e copie à mão.');
      return;
    }
    toast.success('Copiado. Revise antes de enviar.');
    void markFollowupDraftCopiedAction({ callId, channel }).catch(() => {});
  }

  if (!result || result.status === 'disabled') return null;
  const ready = result.status === 'ready' ? result : null;
  const canWrite = result.status === 'idle' || result.status === 'not_ready' || result.status === 'error';

  return (
    <div className="space-y-2 rounded-md border p-3" data-testid="followup-draft">
      <h3 className="text-xs font-semibold">{leadName ? `Follow-up: ${leadName}` : 'Follow-up'}</h3>
      <div role="status" aria-live="polite" className="text-sm">
        {writing && <p className="text-muted-foreground text-xs">Escrevendo rascunho…</p>}
        {!writing && 'message' in result && <p data-testid="followup-message">{result.message}</p>}
        {!writing && ready?.warning && <p data-testid="followup-warning">{ready.warning}</p>}
      </div>
      {canWrite && (
        <Button type="button" size="sm" disabled={writing} onClick={() => void write(false)} data-testid="followup-write">
          <Sparkles className="mr-1.5 h-3.5 w-3.5" />
          Escrever follow-up com IA
        </Button>
      )}
      {ready && (
        <div className="space-y-3">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Rascunho da IA: confira antes de enviar. Nada foi enviado.</p>
          {ready.missing.length > 0 && (
            <p className="text-muted-foreground text-xs" data-testid="followup-missing">
              Faltou na ligação: {ready.missing.join('; ')}.
            </p>
          )}
          {ready.whatsapp && (
            <DraftBlock title="WhatsApp" text={ready.whatsapp} onCopy={() => void copy('whatsapp', ready.whatsapp ?? '')} testId="followup-whatsapp" />
          )}
          {ready.email && (
            <DraftBlock
              title="E-mail"
              text={`Assunto: ${ready.email.subject}\n\n${ready.email.body}`}
              onCopy={() => void copy('email', `Assunto: ${ready.email?.subject}\n\n${ready.email?.body}`)}
              testId="followup-email"
            />
          )}
          {(['whatsapp', 'email'] as const).map((channel) => {
            const reason = ready.blocked[channel];
            return reason ? (
              <p key={channel} className="text-muted-foreground text-xs">
                {blockedText(channel, reason)}
              </p>
            ) : null;
          })}
          {ready.regenerationsLeft > 0 && (
            <Button type="button" size="sm" variant="outline" disabled={writing} onClick={() => void write(true)} data-testid="followup-rewrite">
              Escrever de novo
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function DraftBlock({ title, text, onCopy, testId }: { title: string; text: string; onCopy: () => void; testId: string }) {
  return (
    <div className="space-y-1 rounded-md border p-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold">{title}</h4>
        <Button type="button" size="sm" variant="outline" onClick={onCopy} aria-label={`Copiar ${title}`}>
          <Copy className="mr-1.5 h-3.5 w-3.5" />
          Copiar
        </Button>
      </div>
      <p className="text-sm break-words whitespace-pre-wrap">{text}</p>
    </div>
  );
}
