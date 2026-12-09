# Story: Governança de dados para pré-vendas

**Status:** Draft
**Origem:** plano de governança de dados (inventário em `plano-sdr/atlas-governanca-inventario.md`, decisões do Vini de 09/12/2026).

## Objetivo
Impedir que a pré-venda (role `sdr`, o closer inclusive) altere ou apague dados que só o gestor deve controlar, sem quebrar nenhuma rotina do sistema.

## Etapas
- [x] **Etapa 1 — Travar Origem e Sub-origem.** Só o gestor MUDA `leads.lead_source` e `leads.canal` quando o lead já tem valor; a pré-venda pode preencher campo vazio.
  - [ ] Etapa 2 — Exclusões (`DELETE`) em `leads`, `cadence_enrollments` e `interactions` só para o gestor; antes, migrar "Remover inscrição" e "Cancelar reunião" do SDR para fluxos que não dependem de DELETE.
  - [ ] Etapa 3 — Exclusão de lead de fato (`deleted_at`): SDR não marca `deleted_at`; `archiveLead` exige gestor.
  - [ ] Etapa 4 — (a definir pelo plano; não detalhada aqui).

## Etapa 1 — critérios de aceite
- [x] SDR com login de usuário não muda um valor JÁ PREENCHIDO de Origem/Sub-origem (banco recusa com erro 42501; app recusa antes). Apagar um valor preenchido também é mudança.
- [x] SDR pode PREENCHER Origem/Sub-origem quando o valor atual é vazio (NULL ou string vazia) — decisão do Vini de 09/12, para não travar campo obrigatório de reunião/ganho.
- [x] Gestor (`is_manager()`) muda normalmente.
- [x] Rotinas do sistema (`auth.uid()` nulo: service role, cron, webhooks) continuam livres.
- [x] INSERT continua livre (a pré-venda escolhe ao criar/importar).
- [x] Regravar o valor igual ao atual não conta como mudança.
- [x] Mensagem amigável: "Somente o gestor pode alterar Origem ou Sub-origem."
- [x] Na ficha, o não-gestor vê só de leitura, com a dica "Somente o gestor altera", o campo (Origem ou Sub-origem) que já tem valor; o vazio continua editável.
- [x] Chave de desligar: `app_flags` `lead_origin_guard` com `enabled = false` desliga a trava no banco, no app (`update-lead.ts`) e na tela (linha ausente ou `true` = trava ligada; falha de leitura no app = travado). A migration não cria a linha. A tela recebe a chave pelo `OrganizationProvider`, montado no layout do servidor (sem Server Action).
- [x] Tentativa barrada registrada em `audit_log` (`lead.origin_change_blocked`, só nomes de campos), feita pelo app.

## Decisões e limites
- **Auditoria no app, não no trigger:** o `RAISE EXCEPTION` desfaz a transação inteira, inclusive um INSERT em `audit_log` feito pelo trigger. O app grava o registro ao recusar (camada app) ou ao tratar o 42501 do trigger (camada db). Uma chamada direta à API com o login do SDR, sem passar pelo app, é barrada mas não deixa registro.
- **Comparação no app:** valor igual ao atual ignora caixa, acento e espaços ("apollo" = "Apollo"); não há normalizador de `canal` no app (o `a00_ontology_canal` é só do banco), então um apelido que a ontologia não reconhece passa no app e o banco decide (42501 → mensagem amigável).
- A chave é lida a cada tentativa de mudança barrável (sem cache) e uma vez por navegação no layout (leitura por chave primária).
- **Ordem de subida recomendada:** app antes da migration.
- O trigger se chama `zz_guard_lead_origin` para rodar depois de `a00_ontology_canal` (que normaliza o `canal`).
- O 42501 só vira a mensagem da trava se o texto do erro for o do trigger; outros 42501 (RLS) seguem com a mensagem genérica.
- Lead legado com Origem fora do padrão: o SDR não corrige, só o gestor. Avisar o time.
- Gestor suspenso é tratado como SDR por `is_manager()`.
- n8n e scripts externos não foram verificados: se usarem o login de um SDR (e não service role), passam a falhar.

## Plano de teste
- Vitest: `update-lead.test.ts`, `LeadInfoPanel.origin-guard.test.tsx`, `utils/origin-guard.test.ts`, `services/lead-origin-guard-flag.test.ts`.
- Manual (não aplicar em produção): `plano-sdr/forge-etapa1-teste-manual.sql` (sete cenários, termina em `ROLLBACK`).

## File List
- `supabase/migrations/20261209100000_guard_lead_origin_update.sql`
- `src/features/leads/actions/update-lead.ts` (+ `update-lead.test.ts`)
- `src/features/leads/utils/origin-guard.ts` (+ teste), `src/features/leads/services/lead-origin-guard-flag.ts` (+ teste)
- `src/features/auth/components/OrganizationProvider.tsx`, `src/app/(app)/layout.tsx` (levam a chave à tela)
- `src/features/leads/constants/lead-origin-guard.ts`
- `src/features/leads/components/LeadInfoPanel.tsx` (+ `LeadInfoPanel.origin-guard.test.tsx`)

## Change Log
| Data | Mudança |
|------|---------|
| 09/12/2026 | Etapa 1 implementada (aguardando revisão; migration não aplicada). |
| 09/12/2026 | Ajustes após o Sentinela: preencher vazio passa; app e tela leem `lead_origin_guard`. |
