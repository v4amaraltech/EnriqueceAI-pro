import type { ActionResult } from '@/lib/actions/action-result';

import type { FollowupDraftResult } from '../followup-draft.types';

const URL_PATH = '/api/cockpit/followup-draft';
/** Maior que o teto da IA no servidor (25 s). */
const TIMEOUT_MS = 40_000;

async function send(url: string, init: RequestInit): Promise<FollowupDraftResult | null> {
  try {
    const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json()) as ActionResult<FollowupDraftResult>;
    return body.success ? body.data : null;
  } catch {
    return null;
  }
}

/** Estado do rascunho da ligação. `null` = falha. Pela rota, nunca por Server Action (fila do discador). */
export function fetchFollowupDraft(callId: string): Promise<FollowupDraftResult | null> {
  return send(`${URL_PATH}?callId=${encodeURIComponent(callId)}`, { method: 'GET' });
}

export function requestFollowupDraft(callId: string, regenerate: boolean): Promise<FollowupDraftResult | null> {
  return send(URL_PATH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ callId, regenerate }) });
}
