# "IA registrou: <resultado> — Desfazer" no motor do Cockpit (Fase 2, entrega 1, PR 1)

## Status
InReview

## Problema
Depois de ligação sem conversa, o motor do Cockpit já segue sozinho, mas não diz que foi a IA nem com que base, não
dá como desfazer e não deixa registro para medir o acerto.

## Decisões (Vini/Orquestrador)
- Só o PR 1 do desenho do Atlas, tudo em `src/features/cockpit/**`. O PR 2 (Power Dialer a 0,75, pastas `activities`
  e `calls`) NÃO entra.
- Flag `call_outcome_auto_v1`, escopo `allow_org_ids`, **desligada por padrão**; linha ausente em `app_flags` =
  desligada (a linha NÃO foi criada, nada foi inserido no banco). Exige o motor do Cockpit ligado.
- Sem `too_short`: só caixa postal, ninguém na linha e número que não existe, vindos da escuta ao vivo (previsão de
  máquina >= 0,85) ou do desligamento automático (`live_amd.auto_hangup` >= 0,84), sempre acima do piso de 0,75.
- Conversa de verdade e confiança baixa seguem exatamente como hoje (sem automação).

## O que muda (flag ligada para a org)
- Depois da ligação, o servidor recalcula o veredito e grava `calls.metadata.call_outcome_auto`
  (`v, source, prediction, confidence, min_confidence, attempt_no, disposition, recorded_at`). O navegador só manda o
  `callId`. Idempotente: uma ligação nunca é registrada duas vezes.
- A barra mostra `IA registrou: Caixa postal · volta para a fila` (ou `Ninguém na linha`, `Número não existe`) com o
  botão **Desfazer**. A contagem para a próxima ligação passa de 5 s para 8 s. O aviso some quando a próxima
  discagem começa.
- O que o motor grava na 3ª tentativa do dia (`sdr_disposition` e a nota padrão) vai para a chave própria
  `call_outcome_auto_written` (nunca reescreve o marcador). Na 1ª/2ª nada é gravado, como hoje.
- **Desfazer** (até 30 min depois do registro, uma vez): limpa `sdr_disposition` SÓ se ainda for o valor que o motor
  gravou (UPDATE com guarda), marca `undone_at`/`undone_by`, restaura o lead da ligação mesmo que o próximo já tenha
  sido carregado, cancela a sequência de nova tentativa e volta às ações de "conversou". Falha: toast `Não consegui
  desfazer. Registre o desfecho pela linha do tempo do lead.`; sucesso: `Desfeito. Escolha o desfecho desta ligação.`
- Flag desligada: nada muda (a action `getNextAutoDialCardAction` nem devolve o campo novo; o hook não chama o registro).

## Arquivos
- `services/call-outcome-auto-flag.ts` (novo), `utils/auto-outcome.ts` (novo, puro),
  `services/cockpit-auto-outcome.service.ts` (novo), `services/cockpit-auto-outcome-revert.ts` (novo)
- `actions/auto-dial.ts` (2 actions novas + `autoOutcome` no próximo lead), `auto-dial.types.ts`
- `services/cockpit-auto-dial-outcome.service.ts` (exporta `loadMotorCall`; completa `disposition` no marcador)
- `utils/cockpit-auto-dial-machine.ts` (eventos `undo_auto_outcome` e `countdown_seconds`)
- `hooks/use-cockpit-auto-dial.ts`, `components/CockpitAutoDialBar.tsx`
- Testes: `auto-outcome.test.ts`, `call-outcome-auto-flag.test.ts`, `cockpit-auto-outcome.service.test.ts`,
  `cockpit-auto-dial-outcome.marker.test.ts`, `auto-dial.auto-outcome.test.ts`, `cockpit-auto-dial-machine.test.ts`,
  `use-cockpit-auto-dial.auto-outcome.test.tsx`, `CockpitAutoDialBar.test.tsx`; os dois testes de
  `getNextAutoDialCardAction` só ganharam o mock da flag nova.

## Fora do escopo
Power Dialer (`activities`) e `apply-ai-call-outcome` (`calls`) — PR 2; `too_short`; `AUTO_CONCLUDE_NO_CONVERSATION`
como flag; migration, banco, flag no `app_flags` e cron.

## Como ligar (quando o Vini autorizar)
`INSERT` em `app_flags` da chave `call_outcome_auto_v1` com `enabled=false` e `allow_org_ids = {V4}` (como
`crm_auto_update_v1`). Voltar: tirar a org de `allow_org_ids`; marcadores antigos ficam e não há nada a reverter.

## Como medir
Regras: sempre exigir `call_outcome_auto` (o marcador da IA) e excluir `call_outcome_auto_cancelled` (registro que o
hook desistiu de mostrar). NUNCA usar `call_outcome_auto_written` sozinho: ele é gravado em toda 3ª tentativa com a flag
ligada, mesmo sem marcador da IA. Troque `:org_id` pela org da flag. Só leitura.

