/** Retorno vencido com contato indicado. `contactId` null = sem telefone válido: a ligação vai para o número principal. */
export type CallbackContact = { name: string; contactId: string | null; refused?: boolean } | undefined;

/** "Retorno com {nome}": avisa para quem é a ligação; sem telefone do indicado, diz que vai para o principal. */
export function CallbackContactNotice({
  contact,
}: {
  contact: CallbackContact;
}) {
  if (!contact) return null;
  return (
    <p className="text-sm font-medium" data-testid="callback-contact">
      Retorno com {contact.name}
      {contact.contactId === null && (
        <span className="text-amber-700 dark:text-amber-400">
          {' · '}
          {contact.refused ? 'número do indicado recusado' : 'sem telefone cadastrado'}, ligando
          para o principal
        </span>
      )}
    </p>
  );
}
