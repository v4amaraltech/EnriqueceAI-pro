'use client';

import { type ReactNode, useCallback, useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';

import { activateCadence } from '../actions/manage-cadences';
import { TEST_MODE_QUESTION } from '../utils/test-mode';

type Result = Awaited<ReturnType<typeof activateCadence>>;
type Answer = boolean | null;

/**
 * `activateCadence` com a pergunta "é teste?" quando a cadência envia sozinha.
 * Quem usa precisa renderizar `dialog`.
 */
export function useActivateCadence(): {
  activate: (cadenceId: string) => Promise<Result>;
  dialog: ReactNode;
} {
  const [question, setQuestion] = useState<{ answer: (value: Answer) => void } | null>(null);

  const activate = useCallback(async (cadenceId: string): Promise<Result> => {
    const first = await activateCadence(cadenceId);
    if (first.success || first.code !== TEST_MODE_QUESTION) return first;

    const testMode = await new Promise<Answer>((resolve) => setQuestion({ answer: resolve }));
    setQuestion(null);
    if (testMode === null) return { success: false, error: 'Ativação cancelada' };
    return activateCadence(cadenceId, { testMode });
  }, []);

  const dialog = question && (
    <Dialog open onOpenChange={(open) => !open && question.answer(null)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Esta cadência é de teste?</DialogTitle>
          <DialogDescription>
            Ela envia mensagens sozinha. Em modo teste, só recebe quem é da equipe (e-mail dos
            membros e números de WhatsApp da organização).
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => question.answer(false)}>
            Não, enviar para os leads
          </Button>
          <Button type="button" onClick={() => question.answer(true)}>
            Sim, é teste
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { activate, dialog };
}
