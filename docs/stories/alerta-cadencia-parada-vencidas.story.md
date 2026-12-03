# Story: Alerta de "cadência parada" só quando há inscrição vencida

## Status
InReview

## Problema
O alerta olhava só "teve envio nos últimos 3 dias corridos?" e "tem inscrição ativa?". Uma cadência com
a única inscrição esperando o próximo passo (ex.: passo 6 vencendo em 07/12) era avisada como parada.

## Regra
Avisa **só** quando as duas coisas são verdade:

1. há inscrição ativa **vencida há 2 dias úteis ou mais**; e
2. a cadência não teve **nenhuma atividade real** hoje nem nos últimos 3 dias úteis.

- **Dia útil:** seg–sex fora dos feriados do motor (lista nacional + tabela `business_holidays`), horário de Brasília.
- **Contagem do atraso:** dias úteis depois do dia do vencimento, até hoje inclusive. Venceu segunda → conta na quarta.
  Vencimento em fim de semana ou feriado vale a partir do dia útil seguinte.
- **Atividade real:** qualquer `type` (inclusive `failed`), com `channel` diferente de `system`, ligada à cadência.
- **`next_step_due` vazio** em inscrição ativa: conta como vencida (motor e fila só pegam inscrição com data,
  então ela nunca anda sozinha). O texto do aviso diz quantas estão sem data.
- **Cadência excluída** (`deleted_at` preenchido, mesmo com status `active`): não é avaliada.
- **Dia não útil** (fim de semana ou feriado do motor): a rotina não avisa nada. O que continuar parado sai
  no próximo dia útil.
- **Mantido:** no máximo 1 aviso por cadência por dia, só para gestores, mesmo horário da rotina.
- **Falha de leitura** (atividade ou inscrições): não avisa; registra o erro e segue para a próxima cadência.

## Critérios de aceite
- [x] Inscrição com próximo passo no futuro não gera aviso
- [x] Vencida há 2 dias úteis ou mais sem atividade gera aviso; 1 dia útil não
- [x] Atividade real recente (qualquer tipo) segura o aviso; evento de sistema não
- [x] Fim de semana e feriado não contam
- [x] Sem inscrição ativa não avisa; dedup diário mantido
- [x] Cadência excluída não avisa
- [x] Execução em fim de semana ou feriado não avisa
- [x] Lê todas as inscrições (paginado)

## Fora do escopo
- Aviso por inscrição atrasada (opção 3 do desenho).
- Ligações do Cockpit não avançam passo de cadência; continuam sem contar como atividade da cadência.
- Lead excluído (soft delete) com inscrição ativa vencida ainda conta, como antes contava como inscrição ativa.

## Riscos conhecidos
- **MÉDIO-2: "qualquer type" conta como atividade.** Um e-mail aberto, ou um `failed` repetido, pode segurar
  o aviso de uma cadência travada. Decisão do Vini mantida (opção 1). Revisar se aparecer cadência travada
  sem aviso.
- **B4: acoplamento com o Cockpit.** Os feriados vêm de `loadMotorHolidays`, em
  `cockpit-auto-dial.service.ts`; mudança lá afeta este alerta.
- **B5: dedup com erro de leitura.** Se a consulta de avisos já enviados falhar, o erro não é tratado e o
  aviso do dia pode sair repetido (comportamento anterior, não alterado).
- **B6: custo de consultas.** Por cadência ativa: 1 leitura da última atividade, as páginas de inscrições
  ativas e, se parada, 1 leitura de dedup. A rota tem limite de 60 s; rever se o número de cadências ou de
  inscrições crescer muito.

## Como medir (só leitura, só contagens)
Aproximação em dias corridos; em semana sem feriado, de quarta a sexta, fica próxima da regra.

```sql
with s as (
  select c.id,
    exists(select 1 from cadence_enrollments e where e.cadence_id = c.id and e.status = 'active'
           and (e.next_step_due is null or e.next_step_due < now() - interval '2 days')) as tem_vencida,
    not exists(select 1 from interactions i where i.cadence_id = c.id and i.channel <> 'system'
           and i.created_at >= now() - interval '3 days') as sem_atividade
  from cadences c where c.status = 'active' and c.deleted_at is null
)
select count(*) as ativas, count(*) filter (where tem_vencida and sem_atividade) as avisaria from s;
```

Avisos enviados por dia:

```sql
select date_trunc('day', created_at at time zone 'America/Sao_Paulo') as dia,
       count(distinct metadata->>'cadence_id') as cadencias
from notifications
where metadata->>'alert_type' = 'stale_cadence' and created_at >= now() - interval '14 days'
group by 1 order by 1;
```

Na conferência de 02/12 (desenho do Atlas), a regra antiga avisava 1 cadência e a nova, nenhuma.

## Como voltar
Reverter o PR. Não há migration, flag nem mudança de rotina agendada.

## File List
- [x] `src/features/cadences/services/stale-cadence.logic.ts` (novo)
- [x] `src/features/cadences/services/stale-cadence.logic.test.ts` (novo)
- [x] `src/features/cadences/actions/stale-cadence-alert.ts`
- [x] `src/features/cadences/actions/stale-cadence-alert.test.ts` (novo)
- [x] `src/lib/utils/real-send.test.ts` (dado de teste: `next_step_due` explícito e relógio fixo)
- [x] `docs/stories/alerta-cadencia-parada-vencidas.story.md` (novo)

## Change Log
| Data | Mudança |
|------|---------|
| 02/12/2026 | Implementação da regra nova (opção 1 do desenho). |
| 02/12/2026 | Ressalvas da revisão: cadência excluída fora da avaliação; sem aviso em dia não útil; riscos MÉDIO-2 e B4–B6 registrados. |
