# Story: repasse de mensagens do WhatsApp tenta de novo

**Status:** InReview
**Origem:** Fase 0, item 0.4 (opção 1) do plano "SDR só conversa". A Edge repassava cada mensagem uma vez, com limite de 3 s; se falhasse, a mensagem se perdia.

## Critérios de aceite
- [x] Limite de 10 s por tentativa e até 2 novas tentativas (espera de 1 s e 3 s), só em falta de resposta, erro de rede ou 5xx. 4xx não repete.
- [x] Continua sem segurar a resposta da Edge (`waitUntil`) e nunca rejeita.
- [x] Desistência registra `message forward gave up: <motivo>, attempts=<n>`, sem payload, telefone nem URL (vale também para 4xx).
- [x] A repetição que chega com a primeira ainda rodando não duplica evento na linha do tempo nem aviso.
- [x] Sem migration e sem guardar dado novo.

## Tempo
Pior caso: 3 × 10 s + 1 s + 3 s = 34 s. Limite de duração da Edge (documentação do Supabase): 150 s no plano grátis, 400 s no pago.

## Proteção contra duplicar (`reply-handler.ts`)
Fila na memória do app, por lead (ou grupo de leads, no número ambíguo). A repetição espera a primeira terminar e então roda do começo: se já está tratada, não faz nada; se a primeira falhou, completa o que faltou. A resposta HTTP dela reflete o resultado dela, então nada é descartado em silêncio. Também vale para duas mensagens seguidas do mesmo lead.

### O que sobra de risco
- Vale só dentro de um processo. Durante uma publicação (dois contêineres) ou se o app passar a ter várias cópias, as duas entregas podem rodar juntas.
- Se o aviso ou o evento for gravado e a gravação do andamento falhar logo depois, o reprocessamento grava de novo (já era assim).
- App fora do ar por mais que a janela das tentativas: a mensagem se perde e só aparece no log.
- A Edge pode ser encerrada pela plataforma no meio das esperas (fim de vida do processo); nesse caso não há log de desistência.
- A fila espera a anterior sem limite próprio: uma chamada presa ao banco segura as repetições do mesmo lead até ela falhar.

## Publicação (manual, só com aprovação)
1. Mesclar o PR primeiro e confirmar o app no ar (`/api/version`): a proteção precisa estar valendo antes das repetições.
2. Conferir a flag `whatsapp_reply_capture_enabled` e comparar a Edge publicada com a `main` (passos 4 e 5 de `docs/runbooks/lead-messages-evolution-webhook.md`). Em 01/12 a publicada (v46) só diferia em `_shared/evolution.ts`, que vai junto.
3. Anotar a versão publicada atual.
4. A partir da `main` atualizada: `supabase functions deploy evolution-webhook --project-ref <ref>` (`verify_jwt = false` vem do `supabase/config.toml`).
5. Conferir: webhooks respondendo 200 (nada de 401), mensagens novas em `lead_messages` e, no log, `message forward failed` / `gave up`.

## Como voltar
Em uma pasta de trabalho limpa na `main`:
1. `git checkout b27afdb0 -- supabase/functions/_shared/evolution-forward.ts`
2. `supabase functions deploy evolution-webhook --project-ref <ref>`

Não é preciso desfazer o app: a fila não muda nada quando não há repetição. Remover o secret `EVOLUTION_MESSAGES_FORWARD_URL` desliga o repasse inteiro (para de capturar mensagens); usar só em emergência.

## File List
- `supabase/functions/_shared/evolution-forward.ts`
- `tests/edge/evolution-forward.test.ts`
- `src/features/lead-messages/reply-handler.ts` (+ teste)
- `docs/runbooks/lead-messages-evolution-webhook.md`
