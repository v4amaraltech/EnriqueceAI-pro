# Pedido de saída falado na ligação grava bloqueio

**Status:** InReview

## Objetivo
Quem pede na ligação para sair deixa de ser procurado, sem depender do SDR lembrar.

## Critérios de aceite
- [x] Chave `spoken_optout_hold_v1` por organização; linha ausente = desligada (não é criada aqui).
- [x] Bloqueia sozinho (`contact_holds` tipo `total`, `origem = ligacao_opt_out:<callId>`, repetido ignorado) SÓ o caso claro: pedido de sair da lista/listagem/base/mailing ou de tirar o cadastro, dito na transcrição, sem negação, sem cara de fala do SDR/relato de terceiro e sem reunião marcada. Evento `contact_hold_from_call` e aviso ao SDR responsável.
- [x] Todo o resto que o detector acha (telefone, número, e-mail, WhatsApp, contato, "descadastr…" solto, número errado, dúvida, reunião marcada) NÃO bloqueia nem descadastra: evento `spoken_opt_out_review` na ficha e aviso a cada gestor ativo, com link do lead.
- [x] Também vira revisão quando a frase do pedido ou a seguinte fala de outra pessoa, troca de número ou um canal específico (WhatsApp, e-mail, telefone), ou quando a lista citada não é a nossa (só cabe "de vocês", advérbio curto, vírgula ou fim da frase).
- [x] O resumo da IA sozinho nunca bloqueia.
- [x] Falha no bloqueio não quebra o processamento da ligação.
- [x] Ficha do lead mostra a faixa; só gestor desbloqueia, com confirmação (`contact_hold_removed`).

## Antes de ligar a chave
Gestor revisa os casos já detectados:
```sql
select call_id, created_at from crm_auto_update_shadow_log where skip_reason = 'opt_out_requested' order by created_at desc;
```
Casos antigos NÃO são bloqueados retroativamente.

## Dependência (revisão, MÉDIO-2)
Só funciona onde a análise automática está ligada: `crm_auto_update_v1` (sombra ou live) para a organização, com qualificação concluída e `lead_id` na ligação. Sem isso, ligar `spoken_optout_hold_v1` não faz nada.

## Limites
- Classificação por padrões de texto: pedido claro dito de outro jeito cai em revisão (não bloqueia). Frase do SDR que não use as expressões conhecidas pode bloquear por engano: o gestor desbloqueia na ficha.
- A transcrição não separa quem fala.
- "Reunião marcada" = desfecho `meeting_booked`, próximo passo de reunião ou desfecho do SDR "conversa relevante" já gravado quando a análise roda.
- Os testes usam frases sintéticas; o acerto em ligações reais não foi medido.
- Se a gravação falhar, não há nova tentativa: fica o erro `NÃO GRAVADO` no log.
- Aviso de revisão pode repetir se o registro da análise falhar e for refeito.
- Bloqueios de outras origens não têm desbloqueio pela tela. Desbloquear não reativa cadência parada.
- Sem migration. Única mudança em `calls`: import e chamada em `shadow.service.ts` (+ teste).

## Voltar
Tirar a organização da chave; bloqueios gravados saem pelo botão Desbloquear.

## File List
- `src/features/contact-holds/utils/spoken-opt-out.ts`, `spoken-opt-out-classifier.ts` (+ teste)
- `src/features/contact-holds/services/spoken-opt-out.service.ts` (+ teste), `spoken-opt-out-flag.ts`
- `src/features/calls/services/crm-auto-update/shadow.service.ts` (+ teste)
- `src/features/leads/actions/contact-hold.ts` (+ teste), `services/call-opt-out-hold.ts`
- `src/features/leads/components/ContactHoldBanner.tsx` (+ teste), `LeadDetailLayout.tsx`
- `src/app/(app)/leads/[id]/page.tsx`
