'use client';

import { AlertTriangle, CheckCircle2, FileWarning, XCircle } from 'lucide-react';
import Link from 'next/link';

import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert';
import { Button } from '@/shared/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';

import type { ImportLeadsResult } from '../actions/import-leads';
import { IMPORT_IGNORE_MESSAGES } from '../utils/import-ignore';
import { formatCnpj } from '../utils/cnpj';

interface ImportReportProps {
  result: ImportLeadsResult;
  onReset?: () => void;
}

export function ImportReport({ result, onReset }: ImportReportProps) {
  const hasErrors = result.errorCount > 0;
  const allFailed = result.successCount === 0;

  return (
    <div className="space-y-6">
      <Alert variant={allFailed ? 'destructive' : 'default'}>
        {allFailed ? (
          <XCircle className="h-4 w-4" />
        ) : hasErrors ? (
          <FileWarning className="h-4 w-4" />
        ) : (
          <CheckCircle2 className="h-4 w-4" />
        )}
        <AlertTitle>
          {allFailed
            ? 'Importação falhou'
            : hasErrors
              ? 'Importação concluída com erros'
              : 'Importação concluída com sucesso'}
        </AlertTitle>
        <AlertDescription>
          <div className="mt-2 flex gap-6 text-sm">
            <span>
              Importados: <strong>{result.successCount}</strong>
            </span>
            {result.duplicateCount > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                Duplicados: <strong>{result.duplicateCount}</strong>
              </span>
            )}
            {result.ignoredCount > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                Ignorados: <strong>{result.ignoredCount}</strong>
              </span>
            )}
            {result.errorCount > 0 && (
              <span className="text-red-600 dark:text-red-400">
                Erros: <strong>{result.errorCount}</strong>
              </span>
            )}
            <span className="text-muted-foreground">
              Total: <strong>{result.totalRows}</strong>
            </span>
          </div>
        </AlertDescription>
      </Alert>

      {(result.notices?.length ?? 0) > 0 && (
        <ul className="space-y-1 text-sm text-amber-700 dark:text-amber-400" data-testid="import-notices">
          {result.notices?.map((notice) => (
            <li key={notice} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {notice}
            </li>
          ))}
        </ul>
      )}

      {result.warnings.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-sm font-medium">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            Importados com ressalva ({result.warnings.length})
          </h3>
          <p className="text-xs text-muted-foreground">
            Estes leads entraram na base. O CNPJ é opcional — quando ele vem inválido, o lead é
            criado sem CNPJ e fica de fora do enriquecimento automático.
          </p>
          <div className="max-h-48 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Linha</TableHead>
                  <TableHead>Ressalva</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.warnings.map((warning, i) => (
                  <TableRow key={i}>
                    <TableCell>{warning.row_number}</TableCell>
                    <TableCell className="text-amber-700 dark:text-amber-400">
                      {warning.error_message}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {result.ignoredCount > 0 && (
        <div className="space-y-2" data-testid="import-ignored">
          <h3 className="flex items-center gap-1.5 text-sm font-medium">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            Ignorados — não entraram na base ({result.ignoredCount})
          </h3>
          <ul className="text-xs text-muted-foreground">
            {Object.entries(result.ignoredByReason).map(([reason, count]) => (
              <li key={reason}>
                {IMPORT_IGNORE_MESSAGES[reason as keyof typeof IMPORT_IGNORE_MESSAGES]?.replace(/^Ignorado: /, '') ?? reason}: <strong>{count}</strong>
              </li>
            ))}
          </ul>
          <div className="max-h-48 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Linha</TableHead>
                  <TableHead className="w-40">CNPJ</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.ignored.map((row, i) => (
                  <TableRow key={i}>
                    <TableCell>{row.row_number}</TableCell>
                    <TableCell className="font-mono text-sm">{row.cnpj ? formatCnpj(row.cnpj) : '-'}</TableCell>
                    <TableCell className="text-amber-700 dark:text-amber-400">{row.error_message}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {result.errors.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Detalhes dos erros</h3>
          <div className="max-h-60 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Linha</TableHead>
                  <TableHead className="w-40">CNPJ</TableHead>
                  <TableHead>Erro</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.errors.map((error, i) => (
                  <TableRow key={i}>
                    <TableCell>{error.row_number}</TableCell>
                    <TableCell className="font-mono text-sm">
                      {error.cnpj ? formatCnpj(error.cnpj) : '-'}
                    </TableCell>
                    <TableCell className="text-red-600 dark:text-red-400">{error.error_message}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <div className="flex gap-3">
        <Button asChild>
          <Link href="/leads">Ver leads</Link>
        </Button>
        <Button variant="outline" onClick={onReset}>
          Nova importação
        </Button>
      </div>
    </div>
  );
}
