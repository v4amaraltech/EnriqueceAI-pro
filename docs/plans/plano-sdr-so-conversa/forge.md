# Viabilidade técnica: "o SDR só conversa, a IA faz o resto"

Forge (Programador) · 30/11 · base: `plano-sdr/main` (`22b85916`). Só leitura: nada foi alterado, enviado ou publicado.

- Caminhos sem prefixo são relativos a `src/`.
- **Estado das flags em produção: não verificado.** Rodei um único `select 1` no Supabase (não lê nem altera dados) antes de parar, porque o pedido proíbe banco.
- Esforço: P = até 2 dias, M = 3 a 8, G = mais de 8. São estimativas minhas, não medições.
- O kit e o playbook foram lidos só como material de comparação.

## Resumo

| # | Frente | Já existe? | Falta | Esforço | Risco |
|---|---|---|---|---|---|
| 1 | Caixa postal: desligar sozinho | **Sim**, atrás de flag | Travar falso positivo, medir | P/M | **Alto** hoje |
| 2 | Registrar resultado, retorno, perda, reunião | Parcial | Reunião, perda, status; um só classificador; medição | M/G | Médio/alto |
| 3 | Follow-up WhatsApp/e-mail sozinho | Parcial (passos de cadência) | Parar ao receber resposta; bloqueios; texto pós-ligação | M | **Alto** (ban, LGPD) |
| 4 | Marcar reunião sozinho | Peças prontas | Ligar transcrição → agenda com confirmação | M/G | Alto |
| 5 | Card: abertura, vulnerabilidades, cases | Abertura sim; resto não | Dados e tela | P (cases) / M-G (vulns) | Baixo |
| 6 | Lista estilo NaPinça | Não | Pipeline externo + importação | P (usar) / G (dentro) | Médio |

## 1. Caixa postal e filtro de chamadas

**Existe, e usa o áudio remoto do webphone embutido.**
- O navegador pega a faixa remota do JsSIP (`features/integrations/webphone/webphone-client.ts:101`), manda para a AssemblyAI em streaming com token curto (`app/api/webphone/live-amd/token/route.ts:17-39`) e classifica por frases de operadora (`features/calls/live-amd-phrases.ts:35-102`).
- Com confiança ≥ 0,84 desliga pelo mesmo caminho do botão (`live-amd-browser.ts:99-107`; `WebphonePanel.tsx:243-269`).
- Não desliga se o SDR usou o teclado (`webphone-client.ts:665`).
- O motor do Cockpit já reage e segue para o próximo (`features/cockpit/hooks/use-cockpit-auto-dial.ts:878-888`).
- Flags: `webphone_live_amd` **e** `webphone_voicemail_autohangup` (`live-amd-flag.ts:3-27`; sem a segunda nada é capturado, `token/route.ts:26-28`).
- Os documentos se contradizem: `docs/plans/plano-crm-autonomo.md:32` lista a segunda como em produção para a V4; `docs/plans/cockpit-motor-automatico/lacunas-manual-discador.md` (linha "M§6.6") diz desligada. **Conferir antes de tudo.**

**Problema encontrado (testei o classificador localmente, numa cópia do arquivo):** ele desliga ligação com gente.

| Fala do lead | Resultado |
|---|---|
| "o nosso site está fora do ar desde ontem" | desliga |
| "eu quase não atendo, cai na caixa postal" | desliga |
| "agora ele não pode atender, quer deixar recado?" (secretária) | desliga |
| "alô quem fala" | não desliga |

- Motivo: a frase de operadora vence a checagem de pessoa (`live-amd-phrases.ts:183-191`), e a escuta vale a ligação inteira (`live-amd-session.ts`, comentário de `createLiveAmdSession`; sem limite em `live-amd-browser.ts:99`).
- O kit resolve com duas travas: só age nos primeiros 45 s e **nunca** desliga depois de ouvir pessoa. Recomendo copiar as duas. **P (1 a 2 dias).**
- Se a flag estiver ligada, isso é risco **hoje**: eu desligaria até corrigir.

**Filtro de chamadas (triagem do celular):** não há detector que desligue ou pule, e a frase "se você disser seu nome…" é classificada como pessoa (testado). Está certo não desligar: o lead costuma atender depois (`transcription-engine/voicemail.ts:1-9`). Dá para só avisar na tela ("triagem: diga nome e motivo"), **P**.

Divergência: `voicemail.ts` ignora "após o sinal", mas a escuta ao vivo desliga com ela (`live-amd-phrases.ts:85`). Vale unificar.

**API4COM:** não encontrei no código nenhum sinal dela de "caixa postal"; só `hangup_cause` no fim. Se ela oferece AMD próprio: **não verificado**.

