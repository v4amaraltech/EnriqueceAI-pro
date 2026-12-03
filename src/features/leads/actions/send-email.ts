'use server';

import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@/lib/actions/action-result';
import { handleQueryError } from '@/lib/actions/handle-error';
import { getAuthOrgIdResult } from '@/lib/auth/get-org-id';
import { from } from '@/lib/supabase/from';
import { checkManualSend } from '@/features/contact-holds/services/manual-send-guard';
import { EmailService } from '@/features/integrations/services/email.service';
import { recordLeadMessage } from '@/features/lead-messages/record';

interface SendManualEmailInput {
  to: string;
  subject: string;
  body: string;
}

export async function sendManualEmail(
  leadId: string,
  input: SendManualEmailInput,
): Promise<ActionResult<{ messageId?: string }>> {
  const auth = await getAuthOrgIdResult();
  if (!auth.success) return auth;
  const { orgId, userId, supabase } = auth.data;

  if (!input.to || !input.subject || !input.body) {
    return { success: false, error: 'Preencha todos os campos' };
  }

  // E-mail da ficha é CONVERSA: só bloqueio `total` e e-mail descadastrado barram. Falha fechada, antes de gravar.
  const guard = await checkManualSend({ orgId, leadId, channel: 'email', destination: input.to, purpose: 'conversation' });
  if (guard.status !== 'allow') return { success: false, error: guard.message, code: guard.code };

  // Create interaction record first
  const { data: interaction, error: interactionError } = (await from(supabase, 'interactions')
    .insert({
      org_id: orgId,
      lead_id: leadId,
      channel: 'email',
      type: 'sent',
      message_content: input.body,
      ai_generated: false,
    } as Record<string, unknown>)
    .select('id')
    .single()) as { data: { id: string } | null; error: { message: string } | null };

  const qErr = handleQueryError(interactionError, 'Erro ao registrar interação', 'send-email');
  if (qErr || !interaction) return qErr ?? { success: false, error: 'Erro ao registrar interação' };

  // Escape HTML before wrapping so the body is treated as text, not markup
  // (the composer is plain-text; this prevents accidental/injected HTML).
  const escapedBody = input.body
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br/>');

  // Send the email
  const result = await EmailService.sendEmail(
    userId,
    orgId,
    {
      to: input.to,
      subject: input.subject,
      htmlBody: `<html><body>${escapedBody}</body></html>`,
      trackOpens: true,
      trackClicks: true,
    },
    interaction.id,
  );

  if (!result.success) {
    // Update interaction to failed
    await from(supabase, 'interactions')
      .update({ type: 'failed' } as Record<string, unknown>)
      .eq('id', interaction.id);

    return { success: false, error: result.error ?? 'Erro ao enviar email' };
  }

  if (result.messageId) {
    await recordLeadMessage({
      orgId,
      leadId,
      channel: 'email',
      direction: 'outbound',
      provider: 'gmail',
      leadAddress: input.to,
      bodyText: input.body,
      subject: input.subject,
      providerMessageId: result.messageId,
      threadId: result.threadId ?? null,
      rfcMessageId: result.rfcMessageId ?? null,
      sentBy: userId,
      status: 'sent',
    });
  }

  // Update lead status to contacted if still new
  const { markLeadContacted } = await import('./mark-contacted');
  await markLeadContacted(supabase, leadId);

  revalidatePath(`/leads/${leadId}`);

  return { success: true, data: { messageId: result.messageId } };
}
