'use server';

import { z } from 'zod';

import type { ActionResult } from '@/lib/actions/action-result';

import { markFollowupDraftCopied } from '../services/followup-draft.service';
import { openFollowupSession } from '../services/followup-draft-session';

const copiedSchema = z.object({ callId: z.string().uuid(), channel: z.enum(['whatsapp', 'email']) });

/**
 * Só o registro de "copiado", que é leve. Ler e escrever o rascunho ficam na rota `/api/cockpit/followup-draft`:
 * como Server Action, a espera da IA seguraria a fila de ações da aba, inclusive o discador.
 */
export async function markFollowupDraftCopiedAction(input: unknown): Promise<ActionResult<{ recorded: boolean }>> {
  const parsed = copiedSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Dados inválidos' };
  const opened = await openFollowupSession();
  if (!opened.success) return opened;
  if (!opened.data) return { success: true, data: { recorded: false } };
  return { success: true, data: { recorded: await markFollowupDraftCopied(opened.data, parsed.data.callId, parsed.data.channel) } };
}
