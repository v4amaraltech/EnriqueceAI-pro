'use server';

import { revalidatePath } from 'next/cache';

import { z } from 'zod';

import type { ActionResult } from '@/lib/actions/action-result';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';
import { createServiceRoleClient } from '@/lib/supabase/service';

import { EmailService } from '@/features/integrations/services/email.service';
import { htmlToText } from '@/features/lead-messages/body-text';
import { recordLeadMessage } from '@/features/lead-messages/record';
import { EvolutionWhatsAppService } from '@/features/integrations/services/whatsapp-evolution.service';
import { WhatsAppCreditService } from '@/features/integrations/services/whatsapp-credit.service';
import { WhatsAppService } from '@/features/integrations/services/whatsapp.service';

import { toPlainText } from '@/lib/utils/html-to-plaintext';
import { withTimeout } from '@/lib/utils/with-timeout';

import { checkManualSend } from '@/features/contact-holds/services/manual-send-guard';
import { logLeadEvent } from '@/features/leads/actions/log-lead-event';
import { markLeadContacted } from '@/features/leads/actions/mark-contacted';

const schema = z.object({
  scheduledActivityId: z.string().uuid(),
  leadId: z.string().uuid(),
  channel: z.string().min(1),
  to: z.string(),
  subject: z.string(),
  body: z.string(),
  aiGenerated: z.boolean(),
  /** SDR já enviou por fora — registra como enviado sem disparar pela API. */
  manualSend: z.boolean().optional(),
});

type ExecuteScheduledInput = z.infer<typeof schema>;

