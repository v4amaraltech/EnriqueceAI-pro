import { Badge } from '@/shared/components/ui/badge';

export function TestModeBadge() {
  return (
    <Badge
      variant="outline"
      className="shrink-0 border-amber-500/60 bg-amber-500/15 text-[10px] font-bold text-amber-700 dark:text-amber-300"
      title="Modo teste: o envio automático só vai para a equipe"
    >
      TESTE
    </Badge>
  );
}
