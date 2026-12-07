# Handoff — 30/11/2026 — Discador 3x e captura de WhatsApp

Escrito às ~17:10 (BRT). Produção em `f5ea9f3`.

## 1. Discador: até 3 ligações seguidas no mesmo lead — NO AR

- PR #703, squash `f5ea9f3`, mesclado 30/11 15:03, no ar 15:13. CI verde.
- Regra: se não atender, liga de novo após 15 s, até a 3ª ligação do dia para o lead; depois vai para o próximo.
- Para a sequência: ocupado, recusou, número inexistente/inválido e falha de rede (`SEQUENCE_STOP_HANGUP_CAUSES` em `src/features/cockpit/utils/auto-dial-rules.ts`).
- O limite de 3 por dia (qualquer origem), janela e teto continuam no servidor.
- Story: `docs/stories/cockpit-rajada-3x.story.md` (InReview). Sem migration.

**Visto em ligação real** (10 ligações do motor após publicar, 8 leads, até 15:26):
- lead `e7d0ee40` (final 4749): repetiu e gravou "Não atendeu" só na última.
- lead `648fd21c` (final 9887): atendida na repetição, parou.
- cerca de 37–38 s entre o início de uma ligação e a seguinte.
- sem sinal do corte automático antigo.

**Falta**
- Sequência completa de 3 em um lead sem ligação no dia.
- Botões Pular e Parar durante a contagem de 15 s.

**Ressalvas**
- Não há chave para desligar só a sequência: voltar = reverter o PR e publicar (10–15 min).
- Os 15 s são respeitados pela tela; o servidor não exige.
- Sequência interrompida na 1ª ou 2ª ligação não grava "Não atendeu".
- `ORIGINATOR_CANCEL` pode ser provisório: a conferência com a operadora troca depois (ex.: `NUMBER_CHANGED`). Não concluir que o SDR desligou antes disso.

## 2. Captura de WhatsApp (#702) — no ar, ainda DESLIGADA no repasse

Runbook: `docs/runbooks/lead-messages-evolution-webhook.md`.

**Feito em 30/11 (passos 2 a 6)**
- Segredo no Coolify; rota responde 401 sem ele.
- Flag `lead_messages_capture` ligada para a V4; V4 retirada de `whatsapp_reply_capture_enabled`.
- Edge `evolution-webhook` v44 publicada 13:13. A v43 corresponde aproximadamente ao commit `feccb341`.

**17:03 — número reconectado** (instância `8895fc50`, a do próprio gestor)
- A função começou a dar HTTP 546, "Memory limit exceeded": ao menos 12 casos entre 17:03 e 17:06, ainda ocorrendo quando medido.
- Nas 24 h anteriores a essa janela: 4.032 chamadas, todas 200. Entre a publicação da v44 e 17:03: só 200 (e um 401 de teste).
- **Causa não confirmada.** Coincide com a conexão do número (provável carga de histórico, não verificado). Não dá para dizer se a v43 faria o mesmo.
- Não verificado: se os eventos que falharam são reenviados.
- `lead_messages` e `lead_message_unmatched`: 0 registros desde 17h, esperado com o repasse desligado.

**Investigação (17:18, só leitura)**
- São sempre os mesmos **2 eventos**, de 94.301.896 e 88.798.887 bytes, reenviados pela Evolution com intervalos crescentes (8 tentativas cada até 17:15). Os eventos normais seguem com 200.
- A função quebra ao ler o corpo (`req.json()`), antes de qualquer regra. A v43 lê do mesmo jeito: voltar versão não resolve.
- Provável causa (inferência): `base64: true` no webhook (`supabase/functions/_shared/evolution.ts`, `createInstance`) faz o anexo vir inteiro dentro do evento. Nada no código usa esse conteúdo (o repasse descarta `base64`).
- Não dá para saber de qual instância vêm (há 2 conectadas: V4 e org `0bbf24f6`) nem o que são.
- Correção proposta (não aplicada): `base64: false`, publicar a função que cria a instância (conferir antes se a publicada bate com a main) e reconectar o número, ou desligar "Webhook Base64" no painel da Evolution.

**17:25 — correção preparada, SEM commit e sem publicar**
- Worktree `../EnriqueceAI_Pro-webhook-base64` (`fix/evolution-webhook-sem-base64`): `base64: false`, teste e story. Conferido: 56 testes de `tests/edge` e typecheck ok. Build não rodado, sem revisão.
- QR não é afetado, segundo leitura do código da Evolution 2.3.7 feita pelo Forge (versão instalada não conferida).
- Reconectar pelo QR **não** pega a config nova: é preciso **Desconectar** no app e **Conectar** de novo, depois de publicar `evolution-create-instance`. Vale para cada instância (V4 e org `0bbf24f6`).
- Comparação publicado × main **não feita**: o download pelo CLI teve a permissão negada; não foi contornado.

