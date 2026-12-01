# Handoff — 01/12/2026 — Card "Ligações p/ agendar 1 reunião"

Escrito às ~14:50 (BRT), atualizado às ~17:00. Produção do card em `3c4667e`; `main` em `54ffb34`.

## 1. Card trocado na seção "SDR selecionado" — NO AR

Feito em duas entregas no mesmo dia:

- **PR #713** (squash `5af2646`, no ar 14:43): "Conectada p/ Marcada" (marcadas ÷ conectadas, em %) virou "Conexões p/ agendar 1 reunião" (conectadas ÷ marcadas).
- **PR #715** (squash `3c4667e`, mesclado 16:12, no ar 16:18): a pedido do usuário, a conta passou a usar **todas as ligações**, atendidas ou não.

**Como fica agora**
- Vale para o /dashboard e para o Cockpit (os dois usam `SdrPaceSection`).
- Nome: **"Ligações p/ agendar 1 reunião"**.
- Valor = total de ligações no mês ÷ reuniões marcadas no mês, em número inteiro.
- Meta = meta de ligações ÷ meta de marcadas. Exemplo do usuário: 1.800 ÷ 16 = 112,5, que aparece como **113**. Não existe meta própria.
- **Quanto menor, melhor.** A cor usa meta ÷ real, com os mesmos cortes das outras taxas (`getRateStatus`: ≥110% verde, ≥100% na meta, ≥70% amarelo, abaixo disso vermelho).
- Rodapé: "melhor que a meta", "na meta" ou "pior que a meta".
- **Sem reunião marcada no mês:** mostra "—". Fica vermelho com "nenhuma marcada" quando houve ligações, e neutro quando não houve nenhuma.
- Sem migration; só tela.

**Arquivos**
- `src/features/dashboard/utils/sdr-pace.ts`: função `buildPerUnitKpi(ligações, marcadas, metaLigações, metaMarcadas)`. `buildRateKpi` continua sendo usada no card "% de Conectadas".
- `src/features/dashboard/components/PaceKpiCard.tsx`: prop opcional `rateFooter` (#713).
- `src/features/dashboard/components/SdrPaceSection.tsx`: card, texto de ajuda e formato inteiro.
- Testes: `sdr-pace.test.ts` e `SdrPaceSection.test.tsx`.

## 2. Conferido

- Testes da área do dashboard: 298 passam. Lint e typecheck limpos. CI dos dois PRs verde.
- Na tela de produção, depois do #715, com o Giovanni Olivieri selecionado:
  - **Dezembro:** 114 / 113 (114 ligações ÷ 1 marcada; meta 1.800 ÷ 16), amarelo, 99%, "pior que a meta".
  - **Novembro:** 552 / 133 (2.762 ÷ 5; meta 2.000 ÷ 15), vermelho, 24%, "pior que a meta".
- Voltar para "conexões": reverter o PR #715. Voltar para o card antigo em %: reverter #715 e #713.

## 3. Handoffs e arrumação do repositório

- Os dois PRs do card saíram de ramos novos criados a partir da `main` (`feat/dashboard-conexoes-por-reuniao` e `feat/dashboard-ligacoes-por-reuniao`).
- Handoffs levados para a `main`, cada um num PR só de documentação:
  - **#716** (`bfee826`, 16:40): este handoff;
  - **#717** (`54ffb34`, 16:51): `2026-12-01-fase0-desligamento-e-bloqueio.md`, que estava solto sem commit.
- A pasta local voltou para a `main` atualizada (`54ffb34`).
- O ramo antigo `feat/marcar-por-cima-closer-ocupado` (PR #681 já mesclado) foi **apagado**, local e no GitHub. Antes, conferi arquivo por arquivo que tudo dele já estava na `main`. A ponta era `e167b88d`, caso precise recuperar.

## 4. Para saber

- Continuam soltas na `main` local, sem commit: `cockpit-leads.service.ts`, `portfolio-period.ts` (com o teste), `AGENTS.md`, `next-env.d.ts` e `supabase/.temp/cli-latest`. São de outra tarefa e não foram mexidas aqui.
- Também continua solto o rascunho `src/app/docs/dev-preview-motor/page.tsx`, que faz o `pnpm typecheck` local acusar 1 erro. Não faz parte desta mudança.

## 5. Falta

- Nada desta entrega.
