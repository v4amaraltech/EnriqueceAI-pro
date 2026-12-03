# Retorno na agenda — base (Fase 3, PR-A1)

## Status
InReview

## Contexto
Fase 3 do plano: todo retorno agendado vira evento no Google Agenda do SDR e some quando é cancelado. O desenho completo
(PR-A1 + PR-A2) está no relatório do Atlas (`atlas-fase3-desenho.md`). Este PR-A1 é só a BASE, sem mexer em nada
protegido: a coluna nova e as duas opções que o `calendar.service` ainda não tinha.

## Autorização
Vini: "Sim, coluna nova e as duas pastas" (coluna nova no banco; `activities` e `calls` só nos arquivos do desenho,
**no PR-A2**). Este PR não toca em `activities`, `calls`, `webphone` nem `contact-engine`.

## O que muda
1. **Migration** `supabase/migrations/20261202100000_scheduled_activities_calendar_event_id.sql` (exatamente a do
   desenho): coluna `scheduled_activities.calendar_event_id text` (null = sem evento), `CHECK` do formato do id do Google
   (`^[a-v0-9]{5,1024}$`), dois índices parciais (retornos pendentes sem evento; cancelados que ainda têm evento) e
   comentário. Checklist (`dev-checkpoints.md`, checkpoint 1): `BEGIN/COMMIT`, `IF NOT EXISTS`/bloco `DO` idempotentes,
   timestamp de 14 dígitos único (o último na main é `20261201130000`), sem enum novo, tabela já tem RLS
   (`user_org_id()`) e o gatilho `set_updated_at`. **NÃO foi aplicada no banco.**
2. **`calendar.service.ts`**:
   - `CreateEventInput.sendUpdates?: 'all' | 'none'` (padrão `'all'`), usado em `createCalendarEvent` (inclusive com
     Meet) e `updateCalendarEvent`. Reunião continua EXATAMENTE igual por padrão.
   - `deleteCalendarEvent(conn, id, { sendUpdates?, notFoundOk? })`: `sendUpdates` padrão `'all'`; `notFoundOk: true`
     trata 404 como sucesso (410 já era). Sem a opção, 404 continua sendo erro, como antes. Chamadas de 2 argumentos
     (reunião) não mudam.

## Correção do `CHECK` (02/12)
O `CHECK` original usava `{5,1024}`; o Postgres só aceita repetição até 255, então **toda gravação do id falhava**.
Corrigido em produção (aprovado pelo Vini) e no repositório em
`20261202120000_fix_scheduled_activities_calendar_event_id_check.sql` (formato por regex, tamanho por `char_length`).
`tests/scripts/migration-regex-repetition.test.ts` barra repetição acima de 255 em migrations.

## `gen:types`
**NÃO foi rodado** (exige a coluna no banco). Ordem: o Vini aprova → aplicamos a migration → roda `pnpm gen:types`
(commit separado `chore(types): regenerate`). O código do PR-A2 só usa a coluna `calendar_event_id` depois disso; até lá o
`types.ts` não a conhece (a `from()` do projeto é frouxa, mas o PR-A2 deve esperar a regeneração).

## Decisões padrão do Vini (valem para o PR-A2)
- Flag `callback_calendar_sync_v1` só para a V4 primeiro.
- Retornos criados pelo sistema (no-show, conferência de reunião; `kind='return'`) também viram evento.
- Eventos órfãos já existentes: só LISTAR (script somente leitura), nada é apagado.

## Testes
`calendar.service.test.ts`: `sendUpdates` padrão `all` em criar (com e sem Meet), atualizar e apagar; `none` quando
pedido (e sem convidados); `notFoundOk` com 404 (sucesso), 404 sem a opção (erro), 410 (sucesso), 500/403 (erro).
Os testes da reunião (`schedule-meeting`, `calendar-events`) seguem passando sem alteração.

## Como voltar
Reverter o PR. Se a migration já tiver sido aplicada, a coluna pode ficar (null não atrapalha); remover só com o SQL
comentado no topo da migration, com autorização.

## File List
- `supabase/migrations/20261202100000_scheduled_activities_calendar_event_id.sql` (novo, NÃO aplicado)
- `src/features/integrations/services/calendar.service.ts` (+ teste)
- `supabase/migrations/20261202120000_fix_scheduled_activities_calendar_event_id_check.sql` (correção)
- `tests/scripts/migration-regex-repetition.test.ts`
- `docs/stories/retorno-agenda-base.story.md`

## Change Log
- 2026-12-02: PR-A1 implementado (Forge).
- 2026-12-02: correção do `CHECK` do id do evento (Forge).
