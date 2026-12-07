# Atlas (Planejador): "o SDR só conversa, a IA faz o resto"

- **Fonte:** código `plano-sdr/main`, commit `22b85916`, lido sem alterar nada. Caminhos relativos a `main/`.
- **Não usado:** banco, deploy e rede. Estado das flags em produção: **não verificado** nesta rodada, salvo o que veio no pedido (captura de WhatsApp desligada para a V4) e o que levantei antes (`lead_messages_capture` ligada para a V4).
- **Materiais de comparação:** `KIT-SDR-COMPLETO.md` e `PLAYBOOK_NaPinca_IA.md`, lidos só como referência.
- **Legenda de "quem faz":**
  - **SDR**: o SDR clica na tela.
  - **Auto**: automático, por cron ou webhook.
  - **Auto-OFF**: automático, mas desligado por flag ou env.
  - **Gestor**: só o gestor faz.

---

## 1. O dia do SDR hoje, passo a passo

### A. Lista (antes de ligar)

| # | Passo | Quem | Cliques | Onde |
|---|---|---|---|---|
| A1 | Montar lista fria por ICP (segmento, anúncios, CNPJ da Receita) | **ninguém**: não existe | — | Econodata, BrasilAPI, Receita e Meta Ads Library: não encontrados no repo |
| A2 | Buscar pessoas no Apollo e importar | SDR/Gestor | ~3–5 | `src/features/leads/services/apollo.service.ts:137-154`, `ApolloImportView.tsx:295`; 1 crédito por pessoa (`import-apollo-leads.ts:112-114`) |
| A3 | Importar CSV | SDR/Gestor | ~3 | `src/features/leads/components/ImportView.tsx:115-127`; deduplica por CNPJ, depois e-mail, depois razão social + telefone (`actions/import-leads.ts:45-51,246-254`); limite de 1000 linhas (`utils/csv-parser.ts:60`) |
| A4 | Lead inbound pela API | Auto | 0 | `src/app/api/v1/leads/route.ts:92`, `inbound-api/services/inbound-lead.service.ts:118-125` |
| A5 | Escolher o SDR (rodízio) | **Auto-OFF** | — | flags `lead_assignment_shadow/enforced` nascem `false` (`supabase/migrations/20261107190000_lead_assignment_policy.sql:192-193`); `assignLeadByPolicy` não tem chamador (`contact-engine/services/lead-assignment.service.ts:398`); o rodízio real roda fora do app (skill LeadBroker) |
| A6 | Enriquecer (n8n: Receita, Maps, Ads, Apollo) | SDR | 1 por lead | `LeadDetailHeader.tsx:271` → `leads/actions/trigger-lead-enrichment.ts:14`; não há enriquecimento automático no repo (`supabase/functions/enrich-leads/index.ts:27` chama uma rota que não existe) |
| A7 | Filtrar por ICP ou por perda anterior antes de ligar | **não existe** | — | o fit score só ordena e mostra badge (`leads/schemas/lead.schemas.ts:194`); a blacklist só barra e-mail (`cadences/actions/execute-cadence.ts:379`) |
| A8 | Pôr o lead em cadência ("Iniciar novos leads") | SDR | ~4–5 | `activities/components/ActivityQueueView.tsx:542` → `StartNewLeadsModal.tsx:430-440`; a amostra **não tem ordem de prioridade** (`activities/actions/fetch-cadences-with-availability.ts:157-179`) |

### B. Ligação (Cockpit)

