export type FollowupChannel = 'whatsapp' | 'email';

/** Por que um canal ficou sem rascunho. */
export type FollowupBlockReason = 'contact_hold' | 'email_suppressed' | 'blocked' | 'no_destination';

export interface FollowupDraftReady {
  status: 'ready';
  whatsapp: string | null;
  email: { subject: string; body: string } | null;
  missing: string[];
  blocked: Partial<Record<FollowupChannel, FollowupBlockReason>>;
  /** Tentativas que sobram nesta ligação. */
  regenerationsLeft: number;
  /** Aviso de um "Escrever de novo" que falhou ou foi recusado: o rascunho anterior continua valendo. */
  warning?: string;
}

export type FollowupDraftResult =
  /** Flag desligada ou ligação sem acesso: a tela não mostra nada. */
  | { status: 'disabled' }
  /** Ainda sem rascunho: mostra o botão. */
  | { status: 'idle' }
  | FollowupDraftReady
  /** `limit`: acabaram as tentativas e não há rascunho; sem botão. */
  | { status: 'not_ready' | 'not_conversation' | 'blocked' | 'limit' | 'error'; message: string };

export const FOLLOWUP_MESSAGES = {
  notReady: 'O resumo da ligação ainda está sendo preparado. Tente de novo em alguns segundos.',
  notConversation: 'Esta ligação não foi registrada como conversa. Nenhum rascunho foi escrito.',
  blocked: 'Este contato não pode receber mensagens (bloqueio de contato). Nenhum rascunho foi escrito.',
  checkFailed: 'Não foi possível conferir se este contato pode receber mensagens. Nada foi escrito. Tente de novo em instantes.',
  readFailed: 'Não foi possível ler os dados da ligação. Nada foi escrito. Tente de novo em instantes.',
  aiFailed: 'Não consegui escrever o rascunho agora. Tente de novo.',
  saveFailed: 'Não consegui salvar o rascunho. Tente de novo.',
  limit: 'Limite de tentativas desta ligação atingido.',
  busy: 'Já estou escrevendo o rascunho desta ligação. Aguarde alguns segundos e tente de novo.',
  noDestination: 'Este contato não tem telefone nem e-mail. Nenhum rascunho foi escrito.',
} as const;
