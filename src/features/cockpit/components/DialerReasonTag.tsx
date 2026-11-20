import { Badge } from '@/shared/components/ui/badge';
import { cn } from '@/lib/utils';

export type DialerReasonTagKind = 'callback' | 'hot' | 'base' | 'recovery';

const TAGS: Record<DialerReasonTagKind, { label: string; className: string }> = {
  callback: { label: 'Retorno vencido', className: 'border-primary/40 bg-primary/10 text-primary' },
  hot: { label: 'Quente', className: 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  base: { label: 'Base', className: 'border-border bg-muted text-muted-foreground' },
  recovery: { label: 'Recuperação', className: 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300' },
};

/** Etiqueta do motivo da ordem na fila. Sempre com texto (nunca só cor). */
export function DialerReasonTag({ kind, className }: { kind: DialerReasonTagKind; className?: string }) {
  const tag = TAGS[kind];
  return (
    <Badge variant="outline" className={cn('shrink-0 whitespace-nowrap font-semibold', tag.className, className)} data-testid="dialer-reason-tag" data-kind={kind}>
      {tag.label}
    </Badge>
  );
}
