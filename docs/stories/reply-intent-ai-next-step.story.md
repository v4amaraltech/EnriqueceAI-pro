# Story: IA lê a resposta do lead e decide o próximo passo

**Status:** Draft, com as duas decisões do Vini tomadas (07/11/2026): opção 2, e a Ana fora da captura de WhatsApp. Aguarda validação do @po. Implementação ainda não iniciada.
**Tipo:** Feature
**Origem:** Vini (07/11/2026). A tese é que o SDR fica só com a ligação, e o robô cuida de e-mail e WhatsApp. Esta story vem depois de #511 (Power Dialer automático), #513 (WhatsApp automático) e #514 (Cockpit).
**Relacionadas:** `whatsapp-evolution-paced-sending`, `callback-pauses-cadence`, `whatsapp-reply-capture-never-worked`, `email-reply-detection-wrong-mailbox`

## Problema
Hoje uma resposta do lead só **para** a cadência (status `replied`) e avisa o SDR. Ninguém lê o que o lead escreveu. "Pode me ligar amanhã", "me liga em janeiro", "não tenho interesse" e "me tira da lista" caem todos no mesmo aviso genérico. Se o SDR não abre na hora, o lead quente esfria, o "depois" é esquecido e o "sem interesse" fica no limbo.

## O que já existe (levantamento 07/11/2026)

| Peça | O que faz hoje | Dá para reaproveitar? |
|---|---|---|
| `check-email-replies` + `reply-detection.service.ts` | Lê **só os cabeçalhos** da conversa no Gmail, grava `replied` com `message_content = null`, para as cadências e avisa o SDR (`lead_replied`) | **Sim**, é o ponto de entrada do e-mail. Falta guardar o **texto** da resposta |
| `evolution-webhook` → `_shared/whatsapp-reply.ts` | Grava `replied` **com o texto**, para as cadências e avisa o SDR (`whatsapp_reply`) | **Sim**, é o ponto de entrada do WhatsApp. Está **desligado** (`app_flags.whatsapp_reply_capture_enabled = false`) |
| `reconcile-email-reply-intents` | **Não classifica intenção.** Confere se a resposta que a Ana mandou saiu mesmo (Message-ID), para nunca mandar duas vezes | Não serve para isto. O nome confunde |
| `ingest-email-inbox` + `inbound-classifier.ts` | Caixa da BDR IA (Ana): separa lead / automática / bounce / agenda e abre a conversa da Ana (`email_conversations`). O agente do n8n responde | Reaproveitar `extractPlainText` e `stripQuotedReply` para tirar o texto do e-mail. A Ana **fica fora** desta story |
| Campanha de consentimento da Ana (n8n) | 110 notas `replied` em 30 dias, já classificadas lá fora: opt_out 82, opt_in 48, outro 40, dúvida 19, interesse 5 | Reaproveitar a **lista de intenções** (é a mesma que a gente quer). Não é resposta de cadência |
| "Pediu para ligar depois" (`callback-resume.ts`, `schedule-activity.ts`) | Pausa a cadência até as 9h do dia útil seguinte ao retorno e cria a atividade de retorno | **Sim**, é o "reagendar para a data pedida" |
| `markLeadAsLost` / `markLeadLostOnCadenceEnd` | Perdido com motivo, encerra as inscrições e cancela retornos | **Sim**, a versão de serviço (`cadence-end-loss.service.ts`), porque não há sessão de usuário no cron |
| `unsubscribe.ts` + `email_suppressions` | Descadastro pelo link: bloqueia o e-mail, marca `unsubscribed` | **Sim** para o e-mail. Para o WhatsApp, usar `contact_holds` tipo `total`, que hoje **só a BDR IA respeita** |
| `AIService` (Anthropic direto) | Gera mensagens; conta uso no `ai_usage` (cota do plano) | Reaproveitar a chamada. A classificação **não** gasta a cota do cliente |
| Cockpit (`/cockpit`) | Número do SDR + fila do dia do WhatsApp | É onde entra o bloco "Respostas" |