| # | Passo | Quem | Cliques | Onde |
|---|---|---|---|---|
| B1 | Ligar o discador | SDR | 1 ("Iniciar discagem") | `cockpit/components/CockpitAutoDialBar.tsx:101-104`; liga de verdade só com a flag `cockpit_auto_dial_live` (`cockpit/services/cockpit-auto-dial-flag.ts:23-26`) |
| B2 | Escolher o próximo lead: retorno vencido primeiro, depois quente, depois frio | Auto | 0 | `cockpit/services/cockpit-auto-dial.service.ts:434-441`; regras em `cockpit/utils/auto-dial-rules.ts:12-23` (3 por dia, 1 h de intervalo, 400 por dia, seg–sex 8h–20h, sem feriado, respeita bloqueio `total`/`prospeccao`) |
| B3 | **3 ligações seguidas** se não atende (15 s entre elas, mesmo número) | Auto (NOVO 30/11) | 0; "Pular" opcional | `auto-dial-rules.ts:237-243`; não repete quando a linha deu ocupado, recusou ou o número é inválido (`:249-256`); `cockpit-auto-dial-machine.ts:126-136,160-169` |
| B4 | Ligar para os outros números do lead | **não existe** no motor | — | disca só 1 número (`cockpit-auto-dial.service.ts:667-670`) |
| B5 | Cartão com quem está na linha: dados, abertura, perda anterior, histórico | Auto | 0 | `MotorLeadSidePanel` (:151-178); a abertura sai por regra, não por IA (`cockpit/utils/lead-card.ts:132-138`); o contexto depende da flag `call_cockpit_v1` (`call-context.service.ts:33`) |
| B6 | Caixa postal: escutar ao vivo e desligar | **Auto-OFF** (piloto V4) | 0 / 1 ("Não foi conversa") | flags `webphone_live_amd` + `webphone_voicemail_autohangup` (`app/api/webphone/live-amd/token/route.ts:22-27`); org fixa no código (`integrations/webphone/live-amd-flag.ts:5-6`) |
| B7 | Atendeu e conversou: o motor **para e espera o SDR** | SDR | 1+ | `cockpit-auto-dial-machine.ts:152-155`; botões em `AutoDialAnsweredActions.tsx:90-167` |
| B8 | IA classifica a gravação e aplica o desfecho, o resumo e o retorno | Auto; abaixo de 0,7 de confiança só sugere | 0 | `calls/ai-outcome.ts:18-21`, `calls/services/call-outcome-classifier.ts:66-80`, `apply-ai-call-outcome.service.ts:162-185` |

### C. Registro e próximo passo (logo após a conversa)

| # | Passo | Quem | Cliques | Onde |
|---|---|---|---|---|
| C1 | "Ligar depois": retorno + pausa da cadência | SDR | ~3 | `MotorCallbackDialog.tsx:104-127` → `calls/services/schedule-callback.service.ts:65-159`; **não cria evento no Google Agenda** (`:16`) |
| C2 | "Indicou outra pessoa" | SDR | ~5 + campos | `ReferContactDialog.tsx:64-77,236-255` |
| C3 | **Agendar reunião**: horário do closer, campos, convite com Meet, lead `qualified`, grupo de WhatsApp | SDR | ~4–5 + faturamento digitado | `CallMeetingDialogs.tsx:412,651-720` → `integrations/actions/schedule-meeting.ts:104-106,162-173,267,307` |
| C4 | Card no Kommo | Auto, mas **só depois** (feedback do closer, ganho ou cron) | 0 | `leads/services/crm-push.service.ts:54-58`, `app/api/feedback/route.ts:310` |
| C5 | Desqualificar / perdido | SDR | ~3 | `MarkLeadLostDialog.tsx:172` → `leads/actions/lead-lifecycle.ts:87`; **não cria `contact_holds`** (0 ocorrências no arquivo), então "me tira da lista" na ligação não bloqueia WhatsApp/e-mail fora da cadência |
| C6 | Anotação / observação | SDR digita; a IA grava o resumo quando aplica B8 | — | `apply-ai-call-outcome.service.ts:162-185` |

### D. Follow-up (WhatsApp e e-mail)

