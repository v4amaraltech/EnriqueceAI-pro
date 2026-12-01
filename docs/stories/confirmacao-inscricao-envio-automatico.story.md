# Story: confirmar antes de inscrever em cadência que envia sozinha

**Status:** InReview
**Origem:** Fase 0, item 0.5 do plano "SDR só conversa", entrega 1 de 2. Em 24/11 um clique inscreveu 5 leads reais numa cadência de teste com envio automático.

**Entrega 2 (fora deste PR):** modo teste — cadência marcada como teste só envia para contatos da equipe. É o que teria evitado o caso de 24/11 por completo; a confirmação reduz a chance, e o teto de 50 não pegaria 5 leads.

## Critérios de aceite
- [x] O servidor sabe se a cadência envia sozinha para a org: `auto_email`; passo de WhatsApp com `auto_send` e template; passo de e-mail em cadência mista ligada para a org. Mesmas regras do motor (`entraNaFilaHumana`, `isMixedAutoEmailCadence`, `orgAllowsMixedAutoEmail`).
- [x] Diálogo de inscrição, "Iniciar Prospecções", "Iniciar novos leads" e troca de cadência mostram uma 2ª etapa (o que envia, quantos leads, quando) com "Confirmar envio para N leads". Cadência sem envio automático segue com 1 clique.
- [x] `enrollLeads` e `switchLeadsCadence` recusam cadência automática sem confirmação e acima de 50 leads por operação, também para gestor. A recusa acontece antes de qualquer escrita.
- [x] Em "Iniciar novos leads" o teto vale por cadência e é conferido antes de inscrever qualquer uma; recusa do servidor aparece com nome e motivo.
- [x] "Iniciar novos leads" sem a informação de envio automático (consulta com erro): início bloqueado, com aviso e "Tentar de novo".
- [x] Criar lead com cadência que envia sozinha: o formulário mostra o que envia e exige marcar a confirmação; sem ela (ou sem conseguir conferir) o servidor recusa antes de criar o lead.
- [x] Sem confirmação nos caminhos sem tela. Sem migration.
- [x] Criar lead com início agendado: a inscrição nasce pausada com a data (um único insert) e o motor a ativa a partir dela, como na prospecção agendada. Se falhar, o lead continua e o usuário é avisado.

Antes a data era gravada depois, sem conferir erro: se falhasse, o envio saía na hora. Efeitos da mudança no agendado: até a data a inscrição aparece como pausada; a ativação acontece na rodada do motor (dia útil, horário comercial) e o prazo do passo 1 conta a partir dela; a linha do tempo registra "Prospecção agendada reativada".

A classificação "envia sozinha" vale no momento da inscrição: passo, tipo ou flag alterados depois não pedem nova confirmação.

## Chamadores de `enrollLeads` / `switchLeadsCadence`
| Chamador | Como fica |
|---|---|
| `EnrollInCadenceDialog` (Leads, ficha, Cockpit, Atividades, Histórico) | 2ª etapa se envia sozinha |
| `StartProspectingDialog` | 2ª etapa |
| `useStartNewLeads` / `StartNewLeadsModal` | 2ª etapa |
| `create-lead.ts` (criar lead já com cadência) | Repassa a confirmação marcada no formulário |

`createLead` tem um único chamador (`CreateLeadDialog`), então a recusa não bloqueia outro fluxo.

Não usam essas actions (gravam a inscrição direto; nada mudou): API de entrada e webhook inbound (`inbound-lead.service.ts`), recuperação automática (`inbound-recovery.service.ts`), nova prospecção ao marcar Perdido (`lead-lifecycle.ts`) e o gatilho do banco.

## Limites
- A trava cobre as telas e as duas actions. Os caminhos acima e quem gravar direto no banco não passam por ela.
- O teto é por operação: várias operações de 50 continuam possíveis.
- Retomar inscrições pausadas não pede confirmação.
- Em "Iniciar novos leads", o servidor ainda pode recusar uma cadência e aceitar outra se a classificação mudar entre abrir a tela e clicar, ou se a conferência dele falhar; a recusa aparece com nome e motivo.
- No cadastro de lead, outras falhas da inscrição continuam sem aviso (já era assim).
- Se não der para ler os passos ou a flag, a inscrição é recusada e a lista de cadências não carrega.
- "Quantos leads" é o selecionado: quem for pulado (outra cadência) ou não tiver contato/responsável não recebe.

## File List
- `src/features/cadences/services/auto-send.ts` (+ teste), `utils/auto-send.ts`, `components/AutoSendConfirmation.tsx`
- `src/features/cadences/actions/manage-cadences.ts` (+ `manage-cadences.auto-send.test.ts`, ajuste em `enroll-conflict.test.ts`)
- `src/features/cadences/services/mixed-auto-email.service.ts` e `actions/execute-cadence.ts` (leitura da flag virou função única)
- `src/features/leads/actions/fetch-active-cadences.ts`, `create-lead.ts` (+ teste)
- `src/features/leads/components/EnrollInCadenceDialog.tsx` (+ teste)
- `src/features/activities/components/StartProspectingDialog.tsx` (+ teste), `StartNewLeadsModal.tsx` (+ teste), `hooks/useStartNewLeads.ts`
- `src/features/leads/components/CreateLeadDialog.tsx` (+ teste) e `schemas/lead.schemas.ts`
