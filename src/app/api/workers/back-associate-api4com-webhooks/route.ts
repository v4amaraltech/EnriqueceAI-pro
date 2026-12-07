import { NextResponse } from 'next/server';

import { verifyCronSecret } from '@/lib/auth/verify-cron-secret';
import { verifyServiceRole } from '@/lib/auth/verify-service-role';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';
import {
  type Api4ComConnectionScopeRow,
  resolveApi4ComOrgScope,
} from '@/features/integrations/services/api4com-org-scope';
import { parseApi4ComTimestamp } from '@/features/integrations/services/api4com-time';
import { findLinkedProviderIds } from '@/features/integrations/services/api4com-linked-ids';
import { mergeCallsMetadata } from '@/features/calls/services/merge-calls-metadata';

export const maxDuration = 300;

// A rotina roda a cada 30 min (pg_cron). Olhar 24 h refazia o trabalho de 47
// rodadas anteriores e estourava os 15 s do pg_net. 3 h cobrem a rodada
// perdida e o atraso do webhook; o webhook em tempo real e o reconcile horário
// cobrem o resto.
export const BACK_ASSOCIATE_DEFAULT_SINCE_HOURS = 3;
export const BACK_ASSOCIATE_DEFAULT_MAX_EVENTS = 500;

const JOB_NAME = 'back-associate-api4com-webhooks';

// The id we save in calls.metadata.api4com_call_id (from POST /dialer
// response) does not match the id that arrives in the channel-hangup
// webhook payload. As a result findMatchingCall fails the id lookup
// and falls back to origin+destination matching from inside the webhook
// handler itself — which only covers about 60% of the day. The other
// 40% stay as not_connected forever, even when they were real
// conversations of several minutes.
//
// This worker does the same origin+destination correlation
// retroactively over webhook_events rows that didn't match a call yet,
// applies the correct status based on hangupCause/duration, and writes
// the api4com_call_id into the call's metadata so future events
// (recording URL backfill, etc.) match by id.

interface WebhookRow {
  id: string;
  event_id: string;
  payload: Api4ComHangupPayload;
}

interface Api4ComHangupPayload {
  id: string;
  domain?: string;
  caller: string;
  called: string;
  startedAt?: string;
  answeredAt?: string;
  duration?: number | string;
  hangupCause?: string;
  recordUrl?: string;
  direction?: string;
}

interface CallRow {
  id: string;
  status: string;
  recording_url: string | null;
  metadata: Record<string, unknown> | null;
  org_id: string;
}

interface OrgResult {
  org_id: string;
  matched: number;
  ambiguous: number;
  unmatched: number;
  status_updated: number;
}

const hangupCauseToStatus: Record<string, string> = {
  NO_ANSWER: 'no_contact',
  NO_USER_RESPONSE: 'no_contact',
  USER_BUSY: 'busy',
  CALL_REJECTED: 'not_connected',
  UNALLOCATED_NUMBER: 'not_connected',
  INVALID_NUMBER_FORMAT: 'not_connected',
  ORIGINATOR_CANCEL: 'not_connected',
  NORMAL_TEMPORARY_FAILURE: 'not_connected',
  RECOVERY_ON_TIMER_EXPIRE: 'not_connected',
};

function deriveStatus(payload: Api4ComHangupPayload, durationSeconds: number): string {
  if (durationSeconds >= 50) return 'significant';
  if (payload.hangupCause === 'NORMAL_CLEARING' && !payload.answeredAt) return 'no_contact';
  return hangupCauseToStatus[payload.hangupCause ?? ''] ?? 'no_contact';
}