| # | Passo | Quem | Cliques | Onde |
|---|---|---|---|---|
| D1 | E-mail da cadência | Auto (só cadência `auto_email`; cadência mista precisa da flag `cadence_mixed_auto_email_v1`) | 0 | `cadences/actions/execute-cadence.ts:298,311-315,494-498` |
| D2 | E-mail personalizado por IA | Auto, se o passo tiver `ai_personalization` | 0 | `execute-cadence.ts:681-694`, `ai/services/ai.service.ts:39,146` |
| D3 | WhatsApp automático (Evolution, com ritmo controlado) | Auto, por passo (`auto_send`) | 0 | `whatsapp-auto-send/services/enqueue.service.ts:66,79`; ritmo em `utils/pacing.ts:11-35` (20 a 80 por dia, 2–6 min entre envios, no máximo 3 sem resposta) |
| D4 | WhatsApp/e-mail manual da tarefa | SDR | ~2 | `activities/components/ActivityWhatsAppCompose.tsx:208`, `ActivityEmailCompose.tsx:322`; a tela de tarefa **não** usa o gerador de IA (o gerador só aparece em `AutoEmailStepEditor.tsx`) |
| D5 | Follow-up pós-ligação sob medida ("mandar material", "retorno combinado") | **não existe**; o SDR faz à mão | — | não encontrado |

### E. Resposta do lead

| # | Passo | Quem | Onde |
|---|---|---|---|
| E1 | Resposta por e-mail: grava `replied`, para a cadência, avisa o SDR | Auto (cron) | `cadences/actions/check-email-replies.ts:357-394`; texto `null` (`message_content`); não filtra `bdr_ai` |
| E2 | Resposta por WhatsApp (Evolution, edge): para a cadência e avisa | **Auto-OFF** (`whatsapp_reply_capture_enabled`) | `supabase/functions/_shared/whatsapp-reply.ts:16,40-41,138-152`; **não ignora `bdr_ai`**: a busca de inscrição (`:93-101`) não filtra por executor |
| E3 | Resposta por WhatsApp (Meta): para a cadência e avisa | Auto | `app/api/webhooks/whatsapp/route.ts:346-376` |
| E4 | Gravar o texto em `lead_messages` | Auto (flag `lead_messages_capture`) | `lead-messages/inbound.ts:144-208`, `record.ts:57-80`; **só grava**: não para a cadência e não avisa o SDR |
| E5 | IA lê a resposta e decide o próximo passo | **não existe** (story aprovada, opção 2) | `reply_classifications` / `classify-lead-replies`: não encontrados |
| E6 | O SDR vê a resposta | Notificação + aba do lead (flag `lead_channel_chat`) | `leads/components/LeadDetailTabs.tsx:166`; o Cockpit só lê `interactions` do tipo `replied` (`cockpit/services/call-context.service.ts:125-126`), então o texto que está **só** em `lead_messages` não aparece no Cockpit |

### F. Reunião e pós

| # | Passo | Quem | Onde |
|---|---|---|---|
| F1 | Lembretes da reunião (e-mail + WhatsApp) | **Auto-OFF** (`MEETING_REMINDERS_ENABLED`, sem isso só simula) | `meeting-reminders/actions/run-meeting-reminders.ts:25-28` |
| F2 | Cadência anti-no-show | **Auto-OFF** (`anti_no_show_cadence`) | `anti-no-show/flag.ts:8`, `run-meeting-reminders.ts:38-47` |
| F3 | Feedback do closer (realizada / no-show / desqualificada) e card no Kommo | Closer clica no link | `app/api/feedback/route.ts:310-330` |
| F4 | Reunião sem desfecho: tarefa para o SDR após 24 h, gestor avisado após +2 dias úteis | Auto | `app/api/cron/meeting-outcome-check/route.ts:20-24` |
| F5 | Ganho | SDR | `leads/actions/lead-crm.ts:314` |
| F6 | Perdido automático (fim de cadência e inatividade) | Auto | `cadences/services/cadence-end-loss.service.ts:11-37`, `cadences/actions/expire-inactive-leads.ts:50` |
| F7 | Resumo do dia | Só da discagem (SDR); e-mail às 21h só para gestores | `cockpit/components/DialerDaySummary.tsx:21`, `cadences/actions/daily-summary.ts:233-236` |

