'use client';

import { useState } from 'react';

import type { ScheduleCallbackFn } from '../components/MotorCallbackDialog';

import type { UseCockpitAutoDialResult } from './use-cockpit-auto-dial';

export interface FollowupTarget {
  callId: string;
  leadName: string;
}

type Engine = Pick<UseCockpitAutoDialResult, 'simulated' | 'callId' | 'card' | 'concludeExternally' | 'scheduleCallback'>;

/**
 * Guarda a última ligação do motor em que o SDR escolheu uma ação de conversa (agendar, ligar depois, indicação,
 * desqualificar), para o rascunho continuar na tela depois que a discagem segue. Simulado e fixture: nada.
 */
export function useFollowupTarget(engine: Engine, previewOnly = false) {
  const [target, setTarget] = useState<FollowupTarget | null>(null);

  const current = (): FollowupTarget | null =>
    !engine.simulated && !previewOnly && engine.callId ? { callId: engine.callId, leadName: engine.card?.context.company.name ?? '' } : null;

  function onLeadActed(leadId: string, kind: 'scheduled' | 'lost') {
    const next = current();
    if (next) setTarget(next);
    engine.concludeExternally?.(leadId, kind);
  }

  const schedule = engine.scheduleCallback;
  const scheduleCallback: ScheduleCallbackFn | undefined = schedule
    ? async (input) => {
        const next = current(); // antes de esperar: depois a discagem já pode ter seguido
        const result = await schedule(input);
        if (result.ok && next) setTarget(next);
        return result;
      }
    : undefined;

  return { target, onLeadActed, scheduleCallback };
}
