# Story: Webphone × extensão da API4COM — conflito de ramal

**Status:** InProgress

## Contexto
Com o webphone ligado, a extensão da API4COM no Chrome registra o mesmo ramal e pode atender a ligação no lugar da página. O aviso só existia na tela (nada gravado), e alguns textos mandavam abrir a extensão. Plano: `atlas-webphone-extensao.md`.

## Fases
- [ ] **Fase 0 — Sem código.** Desativar a extensão nos ramais 1024 e 1028, conferir outro navegador/PC, perguntar o uso da extensão a cada SDR, chamado na API4COM.
- [x] **Fase 1 — Registrar conflitos e corrigir textos.** Aguardando revisão.
- [ ] **Fase 2 — Teste com 1 ramal** (ligação para número próprio, autorizada pelo Vini).
- [ ] **Fase 3 — Conforme o teste:** bloquear antes de ligar, ou avisar quando a ligação conectar sem a página atender.
- [ ] **Fase 4 — Ramal separado**, só se a extensão for indispensável.

## Fase 1 — critérios de aceite
- [x] Cada conflito que aparece gera 1 registro em `audit_log` (`webphone.session_conflict`, `kind` = `extension_answered` ou `lost_to_other`), com ramal e `calls.id` quando houver; sem telefone.
- [x] "Já desativei" gera `webphone.session_conflict_ack`.
- [x] Rota `POST /api/webphone/session-conflict` (não é Server Action): exige sessão, valida com Zod, organização/usuário/ramal vêm da sessão; origem (CSRF) conferida no middleware.
- [x] Falha no registro não afeta a ligação nem mostra erro.
- [x] Quem usa o webphone é orientado a desativar a extensão e recarregar; quem não usa continua orientado a abri-la.

## Limites
- "1 por ocorrência" = cada vez que o aviso aparece. Enquanto ele continuar marcado, uma segunda ligação perdida para a extensão não gera outro registro (a discagem fica bloqueada nesse estado).
- `other_tab` (duas abas do mesmo navegador) não é registrado.
- A detecção não mudou: os casos em que o webphone não percebe a extensão seguem sem registro (ver o plano, seção 2).
- A mensagem do servidor para "ramal não registrado" não sabe quem usa o webphone: orienta os dois casos.
- "Usa o webphone" = webphone ligado nesta aba; se a configuração não carregar, vale o texto da extensão.

## File List
- `src/app/api/webphone/session-conflict/route.ts` (+ teste)
- `src/features/integrations/webphone/webphone-conflict-report.ts` (+ teste)
- `src/features/integrations/webphone/Api4ComWebphoneMount.tsx` (+ teste), `WebphonePanel.tsx` (+ teste)
- `src/features/integrations/webphone/webphone-state.ts` (só `webphoneEnabledHere` e o texto de ajuda; + `webphone-enabled-here.test.ts`)
- `src/features/integrations/services/api4com.service.ts` (+ teste)
- `src/features/activities/components/ActivityPhonePanel.tsx` (+ `ActivityPhonePanel.extension-text.test.tsx`), `PowerDialerTab.tsx` (só textos)
- `src/features/leads/components/LeadDetailLayout.tsx` (só textos)

## Change Log
| Data | Mudança |
|---|---|
| 14/12/2026 | Fase 1 implementada; aguardando revisão. |
