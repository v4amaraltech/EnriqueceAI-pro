/** Motivos pelos quais uma linha da importação NÃO entra na base (texto mostrado no relatório). Módulo puro, seguro para a tela. */
export const IMPORT_IGNORE_MESSAGES = {
  contact_blocked: 'Ignorado: contato com bloqueio ativo (pediu para não ser procurado, ou já respondeu/tem reunião)',
  email_suppressed: 'Ignorado: e-mail descadastrado',
  email_blacklisted: 'Ignorado: domínio do e-mail na blacklist da organização',
  lost_or_archived: 'Ignorado: já existe como perdido/arquivado',
  phone_exists: 'Ignorado: telefone já existe (mesma razão social e telefone)',
} as const;

export type ImportIgnoreReason = keyof typeof IMPORT_IGNORE_MESSAGES;


