# Handoff — 22/12/2026 — Redistribuição dos leads do Ismael e do Giovanni + limpeza dos qualificados sem próximo passo

Tudo foi feito direto no banco de produção (V4 Amaral). **A única mudança de código foi o filtro "No-show" na tela de Leads (PR #747, no ar).** O restante é dado no banco; este arquivo foi atualizado em 30/12 (PRs #748 e #753). Telefones, falas e nomes de empresas ficam fora deste arquivo de propósito.

## 1. No-show nos qualificados

O pedido foi "mudar o status de tudo para No-show". Não existe status "No-show" (`lead_status` = new, contacted, qualified, won, unqualified, archived). No-show é a marca `leads.meeting_no_show_at`.

- Marcados 46 leads qualificados com reunião passada e sem registro. A marca recebeu a data da reunião, não `now()`, para não inflar os números de hoje.
- Feito por SQL direto, **não** pelo botão do app (`markMeetingNoShow`). Por isso não houve follow-up automático, notificação nem evento de timeline do no-show.
- O status continua `qualified`. Ficaram de fora os leads com reunião futura, sem reunião ou com reunião realizada.
- Sobre criar um status "No-show": a recomendação foi **não criar**. Foi escolhido o filtro "No-show" na tela de Leads. **Feito e no ar:** PR #747 mesclado (`763448c`, conferido em `/api/version` e na tela pelo usuário). Novo seletor "Reunião" (Todas / No-show) com `?no_show=1`, filtrando por `meeting_no_show_at`, na lista e na seleção de todos os filtrados. Sem migration. O selo na linha (opção 2) não foi feito.

## 2. Qualificados sem próximo passo (74 → 25)

Eram 72 qualificados sem tarefa, sem cadência e sem reunião futura. O usuário aprovou por idade do último evento:

| Grupo | Ação | Qtd |
|---|---|---|
| Reunião há mais de 90 dias, sem card no CRM | Perdido (motivo "Deixou de responder", mantendo motivo/observação que já existia) | 41 |
| Reunião há até 30 dias | Tarefa de ligação para 23/12 às 9h, na fila do dono | 9 |
| De 31 a 90 dias | 8 para Perdido, 3 para tarefa de ligação, 2 mantidos (card no CRM) e 2 sem data repassados a um SDR | 15 |

- Os 2 leads sem data e sem dono ativo foram para o Matheus, com aviso no sino.
- Dos 9 recentes, 2 eram do Ismael (suspenso) e passaram para o João.
- Gravado evento na timeline de cada lead (`lead_lost` / `followup_scheduled`). **Não** foram disparados os avisos aos gestores nem os webhooks de "lead perdido" que o botão do app dispararia. O Kommo não foi avisado dos perdidos (nenhum tinha card).
- Backups em arquivo (pasta de rascunho da sessão, pode ter sido limpa): `backup-qualificados-antes.csv`, `backup-15-decidir-antes.csv`. O primeiro backup saiu com `updated_at` errado e foi regravado antes de aplicar.

## 3. Redistribuição dos leads abertos do Ismael e do Giovanni

- O número "1.003" dito no início estava errado: incluía 438 leads já apagados (`deleted_at`, entre maio e junho). Os abertos reais eram **565** (Ismael 241, Giovanni 324). Dos 565, 26 eram qualificados e foram tratados à parte (seção 2).
- Distribuídos **539** leads (novos + contatados), igualando o total de abertos dos 3 SDRs ativos:

| SDR | Recebeu | Abertos depois |
|---|---|---|
| João Fogaça | 272 | 581 |
| Guilherme Marques | 170 | 581 |
| Matheus Martins | 97 | 580 |

- Lotes inteiros (mesma origem, sub-origem, data e status) ficaram com uma pessoa só. As 67 cadências ativas foram espalhadas (34 / 21 / 12). As pausadas ficaram concentradas no Guilherme (35 no total, quase todas num lote de clínicas de 24/11).
- Seguindo o que o botão do app faz (`bulkAssignLeads`): trocou `leads.assigned_to`, `cadence_enrollments.enrolled_by` (ativas e pausadas) e `scheduled_activities.user_id` (pendentes). Gravado evento `assigned` na timeline de cada lead. Não houve redistribuição por regra de inbound (nenhum lead foi perdido nesta etapa).
- Os 6 qualificados do Ismael com card no CRM (Blackbox, no-show) foram para o Guilherme com tarefa de ligação para 23/12 às 9h, com a observação de conferir o card no Kommo antes. **O app não sabe a etapa do card no Kommo. Conferir lá.**
- Resultado final: Ismael e Giovanni sem nenhum lead aberto.
- Avisos no sino (tipo `activity_reminder`, porque o enum `notification_type` não tem tipo de "lead atribuído"): um para cada SDR com o total recebido, e outros dois (Matheus: 2 leads; Guilherme: 6 leads). Nada foi enviado por WhatsApp nem e-mail.

## 4. Backup para desfazer

- Tabela `public._bkp_redistribuicao_20261222` (RLS ligada, sem acesso para `anon`/`authenticated`). Colunas: `tipo` (`lead`, `enrollment`, `activity`, `qualificado_ismael`), `id`, `dono_antigo`, `dono_novo`.
- Reverter = devolver `dono_antigo` em `leads.assigned_to`, `cadence_enrollments.enrolled_by` e `scheduled_activities.user_id`.
- **O usuário pediu para manter por alguns dias.** Revisar em cerca de uma semana (por volta de 29/12) e só apagar quando ele pedir. Mesma regra dos outros backups `_bkp_`: todo backup nasce com RLS e REVOKE.

## 4b. Complemento de 30/12/2026

Depois da redistribuição de 22/12, apareceram sobras. Tudo abaixo foi pedido e aprovado pelo usuário, com backup na mesma tabela `_bkp_redistribuicao_20261222` (tipos `lead` e `enrollment`).

- **10 leads abertos do Giovanni** (todos "novo", em cadência ativa, sem tarefa pendente; mexidos em 23 e 24/12, depois da divisão) → todos para o João (opção "igualar o total"). Troca de dono do lead, da inscrição e das tarefas pendentes (não havia), evento "Responsável alterado" na timeline e um aviso no sino do João. Nada por WhatsApp nem e-mail. Giovanni e Ismael seguem com 0 abertos.
- **11 inscrições do João** com dono diferente do lead (todas da cadência Recovery, inscritas entre 17 e 23/11; dono antigo: Ismael, Giovanni ou ninguém) → `enrolled_by` passou para o João. Só o dono da inscrição mudou.
- **42 inscrições de Guilherme e Matheus** com dono diferente do lead → `enrolled_by` passou para o dono do lead: 38 da Recovery e 4 pausadas de prospecção antiga ("Prospect - Educação" e "Prospecção Fria"). Só o dono da inscrição mudou.
- **60 inscrições Inbound** (Inbound 2.0 e Inbound — E-mail auto) ficaram como estavam, no nome do usuário que as criou pela tela, com o lead de um dos SDRs ativos (as 58 primeiras eram todas do Matheus). Decisão do usuário. Conferido no código: a API/webhook de inbound grava `enrolled_by` = dono do lead, e a tela grava quem clicou. Nenhum uso de `enrolled_by` achado na geração das tarefas do app; o efeito é só o campo "responsável" e as métricas (o ranking prioriza o dono do lead). **Não conferido:** o motor das edge functions.
- Abertos depois disso: João 533, Guilherme 598, Matheus 619.
- Sobraram 60 (eram 58 minutos antes) porque entraram inscrições Inbound novas no meio da conferência.

## 4c. Alinhamento ao Kommo (30/12/2026)

- O Kommo certo é `v4companyamaral.kommo.com` (não `v4amaral`). A janela de automação do Chrome só entrou depois que o usuário passou o link do funil; antes caía no login de outra conta.
- Conferidos 7 cards (os qualificados repassados ao Guilherme e o do João com reunião realizada): **6 estavam Perdido (Closed - lost) no Kommo** (motivos: Sem budget, Sem autoridade x2, Sem perfil, Sem timing x2), na etapa "Ativação". **1 não foi achado** no Kommo por nome.
- As 6 tarefas de ligação criadas em 22/12 para esses leads **expiraram em 27/12** sem ninguém trabalhar. Nenhum deles tinha tarefa pendente nem cadência aberta.
- Aplicado a pedido do usuário: **5 leads passaram a Perdido** no Enriquece, com motivo equivalente (Sem budget; Sem autoridade x2; "Não ICP" no lugar do "Sem perfil", que não existe aqui; Sem timing). Mudança direta no banco: `status`, `loss_reason_id`, `lost_at`, `loss_notes` e evento `lead_lost` na timeline. Sem aviso aos gestores, sem webhook, sem WhatsApp nem e-mail, sem mexer no Kommo. O carimbo de no-show foi mantido.
- **Lead com reunião realizada:** o trigger `set_qualified_at` zera `meeting_held_at` ao virar Perdido; por isso o carimbo foi regravado com o valor original logo depois do UPDATE (conferido). `qualified_at` e `won_at` não mudaram.
- Backup do estado anterior desses 5: CSV no scratchpad da sessão (`backup-alinhar-kommo-antes.csv`). Reverter = voltar `status` para `qualified` e limpar `loss_reason_id`, `lost_at` e `loss_notes`.

## 4d. Remoção do Cockpit (01 a 02/01/2027)

Pedido do usuário: remover o menu "Cockpit" e tudo que acompanha, no frontend e no backend. Feito em 7 PRs, todos mesclados na `main` com CI verde:

| PR | O que fez |
|---|---|
| #756 | Menu e página `/cockpit` (TopBar, sidebar, breadcrumbs) |
| #757 | Abas, discador automático e rota `auto-dial-stats` (154 arquivos, −22.514 linhas) |
| #758 | Pasta `features/cockpit` deixou de existir: o que sobrou foi para `calls`, `closer-calendar` e `contact-holds` (só mudança de lugar) |
| #759 | Rotas `/api/cockpit/*` viraram `/api/calls/*` (`lead-card-insights`, `meeting-prefill`, `followup-draft`) |
| #760 | Código do discador sem uso apagado (−5.518 linhas) e prefixo `cockpit-` tirado dos nomes: `holidays.service`, `call-outcome.types`, `auto-send-summary` |
| #761 | Flags `call_cockpit_v1` e `call_cockpit_outcomes` saíram do motor de contato (página Motor de contato); testes de integração das funções SQL apagados |
| #762 | Banco: 4 funções `cockpit_*` e 5 flags removidas (migration `20270102181600`, já aplicada), `types.ts` regenerado |

- **Banco:** funções removidas: `cockpit_lead_stages`, `cockpit_next_call_candidates`, `cockpit_recovery_candidates`, `count_cockpit_lead_stages`. Flags apagadas: `call_cockpit_v1`, `call_cockpit_outcomes`, `cockpit_auto_dial`, `cockpit_auto_dial_live`, `cockpit_cold_order`. Todas estavam desligadas e sem chamador.
- **Backup para desfazer:** `_bkp_cockpit_flags_20270102` (5 linhas) e `_bkp_cockpit_functions_20270102` (4 definições), com RLS ligada e sem acesso para anon/authenticated. Recriar = rodar as definições guardadas e reinserir as flags.
- **Ficou de propósito:** flags `dialer_phone_rotation_v1` (decisão do usuário) e `call_priority_v2` (o Power Dialer usa); chave `cockpit_auto_dial` gravada em `calls.metadata` (histórico); docs em `docs/plans` e `docs/stories`.
- **Restos sem efeito:** dois `revalidatePath('/cockpit')` (`closers-crud` e `set-auto-send-paused`) e comentários antigos citando "Cockpit". Trocar o destino do `revalidatePath` exige saber onde o painel do WhatsApp automático aparece.
- **Achado:** a rota `/api/calls/followup-draft` não tem chamador no código; candidata a remoção em PR separado.
- O `types.ts` regenerado trouxe também objetos que já estavam no banco e faltavam nos tipos (`_bkp_redistribuicao_20261222`, coluna `liberar_em`, função `v4os_escopo`).
- Não testado em produção pelo usuário ainda (ver seção 6).

## 5. Pendências abertas

1. ~~Filtro "No-show" na tela de Leads~~ — **resolvido** (PR #747, no ar). Selo "No-show" na linha da lista continua opcional, não pedido.
2. **Webphone do Ismael (ramal 1024)**: segue pendente a decisão entre teste de 5 min com a extensão desativada, ver os aparelhos conectados no painel API4COM ou criar ramal novo só para o Enriquece. O Ismael está suspenso, então o tema perdeu urgência.
3. **Kommo:** (a) um lead Blackbox perdido no Kommo por "Sem timing" segue **qualificado** no Enriquece de propósito: o Guilherme deve dar "Sem timing" pela tela para o app agendar a Recovery em +10 dias (pelo SQL a Recovery não dispara). Depois, conferir se ficou Perdido e se a Recovery foi agendada. Conferido em 02/01/2027: esse lead (dono Guilherme) continua qualificado, sem inscrição aberta e sem evento novo. (b) Um dos 7 leads conferidos não foi achado no Kommo por nome; se o usuário souber o nome do card, procurar de novo, senão fica como está.
4. **Cadências pausadas concentradas no Guilherme** (30 de 35): quebrar o lote é possível, mas deixa de manter o lote inteiro com uma pessoa só.
5. **Tabela de backup `_bkp_redistribuicao_20261222`** para revisar e apagar quando o usuário pedir. Em 30/12 o usuário pediu de novo para manter mais alguns dias; nova revisão por volta de 06/01/2027. Ela agora também guarda os repasses de 30/12 (549 leads, 165 inscrições, 4 tarefas, 6 qualificados) e não tem coluna de data.
5a. **Tabelas de backup do Cockpit** `_bkp_cockpit_flags_20270102` e `_bkp_cockpit_functions_20270102`: revisar junto com a `_bkp_redistribuicao_20261222` (~06/01/2027) e só apagar quando o usuário pedir.
5b. **Inscrições Inbound no nome do usuário** (60): decidido deixar. Se um dia quiser trocar, passar `enrolled_by` para o dono do lead, com backup. Antes, conferir o motor nas edge functions.
6. Governança de dados, etapas 3 e 4: só quando o usuário pedir "etapa 3".
7. Workflow n8n "LeadBroker Sync v2" tem chaves escritas no código. Não repetir os valores.

## 6. Como testar

- Dashboard e tela de Leads: cada um dos 3 SDRs deve mostrar cerca de 580 abertos. Filtro por responsável Ismael/Giovanni deve vir vazio.
- Fila de Atividades de amanhã (23/12, 9h): 9 tarefas de retomada + 3 + 6 dos qualificados repassados, nas filas dos donos novos.
- Sino de cada SDR: avisos de repasse. O João tem mais um, de 30/12 ("10 leads novos na sua carteira").
- Depois de 30/12: Giovanni e Ismael com 0 abertos; João 533, Guilherme 598, Matheus 619. Nenhuma inscrição Recovery ou de prospecção antiga com dono diferente do lead.
- Remoção do Cockpit (após o deploy do Coolify): na Execução, abrir o painel lateral do lead (insights), marcar uma reunião (preenchimento automático) e fazer uma ligação até o desfecho; em Configurações > Motor de contato, a lista de flags deve abrir sem erro e sem `call_cockpit_*`; no WhatsApp automático (aba Tarefas), o card do número deve abrir normalmente.