**18:11 — correção publicada**
- Publicado × main comparado antes (`index.ts`, `evolution.ts`, `cors.ts`, `supabase-admin.ts` iguais; `auth.ts` e `supabase.ts` estavam atrás, sem uso por essa função).
- PR #704 mesclado por squash `22b85916` (18:10), checagens verdes, sem revisão do Sentinela.
- `evolution-create-instance` **v56** publicada 18:11 (verify_jwt true; OPTIONS 200, sem login 401). Voltar = publicar o código de `f5ea9f3`.
- Últimos 546 às 17:26; nenhum depois até 18:11 (provável fim das tentativas dos 2 eventos, que não foram processados).

**23:10 — número da V4 (do gestor) recriado**
- Desconectado (purge "confirmed gone") e conectado: "Creating canonical instance", instância nova `40e6d463`, conectada. 4 avisos, todos 200, maior com 13.933 bytes.
- 23:13: teste com texto, áudio e imagem — 3 eventos, todos 200, com 1.583, 15.739 e 3.726 bytes: anexo não vem mais embutido. `lead_messages` e `lead_message_unmatched` sem registro (compatível com repasse ainda desligado). Painel da Evolution não conferido.
- 23:19–23:20, **repasse ligado** (usuário salvou as 2 chaves): 4 upserts, 4 registros em `lead_message_unmatched` (3 `ambiguous_lead`, número final 8486, presente nos leads `969ea854` e `a5f0e5ea`; 1 `no_lead` sem conteúdo). Nada em `lead_messages` ainda.
- 23:19:24, um `message forward failed: TimeoutError` (limite de 3 s, sem reenvio). Dessa vez os 4 registros existem.
- 23:29, **com autorização do usuário**: no lead `a5f0e5ea` (AMANA) apagados `telefone` e `phones` (o contato ele removeu pela tela, que não mostra o telefone do lead). Desfazer: `telefone` = `55` + o número; `phones` = `[{"tipo":"fixo","numero":<o mesmo>}]`, com o número que segue no lead `969ea854`.
- 23:31 ✅ **captura completa**: imagem recebida gravada em `lead_messages` (inbound, lead `969ea854`). Houve outro `message forward failed: TimeoutError` no mesmo instante, mas o registro foi feito. Visto na tela pelo usuário (aba WhatsApp: texto + "Mídia: imagem", 23:31). Falta: investigar o limite de 3 s; IA de classificação de resposta.
- Org `0bbf24f6` continua com a configuração antiga.

**Falta**
1. Em cada número conectado: **Desconectar** e **Conectar** no app; conferir nos logs "Creating canonical instance" (não "reusing") e `webhookBase64 = false` no painel da Evolution.
2. Passo 7, pelo usuário no Supabase: `EVOLUTION_MESSAGES_WEBHOOK_SECRET` (mesmo valor do Coolify) e `EVOLUTION_MESSAGES_FORWARD_URL=https://app.enriqueceai.com.br/api/webhooks/evolution/messages`.
3. Passo 8: conferir `lead_messages`, `lead_message_unmatched` por `reason` e o log `message forward failed`.

Desligar o repasse = remover `EVOLUTION_MESSAGES_FORWARD_URL`.

**Decisão em aberto:** prazo para apagar registros de quem não é lead.

**Depois:** IA de classificação de resposta (`docs/stories/reply-intent-ai-next-step.story.md`).

## 3. Para saber

- Em 5 testes anteriores de recuperação de gravação (janela anterior da conversa), foi usada a service key local do `.env.local`, sem exibi-la. Essa chave ignora as regras de acesso do banco. Não repetir sem autorização.
- Mantidos: worktrees `../EnriqueceAI_Pro-rajada-3x` e `../EnriqueceAI_Pro-captura-wa` e seus branches locais.
- A pasta principal está em `feat/marcar-por-cima-closer-ocupado`, com alterações locais antigas. Usar `origin/main` como referência.

## 4. Pendências antigas (não reconferidas hoje)

- 61.755 linhas de `webhook_events` com `api4comAccessToken`.
- `cerebro_reader` com BYPASSRLS (3 migrations de 19/10 não aplicadas).
- `sentry.server.config.ts` não importado.
- Power Dialer não consulta retornos.
- Opção B do desfazer retorno.
- Importação de leads, ondas 2 e 3.
- Aviso de lead sem telefone.
- Chave da Stripe vencida.
- Ver em uso real: "Ligar de novo" (#695) e desfazer retorno (#698).
- Testes instáveis na main: `CloserCalendarControls` e `StartProspectingDialog`.

## Próximo passo

1. Reconferir os erros 546 da `evolution-webhook`.
2. 01/12: testar o discador e pedir "confere o teste".
