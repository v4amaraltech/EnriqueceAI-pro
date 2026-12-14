import { NextResponse } from 'next/server';
import { z } from 'zod';

import { logAudit } from '@/lib/audit/audit-log';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';

const bodySchema = z.discriminatedUnion('event', [
  z.object({
    event: z.literal('conflict'),
    kind: z.enum(['extension_answered', 'lost_to_other']),
    callId: z.string().uuid().optional(),
  }),
  z.object({ event: z.literal('ack'), callId: z.string().uuid().optional() }),
]);

/**
 * Registra em `audit_log` o conflito de ramal visto pelo webphone e o clique em "Já desativei".
 *
 * É rota POST, e não Server Action, de propósito: as actions saem em fila e atrasariam o `initiateCall`.
 * Origem (CSRF) é conferida no middleware, como nas outras rotas POST com cookie. Organização, usuário e
 * ramal vêm da sessão; o corpo não carrega telefone nem dado pessoal.
 */
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return new NextResponse(null, { status: 403 });
  const { orgId, userId } = auth.data;

  const { data: connection } = (await from(createServiceRoleClient(), 'api4com_connections' as never)
    .select('ramal')
    .eq('org_id', orgId)
    .eq('user_id', userId)
    .maybeSingle()) as { data: { ramal: string | null } | null };

  const body = parsed.data;
  logAudit({
    orgId,
    userId,
    action: body.event === 'ack' ? 'webphone.session_conflict_ack' : 'webphone.session_conflict',
    resourceType: 'webphone',
    resourceId: body.callId,
    metadata: {
      ...(body.event === 'conflict' ? { kind: body.kind } : {}),
      ramal: connection?.ramal ?? null,
      ...(body.callId ? { callId: body.callId } : {}),
    },
  });

  return new NextResponse(null, { status: 204 });
}
