# Plano: o SDR só conversa, o sistema faz o resto

30/11/2026. Base: `origin/main` 22b85916. Continua o `docs/plans/plano-crm-autonomo.md` (15/11).
Fontes: relatórios `atlas.md` (mapa e fases), `forge.md` (viabilidade), `sentinela.md` (riscos), consultas só de leitura ao banco, e o material externo `KIT-SDR-COMPLETO.md` + `PLAYBOOK_NaPinca_IA.md`.
Nada foi implementado, ligado ou alterado.

## 1. Meta mensurável

| Indicador | Meta |
|---|---|
| Cliques do SDR em ligação sem conversa | 0 |
| Atendida com conversa: registro, resumo e retorno | feitos pela IA, com Desfazer |
| Agendar reunião | até 2 cliques, já preenchido |
| Retorno combinado na agenda | 100% |
| Contato a quem pediu para sair | 0 |
| Resposta de lead sem aviso ao dono | 0 |
| Acerto da IA antes de automatizar qualquer ação | 90% ou mais, medido por 2 semanas |

"100% correto" não se promete: cada automação só avança se medir bem, tem chave para desligar e critério de recuo.

## 2. Onde estamos

**Já automático:** discador com fila e 3 tentativas seguidas; card de quem está na linha; escuta de caixa postal ao vivo com desligamento; classificação da ligação pela IA no discador (abaixo de 0,7 só sugere); e-mail e WhatsApp de cadência com ritmo; perda automática no fim da cadência; BDR IA (Ana) por e-mail.

**Ainda é do SDR:** montar e enriquecer a lista; pôr em cadência; registrar o desfecho das atendidas; agendar; follow-up sob medida; ler e tratar respostas; bloquear quem pediu para sair.

**Volume (V4):** 14.145 ligações de saída em 30 dias, 6 usuários, 2.081 leads; 1.132 com 50 s ou mais; 5.388 com `sdr_disposition`. 5 SDRs e 1 gestor ativos. 1 de 5 instâncias de WhatsApp conectada (consulta de 30/11, antes de recriar a do gestor).

## 3. Problemas que já existem hoje (conferidos)

1. **Desligamento automático cortou conversa.** Ligações `468a9048` (24/11 12:15, 51 s) e `6e158e26` (17/11 12:43, 28 s): frase "não pode atender" em fala de gente, com marca de desligamento automático. Busca feita por poucas expressões em 30 dias: pode haver mais. 1.348 marcas `auto_hangup` em 14 dias.
2. **`contact_holds` não é lido** pela fila do WhatsApp nem pelo motor de cadência. Hoje 11 bloqueios na V4, nenhum com cadência ativa.
3. **Resposta no WhatsApp não para cadência nem avisa** (`whatsapp_reply_capture_enabled` desligada). O `plano-crm-autonomo.md` a lista como no ar.
4. **Se ligada como está**, para também cadências da Ana (`_shared/whatsapp-reply.ts` não filtra `bdr_ai`), não confere erro ao parar e não avisa lead sem cadência ativa.
5. **Repasse de mensagens** estoura 3 s sem reenvio (2 casos em 30/11; nada perdido neles).
6. **Inscrição em lote** sem confirmação nem modo teste (incidente de 24/11).

## 4. Fases

Cada fase nasce desligada, com flag por org e por usuário, alarme de silêncio e de volume zero, e runbook para voltar.

### Fase 0 — Consertar o que pode causar dano (P/M)
- 0.1 Desligamento automático: **nunca desligar depois de ouvir pessoa**; apertar "não pode atender", "fora do ar", "fora de serviço", "caixa postal" quando ditas em frase de conversa. **Não** copiar o limite de 45 s do kit: nas amostras, triagem seguida de caixa postal desliga certo entre 34 e 57 s.
- 0.2 Uma regra única "pode contatar?" (bloqueio, supressão de e-mail, não é WhatsApp, Perdido) chamada no envio pela fila do WhatsApp, cadência e discador; vale por telefone e e-mail, não só por lead.
- 0.3 Resposta no WhatsApp: ignorar `bdr_ai`, conferir erro, avisar o dono mesmo sem cadência; depois ligar para a V4 (aprovação).
- 0.4 Repasse: guardar antes de enviar, reenviar e alertar.
- 0.5 Inscrição com envio automático: confirmação, teto por lote, modo teste só para números da equipe.
- **Pronto:** 0 conversa cortada em amostra de 100 desligamentos; lead bloqueado não aparece em nenhuma fila (teste automático); 3 respostas reais param a cadência e avisam em até 1 min; Ana não para.

