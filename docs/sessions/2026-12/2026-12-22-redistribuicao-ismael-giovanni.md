# Handoff — 22/12/2026 — Redistribuição dos leads do Ismael e do Giovanni + limpeza dos qualificados sem próximo passo

Tudo foi feito direto no banco de produção (V4 Amaral). **Nenhum código mudou e nada foi commitado.** Telefones, falas e nomes de empresas ficam fora deste arquivo de propósito.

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

## 5. Pendências abertas

1. ~~Filtro "No-show" na tela de Leads~~ — **resolvido** (PR #747, no ar). Selo "No-show" na linha da lista continua opcional, não pedido.
2. **Webphone do Ismael (ramal 1024)**: segue pendente a decisão entre teste de 5 min com a extensão desativada, ver os aparelhos conectados no painel API4COM ou criar ramal novo só para o Enriquece. O Ismael está suspenso, então o tema perdeu urgência.
3. **Hotel Leão da Montanha** (João) e **Doru Pizzeria** (agora Guilherme) têm card no CRM. O primeiro teve a reunião realizada e não deve ir para Perdido. Conferir no Kommo.
4. **Cadências pausadas concentradas no Guilherme** (30 de 35): quebrar o lote é possível, mas deixa de manter o lote inteiro com uma pessoa só.
5. **Tabela de backup `_bkp_redistribuicao_20261222`** para revisar e apagar quando o usuário pedir.
6. Governança de dados, etapas 3 e 4: só quando o usuário pedir "etapa 3".
7. Workflow n8n "LeadBroker Sync v2" tem chaves escritas no código. Não repetir os valores.

## 6. Como testar

- Dashboard e tela de Leads: cada um dos 3 SDRs deve mostrar cerca de 580 abertos. Filtro por responsável Ismael/Giovanni deve vir vazio.
- Fila de Atividades de amanhã (23/12, 9h): 9 tarefas de retomada + 3 + 6 dos qualificados repassados, nas filas dos donos novos.
- Sino de cada SDR: avisos de repasse.
