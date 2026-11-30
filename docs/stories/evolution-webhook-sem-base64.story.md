# Webhook da Evolution sem mídia embutida

**Status:** InReview

## Problema
A edge `evolution-webhook` devolve 546 (falta de memória) para eventos de ~90 MB: o webhook era criado com `base64: true`, que embute o anexo no evento. Ninguém usa esse conteúdo.

## Critérios de aceite
- [x] Instância nova é criada com `webhook.base64: false` (`supabase/functions/_shared/evolution.ts`).
- [x] Teste trava a configuração.
- [x] QR code não muda (na Evolution 2.3.7 a opção só afeta mídia).
- [ ] Publicar `evolution-create-instance` (sob pedido).
- [ ] Instância já existente: desconectar pelo app e conectar de novo, e conferir `webhookBase64 = false` no painel (reconectar pelo QR não basta).

## File List
- `supabase/functions/_shared/evolution.ts`
- `tests/edge/evolution-create-instance.test.ts`
- `docs/stories/evolution-webhook-sem-base64.story.md`