export async function executeScheduledActivity(
  input: ExecuteScheduledInput,
): Promise<ActionResult<{ interactionId: string }>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };

  const manualSend = input.manualSend === true;

  const sendChannels = ['email', 'whatsapp'];
  if (!manualSend && sendChannels.includes(input.channel) && !input.to?.trim()) {
    return { success: false, error: 'Destinatário é obrigatório para este canal' };
  }

  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;

  const { scheduledActivityId, leadId, channel, to, subject, body, aiGenerated } = input;

  // Retorno agendado é CONVERSA: só bloqueio `total` e e-mail descadastrado barram (`prospeccao` não cancela conversa).
  // Falha fechada: se não deu para conferir, nada é gravado e o retorno continua pendente.
  if (channel === 'email' || channel === 'whatsapp') {
    const guard = await checkManualSend({
      orgId,
      leadId,
      channel,
      destination: to,
      purpose: 'conversation',
      registerOnly: manualSend,
    });
    if (guard.status !== 'allow') {
      if (guard.status === 'blocked') {
        // O contato não pode receber: o retorno é cancelado e o motivo fica na linha do tempo.
        await from(supabase, 'scheduled_activities' as never)
          .update({ status: 'cancelled' } as Record<string, unknown>)
          .eq('id', scheduledActivityId)
          .eq('status', 'pending');
        await logLeadEvent(createServiceRoleClient(), {
          orgId,
          leadId,
          userId,
          event: 'scheduled_activity_cancelled',
          message: 'Retorno agendado cancelado — envio bloqueado (contato bloqueado ou e-mail descadastrado)',
          metadata: { reason: guard.reason, scheduled_activity_id: scheduledActivityId, manual: true },
        });
        revalidatePath('/atividades');
      }
      return { success: false, error: guard.message, code: guard.code };
    }
  }

  // Record interaction
  const { data: interaction } = (await from(supabase, 'interactions')
    .insert({
      org_id: orgId,
      lead_id: leadId,
      channel: channel || 'phone',
      type: 'sent',
      message_content: body ? toPlainText(body) : null,
      metadata: {
        ...(subject ? { subject } : {}),
        ...(body ? { html_body: body } : {}),
        scheduled_activity_id: scheduledActivityId,
        ...(manualSend ? { manual_send: true } : {}),
      },
      ai_generated: aiGenerated,
      performed_by: userId,
    } as Record<string, unknown>)
    .select('id')
    .single()) as { data: { id: string } | null };

  if (!interaction) {
    return { success: false, error: 'Falha ao registrar interação' };
  }

  // Send via appropriate channel (pulado quando foi enviado manualmente)
  if (manualSend) {
    // nada a disparar — interaction já registrada acima
  } else if (channel === 'whatsapp') {
    const { data: hasMetaConnection } = (await from(supabase, 'whatsapp_connections')
      .select('id')
      .eq('org_id', orgId)
      .eq('status', 'connected')
      .limit(1)
      .maybeSingle()) as { data: { id: string } | null };

    // Deduct WhatsApp credit regardless of provider (Meta or Evolution).
    // Originally gated on hasMetaConnection — see note in execute-activity.ts.
    const creditResult = await WhatsAppCreditService.checkAndDeductCredit(orgId, supabase);
    if (!creditResult.allowed) {
      await from(supabase, 'interactions')
        .update({ type: 'failed', metadata: { error: creditResult.error ?? 'no_credits' } } as Record<string, unknown>)
        .eq('id', interaction.id);
      return { success: false, error: creditResult.error ?? 'Sem créditos WhatsApp' };
    }

    let waResult: { success: boolean; messageId?: string; error?: string };
    if (hasMetaConnection) {
      waResult = await WhatsAppService.sendMessage(orgId, { to, body }, supabase);
    } else {
      waResult = await EvolutionWhatsAppService.sendMessage(orgId, { to, body }, supabase, userId);
    }

    if (waResult.success && waResult.messageId) {
      await from(supabase, 'interactions')
        .update({ external_id: waResult.messageId } as Record<string, unknown>)
        .eq('id', interaction.id);
      await recordLeadMessage({
        orgId,
        leadId,
        channel: 'whatsapp',
        direction: 'outbound',
        provider: hasMetaConnection ? 'meta' : 'evolution',
        connectionId: hasMetaConnection?.id ?? null,
        leadAddress: to,
        bodyText: body,
        providerMessageId: waResult.messageId,
        sentBy: userId,
        status: 'sent',
      });
    } else {
      await from(supabase, 'interactions')
        .update({ type: 'failed', metadata: { error: waResult.error ?? 'whatsapp_send_error' } } as Record<string, unknown>)
        .eq('id', interaction.id);
      return { success: false, error: waResult.error ?? 'Falha ao enviar WhatsApp' };
    }
  } else if (channel === 'email') {
    const emailResult = await withTimeout(
      EmailService.sendEmail(
        userId,
        orgId,
        { to, subject: subject || '', htmlBody: body },
        interaction.id,
        supabase,
      ),
      30_000,
      'Email send',
    );

    if (emailResult.success && emailResult.messageId) {
      const updateData: Record<string, unknown> = { external_id: emailResult.messageId };
      if (emailResult.threadId) {
        updateData.metadata = {
          ...(subject ? { subject } : {}),
          ...(body ? { html_body: body } : {}),
          thread_id: emailResult.threadId,
          scheduled_activity_id: scheduledActivityId,
        };
      }
      await from(supabase, 'interactions')
        .update(updateData)
        .eq('id', interaction.id);
      await recordLeadMessage({
        orgId,
        leadId,
        channel: 'email',
        direction: 'outbound',
        provider: 'gmail',
        leadAddress: to,
        bodyText: body ? htmlToText(body) || null : null,
        bodyHtml: body,
        subject: subject || null,
        providerMessageId: emailResult.messageId,
        threadId: emailResult.threadId ?? null,
        rfcMessageId: emailResult.rfcMessageId ?? null,
        sentBy: userId,
        status: 'sent',
      });
    } else {
      await from(supabase, 'interactions')
        .update({ type: 'failed', metadata: { error: emailResult.error ?? 'email_send_error' } } as Record<string, unknown>)
        .eq('id', interaction.id);
      return { success: false, error: emailResult.error ?? 'Falha ao enviar email' };
    }
  }

  // Mark lead as contacted on first activity
  markLeadContacted(supabase, leadId).catch(() => {});

  // Mark scheduled activity as completed
  await from(supabase, 'scheduled_activities' as never)
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
    } as Record<string, unknown>)
    .eq('id', scheduledActivityId);

  revalidatePath('/atividades');

  return { success: true, data: { interactionId: interaction.id } };
}
