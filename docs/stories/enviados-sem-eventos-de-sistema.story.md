# "Enviados" sem eventos de sistema

## Status
InReview

## Problema
Eventos de sistema (lead inscrito, passo pulado, bloqueio do modo teste, CRM sincronizado) são gravados em
`interactions` como `type='sent'`, `channel='system'`. As telas contavam essas linhas como envio, inflando
"Enviados" e distorcendo as taxas.

## Decisão (opção 2)
Regra única em `src/lib/utils/real-send.ts`: envio de verdade é `type='sent'` e `channel <> 'system'`.
A forma de gravar os eventos não muda. Sem migration, flag ou cron.

## Critérios de aceite
- [x] Lista "E-mail Automático": Enviados, denominadores das taxas e selo de saúde (14 dias) ignoram eventos de sistema.
- [x] Detalhe da cadência (resumo e por passo) e teste A/B do passo.
- [x] Relatórios (por cadência, por SDR, geral, lista do card "Contactados" e tempo de resposta).
- [x] Estatísticas > Cadências e passos da cadência.
- [x] Envio por canal real continua contando.
- [x] Testes por tela.
- [x] Alerta de cadência parada: evento de sistema não conta como envio dos últimos 3 dias.
- [x] Ficha do lead: cartões "Completado" e "Aberto" ignoram eventos de sistema (linha do tempo e passo atual
  vêm de outras consultas e não mudaram).
- [x] Lista de atividades por SDR (`sdr_activities`) não mostra eventos de sistema.

## Fora do escopo (levantado, não alterado)
- Anotações manuais do lead (`channel='research'`, `type='sent'`, `metadata.is_note`) ainda contam como envio em
  Relatórios (Contactados, mensagens por SDR) e no tempo de resposta.
- Listas `activity_total` e `activity_today` (`fetch-drilldown-data.ts`).
- A lista aberta pelo card "Contactados" conta eventos e o card conta leads: os números podem diferir.
- Função SQL `get_conversion_universe` (`has_sent` sem filtro de canal).
- "Leads Trabalhados" dos relatórios segue incluindo qualquer interação, inclusive de sistema.
- Leituras sem paginação nas telas de cadência e relatórios (anterior a esta mudança).

## Testes
`src/lib/utils/real-send.test.ts` (13; com a regra desligada 12 falham, o que passa é o controle "com envio real
não avisa"). Suíte: 6239 ok, 114 pulados (uma rodada falhou no teste instável já conhecido de
`CloserCalendarControls`, que passou sozinho e na rodada seguinte). `typecheck` e `eslint` dos arquivos mexidos ok.
`build` (variáveis fictícias) rodou antes dos 3 pontos finais.

## File List
- `src/lib/utils/real-send.ts` (novo)
- `src/lib/utils/real-send.test.ts` (novo)
- `src/features/cadences/actions/fetch-auto-email-metrics.ts`
- `src/features/cadences/actions/fetch-cadence-performance.ts`
- `src/features/cadences/actions/fetch-step-ab-metrics.ts`
- `src/features/reports/actions/fetch-reports.ts`
- `src/features/reports/reports.contract.ts`
- `src/features/reports/utils/metrics.ts`
- `src/features/reports/utils/metrics.test.ts`
- `src/features/reports/services/statistics.service.ts`
- `src/features/reports/services/statistics.service.test.ts`
- `src/features/statistics/services/cadence-analytics.service.ts`
- `src/features/statistics/services/step-analytics.service.ts`
- `src/features/statistics/services/__tests__/step-analytics.service.test.ts`
- `src/shared/actions/fetch-drilldown-data.ts`
- `src/shared/actions/__tests__/fetch-drilldown-data.test.ts`
- `src/features/cadences/actions/stale-cadence-alert.ts`
- `src/features/leads/actions/fetch-lead-enrollment.ts`
- `docs/stories/enviados-sem-eventos-de-sistema.story.md` (novo)

## Change Log
- 2026-12-01: implementado (Forge).
- 2026-12-01: 3 pontos do Sentinela aprovados pelo Vini (alerta de cadência parada, cartões do lead,
  atividades por SDR) e nome do teste da lista "Contactados" corrigido.
