# Envio manual respeita o bloqueio de contato

## Status
InReview

## Problema
O envio automático já respeita o bloqueio de contato (`contact_holds`), o descadastro de e-mail e o modo teste. Os
envios MANUAIS não: compor WhatsApp/e-mail na fila de Atividades, "Enviado manualmente", retorno agendado e o e-mail da
ficha do lead gravavam e enviavam sem conferir nada (só o crédito do WhatsApp).

## Decisões (Vini)
1. "Enviado manualmente" em passo de cadência também é barrado (texto com "Nada foi registrado.").
2. Retorno agendado para contato com bloqueio TOTAL é cancelado; `prospeccao` NÃO cancela conversa.
3. Lembretes de reunião e anti-no-show ficam fora (item separado).
4. Sem flag, sem migration, sem banco.
5. Falha ao ler o bloqueio = FALHA FECHADA: nada gravado, atividade volta à fila.
6. Bloqueado = mensagem clara em pt-BR, sem override do SDR. Passo de cadência bloqueado: inscrição pausada sem data
   (como o motor) e sai da fila.
7. `email_suppressions` também barra; modo teste (`checkTestSend`) vale no passo de cadência manual.

## O que muda (só o PR 1 do desenho: guardas no servidor)
- `contact-holds/services/manual-send-guard.ts` (novo): `checkManualSend`. Ordem: bloqueio de contato
  (`checkSendBlock`, com o próprio lead e OUTROS leads da org com o mesmo telefone/e-mail) → descadastro de e-mail →
  modo teste (só com `cadenceId` e destino). `purpose: 'cadence'` barra `total` e `prospeccao`;
  `purpose: 'conversation'` só barra `total`. Códigos `CONTACT_BLOCKED`, `TEST_MODE_BLOCKED`, `SEND_CHECK_FAILED`.
- `contact-holds/services/email-suppression.ts` (novo): `isEmailSuppressed` (sem diferenciar caixa, curingas escapados,
  lança em erro).
- `activities/actions/execute-activity.ts`: guarda depois da idempotência e ANTES de gravar qualquer interação, com a org
  da SESSÃO. Bloqueio de contato/descadastro: pausa a inscrição (`status='paused'`, `scheduled_start_at=null`) e
  registra `cadence_paused` na linha do tempo. Modo teste e falha de leitura: não pausam.
- `activities/actions/execute-scheduled-activity.ts`: guarda (`conversation`) antes de gravar; bloqueado cancela o
  retorno (`scheduled_activities.status='cancelled'`) e registra o evento; falha de leitura não cancela.
- `leads/actions/send-email.ts`: guarda (`conversation`) antes de gravar.
- `ActivityExecutionSheet.tsx` NÃO foi alterado (é o PR 2): a tela já mostra `result.error` do servidor num toast e
  devolve a atividade à fila.

## Ajustes da revisão do Sentinela (M1–M3)
- **M1 (falso positivo por destino compartilhado):** o guarda devolve `ownLead` (o PRÓPRIO lead tem bloqueio, consultado só
  por ele, sem telefone/e-mail). No passo de cadência: bloqueio de contato ou prospecção continua BARRANDO o envio, mas só
  PAUSA a inscrição quando é do próprio lead; descadastro de e-mail pausa sempre. Decisão: NÃO pausar por `total` de outro
  lead no mesmo telefone/e-mail (central, contador, grupo de empresas): o envio fica barrado a cada tentativa, mas a
  inscrição de quem o SDR escolheu não é parada por um bloqueio que não é dela. Se não deu para descobrir (`ownLead`
  falso por erro), barra sem pausar.
- **M2:** a mensagem de prospecção não manda mais para a "conversa do lead" (compositor desligado). E-mail: "Para falar
  com ele, use Enviar e-mail na ficha do lead."; WhatsApp: "Para falar com ele, use o seu WhatsApp fora do sistema."
- **M3:** a pausa da inscrição filtra também por `org_id` da sessão.

