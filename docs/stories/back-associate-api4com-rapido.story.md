# Rotina `back-associate-api4com-webhooks` rápida (sem estourar 15 s)

## Status
InReview

## Problema
O job do pg_cron (`23,53 * * * *`) chama `/api/workers/back-associate-api4com-webhooks` com timeout de 15 s do
pg_net. A rotina lia até 500 eventos de 24 h e fazia até 2 consultas por evento, em série (~1.000 idas ao banco).
A trava "já ligado" olhava só `metadata.api4com_call_id`, não `alt_api4com_ids`; a maior parte dos eventos já
estava ligada pelo id alternativo e era reprocessada à toa. Resultado: toda rodada em horário comercial estourava.
Efeito útil medido: cerca de 1 ligação por semana.

## Decisão (opção 1 aprovada pelo Vini)
Corrigir a rotina, sem mexer em cron, banco, migration ou flag.

## O que mudou
- Ids já ligados (principal **e** `alt_api4com_ids`) são conferidos em lote antes do laço:
  `findLinkedProviderIds` (`src/features/integrations/services/api4com-linked-ids.ts`).
  Principal: `.in()` em pedaços de 50 ids (`chunkedIn`, sem `.in()` gigante). Alternativos: uma leitura paginada
  das ligações da janela que têm `alt_api4com_ids`, comparada em memória.
- Janela padrão 24 h → 3 h (`BACK_ASSOCIATE_DEFAULT_SINCE_HOURS`); teto por rodada mantido em 500
  (`BACK_ASSOCIATE_DEFAULT_MAX_EVENTS`). O corpo ainda aceita `sinceHours`/`maxEvents`/`dryRun`.
- Um evento que falha não derruba os outros (conta em `errors`; o próximo turno refaz).
- Resposta: mesmos campos de antes + `already_linked` e `errors`.
- Idempotência mantida: só casa `calls` com `api4com_call_id` nulo; evento repetido na mesma rodada associa uma vez.
- Falha na leitura em lote cai no caminho antigo (busca de candidatos), nunca derruba a rotina.

## Fora do escopo
Cron/horários (inclusive o 05:23 UTC junto do recadastro de webhooks), banco, migration, flag, e as pastas
`calls/`, `activities/`, `webphone/` e `contact-engine`.

## Como medir (1 semana)
- `net._http_response` das rodadas :23/:53 deve passar a dar **200** (antes: 100% Timeout em horário comercial).
- `cron.job_run_details` do job 49 sem "timeout".
- Corpo da resposta: `processed`, `already_linked` (deve ser a maioria), `matched`, `errors` (deve ser 0).
- `calls` com `metadata.back_associated_at` por dia: deve seguir como antes (~1 por semana).

## Como voltar
Reverter o PR. Nada a desfazer no banco ou no cron.

## Testes
`src/app/api/workers/back-associate-api4com-webhooks/route.test.ts` (15): já ligado por id principal e por id
alternativo não é reprocessado; lote em pedaços de 50 (sem consulta por evento); janela de 3 h; sem duplicar
associação (2ª rodada e evento repetido); ambíguo não adivinha; erro parcial não derruba o resto; falha na leitura em
lote; `dryRun`; 401; sem eventos. Sem a trava de "já ligado", 5 falham.

## File List
- `src/app/api/workers/back-associate-api4com-webhooks/route.ts`
- `src/app/api/workers/back-associate-api4com-webhooks/route.test.ts` (novo)
- `src/features/integrations/services/api4com-linked-ids.ts` (novo)
- `docs/stories/back-associate-api4com-rapido.story.md` (novo)

## Change Log
- 2026-12-01: implementado (Forge).
