interface DialerGoalRingProps {
  value: number;
  max: number;
  /** Lado do anel em px. */
  size?: number;
}

const STROKE = 10;

function safe(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Anel de progresso do dia ("87 de 400 ligações"). O arco trava em 100% acima do teto; o texto mostra o valor real. */
export function DialerGoalRing({ value, max, size = 120 }: DialerGoalRingProps) {
  const v = Math.round(safe(value));
  const m = Math.round(safe(max));
  const pct = m > 0 ? Math.min(100, (v / m) * 100) : 0;
  const r = (size - STROKE) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      className="relative inline-grid place-items-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${v} de ${m} ligações`}
      data-testid="dialer-goal-ring"
      data-pct={Math.round(pct)}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={STROKE} className="stroke-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={`${(c * pct) / 100} ${c}`}
          className="stroke-primary motion-safe:transition-[stroke-dasharray] motion-safe:duration-500"
          data-testid="dialer-goal-arc"
        />
      </svg>
      <div className="absolute text-center" aria-hidden="true">
        <div className="text-xl leading-none font-semibold tabular-nums">{v}</div>
        <div className="text-muted-foreground text-xs">de {m}</div>
      </div>
    </div>
  );
}