async function handle(request: Request) {
  if (!verifyServiceRole(request) && !verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    sinceHours?: number;
    dryRun?: boolean;
    maxEvents?: number;
  };

  const sinceHours = Math.min(Math.max(body.sinceHours ?? BACK_ASSOCIATE_DEFAULT_SINCE_HOURS, 1), 720);
  const dryRun = body.dryRun === true;
  const maxEvents = Math.min(Math.max(body.maxEvents ?? BACK_ASSOCIATE_DEFAULT_MAX_EVENTS, 1), 5000);

  const supabase = createServiceRoleClient();
  const since = new Date(Date.now() - sinceHours * 60 * 60 * 1000).toISOString();

  // 1. Pull recent channel-hangup webhooks
  const { data: events } = (await from(supabase, 'webhook_events')
    .select('id, event_id, payload')
    .eq('provider', 'api4com')
    .eq('event_type', 'channel-hangup')
    .gte('processed_at', since)
    .order('processed_at', { ascending: false })
    .limit(maxEvents)) as { data: WebhookRow[] | null };

  if (!events || events.length === 0) {
    return NextResponse.json({ job: JOB_NAME, sinceHours, processed: 0, results: [] });
  }

  // Ramal se repete entre contas API4COM — o casamento por ramal fica restrito
  // às orgs do `domain` do evento. Ver `api4com-org-scope.ts`.
  const { data: scopeConnections } = (await from(supabase, 'api4com_connections' as never)
    .select('org_id, user_id, ramal, sip_domain')) as { data: Api4ComConnectionScopeRow[] | null };

  // 2. For each event, try to find a single matching call by ramal + dest
  //    + time window (±5 min around startedAt). Skip events whose payload.id
  //    already lives in some call.metadata.api4com_call_id.
  const perOrg = new Map<string, OrgResult>();
  let totalMatched = 0;
  let totalAmbiguous = 0;
  let totalUnmatched = 0;
  let totalStatusUpdated = 0;

  // Ids já ligados (primário e alternativo) checados em lote, antes do laço.
  const providerIds = events.map((e) => e.payload?.id).filter((id): id is string => typeof id === 'string' && !!id);
  const linkedIds = await findLinkedProviderIds(supabase, providerIds, new Date(since));

  let totalAlreadyLinked = 0;
  let totalErrors = 0;

  async function processEvent(ev: WebhookRow): Promise<'linked' | 'done'> {
    const p = ev.payload;
    if (!p?.id || !p.caller || !p.called || !p.startedAt) {
      totalUnmatched++;
      return 'done';
    }

    // Já ligado (id primário ou alternativo): nada a fazer.
    if (linkedIds.has(p.id)) return 'linked';

    // Match window: started_at ±5 min, origin=caller, destination ends
    // with last 8 digits of called. parseApi4ComTimestamp handles the
    // BRT-without-timezone shape API4COM puts in webhook payloads.
    const calledDigits = p.called.replace(/\D/g, '');
    const suffix = calledDigits.slice(-8);
    const startedAt = parseApi4ComTimestamp(p.startedAt);
    if (!startedAt) {
      totalUnmatched++;
      return 'done';
    }
    const lo = new Date(startedAt.getTime() - 5 * 60 * 1000).toISOString();
    const hi = new Date(startedAt.getTime() + 5 * 60 * 1000).toISOString();

    const orgScope = resolveApi4ComOrgScope(scopeConnections ?? [], p.domain);
    if (orgScope.length === 0) {
      totalUnmatched++;
      return 'done';
    }

    const { data: candidates } = (await from(supabase, 'calls')
      .select('id, status, recording_url, metadata, org_id')
      .in('org_id', orgScope)
      .eq('origin', p.caller)
      .like('destination', `%${suffix}`)
      .gte('started_at', lo)
      .lte('started_at', hi)
      .is('metadata->>api4com_call_id', null)
      .limit(3)) as { data: CallRow[] | null };

    const matches = candidates ?? [];

    if (matches.length === 0) {
      totalUnmatched++;
      return 'done';
    }
    if (matches.length > 1) {
      // Don't guess — log for diagnostic, leave unlinked
      totalAmbiguous++;
      return 'done';
    }

    const call = matches[0]!;
    const orgRes = perOrg.get(call.org_id) ?? {
      org_id: call.org_id,
      matched: 0,
      ambiguous: 0,
      unmatched: 0,
      status_updated: 0,
    };

    // Build the update: always set api4com_call_id; update status only if
    // it's still the initial 'not_connected' (don't overwrite manual SDR
    // classification)
    const durationSeconds = Number(p.duration ?? 0) || 0;
    const newStatus = deriveStatus(p, durationSeconds);
    // Só as chaves deste worker; o merge no banco preserva o resto do metadata.
    const metaPatch = { api4com_call_id: p.id, back_associated_at: new Date().toISOString() };

    const updates: Record<string, unknown> = {
      duration_seconds: durationSeconds,
    };
    if (p.recordUrl && !call.recording_url) {
      updates.recording_url = p.recordUrl;
    }
    if (call.status === 'not_connected') {
      updates.status = newStatus;
      orgRes.status_updated++;
      totalStatusUpdated++;
    }

    if (!dryRun) {
      await from(supabase, 'calls').update(updates).eq('id', call.id);
      const merged = await mergeCallsMetadata(supabase, call.id, metaPatch);
      if (merged.error) console.error(`[back-associate] falha ao mesclar metadata da ligação ${call.id}: ${merged.error}`);
    }

    orgRes.matched++;
    totalMatched++;
    perOrg.set(call.org_id, orgRes);
    linkedIds.add(p.id);
    return 'done';
  }

  // Um evento que falha não derruba os outros: o próximo turno refaz (idempotente).
  for (const ev of events) {
    try {
      const outcome = await processEvent(ev);
      if (outcome === 'linked') totalAlreadyLinked++;
    } catch (err) {
      totalErrors++;
      console.error(`[back-associate] falha ao processar o evento ${ev.id}:`, err instanceof Error ? err.message : err);
    }
  }

  return NextResponse.json({
    job: JOB_NAME,
    sinceHours,
    dryRun,
    processed: events.length,
    matched: totalMatched,
    ambiguous: totalAmbiguous,
    unmatched: totalUnmatched,
    already_linked: totalAlreadyLinked,
    errors: totalErrors,
    status_updated: totalStatusUpdated,
    per_org: Array.from(perOrg.values()),
    checked_at: new Date().toISOString(),
  });
}

export const POST = handle;
export const GET = handle;
