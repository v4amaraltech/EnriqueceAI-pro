# Story: remover o código da Ana (BDR IA)

**Status:** InReview
**Origem:** inventário da Ana, opção 2 (remover código; dados e tabelas ficam).

## Critérios de aceite
- [x] Peças usadas pelo fluxo humano movidas sem mudar comportamento: `effectiveDailyCap`, `stripQuotedReply`, `findMessageByRfcId`, `callRpc`, `escolherCelular`.
- [x] Rotas, crons, features, seeds, testes exclusivos e o aviso do robô `ingest-email-inbox` removidos.
- [x] Migration que só desagenda os 4 crons (não aplicada).
- [x] Banco intacto: `contact_holds`, `find_lead_ids_by_phone`, `cadences.executor`, `daily_cap`, histórico. Agenda dos closers e filtros `bdr_ai` ficam.

## Mantido por dúvida (decidir)
- `/api/v1/bdr/steps/email` e `/api/v1/bdr/steps/whatsapp` (e `features/bdr-steps/services`): `/api/v1/edge` chama as duas. Sem o `claim`, não nasce passo novo para elas. Remover pede mexer na borda do contact-engine.
- `/api/v1/contacts/holds`: o V4 Call consulta antes de ligar.

## Antes e depois de publicar
- Desligar no n8n os fluxos da Ana (as rotas removidas passam a responder 404).
- Aplicar a migration (com aprovação) junto do deploy: sem ela os 4 crons ficam chamando rota que não existe.
- Depois disto, só gravam `contact_holds`: a resposta em `/api/v1/bdr/steps/whatsapp` e o anti no-show.
