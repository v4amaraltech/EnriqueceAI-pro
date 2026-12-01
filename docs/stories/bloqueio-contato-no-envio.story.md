# Story: envio automático respeita o bloqueio de contato

**Status:** InReview
**Origem:** Fase 0, item 0.2 do plano "SDR só conversa" (01/12/2026). `contact_holds` não era lido pela fila do WhatsApp nem pelo motor de cadência.

## Critérios de aceite
- [x] A fila do WhatsApp automático e o motor de e-mail consultam o bloqueio no momento do envio.
- [x] Bloqueiam os mesmos tipos do discador: `total` e `prospeccao` (`conversa` não).
- [x] Vale por telefone e e-mail: bloqueio em outro lead da org com o mesmo destino também segura.
- [x] Erro de leitura: não envia, não marca como enviado e tenta na próxima rodada.
- [x] Sem migration.

## Comportamento
- Bloqueado: a inscrição ativa é pausada (sem data de retomada), com evento na timeline. Na fila do WhatsApp o item é apagado, para o passo ser checado de novo se a cadência for retomada.
- Erro, WhatsApp: item volta a `pending` sem gastar tentativa e vai para o fim da fila do número (`created_at` = agora), com a contagem no motivo (`hold_check_failed:N`). Na 3ª falha, SDR e gestores são avisados (um aviso por número).
- E-mail é comparado sem diferenciar maiúsculas em `leads.email`, `leads.emails` e `lead_contacts.emails` dos contatos bloqueados. O custo cresce com o número de bloqueios da org (2 consultas a cada 100).
- No motor de e-mail e na fila do WhatsApp a checagem acontece antes de montar o template e chamar a IA.
- Erro, e-mail: nada é gravado; a inscrição segue vencida.

## Fora do escopo (continuam sem esta checagem)
Envio manual (lead e atividades), convite de WhatsApp, anti-no-show, lembretes de reunião, grupo de WhatsApp da reunião, rotas da BDR IA (checam só por lead). `email_suppressions` por telefone e a regra única do item 0.2 no discador também ficam para depois.

## File List
- `src/features/contact-holds/services/send-block.ts` (+ teste)
- `src/features/cadences/actions/execute-cadence.ts` (+ `execute-cadence.contact-hold.test.ts`)
- `src/features/whatsapp-auto-send/services/process-queue.service.ts` (+ testes)
- `src/features/whatsapp-auto-send/services/test-helpers.ts`
- `src/features/whatsapp-auto-send/utils/cockpit-summary.ts`
