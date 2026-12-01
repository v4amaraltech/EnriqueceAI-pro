# Story: resposta no WhatsApp pausa a cadência e avisa o dono

**Status:** InReview
**Origem:** Fase 0, item 0.3 do plano "SDR só conversa", opção 2 (no app).

## Critérios de aceite
- [x] Só mensagem recebida (não reação, apagar/editar ou voto), das últimas 24 h, posterior ao início da inscrição.
- [x] Pausa (sem encerrar) as inscrições do lead que não são da IA (`bdr_ai`), inclusive as pausadas com retomada automática.
- [x] Grava `replied` (uma por mensagem) e um evento na timeline.
- [x] Avisa o dono do lead (senão quem inscreveu), mesmo sem cadência: sempre que a mensagem pausa cadência; fora isso, no máximo 1 aviso por lead a cada 24 h.
- [x] Entrega simultânea da mesma mensagem (índice único, 23505): relê e segue, sem 500.
- [x] Anti no-show: a recuperação só considera resposta posterior à abertura dela.
- [x] Número em mais de um lead: não mexe em cadência; avisa os gestores sem número nem texto, no máximo 1 vez por dia para o mesmo grupo.
- [x] Erro de banco: a rota responde 500; reprocessar completa o que faltou.
- [x] Flag própria por org, desligada: `whatsapp_reply_pause_cadence`. Sem migration.

## Como ligar (não feito)
Precisa de `lead_messages_capture` e de `whatsapp_reply_pause_cadence` para a org. Não ligar junto com `whatsapp_reply_capture_enabled` (Edge): avisaria e pararia em dobro. Antes, fazer o item 0.4: o repasse da Edge não reenvia, então um 500 daqui se perde.

## Decisões
- A resposta vai **sem `cadence_id`**: com ele, o motor e a fila encerram a inscrição quando o SDR retoma.
- Itens pendentes da fila das inscrições pausadas são apagados, para o passo voltar a ser enfileirado na retomada.

## Efeitos de gravar a resposta
- Não entra na taxa de resposta por cadência (sem `cadence_id`).
- Conta como resposta do lead: pontuação de engajamento, prioridade no Cockpit e no discador, zera o limite de 3 sem resposta, e o WhatsApp automático para esse lead deixa de contar no limite diário.
- Anti no-show: não mexe nos lembretes antes da reunião. Só a régua depois da falta (recuperação) para com resposta, e apenas a que chegar depois de aberta a recuperação.
- Auto-perda: a inscrição pausada não entra; a resposta reinicia o prazo de inatividade do lead.
- Pausada sem data por 3 dias úteis sem contato vira tarefa "Definir destino".

## Fora do escopo
Item 0.4; resposta automática do WhatsApp Business (também pausa); caminho da Edge e da Meta; webhook `whatsapp.replied`.

## File List
- `src/features/lead-messages/reply-handler.ts` (+ teste)
- `src/features/lead-messages/record.ts`, `inbound.ts`, `constants.ts`
- `src/app/api/webhooks/evolution/messages/route.ts` (+ teste)
- `src/features/anti-no-show/engine.ts` (+ teste)
