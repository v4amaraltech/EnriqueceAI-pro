# Retorno na agenda — sincronização (Fase 3, PR-A2)

## Status
InReview

## Contexto
Continuação de `retorno-agenda-base.story.md` (PR #722: coluna `scheduled_activities.calendar_event_id`, `sendUpdates` e
`notFoundOk` no `calendar.service`). Aqui o retorno agendado passa a ter UM evento no Google Agenda do SDR, que acompanha o
adiamento e some quando o retorno é cancelado.

## Autorização
Vini ("Sim, coluna nova e as duas pastas"): alterar **somente** `activities/actions/schedule-activity.ts`,
`activities/actions/complete-scheduled-activity.ts` e `calls/services/schedule-callback.service.ts` (+ testes deles). Nada em
`webphone` nem `contact-engine`. Padrões adotados: chave `callback_calendar_sync_v1` só para a V4 primeiro; retornos do
sistema também viram evento; eventos órfãos antigos só listar (não apagar).

## Regras críticas (achados do Sentinela no PR-A1)
- **R1** `schedule-activity` já criava evento para TODO retorno (id aleatório, `sendUpdates=all`, sem guardar o id). Com a
  chave ligada o caminho novo SUBSTITUI o antigo (nunca soma: seria 2 eventos por retorno).
- **R2** O evento novo é sempre `sendUpdates='none'` e sem convidados (criar, alterar e apagar).
- **R3** Com a chave DESLIGADA o caminho manual fica EXATAMENTE como hoje: não lê nem grava `calendar_event_id`, não muda id
  nem `sendUpdates`. A coluna só é lida/escrita com a chave LIGADA, e com a coluna ausente (42703) é falha segura: log,
  retorno intocado, sem lançar; no caminho manual cai de volta no evento antigo (o SDR ainda ganha o evento).
- **R4** Falha do Google NUNCA desfaz o retorno.
- **R5** A coluna não está em `types.ts` (o `gen:types` roda depois da migration aplicada, em commit separado): o código usa o
  `from()` frouxo do projeto e `types.ts` não foi editado.

## O que muda
- `integrations/services/callback-calendar-flag.ts` (novo): `callback_calendar_sync_v1` (`allow_org_ids`; ausente/erro =
  desligada).
- `integrations/services/callback-calendar-sync.service.ts` (novo):
  - `returnEventId(id)` = `'ret'` + id sem hífens (base32hex válido, casa com o CHECK da coluna);
  - `syncReturnEvent(db, id)`: cria (id determinístico, 409 = "já existe" e só guarda o id) ou, se já há id, faz PATCH;
    apagado no Google (404/410/cancelado) é recriado com `<id>r1`, `r2`… (o id apagado não pode ser reutilizado); só retorno
    PENDENTE e `kind='return'`; sem Google conectado = `skipped_no_google`; título/descrição como hoje, 15 min, BRT, sem
    telefone nem e-mail do lead; `extendedProperties.private = { scheduled_activity_id, source: 'enriqueceai_return' }`;
  - `removeReturnEvent(db, id)`: apaga com `{ sendUpdates:'none', notFoundOk:true }` e zera a coluna (sem Google agora,
    mantém a coluna para a rotina tentar de novo);
  - `runCallbackCalendarSync(db, now, { limit })`: remove o evento dos CANCELADOS e cria o dos PENDENTES sem evento (não
    vencidos há mais de 1 h), só nas orgs com a chave, com teto de **10 operações no Google por rodada** (quem não chama o
    Google, como SDR sem conexão, não gasta operação). Concluído/expirado: o evento fica (histórico do dia).
  - Nenhuma dessas funções lança.
- `app/api/workers/sync-callback-calendar/route.ts` (novo): `verifyCronSecret`/`verifyServiceRole`, responde
  `{created, updated, removed, skipped_no_google, failed, column_missing}`. **O job do pg_cron NÃO foi criado** (SQL autorizado
  depois; sugestão do desenho: `8-59/10 * * * *`, timeout 15 s).
- `schedule-activity.ts` (🔒 autorizado): com a chave, anota os retornos substituídos que têm evento (e os apaga depois de
  cancelá-los) e cria o evento novo por `syncReturnEvent` em vez do caminho antigo; `calendarFailed` continua no retorno.
  Chave desligada: nada muda.
