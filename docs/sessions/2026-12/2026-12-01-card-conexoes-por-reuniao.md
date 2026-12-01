# Handoff — 01/12/2026 — Card "Ligações p/ agendar 1 reunião"

Escrito às ~14:50 (BRT), atualizado às ~16:30. Produção em `3c4667e`.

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

## 3. Para saber

- Os dois PRs saíram de ramos novos criados a partir da `main` (`feat/dashboard-conexoes-por-reuniao` e `feat/dashboard-ligacoes-por-reuniao`).
- A pasta local continua no ramo `feat/marcar-por-cima-closer-ocupado`, cujo PR (#681) já foi mesclado. Ele tem o commit local `cabdc85f` com o conteúdo do #713: **não abrir PR a partir desse ramo.**
- As mudanças soltas do cockpit nesse ramo (`cockpit-leads.service.ts`, `portfolio-period.ts` e o teste) são de outra tarefa e ficaram de fora.
- Nesse ramo, o `pnpm typecheck` acusa 1 erro em `src/app/docs/dev-preview-motor/page.tsx`. Esse arquivo de rascunho já estava solto no projeto e não faz parte desta mudança.

## 4. Falta

- Nada desta entrega.
