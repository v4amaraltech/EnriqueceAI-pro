import crypto from 'crypto';

import { NextResponse } from 'next/server';

import { parseEvolutionUpsert } from '@/features/lead-messages/evolution-parse';
import { quarantineLeadMessage, storeOrQuarantine } from '@/features/lead-messages/inbound';
import { handleInboundReply } from '@/features/lead-messages/reply-handler';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { parseInboundMessage } from '../../../../../../supabase/functions/_shared/evolution-events';

export const dynamic = 'force-dynamic';

function secretOk(header: string | null): boolean {
  const expected = process.env.EVOLUTION_MESSAGES_WEBHOOK_SECRET;
  if (!expected || !header) return false;
  const left = Buffer.from(header);
  const right = Buffer.from(expected);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/**
 * Webhook novo da Evolution, só para messages.upsert.
 * Não substitui o webhook de conexão que já existe. Não configura a instância.
 */
export async function POST(request: Request) {
  if (!process.env.EVOLUTION_MESSAGES_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Webhook não configurado' }, { status: 503 });
  }
  if (!secretOk(request.headers.get('x-evolution-secret'))) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  let payload: { event?: string; instance?: string; date_time?: string; data?: unknown };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const event = payload.event ?? '';
  if (event !== 'messages.upsert' && event !== 'MESSAGES_UPSERT') {
    return NextResponse.json({ received: true, ignored: true });
  }
  if (!payload.instance) {
    return NextResponse.json({ error: 'Instância ausente' }, { status: 400 });
  }

  // O erro não sobe: o Next mandaria ao Sentry, e a mensagem dele pode citar dado da conversa.
  try {
    return await capture(payload.instance, payload.data, payload.date_time ?? null);
  } catch (err) {
    console.error('[evolution-messages] captura falhou:', err instanceof Error ? err.name : 'unknown');
    return NextResponse.json({ error: 'Falha ao processar' }, { status: 500 });
  }
}

async function capture(instanceName: string, data: unknown, dateTime: string | null) {
  const db = createServiceRoleClient();
  const { data: instance, error: instanceError } = (await from(db, 'whatsapp_instances')
    .select('id, org_id, phone')
    .eq('instance_name', instanceName)
    .maybeSingle()) as { data: { id: string; org_id: string; phone: string | null } | null; error?: { message: string } | null };
  // Erro de leitura não é "instância desconhecida": precisa virar 500.
  if (instanceError) throw new Error('instance_lookup_failed');
  if (!instance) return NextResponse.json({ received: true, warning: 'instance_not_found' });

  const parsed = parseEvolutionUpsert(data, dateTime);
  if (!parsed || parsed.skip || (!parsed.phone && !parsed.lidWithoutNumber)) {
    return NextResponse.json({ received: true, ignored: parsed?.skip ?? 'empty' });
  }
  if (parsed.lidWithoutNumber) {
    // Só o registro de que chegou (sem número, texto ou mídia), para dar para medir quantas são.
    await quarantineLeadMessage({
      orgId: instance.org_id,
      channel: 'whatsapp',
      provider: 'evolution',
      connectionId: instance.id,
      ourAddress: instance.phone,
      providerMessageId: parsed.messageId,
      occurredAt: parsed.occurredAt,
      reason: 'lid_no_number',
    });
    return NextResponse.json({ received: true });
  }

  const stored = await storeOrQuarantine({
    db,
    orgId: instance.org_id,
    channel: 'whatsapp',
    provider: 'evolution',
    phone: parsed.phone,
    connectionId: instance.id,
    ourAddress: instance.phone,
    bodyText: parsed.text,
    media: parsed.media,
    providerMessageId: parsed.messageId,
    direction: parsed.direction,
    occurredAt: parsed.occurredAt,
    status: parsed.direction === 'outbound' ? 'sent' : null,
  });

  // Mesma regra da Edge: reação, apagar/editar e voto em enquete não são resposta.
  if (parsed.direction === 'inbound' && parseInboundMessage(data)) {
    await handleInboundReply({
      db,
      orgId: instance.org_id,
      messageId: parsed.messageId,
      occurredAt: parsed.occurredAt,
      text: parsed.text,
      stored,
    });
  }

  return NextResponse.json({ received: true });
}