- `complete-scheduled-activity.ts` (🔒 autorizado): `postponeScheduledActivity` com a chave faz o PATCH do evento no horário
  novo depois de gravar o adiamento (melhor esforço).
- `schedule-callback.service.ts` (🔒 autorizado): o retorno da IA cria o evento (com a chave; melhor esforço, nunca lança) e
  apaga o dos substituídos; o cancelamento dos anteriores **passa a filtrar `.eq('org_id', orgId)`** (antes só filtrava o
  lead); comentário "não cria evento" atualizado.

## Ajustes da revisão do Sentinela (M1, M2, B1)
- **M1 — corte por data (retornos antigos não ganham 2º evento).** Retorno criado ANTES de a chave ligar já tem evento antigo
  (id aleatório, não guardado). Agora só retorno com `created_at >= corte` entra na sincronização (rotina e `syncReturnEvent`,
  inclusive o adiar). Retorno anterior ao corte segue como hoje (evento antigo, sem sync); no caminho manual, `skipped_old`
  volta ao caminho antigo; o retorno da IA simplesmente não cria evento. **Onde fica o corte:** no campo `note` da PRÓPRIA
  linha da chave em `app_flags`, formato **exato** `since=2026-12-03T12:00:00-03:00`. Escolhido por ser a opção mais simples: um único
  `INSERT`/`UPDATE` liga a chave e fixa o corte (atômico), sem migration, sem deploy e visível no banco; variável de ambiente
  exigiria redeploy no Coolify e não deixa a data registrada no banco. **Sem corte válido a sincronização NÃO age em retorno
  nenhum** (falha segura); a remoção do evento de cancelado segue funcionando. Ao ligar, definir o corte como o instante da
  ligação, por exemplo:
  `INSERT INTO app_flags (key, enabled, allow_org_ids, note) VALUES ('callback_calendar_sync_v1', false, '{<V4>}', 'since=2026-12-03T12:00:00-03:00' /* instante da ligação, ISO com fuso */)`.
- **M2 — a fila não trava.** A rotina filtra NO SQL: só orgs da chave (`allow_org_ids`; ou todas se `enabled`), só SDRs com
  `calendar_connections.status='connected'` (consulta em lotes de 50 usuários), só retornos a partir do corte e só itens cujo
  `updated_at` tem mais de 10 minutos. Item que falha tem o `updated_at` renovado e só volta à fila 10 min depois. Assim org
  sem chave, SDR sem Google, cancelado de SDR desconectado e erro persistente do Google não ocupam a janela dos outros.
  O teto de 10 operações no Google por rodada continua.
- **B1 — org da sessão.** `postponeScheduledActivity` passa a `orgId` da sessão para `syncReturnEvent`, que lê o retorno com
  `.eq('org_id', orgId)`: o UUID de um retorno de outra org não é ressincronizado.

### Formato do corte (estrito)
`since=` + ISO 8601 COMPLETO COM FUSO, exatamente assim: `since=2026-12-03T12:00:00-03:00` (também vale `...Z` ou
`...+hh:mm`; segundos e frações são opcionais). Regex: `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$`, e a
data tem que existir de verdade. **Qualquer outro formato = corte inválido = NADA é sincronizado** (falha segura). Exemplos
que NÃO valem: `since=1`, `since=2026`, `since=03/12/2026` (o JS leria como 12/mar), `since=2026-12-03T12:00:00` (sem fuso:
usaria a hora do servidor), `since=2026-12-03`, `since=2026-02-31T12:00:00Z`, `since=2026-12-03T24:00:00Z`. O `new Date()`
livre aceitaria vários deles e deixaria o corte no passado, dando 2º evento aos retornos antigos.

### Outras garantias
- Data de criação ilegível (`created_at` nula ou inválida) PULA o retorno (`!(>= corte)`), não passa.
- Item que volta `skipped_no_google` (conexão marcada como conectada mas sem token utilizável) também espera 10 minutos (renova
  `updated_at`), como o que falha; senão mais de 100 deles no topo travariam os de trás. A renovação filtra também o `org_id`
  do item.

## Ordem de deploy
1. Aprovar e aplicar a migration `20261202100000_scheduled_activities_calendar_event_id.sql` (PR #722; fora do repo, só com
   autorização).
2. `pnpm gen:types` (commit separado `chore(types): regenerate`).
3. Este PR.
4. Criar o job do pg_cron `sync-callback-calendar` (SQL autorizado) e só então ligar a chave para a V4
   (`INSERT` em `app_flags` com `enabled=false`, `allow_org_ids = {V4}` e `note = 'since=2026-12-03T12:00:00-03:00' (instante da ligação, ISO com fuso)`).
