# Handoff — Power Dialer: sem card "Preferências" e "Leads fora da fila" com a regra da fila (06/11/2026)

## O que foi feito
1. **Card "Preferências" removido** da barra lateral do Power Dialer (aba Atividades). Os cards "Leads fora da fila" e "Leads na fila" subiram, sem espaço vazio.
   - A janela "editar" (`DialerPreferencesDialog`) deixou de ser aberta pela tela. O arquivo continua no projeto, sem uso. Os valores salvos em `organization_call_settings` seguem valendo.
2. **"Leads fora da fila" agora usa a mesma regra da fila.**
   - Antes, `fetchDialerStats` fazia uma consulta própria com outra regra. Contava só a etapa ATUAL de ligação, olhava só `leads.telefone` e não excluía cadências da IA. Em 06/11, na visão do gestor, o card via 32 leads enquanto a fila via 124 (a fila tem limite de 100).
   - Agora `fetchDialerQueueWithStats()` monta a fila e conta, ao mesmo tempo, os leads sem telefone e os que atingiram o limite diário. "Total disponível" é igual ao tamanho da fila.
   - A página `/atividades` faz uma consulta a menos. `fetchDialerStats` só repassa esses números.
   - "Snooze ativo" continua 0, porque o recurso não existe.

## Arquivos
- `src/features/activities/components/DialerSidebar.tsx`
- `src/features/activities/components/PowerDialerIdleLayout.tsx`
- `src/features/activities/components/PowerDialerTab.tsx`
- `src/features/activities/components/PowerDialerTab.test.tsx`
- `src/features/activities/actions/fetch-dialer-queue.ts`
- `src/features/activities/actions/fetch-dialer-queue.test.ts` (novo)
- `src/features/activities/actions/fetch-dialer-stats.ts`
- `src/app/(app)/atividades/page.tsx`

## Verificação
- `pnpm typecheck` ok. O lint dos arquivos acima está limpo. 223 testes de `src/features/activities` passam.
- A tela não foi aberta no navegador, porque ela pede login.

## Pendente
- **Nada commitado.** A branch atual é `fix/kommo-orphans-leadids`, que não tem relação com esta mudança e ainda tem outras alterações soltas (billing, seed, migrations de 19/out). Antes de commitar, levar só os 8 arquivos acima para uma branch própria a partir da `main`.
- Se o PR #511 (Power Dialer em rodadas, 3x/dia) mudar a regra da fila, conferir se a contagem continua batendo.