## Mensagens (pt-BR)
- Total: "Envio bloqueado: este contato pediu para não ser mais procurado. Nada foi enviado."
- Prospecção (só passo de cadência): "Envio bloqueado: este lead já respondeu ou tem reunião marcada, então a cadência
  parou. Nada foi enviado. Para falar com ele, use Enviar e-mail na ficha do lead." (WhatsApp: "…use o seu WhatsApp fora
  do sistema.")
- Descadastro: "Envio bloqueado: este e-mail pediu descadastro. Nada foi enviado."
- Modo teste: "Esta cadência está em modo teste: só envia para números e e-mails da equipe. Nada foi enviado."
- Falha ao conferir: "Não foi possível conferir se este contato pode receber mensagens. Nada foi enviado. Tente de
  novo em instantes."
- "Enviado manualmente": "Nada foi registrado." no lugar de "Nada foi enviado.".

## Como medir
Depois de publicado, estes dois SELECTs devem ficar em 0 (somente leitura; `:desde` = data do deploy):
```sql
-- envios manuais a lead com bloqueio ATIVO (total/prospeccao) depois do deploy
select count(*) from interactions i
join contact_holds h on h.lead_id = i.lead_id and h.tipo in ('total','prospeccao')
where i.type = 'sent' and i.channel in ('whatsapp','email') and i.performed_by is not null
  and i.created_at > :desde and i.created_at > h.created_at;

-- e-mails manuais a endereço descadastrado depois do deploy
select count(*) from interactions i
join leads l on l.id = i.lead_id
join email_suppressions s on s.org_id = i.org_id and lower(s.email) = lower(l.email)
where i.type = 'sent' and i.channel = 'email' and i.performed_by is not null
  and i.created_at > :desde and i.created_at > s.created_at;
```
Os dois SELECTs são aproximados: `performed_by` também pode vir de envios automáticos, então confira a lista antes de
concluir (o automático já respeita o bloqueio desde o #706). Também acompanhar nos logs a contagem diária de `SEND_CHECK_FAILED` (`[manual-send-guard]`).

## Como voltar
Reverter o PR. Nenhum dado novo a desfazer; inscrições pausadas pelo bloqueio voltam com "Retomar" do gestor, e
retornos cancelados podem ser reagendados.

## Fora do escopo
Aviso na tela antes de compor (PR 2); lembretes de reunião e anti-no-show; `calls`, `webphone`, `contact-engine`.

## Ressalvas conhecidas
- Telefone/e-mail compartilhado (central, contador) barra o envio se OUTRO lead da org tiver bloqueio `total`: é a mesma
  regra do envio automático; o gestor remove o bloqueio.
- Na tela, "Enviado manualmente" mostra o toast otimista de sucesso antes de o servidor recusar; depois aparece o toast
  de erro e a atividade volta à fila até recarregar (a inscrição já está pausada). Corrigir é o PR 2.
- [B1] Desempenho: o `checkSendBlock` lê todos os bloqueios da org a cada envio (~11 linhas hoje) e, quando bloqueia,
  faz uma segunda leitura para saber se o bloqueio é do próprio lead.
- [B2] O cartão volta à fila no navegador até recarregar (a inscrição já foi pausada no servidor, quando for o caso).
- [B3] `mailto:`/`wa.me` fora do servidor: o SDR ainda pode escrever pelo próprio e-mail/WhatsApp; o sistema não vê nem
  barra isso.
- Item separado: `executeActivity` grava com a `orgId` do input (a do formulário); só o guarda e a pausa usam a da
  sessão. Vale uma correção própria.

## File List
- `src/features/contact-holds/services/manual-send-guard.ts` (+ teste), `email-suppression.ts` (+ teste)
- `src/features/activities/actions/execute-activity.ts` (+ teste), `execute-scheduled-activity.ts` (+ teste novo)
- `src/features/leads/actions/send-email.ts` (+ teste novo)
- `docs/stories/envio-manual-respeita-bloqueio.story.md`

## Change Log
- 2026-12-01: implementado (Forge).
- 2026-12-01: ajustes M1–M3 da revisão do Sentinela.