```sql
-- 1) Registrados pela IA por dia e fonte
select created_at::date dia, metadata->'call_outcome_auto'->>'source' fonte, count(*) registrados
from calls
where org_id = :org_id
  and metadata ? 'call_outcome_auto' and not (metadata ? 'call_outcome_auto_cancelled')
group by 1,2 order by 1,2;

-- 2) Desfeitos pelo SDR (erro imediato), últimos 7 dias
select metadata->'call_outcome_auto'->>'source' fonte, count(*) total,
 count(*) filter (where metadata->'call_outcome_auto' ? 'undone_at') desfeitos,
 round(100.0*count(*) filter (where metadata->'call_outcome_auto' ? 'undone_at')/nullif(count(*),0),1) pct_desfeito
from calls
where org_id = :org_id
  and metadata ? 'call_outcome_auto' and not (metadata ? 'call_outcome_auto_cancelled')
  and created_at > now()-interval '7 days'
group by 1;

-- 3) Correção tardia (SDR marcou desfecho de conversa depois)
select count(*) from calls
where org_id = :org_id
  and metadata ? 'call_outcome_auto' and not (metadata ? 'call_outcome_auto_cancelled')
  and not (metadata->'call_outcome_auto' ? 'undone_at')
  and sdr_disposition in ('relevant_conversation','callback_requested','answered_no_progress')
  and created_at > now()-interval '7 days';

-- 4) Juiz JEV discorda (viu conversa com confiança >= 0,75)
select count(*) from calls c
join call_qualifications q on q.call_id = c.id and q.status = 'completed'
where c.org_id = :org_id
  and c.metadata ? 'call_outcome_auto' and not (c.metadata ? 'call_outcome_auto_cancelled')
  and q.outcome in ('meeting_booked','interested_no_next_step','callback','not_interested') and q.confidence >= 0.75
  and c.created_at > now()-interval '7 days';

-- 5) Taxa de erro = (desfeitos + tardios + JEV, sem contar a mesma ligação duas vezes) / registrados
select count(*) registrados,
 count(*) filter (where (c.metadata->'call_outcome_auto' ? 'undone_at')
   or c.sdr_disposition in ('relevant_conversation','callback_requested','answered_no_progress')
   or exists (select 1 from call_qualifications q where q.call_id = c.id and q.status = 'completed'
              and q.outcome in ('meeting_booked','interested_no_next_step','callback','not_interested') and q.confidence >= 0.75)) erros
from calls c
where c.org_id = :org_id
  and c.metadata ? 'call_outcome_auto' and not (c.metadata ? 'call_outcome_auto_cancelled')
  and c.created_at > now()-interval '7 days';
```
Recuo (tirar a org da flag no mesmo dia): erro > 10% em fonte com >= 30 registros na semana; uma conversa real marcada
como "sem conversa" com reunião perdida; ou falha do Desfazer. Meta para seguir: erro <= 10% por 2 semanas.

## Revisão do Sentinela e correções
| Item | Correção |
|---|---|
| A | A marca do Desfazer virou "geração" por ligação: só o registro automático que já estava no ar sai. Depois do Desfazer, "Não foi conversa" segue o fluxo normal (não trava) e grava o desfecho do SDR. |
| B | O Desfazer reconfere fase e ligação DEPOIS da resposta do servidor. Se a próxima ligação já começou, o servidor desfaz, o cartão atual não é tocado e aparece "Desfeito no registro, mas a próxima ligação já começou. O cartão atual não foi alterado." |
| C | O motor não grava mais por cima do marcador: o desfecho vai em `call_outcome_auto_written`. Antes de gravar confere se já foi desfeito (recusa) e, se o Desfazer cair no meio, reverte o que acabou de gravar. `undone_at` nunca é apagado. |
| D | O Desfazer reverte também a nota padrão de "não atendeu" em `calls.notes` e `interactions.message_content` (e `metadata.webphone_notes`), só quando o texto ainda é o padrão que o motor pôs. Nota do SDR nunca é apagada. |
| E | No ramo `auto_hangup` as marcas (`notConversation`/`carrierHangup`) vêm ANTES de esperar o registro; o fluxo segue como "não conversa" mesmo que o webhook chegue na espera. |
| F | Se o registro passa de 4 s (ou falha), o hook chama `cancelAutoDialAutoOutcomeAction`: a ligação ganha `call_outcome_auto_cancelled` e não conta como "IA registrou" nem tem Desfazer; um registro que chegue depois é recusado. |
| G | Região `aria-live` sempre montada (só o texto troca); botão com `aria-label` que cita o prazo ("disponível por 8 segundos"). |
| H | O registro exige o marcador do motor (`metadata.cockpit_auto_dial`); ligação própria recente sem ele é recusada. |
| I | Mensagem própria depois de 30 min: "O prazo para desfazer acabou. Registre o desfecho pela linha do tempo do lead." |

| 2ª revisão (ALTO) | `resolveMotorNoAnswer` recebe o sinal explícito `bySdr` (a action repassa; o hook só manda com a flag ligada e só quando o SDR clicou "Não foi conversa"). Com `bySdr` as duas checagens de "desfeito" e o rastreio do Desfazer não valem: o desfecho do SDR depois do Desfazer é gravado e o motor não pausa. O registro AUTOMÁTICO (veredito ou auto_hangup) depois de desfeito segue recusado. |
| 2ª revisão (MÉDIO) | SELECTs de medição corrigidos (seção "Como medir"). |

## Ressalvas conhecidas
- Desfazer com o cartão do webphone já concluído sozinho (`auto_hangup`): volta a `awaiting-sdr`, mas o painel pode
  estar fechado; só o teste do hook cobre, não foi visto na tela.
- Resta uma janela de milissegundos na 3ª tentativa entre a releitura do marcador e a anotação do desfecho; ela é
  coberta pela reversão do motor, mas não há transação no banco (sem migration nesta entrega).
- [a] Corrida estreita no revert: se o SDR confirma exatamente o MESMO valor logo após o Desfazer, o revert guardado
  (`sdr_disposition = valor do motor`) pode apagá-lo.
- [b] Se o cancelamento ("não mostrado") cair entre a leitura e a gravação do registro, ficam as duas chaves
  (`call_outcome_auto` e `call_outcome_auto_cancelled`); a medição com `not cancelled` resolve.
- Telas não vistas no navegador.

## Change Log
- 2026-12-01: implementado (Forge).
- 2026-12-01: correções A–I do Sentinela.
- 2026-12-01: 2ª revisão: sinal `bySdr` (regressão do A) e SELECTs de medição.