**Volume real (30 dias):** cerca de 16 leads responderam e-mail de cadência de SDR, mais 2 respostas da caixa da Ana. Nenhuma resposta de WhatsApp de cadência foi capturada, porque a captura está desligada. O custo de IA é de centavos por mês. Com o WhatsApp automático ligado, o volume deve subir para algumas centenas por mês e continua barato (modelo pequeno, cerca de R$ 0,01 por resposta).

**Defeito encontrado no caminho (pré-requisito):** 2 leads têm **143 `replied` cada** em 30 dias (`detected_by = gmail_thread_poll`, `cadence_id` nulo). A trava contra repetição do `check-email-replies` descarta os pares com cadência nula, então a mesma resposta é gravada de novo a cada rodada. Sem a correção, a IA classificaria a mesma resposta 143 vezes.

## Intenções
| Intenção | Exemplo | Dado extra |
|---|---|---|
| `interessado` | "Pode me ligar", "Quero entender melhor", "Qual o valor?" com tom de compra | — |
| `retorno_com_data` | "Me procura em janeiro", "Liga quinta às 14h" | `return_at`, calculado a partir da data da mensagem. Sem data clara, vira `duvida` |
| `sem_interesse` | "Não tenho interesse", "Já tenho agência" | motivo sugerido entre os `loss_reasons` da org: Sem interesse, Sem timing, Sem necessidade, Sem budget, Não ICP, Cliente, Engano/Não Lembra |
| `descadastro` | "Me tira da lista", "Pare de mandar mensagem" | — |
| `duvida` | "Quem é você?", "De onde pegaram meu número?" | resumo da pergunta |
| `outro` | Figurinha, "ok", áudio sem transcrição | — |

Cada classificação traz uma **confiança** (alta/baixa) e um **resumo de 1 linha** para o SDR.

## Opções (Vini escolhe)

**1. Só sugere.** A IA classifica e mostra no Cockpit. O SDR clica para aplicar cada ação. Nenhum risco, mas o SDR continua tendo que agir em tudo.

**2. Automático no que é reversível ou obrigatório; o SDR confirma o que é definitivo (recomendada).**
- `interessado`: aviso "Ligar agora", tarefa de ligação para já na fila do SDR e destaque no topo do Cockpit. Tudo automático.
- `retorno_com_data`: a cadência volta pausada até as 9h do dia útil seguinte à data e a atividade de retorno é criada na data. Automático e reversível (o SDR pode desfazer).
- `duvida` e `outro`: aviso ao SDR com o resumo. A cadência fica parada como hoje.
- `descadastro`: bloqueia o contato na hora, por e-mail e WhatsApp. Automático, porque é obrigação (LGPD).
- `sem_interesse`: **sugere** Perdido com o motivo. O SDR confirma em 1 clique no Cockpit.
- Confiança baixa: nada é aplicado sozinho, tudo vira sugestão.

**3. Tudo automático,** inclusive Perdido, quando a confiança é alta. O Cockpit lista o que foi feito com botão "Desfazer". Máximo ganho, mas um erro tira o lead do funil sem ninguém ver.

> Os critérios abaixo descrevem a **opção 2**. Se o Vini escolher 1 ou 3, só muda o que é "aplicado sozinho" e o que é "sugerido".

