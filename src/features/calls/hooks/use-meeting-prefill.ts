'use client';

import { useEffect, useRef, useState } from 'react';

import type { ActionResult } from '@/lib/actions/action-result';
import { isUuid } from '@/lib/utils/uuid';

import type { MeetingPrefillResult } from '@/features/calls/types/meeting-prefill.types';
import { formatBrtWallClock } from '@/features/closer-calendar/week-slots';

const URL_PATH = '/api/cockpit/meeting-prefill';
/** Quanto a sugestão é esperada (a transcrição leva ~25 s). O diálogo nunca fica preso. */
const WAIT_MS = 30_000;
const RETRY_MS = 3_000;

export type ReadyPrefill = Extract<MeetingPrefillResult, { status: 'ready' }>;

async function fetchOnce(leadId: string, timeoutMs: number): Promise<MeetingPrefillResult | null> {
  try {
    const res = await fetch(`${URL_PATH}?leadId=${encodeURIComponent(leadId)}`, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const body = (await res.json()) as ActionResult<MeetingPrefillResult>;
    return body.success ? body.data : null;
  } catch {
    return null;
  }
}

/** Repete enquanto estiver "pending". `alive` falso = o pedido foi abandonado. */
async function waitPrefill(leadId: string, alive: () => boolean): Promise<ReadyPrefill | null> {
  const deadline = Date.now() + WAIT_MS;
  while (alive() && Date.now() < deadline) {
    const result = await fetchOnce(leadId, deadline - Date.now());
    if (result?.status !== 'pending') return result?.status === 'ready' ? result : null;
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
  return null;
}

/**
 * Sugestão para o "Agendar reunião". Só consulta quando `request()` é chamado (abertura do diálogo), sem segurar a
 * abertura. `enabled=false` (simulado ou visualização) não consulta.
 */
export function useMeetingPrefill(leadId: string, enabled: boolean) {
  const [loaded, setLoaded] = useState<{ leadId: string; data: ReadyPrefill } | null>(null);
  const turn = useRef(0);
  const prefill = enabled && loaded?.leadId === leadId ? loaded.data : null;

  // Saiu da tela ou trocou de lead: para de consultar.
  useEffect(() => {
    const counter = turn;
    return () => {
      counter.current++;
    };
  }, [leadId]);

  function request() {
    const mine = ++turn.current;
    setLoaded(null);
    if (!enabled || !isUuid(leadId)) return;
    void waitPrefill(leadId, () => mine === turn.current).then((data) => {
      if (mine === turn.current && data) setLoaded({ leadId, data });
    });
  }

  /** Agendou: se foi no horário sugerido, anota na ligação. Falha não atrapalha o agendamento. */
  function markUsed(start: Date) {
    if (!prefill?.date || !prefill.time) return;
    const wall = formatBrtWallClock(start);
    if (wall.date !== prefill.date || wall.time !== prefill.time) return;
    void fetch(URL_PATH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ callId: prefill.callId }) }).catch(() => {});
  }

  return { prefill, request, markUsed };
}
