// Resultado pós-ligação exibido no painel da ligação.

/**
 * Estado do resultado da ligação para o cartão. Só `waiting_call` e `pending`
 * são provisórios; nenhum deles trava a próxima ligação.
 */
export type CallOutcomeView =
  /** A ligação ainda não terminou (webhook não chegou). */
  | { state: 'waiting_call' }
  /** Lead não atendeu: não há transcrição nem resumo a esperar. */
  | { state: 'not_answered'; hangupCause: string | null }
  /** Transcrição ou classificação em andamento. */
  | { state: 'pending'; stage: 'transcription' | 'classification' }
  /** Resultado confirmado (pelo SDR ou pela IA com confiança suficiente). */
  | {
      state: 'confirmed';
      source: 'sdr' | 'ai';
      disposition: string;
      summary: string | null;
      callbackAt: string | null;
      callbackScheduled: boolean;
      /** Causa do hangup, para exibir "Fora de área" em vez de "Não atendeu". */
      hangupCause?: string | null;
    }
  /** Resultado da IA que exige revisão humana e NÃO foi aplicado. */
  | {
      state: 'exception';
      reason: 'low_confidence' | 'failed' | 'apply_failed';
      suggestedDisposition: string | null;
      confidence: number | null;
      summary: string | null;
    }
  /** Ligação sem resultado automático (por exemplo, não armada pelo cockpit). */
  | { state: 'none' };

export type CallOutcomeFetchResult =
  | { status: 'disabled' }
  | { status: 'not_found' }
  | { status: 'error'; error: string }
  | { status: 'ok'; outcome: CallOutcomeView };