## Escopo IN
1. **Pré-requisito:** corrigir a repetição do `replied` de e-mail com `cadence_id` nulo (os 143 por lead).
2. **Texto da resposta de e-mail:** ao gravar o `replied`, buscar a mensagem do lead no Gmail e salvar o texto sem a parte citada em `message_content` (até 4.000 caracteres).
3. **Fila de classificação:** cron novo `classify-lead-replies` (a cada 5 min). Ele pega `replied` de e-mail e WhatsApp com texto e ainda sem classificação, chama a IA (modelo pequeno, resposta em JSON) e grava o resultado. Vale para os dois canais por um só caminho, porque a captura do WhatsApp roda numa edge function (Deno) e não importa código do `src/`.
4. **Tabela nova `reply_classifications`:** `interaction_id` único, `lead_id`, `org_id`, canal, intenção, confiança, resumo, `return_at`, motivo sugerido, situação (`aplicada` / `sugerida` / `confirmada` / `desfeita` / `descartada`), ação aplicada, quem revisou, modelo e tokens.
5. **Ações da opção 2,** reaproveitando as peças da tabela acima.
6. **Bloqueio de contato respeitado pelo motor do SDR:** `execute-cadence` e a fila do WhatsApp passam a respeitar `contact_holds` tipo `total` (hoje só a BDR IA respeita).
7. **Cockpit → bloco "Respostas":** lista do dia com lead, canal, trecho, intenção, resumo e o que foi feito. Interessados ficam no topo. Botões **Confirmar Perdido**, **Desfazer** e **Trocar intenção**. O SDR vê os dele; o gestor vê o time.
8. **Timeline:** evento "IA leu a resposta: *interessado* — ligar agora" (e equivalentes por intenção).

## Escopo OUT
- Responder o lead automaticamente (conversa por IA no WhatsApp ou no e-mail do SDR).
- Leads da **BDR IA (Ana)**: cadência com `executor = 'bdr_ai'`, conversa em `email_conversations` e notas da campanha de consentimento. Quem cuida deles é o agente da Ana no n8n.
- Transcrever áudio do WhatsApp (áudio vira `outro`, e o SDR ouve).
- Mudar a regra "toda resposta para todas as cadências do lead".
- Ligar a flag `whatsapp_reply_capture_enabled` em produção: é passo de lançamento, com aviso ao Vini (já aprovado em 06/11 na story do WhatsApp automático).

## Critérios de aceite
1. **Dado** um lead de cadência de SDR que responde por e-mail, **quando** o `check-email-replies` grava o `replied`, **então** o texto da resposta (sem a parte citada) fica em `message_content`, e a mesma resposta nunca é gravada duas vezes, nem com `cadence_id` nulo.
2. **Dado** um `replied` com texto e sem classificação, **quando** o cron roda, **então** surge uma linha em `reply_classifications` com intenção, confiança e resumo. Se a IA falhar, a linha não é criada e a resposta é tentada de novo na próxima rodada, até 3 vezes. Depois disso, cai como `outro` e o SDR recebe o aviso.
3. **Dado** `interessado` com confiança alta, **então** o SDR dono recebe o aviso "Ligar agora — {lead}: {resumo}", ganha uma tarefa de ligação para já na fila e o lead aparece no topo do bloco "Respostas" do Cockpit.
4. **Dado** `retorno_com_data` com confiança alta, **então** as inscrições paradas por essa resposta voltam para `paused` com retomada às 9h BRT do dia útil seguinte ao `return_at` (`cadenceResumeAfterReturn`), a atividade de retorno é criada na data pedida e a timeline mostra "Cadência pausada até dd/mm — lead pediu retorno em …". Com **Desfazer**, as inscrições voltam para `replied` e a atividade é cancelada.
5. **Dado** `descadastro`, **então** os e-mails do lead entram em `email_suppressions` (motivo `reply_optout`), o lead ganha `contact_holds` tipo `total`, nenhuma cadência de SDR manda e-mail ou WhatsApp para ele (incluindo itens na fila do WhatsApp, que são cancelados) e o SDR é avisado.
6. **Dado** `sem_interesse`, **então** o Cockpit mostra "Sugerido: Perdido — {motivo}". **Quando** o SDR clica em **Confirmar Perdido**, o lead fica Perdido com aquele motivo pelo mesmo caminho do `markLeadAsLost`. Até lá, o lead não é tocado.
7. **Dado** `duvida`, `outro` ou qualquer intenção com confiança baixa, **então** nada é aplicado sozinho. O SDR recebe o aviso com o resumo e o item aparece no Cockpit como sugestão.
8. **Dado** um lead de cadência `executor = 'bdr_ai'`, com conversa em `email_conversations` ou com nota de campanha (`metadata.is_note`), **então** ele não é classificado.
9. **Dado** que o SDR usa **Trocar intenção**, **então** a ação anterior é desfeita (quando reversível), a nova é aplicada pelas mesmas regras e a troca fica registrada (`reviewed_by`), para medir o acerto da IA.
10. A classificação não consome a cota de IA do plano (`ai_usage`). Os tokens ficam na própria `reply_classifications`.

