'use client';

import { useState } from 'react';

import { RefreshCw } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';

import { DialerReasonTag, type DialerReasonTagKind } from './DialerReasonTag';

export interface DialerQueueItem {
  leadId: string;
  empresa: string;
  contato: string | null;
  tag: DialerReasonTagKind;
  motivo: string;
  tentativasHoje: number;
}

export interface DialerQueueOutside {
  /** Já fizeram as tentativas do dia. */
  attempts: number;
  /** Ligados há pouco: esperam o intervalo. */
  gap: number;
  /** ISO do próximo horário em que alguém volta para a fila. */
  nextReleaseAt: string | null;
  /** Já conversaram hoje. */
  talkedToday: number;
  /** Em bloqueio de contato. */
  hold: number;
}

interface DialerQueuePreviewProps {
  ordered: DialerQueueItem[];
  outside: DialerQueueOutside;
  onRefresh?: () => void;
  loading?: boolean;
  error?: string | null;
}

const VISIBLE = 5;
const MAX = 20;

function brtTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(d);
}

/** Prévia da fila: próximos leads com o motivo da ordem e, abaixo, só CONTAGENS de quem está fora da fila. */
export function DialerQueuePreview({ ordered, outside, onRefresh, loading = false, error = null }: DialerQueuePreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const items = ordered.slice(0, MAX);
  const shown = expanded ? items : items.slice(0, VISIBLE);
  const release = brtTime(outside.nextReleaseAt);
  const outsideParts = [
    outside.attempts > 0 && `${outside.attempts} com as tentativas do dia feitas`,
    outside.gap > 0 && `${outside.gap} no intervalo entre ligações`,
    outside.talkedToday > 0 && `${outside.talkedToday} já conversaram hoje`,
    outside.hold > 0 && `${outside.hold} em bloqueio de contato`,
  ].filter(Boolean) as string[];

  return (
    <section className="bg-card rounded-lg border p-4" aria-labelledby="dialer-queue-preview-title" aria-busy={loading} data-testid="dialer-queue-preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="dialer-queue-preview-title" className="text-base font-semibold">
          Próximos da fila
        </h3>
        {onRefresh && (
          <Button type="button" size="sm" variant="outline" onClick={onRefresh} disabled={loading} data-testid="dialer-queue-refresh">
            <RefreshCw className={loading ? 'h-3.5 w-3.5 motion-safe:animate-spin' : 'h-3.5 w-3.5'} aria-hidden="true" />
            Atualizar
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-destructive mt-3 text-sm" data-testid="dialer-queue-error">
          {error}
        </p>
      )}

      {loading && items.length === 0 ? (
        <div className="mt-3 space-y-2" data-testid="dialer-queue-loading">
          <p className="text-muted-foreground text-sm">Carregando a fila…</p>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : items.length === 0 ? (
        !error && (
          <p className="text-muted-foreground mt-3 text-sm" data-testid="dialer-queue-empty">
            Nenhum lead na fila agora.
          </p>
        )
      ) : (
        <>
          <ol className="mt-2 divide-y" data-testid="dialer-queue-list">
            {shown.map((it, i) => (
              <li key={it.leadId} className="flex items-center gap-3 py-2.5" data-testid="dialer-queue-item">
                <span className="text-muted-foreground w-5 shrink-0 text-xs tabular-nums">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={it.empresa}>
                    {it.empresa}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">
                    {[it.contato, it.motivo].filter(Boolean).join(' · ')}
                    {it.tentativasHoje > 0 ? ` · ${it.tentativasHoje} hoje` : ''}
                  </p>
                </div>
                <DialerReasonTag kind={it.tag} />
              </li>
            ))}
          </ol>
          {items.length > VISIBLE && (
            <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} data-testid="dialer-queue-more">
              {expanded ? 'Ver menos' : `Ver mais (${items.length - VISIBLE})`}
            </Button>
          )}
        </>
      )}

      {(outsideParts.length > 0 || release) && (
        <p className="text-muted-foreground mt-3 border-t pt-3 text-xs" data-testid="dialer-queue-outside">
          <span className="text-foreground font-medium">Fora da fila agora: </span>
          {outsideParts.join(' · ')}
          {release ? `${outsideParts.length ? '. ' : ''}Próxima liberação às ${release}.` : ''}
        </p>
      )}
    </section>
  );
}