Antes do passo 1 o código é seguro mesmo assim: a chave nasce desligada, e ligada sem a coluna ele não quebra.

## Como medir (somente leitura; V4 no lugar de `:org_id`)
```sql
-- A) Retornos futuros com e sem evento, por dono com/sem Google (meta: 100% dos com Google)
select (cc.status = 'connected') sdr_com_google, count(*) pendentes_futuros,
       count(*) filter (where sa.calendar_event_id is not null) com_evento
from scheduled_activities sa
left join calendar_connections cc on cc.user_id = sa.user_id and cc.org_id = sa.org_id
where sa.org_id = :org_id and sa.kind = 'return' and sa.status = 'pending' and sa.scheduled_at > now()
group by 1;

-- B) Cancelados que ainda têm evento (meta: 0 depois de 15 min)
select count(*) from scheduled_activities
where org_id = :org_id and status = 'cancelled' and calendar_event_id is not null and updated_at < now() - interval '15 minutes';

-- C) Retornos da IA com evento (meta: 100% dos SDRs com Google)
select count(*) total, count(*) filter (where sa.calendar_event_id is not null) com_evento
from scheduled_activities sa
join calls c on c.org_id = sa.org_id and c.metadata->'ai_outcome'->>'scheduled_activity_id' = sa.id::text
where sa.org_id = :org_id and sa.created_at > now() - interval '7 days';

-- D) Sem evento há mais de 30 min, dono com Google (alerta)
select count(*) from scheduled_activities sa
join calendar_connections cc on cc.user_id = sa.user_id and cc.org_id = sa.org_id and cc.status = 'connected'
where sa.kind = 'return' and sa.status = 'pending' and sa.scheduled_at > now()
  and sa.calendar_event_id is null and sa.created_at < now() - interval '30 minutes';
```
Mais a resposta da rotina (`created/updated/removed/failed`) no log a cada 10 min.

## Como voltar
1. Tirar a org de `callback_calendar_sync_v1` (o caminho manual volta ao comportamento antigo e a rotina para de agir).
2. Desligar o job do pg_cron (`active=false`).
3. Reverter o PR. A coluna pode ficar (null não atrapalha).

## Ressalvas conhecidas
- O alerta de "retorno sem evento por 3 rodadas" do desenho (mecanismo de robô parado) não foi ligado: fica para depois; a
  medição D cobre a conferência.
- Script de órfãos (eventos antigos sem id) e limpeza: opcional e fora deste PR; os eventos antigos ficam como estão.
- Retornos criados antes do corte seguem com o evento antigo, sem id guardado: cancelar/adiar NÃO toca nesse evento (órfão
  só listável). Eles não ganham 2º evento (corte por data).
- O corte depende de alguém preencher `note` ao ligar a chave; sem ele nada é sincronizado (falha segura, mas fácil de esquecer).
- A rotina não faz PATCH de retorno pendente cujo horário mudou por outro caminho (só adiar e criar); `updated` hoje fica
  em zero na rotina.
- A recriação de evento apagado usa o id seguinte (`r1`, `r2`…); duas rodadas concorrentes podem raramente duplicar.
- Cota do Google por usuário: estimada em dezenas por dia, não medida; o teto de 10 operações protege a rodada.

## File List
- `src/features/integrations/services/callback-calendar-flag.ts` (+ teste: corte e configuração), `callback-calendar-sync.service.ts` (+ testes)
- `src/app/api/workers/sync-callback-calendar/route.ts` (+ teste)
- `src/features/activities/actions/schedule-activity.ts` (+ `schedule-activity.calendar.test.ts`)
- `src/features/activities/actions/complete-scheduled-activity.ts` (+ `complete-scheduled-activity.calendar.test.ts`)
- `src/features/calls/services/schedule-callback.service.ts` (+ teste)
- `docs/stories/retorno-agenda-sync.story.md`

## Change Log
- 2026-12-02: PR-A2 implementado (Forge).
- 2026-12-02: ajustes M1 (corte por data), M2 (fila) e B1 (org) da revisão do Sentinela.
- 2026-12-03: corte em ISO estrito com fuso, `created_at` ilegível pula, espera também para `skipped_no_google`, `org_id` na renovação.
