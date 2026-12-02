import { NextResponse } from 'next/server';

import { verifyCronSecret } from '@/lib/auth/verify-cron-secret';
import { verifyServiceRole } from '@/lib/auth/verify-service-role';
import { createServiceRoleClient } from '@/lib/supabase/service';
import { runCallbackCalendarSync } from '@/features/integrations/services/callback-calendar-sync.service';

export const maxDuration = 60;

const JOB_NAME = 'sync-callback-calendar';

/**
 * Rede de segurança do retorno na agenda (Fase 3): apaga o evento de retorno cancelado e cria o de retorno pendente sem
 * evento, só para as orgs com `callback_calendar_sync_v1`. No máximo 10 operações no Google por rodada (cabe nos 15 s do
 * pg_net). Idempotente: o id do evento é determinístico. O job do pg_cron é criado à parte (SQL autorizado).
 */
async function handle(request: Request) {
  if (!verifyServiceRole(request) && !verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const summary = await runCallbackCalendarSync(createServiceRoleClient(), new Date());
  console.warn(`[${JOB_NAME}] ${JSON.stringify(summary)}`);
  return NextResponse.json({ job: JOB_NAME, ...summary, checked_at: new Date().toISOString() });
}

export const POST = handle;
export const GET = handle;
