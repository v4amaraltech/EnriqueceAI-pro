export type MeetingPrefillResult =
  | {
      status: 'ready';
      callId: string;
      /** Início da ligação de origem (ISO). */
      callAt: string;
      /** AAAA-MM-DD em São Paulo. */
      date: string | null;
      /** HH:mm em São Paulo. */
      time: string | null;
      /** E-mail dito na ligação. Vai só no convite; nunca é gravado. */
      email: string | null;
      source: 'ia';
    }
  /** Transcrição ainda não chegou ou outra abertura está lendo. */
  | { status: 'pending' }
  /** Desligado, sem ligação, nada dito ou falhou: o diálogo abre como sempre. */
  | { status: 'none' };