## Riscos
- **Classificação errada:** "Me liga, mas só ano que vem" lido como `interessado`, ou ironia lida como interesse. Mitigação: só o reversível é automático; confiança baixa vira sugestão; Perdido sempre passa pelo SDR; **Trocar intenção** mede o acerto. Se o acerto ficar abaixo de 90% em 2 semanas, recuar para a opção 1.
- **Data mal calculada** ("quinta que vem" dito numa sexta à noite): a data é calculada a partir da data da mensagem em BRT. Sem data clara, vira `duvida`. O Cockpit mostra a data aplicada.
- **Custo de IA:** baixo hoje, cerca de 20 respostas/mês. Com o WhatsApp automático pode chegar a centenas. Modelo pequeno, texto cortado em 4.000 caracteres e tokens registrados.
- **Respostas da Ana:** ligar a captura do WhatsApp afeta todas as cadências, inclusive as da BDR IA. A classificação pula essas cadências, mas a **captura em si** continua parando a cadência da Ana quando o lead responde no WhatsApp. **Pergunta ao Vini:** isso é desejado ou a captura também deve pular `executor = 'bdr_ai'`?
- **LGPD e privacidade:** o texto do lead vai para a Anthropic, que já recebe dados de leads na geração de mensagens. Não mandar telefone nem e-mail no prompt, só o texto e o nome da empresa.
- **Descadastro por engano** ("não me manda e-mail, me liga"): o bloqueio `total` impediria a ligação da cadência. Mitigação: o prompt separa "parar e-mail" de "parar tudo"; o caso só de e-mail bloqueia só o e-mail; o Cockpit permite desfazer.

## Dependências
- Captura do WhatsApp ligada em prod (passo de lançamento).
- `ANTHROPIC_API_KEY` no Coolify (já existe).
- Checkpoint 1 antes da migration (`reply_classifications` e `email_suppressions.reason` aceitando `reply_optout`). `pnpm gen:types` no mesmo PR.

## Estimativa
M/G, cerca de 2 PRs:
- **PR 1:** pré-requisito, texto do e-mail, tabela, cron e ações.
- **PR 2:** bloco "Respostas" do Cockpit, com Desfazer e Trocar intenção.

## Definição de pronto
Critérios 1–10 ok; `pnpm typecheck && pnpm lint && pnpm test:run && pnpm build` verdes; prompt testado com as respostas reais dos últimos 30 dias (e-mail) e com as 110 notas da campanha, comparando com a classificação do n8n; piloto com 1 SDR por 1 semana.

## File List
_(preencher na implementação)_

## Change Log
- 07/11/2026 — Story criada (Draft) com levantamento do que existe, 3 opções e critérios da opção 2.
- 07/11/2026 — Vini aprovou a **opção 2** (nível de automação). Confirmado por sessão paralela.
- 07/11/2026 — **Decisão do Vini:** a captura de resposta do WhatsApp **ignora** cadências `executor = 'bdr_ai'` (Ana). A Ana não para pela captura do WhatsApp. Escopo OUT já reflete isso.
- 07/11/2026 — Próximo passo: validação do @po → implementação.