### Fase 1 — A IA lê a resposta (story aprovada, opção 2) (M/G, 2 PRs)
- Ler o texto de `lead_messages`; classificar; avisar "ligar agora"; retorno com data clara; descadastro automático; Perdido só com 1 clique; bloco "Respostas" no Cockpit.
- **Pronto:** critérios 1–10 da story; acerto ≥ 90%.

### Fase 2 — Depois da ligação, sem clique (M)
- Um classificador só (hoje há dois, com regras diferentes); medir 2 semanas.
- Atendida com confiança suficiente: o discador segue, mostrando "IA registrou: X — Desfazer".
- Pedido de saída falado grava bloqueio na hora (hoje só é detectado).
- Confiança baixa sempre vira sugestão, em todos os caminhos. `AUTO_CONCLUDE_NO_CONVERSATION` vira flag.
- Observação importante em destaque no próximo contato.
- **Pronto:** ≥ 80% das atendidas sem conversa útil sem clique; acerto ≥ 90%.

### Fase 3 — Retorno e reunião sem digitar (M)
- Retorno cria evento no Google Agenda do SDR, sem convidar o lead.
- "Agendar reunião" abre preenchido com data, hora, e-mail e faturamento ditos; o SDR confirma. Reaproveitar `bdr-agenda`.
- **Pronto:** 100% dos retornos na agenda; ≤ 2 cliques para agendar.

### Fase 4 — Follow-up escrito pela IA (M)
- Rascunho de WhatsApp/e-mail do que foi combinado, com a dor citada e cases do segmento; o SDR aprova em 1 clique.
- Envio sem aprovação só depois, por tipo de mensagem e para quem já falou conosco. Nunca disparo frio.
- **Pronto:** rascunho em até 2 min; ≥ 70% enviados sem edição.

### Fase 5 — Do kit: card e vários números (P/M)
- Cases por segmento e vulnerabilidades no card (começando por colunas importadas); abertura por motivo e segmento.
- Discador tenta os outros telefones do lead; "número errado" tira só aquele.
- Limite de 3 por dia também por número.

### Fase 6 — Lista e entrada sem o SDR (G)
- NaPinça **fora do app**, gerando CSV com "motivo da escolha" para importar; a importação cruza com bloqueios e duplicados antes de criar.
- Rodízio no app, enriquecimento e inscrição automáticos, ordenados por fit.
- Pontos a decidir no playbook: o filtro "porte Demais" (> R$ 4,8 mi/ano) exclui a faixa de 250 a 400 mil/mês do perfil; coleta por script na Meta pode ferir os termos (não verificado).

Ordem: 0 → 1 e 2 em paralelo → 3 → 4 → 5 → 6.

## 5. Continua com humano
Conversar; marcar Perdido; confirmar reunião e convite ao closer; primeira mensagem a lead que respondeu; desbloquear contato; lote grande com envio automático; casos delicados; trocar dono do lead.

## 6. Piloto
1. Só números da equipe.
2. 1 SDR, 5 dias úteis: capturar e avisar; IA em sombra.
3. Mesmo SDR, 5 dias: opção 2 ligada.
4. 3 SDRs, 2 semanas, com follow-up.
5. Time todo.

**Recuar no mesmo dia** com: 1 contato a quem pediu para sair; 1 envio de teste ou em massa; mais de 2 respostas perdidas; número restringido; conversa cortada pelo sistema.

## 7. Do kit externo: o que não trazer
Discador local e gravações no computador de cada SDR (sem visão do gestor, dado pessoal fora do controle); envio de WhatsApp por controle do Mac; usar kit e Enriquece no mesmo ramal.

## 8. Não verificado
Taxa de acerto de qualquer classificador; custo por ligação; aviso de gravação e prazo de apagar dados (não achei expurgo no código); se a importação cruza com bloqueios; pausa global do WhatsApp automático; fluxo do Kommo com ação da IA; nenhum teste, build ou ligação foi executado nesta análise.
