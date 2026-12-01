'use client';

import { Loader2, Send } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';

import {
  type CadenceAutoSend,
  MAX_AUTO_SEND_BATCH,
  autoSendChannels,
  autoSendLimitMessage,
  autoSendTiming,
} from '../utils/auto-send';

export interface AutoSendItem {
  id: string;
  name: string;
  autoSend: CadenceAutoSend;
  count: number;
}

interface AutoSendConfirmationProps {
  items: AutoSendItem[];
  pending?: boolean;
  onConfirm: () => void;
  onBack: () => void;
}

const leads = (n: number) => `${n} lead${n === 1 ? '' : 's'}`;

/** 2ª etapa antes de inscrever em cadência que envia sozinha. */
export function AutoSendConfirmation({
  items,
  pending,
  onConfirm,
  onBack,
}: AutoSendConfirmationProps) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const overLimit = items.find((item) => item.count > MAX_AUTO_SEND_BATCH);

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div
          key={item.id}
          className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          <p className="font-medium break-words">{item.name}</p>
          <p>
            Envia <strong>{autoSendChannels(item.autoSend)}</strong> automático para até{' '}
            <strong>{leads(item.count)}</strong>.
          </p>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            {autoSendTiming(item.autoSend)}
          </p>
        </div>
      ))}
      {overLimit && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {autoSendLimitMessage(overLimit.count)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onBack} disabled={pending}>
          Voltar
        </Button>
        <Button type="button" size="sm" onClick={onConfirm} disabled={pending || !!overLimit}>
          {pending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Send className="mr-2 h-4 w-4" />
          )}
          Confirmar envio para {leads(total)}
        </Button>
      </div>
    </div>
  );
}
