# Story: o discador não liga para lead perdido como Cliente

**Status:** Ready for Review
**Origem:** incidente de 14/12 — a fila "Recuperação de perdidos" ligou para um cliente.

## Critérios de aceite
- [x] Perdido com motivo "Cliente" ou "Cliente oculto" não entra na Recuperação de perdidos (SQL e escolha).
- [x] O portão do servidor recusa a discagem desses leads, inclusive com retorno vencido, "Ligar de novo", sequência e sessão já aberta.
- [x] A fila normal do motor continua recusando todo lead perdido (pelo status).
- [x] Ligação manual não muda.

## Fora do escopo (relatado)
- O Power Dialer (`src/features/activities`) monta a fila pelas inscrições ativas e não olha o status nem o motivo de perda do lead.
- Lead reaberto (status diferente de `unqualified`) que ainda guarda o motivo "Cliente" segue as regras do status atual.

## File List
- `src/features/cockpit/utils/recovery-queue.ts`
- `src/features/cockpit/utils/recovery-queue.test.ts`
- `src/features/cockpit/services/cockpit-auto-dial.recovery.test.ts`
- `docs/plans/cockpit-motor-automatico/decisoes.md`
- `docs/stories/discador-nao-liga-cliente.story.md`

## Change Log
- 14/12: "Cliente" e "Cliente oculto" incluídos em `RECOVERY_BLOCKED_REASON_NAMES`; testes.
