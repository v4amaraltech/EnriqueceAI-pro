'use client';

import { type ReactNode, useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';

import { setCadenceTestMode } from '../actions/set-test-mode';
import type { CadenceRow } from '../types';

/** Liga/desliga o modo teste. Desligar pede confirmação: os envios passam a ir para leads. */
export function useToggleTestMode(): { toggle: (cadence: CadenceRow) => void; dialog: ReactNode } {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [turningOff, setTurningOff] = useState<CadenceRow | null>(null);

  function save(cadence: CadenceRow, testMode: boolean) {
    startTransition(async () => {
      const result = await setCadenceTestMode(cadence.id, testMode);
      setTurningOff(null);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(testMode ? 'Modo teste ligado' : 'Modo teste desligado');
      router.refresh();
    });
  }

  const toggle = (cadence: CadenceRow) => {
    if (cadence.test_mode) setTurningOff(cadence);
    else save(cadence, true);
  };

  const dialog = turningOff && (
    <Dialog open onOpenChange={(open) => !open && setTurningOff(null)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Desligar o modo teste?</DialogTitle>
          <DialogDescription className="break-words">
            Os envios automáticos de &quot;{turningOff.name}&quot; passam a ir para os leads
            inscritos.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => setTurningOff(null)}>
            Cancelar
          </Button>
          <Button type="button" disabled={isPending} onClick={() => save(turningOff, false)}>
            Desligar modo teste
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { toggle, dialog };
}
