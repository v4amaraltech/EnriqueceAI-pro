# Lista com motivo e fit (Fase 6, opção 2)

**Status:** InReview

## Objetivo
Guardar por que o lead está na lista, calcular o fit na entrada e deixar a fila de tarefas do Cockpit priorizar os melhores.

## Critérios de aceite
- [x] CSV: colunas "Motivo da escolha" e "Fonte da lista" (pelo nome, sem ligar para acento, caixa ou "_") vão para os campos personalizados que a organização já tem com esses nomes. Nada é criado.
- [x] Sem o campo, com tipo que não é texto/lista, ou com valor fora das opções: o lead entra e o resumo da importação avisa.
- [x] "Fonte da lista" só deixa de ser a origem do lead quando o campo personalizado existe e aceita o valor (decisão por linha). Sem campo, tipo errado, opção inválida ou falha de leitura: segue virando origem, exatamente como antes.
- [x] Fit calculado ao criar e ao importar (CSV e Apollo) pelo serviço existente; sem regra na organização, nada muda; falha não derruba o cadastro.
- [x] Fila de tarefas do Cockpit ordena por tier e depois fit só com `cockpit_fit_order_v1` (linha ausente = desligada; a flag não é criada aqui). Desligada ou com falha: ordem de sempre.
- [x] Com a chave ligada, retorno/tarefa agendada, atrasada e inbound não saem do lugar; passos do mesmo lead seguem juntos.

## Decisões
- Ordem: Enterprise, Large, Medium, Small, Tiny, sem tier, "Não ICP"; empate pelo fit. Tier primeiro porque a base antiga não tem fit.
- A ordem vale para a aba Tarefas do Cockpit. O discador (motor) e a tela de Atividades não mudam.

## Fora do escopo / limites
- Conferido em prod (só leitura, pelo Orquestrador): a V4 não tem hoje os dois campos nem regra de fit. Até serem criados, a importação e o fit não mudam nada para ela.
- Leads que já existiam não são atualizados na reimportação.
- Entrada pela API (inbound) não calcula fit.
- Sem migration. `activities`, `calls`, `webphone`, `contact-engine` e `supabase` sem mudança (só import).

## Voltar
Tirar a organização/usuário da flag; reverter o PR.

## File List
- `src/features/leads/utils/list-fields.ts`, `utils/csv-parser.ts` (+ teste)
- `src/features/leads/services/list-fields.service.ts`, `apply-fit-score.service.ts`
- `src/features/leads/actions/import-leads.ts` (+ teste), `import-apollo-leads.ts` (+ teste), `create-lead.ts` (+ teste)
- `src/features/leads/components/ImportReport.tsx` (+ teste)
- `src/features/cockpit/utils/fit-order.ts`, `services/fit-order.service.ts` (+ teste), `src/app/(app)/cockpit/page.tsx`