**Já existe hoje (BDR IA "Ana", `executor=bdr_ai`):**
- A IA conversa sozinha por e-mail (`email-conversations/actions/ingest-email-inbox.ts:33-42,226`).
- A IA marca reunião na agenda do closer (`bdr-agenda/actions/meeting-requests.ts`).
- Tudo isso fica no n8n e fora da fila do SDR (`activities/utils/fila-humana.ts:11-13`).
- **Nenhuma tela do app lê `email_conversations`.** No handoff da Ana, o SDR não é avisado: o sistema só cria um bloqueio do tipo `conversa` (`app/api/v1/email-conversations/[id]/[action]/route.ts:78`).

**Total de cliques do SDR num lead que vira reunião:**
- 1 clique para iniciar o discador (vale para o dia).
- ~5 cliques + 1 campo digitado para agendar.
- ~2 cliques por follow-up manual.

**Num lead que pede retorno:** ~3 cliques, e o retorno **não** entra no Google Agenda.

**Onde o SDR ainda trabalha "fora da conversa":**
1. Montar a lista (A1, A2, A3).
2. Enriquecer (A6).
3. Pôr o lead em cadência (A8).
4. Registrar o desfecho de cada atendida (B7).
5. Agendar (C3).
6. Follow-up sob medida (D5).
7. Ler e tratar respostas (E5, E6).
8. Bloquear quem pediu para sair (C5).

---

## 2. Comparação item a item

### 2.1 Kit SDR (discador local + Claude Code)

| Item do kit | EnriqueceAI | Situação |
|---|---|---|
| Discagem em fila, sem tempo ocioso (~5 s) | motor do Cockpit, contagem de 5 s (`activities/utils/auto-dialer.ts:7,28`) | **já temos** |
| Máximo de 3 por número por dia, contadas na operadora | 3 por lead por dia, contadas no banco (`auto-dial-rules.ts:12`) | **já temos** (conta por lead, não por número) |
| 3 tentativas **intercaladas** com outros leads (kit §1) | o pedido do Vini de 30/11 é o contrário: 3 **seguidas** (`auto-dial-rules.ts:237`) | **diferente de propósito**; anotar que o kit intercala |
| Vários telefones por lead (decisor → celular → tel 2 → fixo); "número errado" tira só aquele número | o motor disca 1 número (`cockpit-auto-dial.service.ts:667-670`); o Power Dialer disca todos, mas só o gestor usa | **parcial** |
| Card de quem está na linha (nunca o próximo) | `MotorLeadSidePanel` + contexto (`call-context.service.ts:137`) | **já temos** |
| Abertura por motivo da perda (Chris Voss) | abertura por regra + "Perda anterior" (`lead-card.ts:132-138`) | **parcial** (sem perguntas por motivo nem por segmento) |
| Destaque amarelo de observação importante no próximo contato | anotações e histórico no painel | **parcial** (sem "destaque" curado pela IA) |
| Separar caixa postal de humano (transcrição + frases de máquina) | IA de desfecho (`call-outcome-classifier.ts:70`) + escuta ao vivo (Auto-OFF) | **já temos** (a escuta ao vivo está em piloto) |
| Derrubar caixa postal ao vivo nos primeiros 45 s | `webphone_voicemail_autohangup` (Auto-OFF, piloto V4) | **parcial** |
| Nunca religar para quem já conversou | "conversou hoje" sai da fila (`auto-dial-rules.ts:150`) | **parcial**: vale só no dia; o kit bloqueia de vez até haver retorno |
| A IA lê a conversa e preenche status + observação | aplica sozinha a partir de 0,7 (`apply-ai-call-outcome.service.ts:162-185`), mas o motor **espera o clique** do SDR na atendida (`machine.ts:152-155`) | **parcial** |
| Retorno pedido vence o bloqueio e entra no topo | retorno vencido fura o intervalo e o "conversou" (`auto-dial-rules.ts:134-137`) | **já temos** |
| **Todo retorno vira evento no Google Agenda** | não cria (`schedule-callback.service.ts:16`) | **falta** |
| Pediu para sair → sem interesse + bloqueio na hora | Perdido sem `contact_holds` (`lead-lifecycle.ts:87`) | **falta** o bloqueio |
| Filtro de perdidos antes de ligar (motivos aceitos/recusados + nota) | recovery fixa só para inbound perdido (`leads/services/inbound-recovery.service.ts:40-53`) | **parcial** |
| Fila única: retornos no topo → novos → "mortos" no fim | retorno → quente → frio (`cockpit-auto-dial.service.ts:337-459`) | **parcial** (sem fila de "mortos") |
| Follow-up WhatsApp/e-mail por modelo ("pediu material", "retorno combinado") com ordem do SDR | só cadência fixa e envio manual da tarefa (D3, D4) | **falta** o follow-up gerado pela conversa |
| Material com case do mesmo segmento | não encontrado | **falta** |
| Enriquecimento (Instagram, site, "vulnerabilidades") no card | botão Enriquecer no n8n (A6); nada disso aparece no card do motor | **parcial** |
| Fechar o dia / relatório semanal | Resumo do dia só da discagem; e-mail diário só para gestores | **parcial** |
| Pausar / retomar / parar sem perder o lugar | botões Pausar, Retomar, Parar (`CockpitAutoDialBar.tsx:107-137`) | **já temos** |
| Situação delicada (luto, doença): não religar no dia | não encontrado | **falta** (pode virar desfecho) |
| LGPD: token só no `.env`, gravação local | gravações na operadora/Supabase; token em `webhook_events` já foi um incidente | **outro modelo** (servidor); fora do escopo |

