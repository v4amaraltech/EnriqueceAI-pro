import type { SupabaseClient } from '@supabase/supabase-js';

import { createServiceRoleClient } from '@/lib/supabase/service';

import { checkTestSend } from '@/features/cadences/services/test-mode';

import { isEmailSuppressed } from './email-suppression';
import { checkSendBlock } from './send-block';

/**
 * "Pode enviar?" para o envio MANUAL (fila de Atividades, retorno agendado, e-mail da ficha do lead).
 * Mesma regra do envio automático: bloqueio de contato (`total` e `prospeccao`, também por telefone/e-mail de OUTRO
 * lead da org), descadastro de e-mail e modo teste. Sem override do SDR e FALHA FECHADA: se não deu para conferir,
 * nada sai. Só o servidor decide; a tela apenas mostra a mensagem.
 *
 * `purpose`:
 *  - `cadence`: passo de cadência (fria). Barra `total` e `prospeccao` ("já respondeu ou tem reunião": a cadência parou).
 *  - `conversation`: retorno agendado e e-mail da ficha. Só `total` barra; `prospeccao` não cancela conversa.
 */

export type ManualSendCode = 'CONTACT_BLOCKED' | 'TEST_MODE_BLOCKED' | 'SEND_CHECK_FAILED';

export interface ManualSendInput {
  orgId: string;
  leadId: string;
  channel: 'whatsapp' | 'email';
  /** Endereço de destino. Vazio no "Enviado manualmente" sem destinatário: só vale o bloqueio do próprio lead. */
  destination: string | null | undefined;
  purpose: 'cadence' | 'conversation';
  /** Passo de cadência: habilita o modo teste. */
  cadenceId?: string;
  /** "Enviado manualmente": o texto diz "Nada foi registrado." em vez de "Nada foi enviado.". */
  registerOnly?: boolean;
}

export type ManualSend =
  | { status: 'allow' }
  | {
      status: 'blocked';
      reason: 'contact_hold' | 'prospecting_hold' | 'email_suppressed' | 'test_mode';
      code: ManualSendCode;
      message: string;
      /**
       * O bloqueio é do PRÓPRIO lead (e não só de outro lead com o mesmo telefone/e-mail)? Só nesse caso o passo de
       * cadência pausa a inscrição. `false` também quando não deu para descobrir: barra, mas não pausa.
       */
      ownLead?: boolean;
    }
  | { status: 'error'; code: 'SEND_CHECK_FAILED'; message: string };

const nothing = (registerOnly?: boolean) => (registerOnly ? 'Nada foi registrado.' : 'Nada foi enviado.');

export const manualSendMessages = {
  total: (registerOnly?: boolean) => `Envio bloqueado: este contato pediu para não ser mais procurado. ${nothing(registerOnly)}`,
  // O "como falar com ele" cita só o que existe hoje: o compositor da conversa do lead está desligado.
  prospeccao: (registerOnly?: boolean, channel: 'whatsapp' | 'email' = 'email') =>
    `Envio bloqueado: este lead já respondeu ou tem reunião marcada, então a cadência parou. ${nothing(registerOnly)} ${
      channel === 'email' ? 'Para falar com ele, use Enviar e-mail na ficha do lead.' : 'Para falar com ele, use o seu WhatsApp fora do sistema.'
    }`,
  suppressed: (registerOnly?: boolean) => `Envio bloqueado: este e-mail pediu descadastro. ${nothing(registerOnly)}`,
  testMode: (registerOnly?: boolean) => `Esta cadência está em modo teste: só envia para números e e-mails da equipe. ${nothing(registerOnly)}`,
  checkFailed: (registerOnly?: boolean) =>
    `Não foi possível conferir se este contato pode receber mensagens. ${nothing(registerOnly)} Tente de novo em instantes.`,
} as const;

/** O próprio lead tem bloqueio? (consulta só por ele, sem telefone nem e-mail). Erro => false: barra, mas não pausa. */
async function isOwnLeadBlocked(db: SupabaseClient, input: ManualSendInput): Promise<boolean> {
  const own = await checkSendBlock(db, { orgId: input.orgId, leadId: input.leadId });
  return own.status === 'blocked';
}

export async function checkManualSend(input: ManualSendInput, db: SupabaseClient = createServiceRoleClient()): Promise<ManualSend> {
  const { registerOnly } = input;
  const failed = (cause: string): ManualSend => {
    console.error(`[manual-send-guard] SEND_CHECK_FAILED lead=${input.leadId} channel=${input.channel}: ${cause}`);
    return { status: 'error', code: 'SEND_CHECK_FAILED', message: manualSendMessages.checkFailed(registerOnly) };
  };

  try {
    const destination = input.destination?.trim() ?? '';

    // 1) Bloqueio de contato (o próprio lead e outros leads da org com o mesmo telefone/e-mail).
    const block = await checkSendBlock(db, {
      orgId: input.orgId,
      leadId: input.leadId,
      phones: input.channel === 'whatsapp' && destination ? [destination] : [],
      emails: input.channel === 'email' && destination ? [destination] : [],
    });
    if (block.status === 'error') return failed(block.error);
    if (block.status === 'blocked') {
      if (block.tipo === 'prospeccao') {
        if (input.purpose === 'cadence') {
          return {
            status: 'blocked', reason: 'prospecting_hold', code: 'CONTACT_BLOCKED',
            message: manualSendMessages.prospeccao(registerOnly, input.channel), ownLead: await isOwnLeadBlocked(db, input),
          };
        }
        // conversa continua: `prospeccao` só para a cadência fria
      } else {
        return { status: 'blocked', reason: 'contact_hold', code: 'CONTACT_BLOCKED', message: manualSendMessages.total(registerOnly), ownLead: await isOwnLeadBlocked(db, input) };
      }
    }

    // 2) E-mail descadastrado.
    if (input.channel === 'email' && destination && (await isEmailSuppressed(db, input.orgId, destination))) {
      return { status: 'blocked', reason: 'email_suppressed', code: 'CONTACT_BLOCKED', message: manualSendMessages.suppressed(registerOnly) };
    }

    // 3) Modo teste (passo de cadência): só destino da equipe. Sem destino (registro manual) não há o que conferir.
    if (input.cadenceId && destination) {
      const test = await checkTestSend(db, { orgId: input.orgId, cadenceId: input.cadenceId, channel: input.channel, destination });
      if (test.status === 'error') return failed(test.error);
      if (test.status === 'blocked') {
        return { status: 'blocked', reason: 'test_mode', code: 'TEST_MODE_BLOCKED', message: manualSendMessages.testMode(registerOnly) };
      }
    }

    return { status: 'allow' };
  } catch (err) {
    return failed(err instanceof Error ? err.message : String(err));
  }
}
