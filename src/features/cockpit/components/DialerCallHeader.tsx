'use client';

import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

import { DialerReasonTag, type DialerReasonTagKind } from './DialerReasonTag';

export type DialerCallPhase = 'dialing' | 'in-call' | 'ended';

interface DialerCallHeaderProps {
  empresa: string;
  contato: string | null;
  cargo?: string | null;
  telefone: string | null;
  phase: DialerCallPhase;
  /** Epoch ms do início da ligação (atendida). */
  startedAt: number | null;
  /** Epoch ms do fim; só vale em `ended`. */
  endedAt: number | null;
  attemptNo: number;
  maxAttempts: number;
  tag?: DialerReasonTagKind;
  motivo?: string | null;
  /** Relógio injetável (testes). */
  now?: () => number;
}

const PHASE: Record<DialerCallPhase, { label: string; chip: string; dot: string }> = {
  dialing: { label: 'Discando', chip: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', dot: 'bg-amber-500' },
  'in-call': { label: 'Em ligação', chip: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500' },
  ended: { label: 'Ligação encerrada', chip: 'bg-muted text-muted-foreground', dot: 'bg-muted-foreground' },
};

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0] ?? '');
  return letters.join('').toUpperCase() || '?';
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

/** Cabeçalho vivo da ligação. Sem botões: mudo, teclado e desligar ficam no webphone e na barra da discagem. */
export function DialerCallHeader({ empresa, contato, cargo, telefone, phase, startedAt, endedAt, attemptNo, maxAttempts, tag, motivo, now = Date.now }: DialerCallHeaderProps) {
  const [tick, setTick] = useState(() => now());
  useEffect(() => {
    if (phase !== 'in-call') return;
    const id = setInterval(() => setTick(now()), 1000);
    return () => clearInterval(id);
  }, [phase, now]);

  const end = phase === 'ended' ? (endedAt ?? tick) : tick;
  const elapsed = startedAt != null && phase !== 'dialing' ? formatElapsed(end - startedAt) : '00:00';
  const meta = [contato, cargo, telefone].filter(Boolean).join(' · ');
  const st = PHASE[phase];

  return (
    <div className="bg-card rounded-lg border p-4" data-testid="dialer-call-header" data-phase={phase}>
      <div className="flex flex-wrap items-center gap-4">
        <span className="bg-primary/10 text-primary grid h-12 w-12 shrink-0 place-items-center rounded-full text-base font-bold" aria-hidden="true" data-testid="dialer-call-avatar">
          {initialsOf(empresa)}
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="truncate text-lg font-semibold" title={empresa} data-testid="dialer-call-empresa">
            {empresa}
          </h3>
          <p className="text-muted-foreground truncate text-sm tabular-nums" title={meta} data-testid="dialer-call-meta">
            {meta || 'Sem contato'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-3xl leading-none font-bold tabular-nums" aria-hidden="true" data-testid="dialer-call-timer">
            {elapsed}
          </p>
          <p className="text-muted-foreground mt-1 text-xs">duração</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span role="status" aria-live="polite" className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold', st.chip)} data-testid="dialer-call-state">
          <span className={cn('h-2 w-2 rounded-full', st.dot, phase !== 'ended' && 'motion-safe:animate-pulse')} aria-hidden="true" />
          {st.label}
        </span>
        <span className="text-muted-foreground text-xs tabular-nums" data-testid="dialer-call-attempt">
          Tentativa {attemptNo}/{maxAttempts}
        </span>
        {tag && <DialerReasonTag kind={tag} />}
        {motivo && <span className="text-muted-foreground min-w-0 truncate text-xs">{motivo}</span>}
      </div>
    </div>
  );
}