### 2.2 Playbook NaPinça (montagem de lista)

| Item | EnriqueceAI | Situação |
|---|---|---|
| ICP formal (segmento, sócios, faturamento, anúncios) | fit score por regras; não filtra (`settings-prospecting/actions/save-fit-score-rules.ts:72`) | **parcial** |
| Base da Receita por CNAE, porte e sócios | não encontrado | **falta** |
| Contar anúncios ativos na Meta (20–50) | só dentro do n8n de enriquecimento, por lead (A6) | **falta** em lote |
| Google Ads Transparency | idem | **falta** em lote |
| Validação "cliente V4" | não encontrado no repo | **falta** (não verificado se há API) |
| Faturamento (Econodata) | campo digitado no agendamento (`CallMeetingDialogs.tsx:691`) | **falta** |
| Dedupe e importação | CSV/Apollo com dedupe (A2, A3) | **já temos** |
| Entrega em planilha com "motivo da escolha" | sem campo "motivo da escolha" na importação | **parcial** (cabe em `custom_fields`, não verificado) |

---

## 3. Proposta em fases

**Princípio:** primeiro tirar o que o SDR faz depois da conversa (registro, retorno, follow-up, respostas), depois a lista. Toda ação nova da IA segue a opção 2 da story: faz sozinha o que é reversível ou obrigatório e só sugere o que é definitivo.

### Fase 0: pré-requisitos e ligar o que já existe (P)
- **Dependências:** nenhuma. É configuração, com o aval do Vini.
- **O quê:**
  1. A captura antiga de WhatsApp (`_shared/whatsapp-reply.ts:93-101`) passa a **ignorar `executor=bdr_ai`**, como a story decidiu em 07/11. Depois disso, ligar `whatsapp_reply_capture_enabled` para a V4.
  2. Ou então: a captura nova (`lead-messages/inbound.ts:144`) assume o papel de parar a cadência e avisar o SDR, e a antiga é aposentada. **Decisão do Vini:** escolher **uma** das duas, para não haver dupla notificação.
  3. Avaliar ligar `webphone_voicemail_autohangup` / `webphone_live_amd`, `MEETING_REMINDERS_ENABLED` e `lead_channel_chat`. Estado atual em produção: não verificado.