**Bloqueios:** custo e chave da AssemblyAI (`assemblyai-token.ts:18-20`); histórico de a captura travar o botão Desligar (commit `0f374550`, #617). Taxa real de acerto: **não verificada**. A telemetria já é gravada em `calls.metadata.live_amd`, então dá para medir com 50 a 100 ligações revisadas.

## 2. Registrar tudo a partir da transcrição

**Há dois caminhos paralelos:**

**A. Power Dialer / Cockpit (Whisper + GPT-4.1 pela OpenRouter)**
- Classifica em 5 desfechos, com resumo e data de retorno (`features/calls/services/call-outcome-classifier.ts:59-86,149-175`; modelo em `openrouter-client.ts:5-6`).
- Grava desfecho (sem sobrescrever o do SDR), anotação e **agenda o retorno**, pausando a cadência (`apply-ai-call-outcome.service.ts:164-231`; `schedule-callback.service.ts`).
- Só roda em ligação marcada: Power Dialer (`features/activities/actions/complete-dialer-call.ts:200-212`) e Cockpit (`features/cockpit/services/call-outcome.service.ts:75-98`). No Cockpit, confiança < 0,7 vira só sugestão (`apply-ai-call-outcome.service.ts:136-152`). Ligação manual não passa por aqui.

**B. Motor de transcrição (AssemblyAI + JEV)** — flag `call_transcription_engine_v1`, atendidas ≥ 30 s (`transcription-engine/constants.ts:2,31`).
- O JEV reconhece "reunião marcada", "retorno", "sem interesse" (`jev.client.ts:12`).
- `crm-auto-update` calcula o que mudaria no CRM (`decision.ts:165`). Em modo `live` só escreve caixa postal ≥ 0,85 e não atendimento/falha técnica pelo `hangup_cause` (`crm-auto-update/constants.ts:1-37`). **Reunião, retorno, status e perda ficam só no log.** Flags `crm_auto_update_v1` e `_live`.

| Ação pedida | Hoje |
|---|---|
| Resultado e anotação | A: sim. B: só caixa postal / não atendeu |
| Retorno | A: sim |
| Status do lead | Não automático (B só propõe) |
| Perda | **Não** (`markLeadAsLost`, `features/leads/actions/lead-lifecycle.ts:87`, exige usuário logado; versão de serviço em `features/cadences/services/cadence-end-loss.service.ts:49`) |
| Reunião | **Não** |
| Pedido de descadastro falado | Só detectado e registrado (`crm-auto-update/opt-out.ts`) |

**Qualidade: não verificada.** O instrumento já existe: views `crm_auto_update_shadow_agreement_daily` e `_comparison` (`docs/runbooks/crm-auto-update-shadow.md`, "Medir").
- Para o caminho A não achei medição. Dá para comparar `metadata.ai_outcome` com o que o SDR corrigiu.
- Régua sugerida: 2 semanas em sombra; automatizar cada ação só com ≥ 90% de acerto (mesma régua da story de respostas) e, para perda, sempre 1 clique do SDR.

**Recomendação:** escolher **um** classificador antes de ampliar. Hoje a mesma ligação pode ser transcrita e julgada duas vezes, com regras diferentes. **M** para unificar; **M** para retorno/status/sugestão de perda no Cockpit.

**Bloqueios:** flags e chaves (`OPENROUTER_API_KEY`, `ASSEMBLYAI_API_KEY`); atraso da gravação da API4COM; aviso de gravação/LGPD (**não verificado**).

## 3. Follow-up WhatsApp / e-mail sozinho

**Existe para passo de cadência, não para "follow-up do que foi conversado".**
- Fila por número do SDR (`features/whatsapp-auto-send/services/enqueue.service.ts`, chamada em `process-queue.service.ts:128`); ignora cadências da IA (`enqueue.service.ts:79`).
- Proteções (`whatsapp-auto-send/utils/pacing.ts:11-41`): 20/dia subindo até 80, intervalo de 2 a 6 min, 8h-18h úteis, "digitando…", para após 3 sem resposta, freio por falhas ou números inválidos.
- Só usa o número do próprio SDR (`features/integrations/services/whatsapp-evolution.service.ts:93`).
- E-mail automático: `cadences/actions/execute-cadence.ts` (cadência mista atrás de `cadence_mixed_auto_email_v1`), com supressão de descadastrados (`:387`).

**Furos que precisam fechar antes de ligar mais automação:**
1. **A resposta capturada hoje não para nada.** A rota `app/api/webhooks/evolution/messages/route.ts` grava em `lead_messages`. A fila só cancela se houver `interactions.type='replied'` (`process-queue.service.ts:354`, `countUnanswered` em `:722`). Quem cria esse `replied` é `supabase/functions/_shared/whatsapp-reply.ts:123-142`, desligado para a V4.
2. Esse arquivo **não ignora `bdr_ai`**: pega qualquer inscrição ativa e para todas (`whatsapp-reply.ts:93-102,138-142`), contra a decisão registrada na story de 07/11. Corrigir antes de ligar a flag. **P**, mais deploy da edge pelo runbook.
3. **`contact_holds` (pedido de não contato) não é consultado** na fila de WhatsApp nem no motor de e-mail: não há nenhuma referência em `features/whatsapp-auto-send` nem em `features/cadences`. **P/M**, prioridade LGPD.
4. Follow-up logo após a ligação (com a dor citada, cases): não existe. A IA só personaliza texto de template (`process-queue.service.ts:490`). Seria: rascunho a partir da transcrição → SDR aprova com 1 clique → mesma fila. **M**.

**Limites e risco de ban:** a Evolution não é oficial e o risco não zera (story `whatsapp-evolution-paced-sending`, seção Riscos). O limite real do WhatsApp é desconhecido. Há incidentes registrados: teste enviado a leads reais (`docs/sessions/2026-11/2026-11-24-incidente-whatsapp-teste.md`) e, pelas minhas notas de 30/11, número desconectado com código 403 (**não reverificado**). Recomendo: automático só para quem já falou com a gente; rascunho com 1 clique no resto; nunca mensagem fria em massa.

## 4. Marcar reunião sozinho

**Peças existem; ligação automática não.**
- `scheduleMeeting` cria evento com Meet, reserva horário do closer e registra (`features/integrations/actions/schedule-meeting.ts:52-130`; `services/calendar.service.ts:267`). Exige usuário logado, **faturamento > 0**, closer e campos obrigatórios (`schedule-meeting.ts:62-98`).
- A agenda do closer é lida por freeBusy/eventos (`features/closer-calendar/read.ts`).
- A BDR IA já tem fluxo sem humano na tela: sugerir horários, reservar, criar evento idempotente e confirmar (`features/bdr-agenda/actions/meeting-requests.ts:59,83,97,133,300`; API com chave em `app/api/v1/meeting-requests/route.ts`). **É o que reaproveitar.**
- Falta: extrair da transcrição data, hora, e-mail do lead e closer. O classificador A não tem desfecho "reunião" (`call-outcome-classifier.ts:66-71`).

**Risco alto:** data ou e-mail errado envia convite ao cliente (`sendUpdates=all`, `calendar.service.ts`). Recomendo **pré-preencher** o modal e o SDR confirmar durante a ligação. **M**. Totalmente automático: **G**, não recomendo agora.

## 5. Card do lead no Cockpit

- **Existe:** card com telefone, cargo, segmento, CNPJ, origem, temperatura e **abertura estática por motivo de perda** (`features/cockpit/utils/lead-card.ts:87-132,233`; motor em `lead-card-from-context.ts`; motivo e notas em `components/MotorLeadSidePanel.tsx:155-166`). Flag `call_lead_card_v1`.
- **Não existe:** vulnerabilidades, links (Instagram, Maps, anúncios) e cases por segmento. Não achei campo, tabela nem tela para isso.
- Cases: tabela simples por segmento + bloco no painel. **P/M**. Depende de alguém manter a planilha de cases em dia.
- Vulnerabilidades: precisa coletar dados externos e guardar por lead. **M/G**. Começar importando do CSV como campo personalizado e exibir. **P**.
- Abertura por IA: **P/M**; risco de inventar fato, então só com dados que existam no lead.

## 6. Lista estilo NaPinça

- **No app:** importação CSV de até 1000 linhas (`features/leads/utils/csv-parser.ts:60`; `actions/import-leads.ts:42`), API de leads (`app/api/v1/leads/route.ts:92`), importação do Apollo (`components/LeadListView.tsx:101`), enriquecimento `cnpj_ws`/`lemit`/`apollo` (`features/leads/types/index.ts:5`).
- **Não existe:** base da Receita, contagem de anúncios Meta/Google, validação de cliente V4, faturamento Econodata.
- **Recomendo fora do app.** O método depende de baixar ~7,5 GB, rodar script no console do navegador (a Meta bloqueia fora dele), respeitar limite e captcha, e gastar crédito. Isso não cabe bem no servidor Next. Coletar dados da Meta por script pode ferir os termos de uso (**não verificado**).
- Passo curto: o playbook gera CSV → importa no Enriquece com as colunas extras como campos personalizados. **P** (se o importador já mapear esses campos: **não verificado**).
- Dentro do app: **G**, com serviço separado e manutenção contínua.

## Ordem que eu faria
1. Conferir as flags e, se o desligamento automático estiver ligado, desligar até pôr as duas travas (item 1).
2. Fazer a resposta de WhatsApp parar a cadência, ignorando `bdr_ai`; respeitar `contact_holds` nos envios.
3. Escolher um classificador e medir 2 semanas em sombra.
4. Retorno e status automáticos; perda e reunião com 1 clique.
5. Rascunho de follow-up pós-ligação.
6. Cases no card; lista NaPinça fora do app com importação.

## Não verificado
- Flags e envs em produção; versão publicada das edges além do que os documentos dizem.
- Taxa de acerto de qualquer classificador; custo real por ligação.
- Nenhuma ligação, envio, build ou suíte de testes foi executada. Só o classificador de frases rodou, numa cópia local.
