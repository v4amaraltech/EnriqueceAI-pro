# Handoff — 01/12/2026 — Fase 0: desligamento automático e bloqueio de contato

Escrito às ~06:30 (BRT). Produção em `1d8fbb5`.

Continua o `docs/sessions/2026-11/2026-11-30-discador-3x-e-captura-whatsapp.md`.
Plano geral: `docs/plans/plano-sdr-so-conversa/PLANO.md` (local, sem commit).

## 1. Desligamento automático não corta mais quem é pessoa — NO AR

- PR #705, squash `95483676`, mesclado 01/12 06:08, no ar 06:15.
- Motivo: o sistema desligou 2 conversas reais (17/11 e 24/11) porque a pessoa disse uma frase parecida com a da operadora.
- Regra: depois de ouvir uma pessoa, não desliga mais. Frase ambígua só decide com a fala terminada.
- Replay sobre os desligamentos antigos que tinham texto: 1.318 casos; a regra nova desliga 1.316 e deixa de desligar só as 2 conversas reais.
- Story: `docs/stories/amd-nao-desligar-pessoa.story.md` (InReview). Sem migration.
- **Vale só para quem recarregar a página.**

**Ressalvas**
- Frases não ambíguas ainda decidem com a fala pela metade.
- Pode ser que atendimento de secretária ainda seja cortado.
- O replay usa texto de gravações passadas; nenhuma ligação real foi vista com a regra nova.

## 2. Envio automático respeita o bloqueio de contato — NO AR

- PR #706, squash `1d8fbb58`, mesclado 01/12 06:17, no ar 06:23.
- E-mail do motor de cadência e fila do WhatsApp consultam o bloqueio antes de montar a mensagem e chamar a IA.
- Bloqueiam os tipos `total` e `prospeccao` (`conversa` não), por telefone e e-mail, inclusive de outro lead da org com o mesmo destino.
- Bloqueado: a inscrição é pausada. Erro de leitura: não envia.
- Story: `docs/stories/bloqueio-contato-no-envio.story.md` (InReview). Sem migration.
- Antes de publicar: nenhuma cadência ativa da V4 seria pausada por essa regra.

**Ressalvas da revisão (não corrigidas)**
- Se adiar o item falhar, ele pode virar `uncertain_send` (tarefa "confira no WhatsApp") para contato bloqueado.
- O painel mostra o item adiado com data de retorno à fila, parecendo novo.
- E-mail: erro repetido de leitura não gera aviso.
- A leitura de `lead_contacts` não tem paginação (acima de 1.000 linhas, corta).
- O custo da checagem cresce com o número de bloqueios.

**Continuam sem essa checagem:** envios manuais, lembretes de reunião (lá, usar só `total`), convite, anti-no-show, grupo e BDR IA.

**Em aberto:** manter a pausa quando o telefone ou e-mail é compartilhado entre leads (sugestão: manter).

## 3. Conferido na publicação

- CI dos dois PRs verde. CI da `main` em `1d8fbb58`: verde.
- CI da `main` em `95483676` aparece como cancelado (provável: o merge seguinte entrou antes de terminar; não confirmado).
- Na troca de versão do #706 houve erro 502 por alguns segundos (06:23). De 06:24:03 a 06:24:36, login e versão responderam 200.
- Voltar: reverter o PR correspondente e publicar (os dois não têm arquivo em comum).

## 4. Falta

1. Time recarregar a página.
2. No fim de 01/12: conferir (só leitura) os desligamentos automáticos do dia e a fila do WhatsApp sem erro.
3. Medir por 1 semana a taxa de desligamento automático.
4. Fase 0, itens restantes:
   - 0.3 resposta no WhatsApp para a cadência e avisa o dono (ignorar `bdr_ai`; ligar para a V4 só com aprovação);
   - 0.4 repasse de mensagens: guardar, reenviar e alertar (há `TimeoutError` de 3 s);
   - 0.5 inscrição com envio automático: confirmação, teto e modo teste.
5. Do handoff anterior: testar a sequência completa de 3 ligações e os botões Pular/Parar; na org `0bbf24f6`, desconectar e conectar o WhatsApp; decidir prazo para apagar registros de quem não é lead; IA que lê a resposta.

## 5. Para saber

- Mantidos os branches locais e worktrees `../EnriqueceAI_Pro-amd-pessoa` e `../EnriqueceAI_Pro-bloqueio-envio`.
- Os dados do replay têm transcrições reais e estão só na pasta temporária da sessão, fora do repositório.
- A pasta principal continua em `feat/marcar-por-cima-closer-ocupado`, com alterações locais antigas. Usar `origin/main` como referência.
- Pendências antigas: seção 4 do handoff de 30/11 (não reconferidas).

## Próximo passo

Pedir a conferência de uso real no fim do dia e, depois, começar o item 0.3 (mostrar opções antes de implementar).