- **Reaproveita:** tudo o que já existe.
- **Pronto quando:**
  - um lead de cadência de SDR responde no WhatsApp e, em até 1 min, a cadência fica `replied` e o SDR recebe a notificação;
  - um lead da Ana que responde **não** para a cadência dela;
  - medido em 3 respostas reais.

### Fase 1: IA lê a resposta e decide (story aprovada, opção 2) (M/G, 2 PRs)
- **Dependências:** Fase 0.
- **O quê:** escopo IN da story (`docs/stories/reply-intent-ai-next-step.story.md:58-66`):
  - texto do e-mail;
  - cron `classify-lead-replies`;
  - tabela `reply_classifications`;
  - ações por intenção;
  - `execute-cadence` respeitando `contact_holds` `total`;
  - bloco "Respostas" no Cockpit.
- **Ajuste ao código novo:** ler o texto de `lead_messages`, que já tem o WhatsApp (E4), em vez de `interactions.message_content`.
- **Reaproveita:**
  - `calls/services/call-outcome-classifier.ts` (modelo de classificador);
  - `schedule-callback.service.ts` (retorno);
  - `cadence-end-loss.service.ts` (perda);
  - `email_suppressions`.
- **Pronto quando:** critérios 1–10 da story (`:76-85`); acerto ≥ 90% em 2 semanas de piloto com 1 SDR; o bloco "Respostas" mostra o texto que está só em `lead_messages`.

### Fase 2: depois da ligação, a IA registra sozinha (M)
- **Dependências:** nenhuma; pode rodar em paralelo à Fase 1.
- **O quê:**
  1. Na atendida, o motor deixa de esperar o clique quando a IA aplicou com confiança ≥ 0,7. Mostra "IA registrou: X — Desfazer" e segue para o próximo lead (`cockpit-auto-dial-machine.ts:152-155`).
  2. "Pediu para sair" na ligação passa a criar `contact_holds` `total` + `email_suppressions` (hoje `lead-lifecycle.ts:87` não cria).
  3. Destaque curado pela IA ("JÁ CONVERSOU: …") no cartão do próximo contato.
- **Reaproveita:** `apply-ai-call-outcome.service.ts`, `MotorLeadSidePanel`.
- **Pronto quando:** em 1 dia de piloto, ≥ 80% das atendidas sem conversa útil seguem sem clique do SDR; 0 lead com pedido de saída recebe contato nos 7 dias seguintes (SELECT de conferência).

### Fase 3: retorno e reunião sem digitação (M)
- **Dependências:** Fase 2 (a IA extrai a data e a hora da transcrição).
- **O quê:**
  1. O retorno vira evento no Google Agenda do SDR, sem convidar o lead (hoje `schedule-callback.service.ts:16` não cria). A OAuth do Google do SDR já é exigida no agendamento (`schedule-meeting.ts:104-106`).
  2. "Agendar reunião" já abre preenchido com o horário e o faturamento ditos na ligação, e o SDR só confirma: de ~5 cliques + digitação para 1–2 cliques.
- **Reaproveita:** `integrations/services/calendar.service.ts:296`, `CallMeetingDialogs.tsx`.
- **Pronto quando:**
  - 100% dos retornos criados no piloto aparecem na agenda com título `Retorno: <Empresa>`;
  - agendar reunião depois de uma ligação leva ≤ 2 cliques quando a IA achou data e hora.

