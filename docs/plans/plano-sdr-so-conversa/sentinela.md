# Sentinela — Como "o SDR só conversa, a IA faz o resto" pode dar errado

Revisor adversarial. Somente leitura. O código analisado é `origin/main` em `plano-sdr/main` (HEAD `22b85916`, que já inclui #703 e #704).
Caminhos `arquivo:linha` são relativos a essa pasta. Onde está **não verificado**, não conferi.
Material externo (KIT-SDR-COMPLETO.md e PLAYBOOK_NaPinca_IA.md) foi lido **só como comparação**. Nada dele foi executado.

---

## 0. Conclusão em uma frase

O sistema já tem boas travas no **discador**: flag, limite de 3 por dia, teto, horário e bloqueio.
Nos **canais escritos** (WhatsApp e e-mail) e no **retorno do que o lead disse**, as travas são fracas.
Hoje um "me tira da lista" no WhatsApp **não para nada**: a captura de resposta está desligada.
Mesmo ligada, ela só pararia a cadência, e o bloqueio `total` **não é lido** pela cadência do SDR nem pela fila do WhatsApp.
Ligar mais automação antes de fechar isso aumenta o risco de LGPD, de banimento do WhatsApp e de reclamação.

---

## 1. Modos de falha

Severidade: **CRÍTICA** = dano a pessoa real, LGPD ou banimento, sem ninguém perceber. **ALTA** = erro visível a cliente ou dado errado em escala. **MÉDIA** = retrabalho ou perda de oportunidade. **BAIXA** = incômodo.

### F1 — Mensagem para quem pediu para sair (CRÍTICA)

**Evidência:**
- Fila do WhatsApp automático:
  - Entrada na fila: `src/features/whatsapp-auto-send/services/enqueue.service.ts:47-50` só exclui lead sem dono e lead "não é WhatsApp".
  - Envio: `process-queue.service.ts:327-383` confere inscrição ativa, dono, `replied` **nesta cadência** (349-359), "não é WhatsApp" (362) e máximo de 3 sem resposta (369).
  - **Nenhuma das duas consulta `contact_holds`** (grep sem resultado em `src/features/whatsapp-auto-send`).
- Motor de cadência do SDR:
  - `src/features/cadences/actions/execute-cadence.ts:386-391` e `:577-589` só respeitam `email_suppressions` (descadastro de e-mail).
  - **Não lê `contact_holds`** (grep sem resultado no arquivo). A própria story confirma ("hoje só a BDR IA respeita", `reply-intent-ai-next-step.story.md`, tabela e escopo IN 6).
- Captura de resposta do WhatsApp:
  - A flag `whatsapp_reply_capture_enabled` está desligada para a V4 (informado no pedido; não reconferi no banco).
  - Com a captura desligada, o lead que responde "pare" **continua recebendo** até a 3ª mensagem sem resposta, porque o `replied` nunca é gravado.
- Opt-out falado na ligação:
  - `src/features/calls/services/crm-auto-update/opt-out.ts:1-12` **só detecta**: "Nada é aplicado… nenhuma supressão ou consentimento é gravado".

**Cenário:** o lead responde "não me mande mais nada" no WhatsApp às 9h. Às 9h40 sai o passo seguinte do WhatsApp automático. À tarde sai o e-mail da cadência, e no dia seguinte o discador liga. O discador só para se alguém gravou `contact_holds`.

**Trava exigida, antes de qualquer automação nova:**
1. Uma função única no servidor, "pode contatar este lead neste canal?". Ela lê:
   - `contact_holds` (`total` e `prospeccao`);
   - `email_suppressions`;
   - "não é WhatsApp";
   - `status` (Perdido/Arquivado).
2. Essa função é chamada **no momento do envio** pela fila do WhatsApp, pelo `execute-cadence` e pelo discador. O discador já faz isso em `auto-dial-rules.ts:23`.
3. Descadastro detectado (texto ou fala) grava o bloqueio **na hora**, com origem e trecho, e o SDR pode desfazer. É o critério 5 da story.
4. Teste automático: lead com bloqueio `total` não aparece em nenhuma fila (WhatsApp, e-mail, discador, retorno).

### F2 — Captura da resposta do WhatsApp incompleta (CRÍTICA para a tese)

**Evidência:**
- `supabase/functions/_shared/whatsapp-reply.ts:93-99` pega **qualquer** inscrição ativa e **não filtra `executor = 'bdr_ai'`**. A decisão do Vini de 07/11 (story, Change Log) mandava ignorar a Ana. **Ainda não está implementado.**
- `whatsapp-reply.ts:138-142`: o `update` que para as cadências **não confere erro**. Se falhar, grava o `replied`, avisa o SDR e a cadência **continua**.
- `whatsapp-reply.ts:100`: o lead que não está em cadência ativa volta como `no_enrollment` e não gera `replied` nem aviso. A resposta dele fica só em `lead_messages` (#702), **sem ninguém ver**.

**Trava exigida:**
- Filtrar `bdr_ai` e conferir o erro do `update` antes de ligar a flag.
- Toda resposta de lead conhecido gera aviso ao dono, esteja ou não em cadência.
- Contagem diária de `lead_messages` recebidas sem aviso, com meta de 0.

### F3 — Repasse de mensagem perdido: timeout de 3 s sem reenvio (ALTA)

**Evidência:**
- `supabase/functions/_shared/evolution-forward.ts:9`: `TIMEOUT_MS = 3000`.
- `:25-38`: em erro ou timeout, **só `console.warn`**. Não guarda a mensagem, não reenvia e não alerta.
- A memória do projeto registra 2 `TimeoutError` em 30/11.

**Cenário:** o app demora mais de 3 s (deploy ou fila de Server Actions) e a resposta "pode me ligar amanhã" some. A IA de classificação nunca a vê.

**Trava exigida:**
1. Gravar o evento cru numa tabela de entrada **antes** de repassar (outbox), mais um cron que reenvia o que não teve 2xx. A rota já é idempotente pelo `messageId` (`whatsapp-reply.ts:73-84`).
2. Métrica "repasses falhos/dia" com alerta acima de 0 por 1 h.
3. Conciliação diária: mensagens recebidas pela Evolution × linhas em `lead_messages`. **Não verificado** se a Evolution expõe o histórico para isso.

### F4 — Telefone repetido entre leads (ALTA)

**Evidência:**
- `whatsapp-reply.ts:89-99`: "Several leads can share a number". Escolhe **o de inscrição mais recente** e para só as cadências **desse** lead (`:138-142`). O outro lead, mesma pessoa, segue recebendo.
- Os casos ambíguos vão para `lead_message_unmatched` (memória de 30/11: número em 2 leads `969ea854` e `a5f0e5ea`). A tela do lead **não permite editar o telefone** (mesma memória; não reconferi na tela).
- `process-queue.service.ts:373`: envia para `getAllLeadPhones(lead)[0]`, sem conferir se outro lead com esse número tem bloqueio.
- `hold-flags.ts:35-40` já casa bloqueio por dígitos, mas só para o V4 Call e a BDR.

**Cenário:** a mesma pessoa está em 2 leads (empresa e filial). Ela pede para sair por um, e o outro continua mandando WhatsApp e ligando. A IA ainda pode gravar o desfecho no lead errado.

**Trava exigida:**
- Bloqueio e descadastro valem **por telefone e e-mail**, além de por lead, como `email_suppressions` já faz por e-mail (`execute-cadence.ts:577-579`).
- Ação da IA em lead ambíguo vira **sugestão**, nunca automática.
- Relatório semanal de telefones duplicados, com meta decrescente.

### F5 — Envio em massa por engano / cadência de teste (CRÍTICA, já aconteceu em 24/11)

**Evidência:**
- `src/features/cadences/actions/manage-cadences.ts:338-406`: `enrollLeadsInternal` aceita `leadIds` **sem limite de quantidade**.
- Ele só confere se a cadência está ativa (`:362`). **Não avisa** que a cadência tem passo automático e **não bloqueia** cadência de teste.
- A fila só segura pelo ritmo (`pacing.ts:11-41`: 20/dia subindo até 80, intervalo de 2 a 6 min, das 8h às 18h). Isso **reduz o estrago, mas não impede**: no incidente saíram 3 mensagens em 11 min.
- Não existe marca de "cadência de teste" nem lista de números permitidos. Grep sem resultado; **não verificado** em todas as telas.

**Trava exigida:**
1. Cadência com passo automático exige confirmação ao inscrever: "isto vai mandar WhatsApp sozinho para N leads".
2. Acima de X leads por vez (sugestão: 20), só gestor aprova.
3. Modo teste por cadência que **só envia para números da lista de teste**. Cadência de teste arquivada sozinha em 24 h.
4. Texto com "TESTE" ou "ignorar" no modelo bloqueia o envio automático.
5. Alarme quando um número envia mais de 5 mensagens em 15 min fora do padrão.

### F6 — Banimento do WhatsApp (ALTA)

**Evidência:**
- Existe freio:
  - `pacing.ts:11-41`: aquecimento, intervalo e janela;
  - `process-queue.service.ts:410-436`: taxa de número inválido de 20% e 3 falhas seguidas;
  - créditos em `:386-390`.
- O risco cresce com a tese "IA faz follow-up" porque:
  - o envio é pela conta pessoal do SDR (Evolution, API não oficial; `sendFromUserInstance`, `:393`);
  - **sem** opt-out respeitado (F1) as denúncias sobem;
  - a fila não mede **bloqueios/denúncias** nem "lido sem resposta". **Não verificado** se a Evolution entrega esse sinal.
- O KIT externo faz pior: manda pelo app do Mac via Acessibilidade (KIT §17), sem trilha no CRM.

**Trava exigida:**
- Teto por número e por dia mantido. Freio automático com taxa de resposta "pare/sai" acima de 3% em 50 envios.
- Pausa em 1 clique por SDR (já existe `set-auto-send-paused.ts`) e **global** para a org. **Não verificado** se existe a global.
- Nunca usar o número pessoal do SDR para disparo frio em escala sem o aceite dele por escrito.

### F7 — Dado errado gravado pela IA (ALTA)

**Evidência:**
- `src/features/calls/services/apply-ai-call-outcome.service.ts:105,137`:
  - a trava de confiança baixa (`AI_OUTCOME_REVIEW_CONFIDENCE = 0.7`, `ai-outcome.ts:21`) **só vale** quando a ligação foi armada com `hold_low_confidence`, o que só acontece no discador automático (`cockpit/actions/auto-dial.ts:208`);
  - nos outros caminhos a IA aplica o desfecho com qualquer confiança. **Não verificado** quais chamadores ficam sem a trava.
- `:182-233`: a IA cria retorno (`callback_at`) por conta própria. Data mal lida vira ligação no dia errado. A story já aponta "quinta que vem dita numa sexta".
- `src/features/cockpit/utils/auto-conclude.ts:6`: `AUTO_CONCLUDE_NO_CONVERSATION = true` é **constante no código**. Desligar exige deploy.
- Atualização do CRM (Kommo) pela IA: as memórias registram "card sem responsável" e "card perdido por DNS". Qualquer ação automática nova no Kommo herda isso. **Não verificado** no código desta rodada.

**Trava exigida:**
- Toda ação da IA grava **quem** (IA/modelo), **confiança**, **trecho-fonte** e **estado anterior**, com Desfazer.
- Perdido, reunião e mudança de dono **nunca** são automáticos (opção 2 da story).
- Amostra semanal de 20 ações conferidas por humano. Recuar se o acerto ficar abaixo de 90%.
- Constantes de comportamento (`AUTO_CONCLUDE_*`) viram flag.

### F8 — Ligação/mensagem duplicada ou para a pessoa errada (MÉDIA, discador bem coberto)

**Evidência:**
- Discador com limite de 3 por dia contado no servidor e regras de bloqueio (`cockpit/utils/auto-dial-rules.ts:23,143-156`).
- Sequência de 3 ligações revisada e aprovada hoje (r2).
- Risco que sobra: a **mesma pessoa** em 2 leads (F4) recebe até 6 ligações por dia, porque o limite é por lead.

**Trava exigida:** limite de 3 por dia **por número discado**, além de por lead. A regra do KIT §12.3 é "por número".

### F9 — Falha silenciosa de cron/webhook (ALTA, já aconteceu)

**Evidência:**
- Há rastreio: `src/lib/workers/worker-run.ts:24-46` grava `worker_run_state` e avisa no Sentry se a gravação falhar.
- `src/app/api/cron/health-check-workers/route.ts:106-138` avisa gestores quando um worker passa do `stale_after_hours`. Existe também o monitor externo (migration `20261019130000_uptime_monitor_external.sql`).
- Lacunas:
  - o próprio health-check é um cron. Se o pg_cron parar (já houve atraso no início em horário comercial), só o monitor externo pega;
  - `evolution-webhook` é **webhook**, não cron, e o repasse falho é só `console.warn` (F3), então nenhum alarme dispara;
  - um worker que roda "com sucesso" mas faz 0 (ex.: classifica 0 respostas por 3 dias) não alarma. Só a API4COM tem o alerta de "veio vazio" (`health-check-workers/route.ts:54-97`).

**Trava exigida:** cada automação nova entra com:
- (a) `runTrackedWorker`;
- (b) `stale_after_hours`;
- (c) alerta de "volume zero anormal".

Para webhooks: contagem por hora e alerta de silêncio em horário comercial.

### F10 — LGPD e gravação (ALTA)

**Evidência:**
- O texto e o áudio do lead vão para terceiros: transcrição e classificação pela OpenRouter (`src/features/calls/services/openrouter-client.ts`, `transcription.service.ts`, `call-outcome-classifier.ts`), e IA de mensagens pela Anthropic.
- Sem política de retenção de `lead_messages` (#702, "no_lead sem limite de tempo", citado na r2 de 29/11).
- **Não verificado:** aviso de gravação na ligação, base legal registrada e prazo de apagar gravações. O grep por "retention" achou só crons de recuperar/persistir gravação, nada de expurgo.
- O KIT externo guarda gravação, transcrição e planilha **no computador do SDR** (KIT §26). É dado pessoal fora do controle da empresa e incompatível com a operação no EnriqueceAI.

**Trava exigida:**
- Aviso de gravação no início da ligação ou no roteiro.
- Retenção definida (gravação, transcrição, `lead_messages`, `lead_message_unmatched`), com cron de expurgo.
- Nunca enviar telefone ou e-mail no prompt (a story já diz isso).
- Pedido de exclusão (titular) atendido em 1 lugar e propagado para todos os canais (F1).

### F11 — Lista de leads montada pela IA (MÉDIA)

**Evidência:** o PLAYBOOK externo monta a lista pela Receita, Meta Ads, Google Ads e Econodata, com etapas manuais no console do navegador (Etapa 3, linha ~321). **Não há** no material:
- checagem de bloqueio antes de importar;
- deduplicação contra a base;
- registro de origem para LGPD.

No EnriqueceAI a importação existe, mas **não verificado** nesta rodada se ela cruza com `contact_holds`/`email_suppressions`.

**Trava exigida:** a importação cruza com os bloqueios por telefone e e-mail e com leads existentes **antes** de criar lead, e grava `lead_source` e a base legal.

---

## 2. O que DEVE continuar com humano

| Ação | Por quê |
|---|---|
| Conversar ao vivo e decidir o rumo da ligação | É a tese e é onde está o valor |
| Marcar Perdido / sem interesse | Tira o lead do funil sem volta. É a opção 2 da story |
| Marcar reunião e convidar o closer | Compromisso com terceiro e agenda real |
| Primeira mensagem para lead que **respondeu** | Conversa quente. A IA erra o tom e queima o lead |
| Desbloquear contato / desfazer descadastro | Risco LGPD |
| Inscrever lote em cadência com envio automático acima de N | Incidente de 24/11 |
| Situação delicada (doença, luto, "número errado") | Regra do KIT §12.11-12, boa prática |
| Mudar dono do lead / redistribuir | Afeta meta e comissão |

Pode ser automático e reversível: registrar a ligação, transcrever, sugerir desfecho, criar retorno com data **clara**, bloquear quando o lead pede para sair, avisar "ligar agora" e montar a fila do dia.

---

## 3. O que precisa existir ANTES de ligar cada automação

| Automação | Travas obrigatórias | Métrica de saúde | Chave de desligar |
|---|---|---|---|
| Captura de resposta WhatsApp (flag) | Filtro `bdr_ai`; erro do `update` conferido; aviso também sem cadência; outbox e reenvio do repasse (F2, F3) | respostas recebidas × avisos × `lead_messages`; repasses falhos = 0 | `whatsapp_reply_capture_enabled` (existe) |
| Classificar resposta (story opção 2) | F1 resolvido (bloqueio lido por todos os canais); ambíguo vira sugestão (F4); trilha e Desfazer | % de "Trocar intenção"; acerto ≥ 90% na amostra | flag nova por org **e** por intenção |
| WhatsApp automático (follow-up) | F1, F5 (confirmação, teto de lote, modo teste), freio por "pare" (F6) | envios/dia por número; taxa de "pare"; inválidos; bloqueios | pausa por SDR (existe) + **pausa global** |
| E-mail automático | bloqueio `total` lido; descadastro por resposta | bounce; descadastros; respostas | flag por cadência/org |
| Discador automático + 3x | limite também por número (F8) | ligações por número/dia ≤ 3; queixas | `cockpit_auto_dial` (existe) e chave da sequência (falta, R-2) |
| IA grava desfecho/retorno/CRM | confiança baixa sempre vira sugestão (F7); Perdido e reunião só humano | amostra conferida; Desfazer/semana | flag por ação; `AUTO_CONCLUDE` vira flag |
| Lista montada por IA | cruzar com bloqueios e deduplicar antes de importar (F11) | % duplicado; % bloqueado barrado | importação manual aprovada pelo gestor |

Regra geral: **toda** automação nova nasce **desligada**, com flag por org e lista de usuários (`flag-scope.ts`), `runTrackedWorker`, alarme de silêncio e de volume zero, e um runbook de como voltar atrás.

---

## 4. Plano de piloto

**Fase 0, pré-requisitos (sem lead real):** F1, F2 (filtro `bdr_ai` e erro do update), F3 (outbox), F5 (confirmação e modo teste) e a pausa global prontos e testados. Teste ponta a ponta só com números da equipe.
**Sai quando:** testes verdes e 1 dia de captura sem perda (repasses falhos = 0).

**Fase 1, 1 SDR, 5 dias úteis, só captura e aviso (nada aplicado sozinho):**
- Avança se:
  - 100% das respostas recebidas viram aviso;
  - 0 mensagens enviadas a lead com bloqueio;
  - 0 repasses perdidos;
  - classificação em modo sombra com acerto ≥ 90% numa amostra de 30.
- Recua (desliga a flag no mesmo dia) se:
  - houver **1** envio para quem pediu para sair;
  - houver 1 envio de teste ou em massa;
  - houver mais de 2 respostas perdidas;
  - o WhatsApp do SDR for restringido ou banido.

**Fase 2, mesmo SDR, 5 dias úteis, opção 2 ligada (retorno com data, "ligar agora", descadastro automático):**
- Avança se:
  - "Trocar intenção" fica abaixo de 10%;
  - 0 descadastros indevidos que o SDR teve de desfazer por erro grave;
  - retornos criados na data certa em ≥ 95% da amostra;
  - o SDR confirma que economizou tempo.
- Recua para a Fase 1 se:
  - o acerto ficar abaixo de 90% em 1 semana;
  - houver qualquer Perdido aplicado sem o SDR;
  - houver reclamação de lead.

**Fase 3, 3 SDRs, 2 semanas, com WhatsApp automático de follow-up:**
- Limites iniciais: 20 por dia por número e lote máximo de 20 inscrições.
- Avança se:
  - taxa de "pare" ≤ 3%;
  - nenhum número restringido;
  - nenhum alarme de silêncio sem resposta em 1 h.
- Recua: pausa global e volta para a Fase 2.

**Fase 4, time todo:** só depois de 2 semanas limpas na Fase 3, com o painel semanal (ações da IA, desfeitas, bloqueios respeitados, falhas de cron/webhook) revisado pelo gestor.

---

## 5. Não verificado nesta rodada

- Estado atual das flags no banco (não consultei).
- Se existe pausa global do WhatsApp automático por org.
- Quais chamadores de `applyAiCallOutcome` rodam sem `hold_low_confidence`.
- Se a importação de leads cruza com bloqueios.
- Fluxo de atualização do Kommo pela IA.
- Aviso de gravação e política de retenção em vigor (só confirmei que não achei expurgo no código).
- Sinais de denúncia/bloqueio vindos da Evolution.
