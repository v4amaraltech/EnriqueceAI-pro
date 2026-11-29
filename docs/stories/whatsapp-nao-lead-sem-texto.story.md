# Story: WhatsApp de quem não é lead não guarda o conteúdo

## Status
InReview

## Change Log
| Data | Autor | Mudança |
|------|-------|---------|
| 2026-11-28 | @dev (Forge) | Implementado a pedido do Vini (etapa 1; sem validação do @po). |
| 2026-11-28 | @dev (Forge) | Etapa 2 aprovada pelo Vini: `@lid`, telefones do lead e repasse pela Edge. |
| 2026-11-28 | @dev (Forge) | Ajustes da revisão (decisões do Vini A1 e B1): sem número de não-lead, log da Edge, Sentry e runbook. |

## Origem

Preparar a captura do WhatsApp pela Evolution. O aparelho do SDR também recebe e envia conversas que não são de lead; esse conteúdo não deve ser guardado.

## Acceptance Criteria

- [x] Evolution sem lead (`no_lead`): a quarentena grava `their_address`, `body_text` e `media` nulos; mantém horário, id do provedor, instância e motivo.
- [x] Número em mais de um lead (`ambiguous_lead`): sem mudança.
- [x] Meta, Gmail e Ana/n8n: sem mudança.
- [x] Lead identificado: sem mudança.
- [x] `@lid`: usa o número real (`remoteJidAlt`; `senderPn` só em recebida); nunca os dígitos do lid. Sem número real: registro sem número, texto nem mídia (`lid_no_number`).
- [x] Evolution: o casamento considera também `leads.telefone`/`leads.phones` (mesma org, não apagados); mais de um lead = `ambiguous_lead`; erro de leitura é falha, nunca `no_lead`.
- [x] Meta, Gmail e Ana/n8n seguem casando só por contato.
- [x] A Edge repassa `MESSAGES_UPSERT` ao app só com as duas variáveis; não muda resposta nem processamento dela.
- [x] O log da Edge de número sem lead não leva o número.
- [x] Falha na rota de mensagens responde 500 sem lançar; segredo e corpo dela não vão ao Sentry.
- [x] Runbook: captura de resposta fica desligada ao publicar a Edge; como comparar a publicada com o repositório.

## Scope

**IN:** quarentena, parser e rota da Evolution, casamento por telefone (Evolution), repasse na Edge `evolution-webhook`, runbook.

**OUT:** configurar webhook/Evolution, flags, env, banco/migration, deploy da Edge, linhas já gravadas.

## File List

- `src/features/lead-messages/inbound.ts`
- `src/features/lead-messages/inbound.test.ts` (novo)
- `src/features/lead-messages/evolution-parse.ts`
- `src/features/lead-messages/evolution-parse.test.ts`
- `src/app/api/webhooks/evolution/messages/route.ts`
- `src/app/api/webhooks/evolution/messages/route.test.ts`
- `supabase/functions/_shared/evolution-forward.ts` (novo)
- `supabase/functions/evolution-webhook/index.ts`
- `tests/edge/evolution-forward.test.ts` (novo)
- `docs/runbooks/lead-messages-evolution-webhook.md`
- `src/instrumentation.ts`
- `src/lib/sentry/scrub-evolution-webhook.ts` (novo)
- `src/lib/sentry/scrub-evolution-webhook.test.ts` (novo)
- `docs/stories/whatsapp-nao-lead-sem-texto.story.md` (novo)
