/** Origem gravada em `contact_holds` quando o pedido de saída foi falado numa ligação. */
export const SPOKEN_OPT_OUT_ORIGIN = 'ligacao_opt_out:';

export interface CallOptOutHold {
  id: string;
  createdAt: string;
}

export const spokenOptOutCopy = {
  notificationTitle: 'Pedido de saída na ligação: o contato foi bloqueado.',
  notificationBody: 'Se foi engano, peça ao gestor para desbloquear.',
  reviewTitle: 'Possível pedido de saída na ligação: revise o contato.',
  reviewBody: 'Nada foi bloqueado. Abra a ficha do lead e confira a ligação.',
  banner: (date: string) => `Contato bloqueado: pediu para sair durante a ligação de ${date}.`,
  unblock: 'Desbloquear',
  confirm: 'Desbloquear este contato? Ele volta a receber ligações e mensagens.',
} as const;