### Fase 4: follow-up gerado pela conversa (M)
- **Dependências:** Fases 1 e 2 (precisa saber o que foi combinado); Fase 0 (WhatsApp automático com o ritmo de `pacing.ts`).
- **O quê:** depois da ligação ou da resposta, a IA redige o WhatsApp/e-mail do combinado ("pediu material", "retorno combinado"). No começo o SDR aprova em 1 clique; depois vira envio automático por **autorização permanente**, como no kit §17.
- **Reaproveita:**
  - `AIService` (`ai/services/ai.service.ts`), hoje sem uso na tela de tarefa;
  - fila do WhatsApp automático (`whatsapp-auto-send/services/enqueue.service.ts`);
  - envio por Gmail de `activities/actions/execute-activity.ts:233`.
- **Pronto quando:** cada atendida com combinado gera um rascunho em ≤ 2 min; ≥ 70% dos rascunhos vão sem edição no piloto; respeita o ritmo e os bloqueios.

### Fase 5: vários números por lead no motor (P/M)
- **Dependências:** nenhuma.
- **O quê:** o motor tenta os números de `lead.phones` em ordem, e "número errado" tira só aquele número (kit §10.1 e §12.12).
- **Reaproveita:** a rodada do Power Dialer (`activities/utils/auto-dialer.ts`).
- **Pronto quando:** um lead com 2 números, sem atender no 1º, é ligado no 2º no mesmo dia; o número marcado como errado não volta.

### Fase 6: lista e entrada sem o SDR (G)
- **Dependências:** nenhuma técnica, mas é o maior esforço. Fazer por último ou com time separado.
- **O quê:**
  1. Ligar o rodízio no app (`assignLeadByPolicy` sem chamador, flags em `false`).
  2. Enriquecimento automático na entrada: hoje é botão, e `enrich-leads` está morto.
  3. Inscrição automática em cadência por regra, com ordem por fit (hoje a amostra não tem ordem).
  4. Filtro de perdidos por motivo e nota antes de religar (kit §10.2).
  5. Lista fria pelo playbook: Receita + Meta + Google + validação V4. Começar com importador de planilha com "motivo da escolha"; o garimpo automático fica para depois, por causa dos limites de Meta e Econodata (playbook §4).
- **Reaproveita:**
  - `contact-engine/services/lead-assignment.service.ts`;
  - `trigger-lead-enrichment.ts`;
  - `StartNewLeadsModal` / `manage-cadences.ts:326`;
  - fit score.
- **Pronto quando:**
  - um lead inbound chega e, sem clique, tem dono, foi enriquecido e está em cadência em ≤ 10 min;
  - lote de lista fria importado com motivo e CNPJ, sem duplicados.

### Resumo das dependências

```
F0 ──► F1 ──┐
F2 ──► F3   ├──► F4
F2 ─────────┘
F5 (independente)   F6 (independente, maior)
```

**Ordem sugerida:** F0 → (F1 ∥ F2) → F3 → F4 → F5 → F6.

### Decisões do Vini
1. Captura de WhatsApp: consertar a antiga para pular `bdr_ai`, ou a nova (`lead_messages`) assumir parar a cadência e avisar o SDR?
2. Fase 2: o motor pode seguir sem clique na atendida quando a IA registrou com confiança ≥ 0,7?
3. Follow-up da Fase 4: sempre com aprovação, ou autorização permanente por tipo de mensagem?
4. Retorno no Google Agenda: agenda do SDR (como no kit) ou agenda própria do time?
5. Ligar os pilotos desligados (escuta de caixa postal, lembretes de reunião, anti-no-show) antes de abrir as fases novas?

### Não verificado
- Estado real em produção das flags `cockpit_auto_dial_live`, `webphone_live_amd`, `lead_channel_chat` e `cadence_mixed_auto_email_v1`, e do env `MEETING_REMINDERS_ENABLED`.
- Onde o cron `meeting-reminders` é agendado.
- Se existe API da "validação V4" para consulta automática.
- Uso de `custom_fields` para "motivo da escolha".
