import { type NextRequest, NextResponse } from 'next/server';

import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { isUuid } from '@/lib/utils/uuid';

import { isLeadInsightsEnabled, loadLeadInsights } from '@/features/calls/services/lead-card-insights.service';

/**
 * Tier, faturamento, gaps e oportunidades do lead para o cartão do lead na ligação. Só leitura.
 *
 * É rota GET, e não Server Action, de propósito: as Server Actions saem em fila e a leitura ficaria na frente dos
 * botões do discador. Organização e usuário saem da sessão.
 */
export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: NextRequest) {
  const leadId = request.nextUrl.searchParams.get('leadId');
  if (!isUuid(leadId)) return json({ success: false, error: 'Dados inválidos' }, 400);

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return json(auth, 403);
  const { orgId, userId, supabase } = auth.data;
  if (!(await isLeadInsightsEnabled({ orgId, userId }))) return json({ success: true, data: [] });

  const insights = await loadLeadInsights(supabase, orgId, leadId);
  return insights ? json({ success: true, data: insights }) : json({ success: false, error: 'Falha ao ler os dados do lead' }, 500);
}
