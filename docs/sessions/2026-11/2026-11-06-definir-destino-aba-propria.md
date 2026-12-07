# Handoff — 06/11/2026 — "Pesquisa" na aba Retornos → "Definir destino"

## Problema
A aba **Retornos** de `/atividades` mostrava atividades de "Pesquisa". Na verdade era a tarefa automática
**"Definir destino"** (cron `cadence-limbo-alert` → `createPausedCadenceFollowups`), gravada em
`scheduled_activities` com `channel='research'` por falta de canal próprio.

## Feito
- Migration `20261106120000_scheduled_activities_kind.sql`: coluna `kind` (`return` | `limbo_followup`)
  + backfill. **Aplicada em prod** (278 linhas marcadas, 55 pendentes).
- O robô grava `kind='limbo_followup'`.
- Fila: aba própria "Definir destino (N)", rótulo com bússola, painel `LimboFollowupPanel` sem a pesquisa
  com IA, e o lembrete do cron diz "Definir destino".
- PR v4amaraltech/EnriqueceAI-pro#512 **mesclado** às 15:57 UTC (`1c871b3e`), **no ar** às 16:03 UTC.
  Worktree removido.

## Decisões
- Manter a tarefa, mas com nome e aba próprios (Vini).
- As 28 tarefas do Matheus ("Pausa manual em massa", Prospecção Fria) ficaram pendentes para ele decidir.

## Pendente
- Defeito antigo: `fetchPendingActivities` retorna antes de buscar `scheduled_activities` quando o SDR não
  tem cadência vencida, então os retornos dele somem. Proposto como sessão separada.
- Conferir a aba em produção (só foi conferida no ambiente local, com dados de prod).
