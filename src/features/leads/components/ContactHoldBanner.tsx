'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Ban } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';

import { type CallOptOutHold, spokenOptOutCopy } from '@/features/contact-holds/utils/spoken-opt-out';

import { removeContactHoldAction } from '../actions/contact-hold';

export function ContactHoldBanner({ hold, isManager }: { hold: CallOptOutHold; isManager: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const date = new Date(hold.createdAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });

  function unblock() {
    startTransition(async () => {
      const result = await removeContactHoldAction({ holdId: hold.id });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setConfirming(false);
      toast.success('Contato desbloqueado.');
      router.refresh();
    });
  }

  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-red-600/40 bg-red-500/10 px-3 py-2 text-sm text-red-800 dark:text-red-200">
      <Ban className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{spokenOptOutCopy.banner(date)}</span>
      {isManager && (
        <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(true)}>
          {spokenOptOutCopy.unblock}
        </Button>
      )}
      <Dialog open={confirming} onOpenChange={(open) => !pending && setConfirming(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{spokenOptOutCopy.confirm}</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="button" onClick={unblock} disabled={pending}>
              {pending ? 'Desbloqueando…' : 'Confirmar desbloqueio'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
