import { type NextRequest, NextResponse } from 'next/server';

import { z } from 'zod';

import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { getMeetingPrefill, markMeetingPrefillUsed, type PrefillDeps } from '@/features/cockpit/services/meeting-prefill.service';
import { isPerUserFlagEnabled } from '@/features/cockpit/services/per-user-flag';

/**
 * Data, hora e e-mail ditos na última conversa com o lead, para o "Agendar reunião". GET lê (e extrai uma vez);
 * POST anota que o horário sugerido foi usado. Rota, e não Server Action, para não entrar na fila do discador.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MEETING_PREFILL_FLAG_KEY = 'meeting_prefill_v1';
const uuid = z.string().uuid();

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const invalid = () => json({ success: false, error: 'Dados inválidos' }, 400);

async function openSession(): Promise<{ error: NextResponse } | { deps: PrefillDeps | null }> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return { error: json(auth, 403) };
  const { orgId, userId, role } = auth.data;
  if (!(await isPerUserFlagEnabled(MEETING_PREFILL_FLAG_KEY, { orgId, userId }))) return { deps: null };
  return { deps: { db: createServiceRoleClient(), actor: { orgId, userId, isManager: role === 'manager' } } };
}

export async function GET(request: NextRequest) {
  const leadId = uuid.safeParse(request.nextUrl.searchParams.get('leadId'));
  if (!leadId.success) return invalid();
  const session = await openSession();
  if ('error' in session) return session.error;
  return json({ success: true, data: session.deps ? await getMeetingPrefill(session.deps, leadId.data) : { status: 'none' } });
}

export async function POST(request: NextRequest) {
  const body = z.object({ callId: uuid }).safeParse(await request.json().catch(() => null));
  if (!body.success) return invalid();
  const session = await openSession();
  if ('error' in session) return session.error;
  return json({ success: true, data: { recorded: session.deps ? await markMeetingPrefillUsed(session.deps, body.data.callId) : false } });
}
