import { type NextRequest, NextResponse } from 'next/server';

import { z } from 'zod';

import { FOLLOWUP_MESSAGES, type FollowupDraftResult } from '@/features/cockpit/followup-draft.types';
import { openFollowupSession } from '@/features/cockpit/services/followup-draft-session';
import { type FollowupDeps, readFollowupDraft, writeFollowupDraft } from '@/features/cockpit/services/followup-draft.service';

/**
 * Rascunho de follow-up do usuário logado: GET lê o estado, POST escreve sob clique. Nada é enviado.
 *
 * É rota, e não Server Action, de propósito: o Next manda as Server Actions uma de cada vez, em fila, e a espera da
 * IA (até 25 s) seguraria os botões do discador. O POST passa pela conferência de origem do middleware.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const callSchema = z.object({ callId: z.string().uuid() });
const writeSchema = callSchema.extend({ regenerate: z.boolean().optional() });

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const invalid = () => json({ success: false, error: 'Dados inválidos' }, 400);

async function respond(run: (deps: FollowupDeps) => Promise<FollowupDraftResult>, failure: string) {
  // Fora do `try`: o redirecionamento do `requireAuth` não pode ser engolido.
  const opened = await openFollowupSession();
  if (!opened.success) return json(opened, 403);
  if (!opened.data) return json({ success: true, data: { status: 'disabled' } });
  try {
    return json({ success: true, data: await run(opened.data) });
  } catch (err) {
    // Só o tipo do erro: a mensagem pode carregar dados do lead.
    console.error('[followup-draft] rota:', err instanceof Error ? err.name : 'erro');
    return json({ success: false, error: failure }, 500);
  }
}

export async function GET(request: NextRequest) {
  const parsed = callSchema.safeParse({ callId: request.nextUrl.searchParams.get('callId') });
  if (!parsed.success) return invalid();
  return respond((deps) => readFollowupDraft(deps, parsed.data.callId), FOLLOWUP_MESSAGES.readFailed);
}

export async function POST(request: NextRequest) {
  const parsed = writeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalid();
  return respond((deps) => writeFollowupDraft(deps, parsed.data.callId, parsed.data.regenerate ?? false), FOLLOWUP_MESSAGES.aiFailed);
}
