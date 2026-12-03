'use client';

import { AlertTriangle } from 'lucide-react';

import { IMPORT_IGNORE_MESSAGES, type ImportIgnoreReason } from '../utils/import-ignore';

interface ApolloIgnoredNoticeProps {
  /** Total de pessoas que o Apollo trouxe e a importação NÃO colocou na base. Ausente ou 0 = nada a mostrar. */
  ignored?: number;
  /** Contagem por motivo (mesmos textos do relatório do CSV). */
  byReason?: Partial<Record<ImportIgnoreReason, number>>;
}

/** Aviso das pessoas ignoradas na importação do Apollo: total e contagem por motivo, sem dado pessoal. */
export function ApolloIgnoredNotice({ ignored, byReason }: ApolloIgnoredNoticeProps) {
  if (!ignored || ignored <= 0) return null;
  return (
    <div
      className="w-full max-w-md rounded-lg border border-amber-300 bg-amber-50 p-3 text-left text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
      data-testid="apollo-ignored"
    >
      <p className="flex items-center gap-1.5 font-semibold">
        <AlertTriangle className="h-4 w-4" />
        Ignorados — não entraram na base ({ignored})
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {Object.entries(byReason ?? {}).map(([reason, count]) => (
          <li key={reason}>
            {IMPORT_IGNORE_MESSAGES[reason as ImportIgnoreReason]?.replace(/^Ignorado: /, '') ?? reason}: <strong>{count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
