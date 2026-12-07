# Handoff: Discador do Cockpit — painel, Recuperação, velocidade, agenda e "Indicou outra pessoa" (25 e 26/11/2026)

## O que está no ar (tudo mesclado com squash na `main`)
| PR | O que faz | Commit |
|----|-----------|--------|
| #670 | Webphone: desligamento só vale para a ligação certa (acabou o cancelamento 0 s da ligação nova) | `792c8f28` |
| #671 | Painel lateral do motor sem o bloco de status | `715cad77` |
| #672 | Recuperação bloqueia 3 motivos de perda ("Nunca respondeu" continua na fila, decisão do Vini) | `c2bb1535` |
| #673 | Checagem do gate em paralelo (menos lentidão) e aviso de ramal ocupado no console | `5736c8a7` |
| #684 | Evento do "Ligar depois" no Google Calendar leva o link do lead | `21ba8388` |
| #685 | Nome da empresa no painel lateral abre o lead em outra aba | `0d4e05ee` |
| #686 | Desfecho novo `referred_contact` ("Indicou outro contato") + função da Recuperação | `2e841b2a` |
| #687 | Botão e formulário "Indicou outra pessoa" no Cockpit | `a6bbf802` |

## "Indicou outra pessoa" (como funciona)
- Caso real: a Kauana (Eurogerm Brasil) atendeu e indicou o José por WhatsApp. Nenhuma das 3 saídas serviam.
- Botão novo em "O lead conversou" e no painel lateral. Formulário: nome (obrigatório), telefone/WhatsApp ou e-mail, cargo.
- Salva o José como contato **NÃO principal** (`neverPrimary` em `upsertLeadContact`), para não trocar o decisor nem o espelho do lead.
- Grava a nota na ligação, dá o desfecho `referred_contact`, pausa a cadência e agenda o retorno (próximo dia útil às 9h BRT, editável; considera feriado).
- 2 saídas: "Agendar retorno e seguir a fila" e "Agendar retorno e abrir o lead de {Nome}" (esta abre `/leads/{id}` em outra aba e **pausa o motor** até tocar em Retomar).
- Retry: se o desfecho falhar depois do contato e do retorno, o reenvio manda só o desfecho (não recadastra o José).
- `referred_contact` NÃO está em `DISPOSITION_OPTIONS`: só o Cockpit usa (não aparece em Atividades, Power Dialer nem WhatsApp).
- Listas que receberam o valor: `real-conversation.ts` (conta como conversa), `effectiveness.ts`, `OUTCOMES_REQUIRING_ANSWER`, `call-priority.ts` (35 pontos, igual a "pediu retorno"), `no-action-cooldown.ts` (libera o lead como o callback) e a função SQL `cockpit_recovery_candidates`.

## Banco de produção (aplicado por mim, com autorização do Vini)
- Enum `call_disposition` ganhou `referred_contact` (7º valor). Registrado no Supabase como versão `20261126153101` (o arquivo do repo é `20261126120000`; o SQL é idempotente).
- Função `cockpit_recovery_candidates` recriada (`CREATE OR REPLACE`) com o valor nas 3 listas. Permissões conferidas: SECURITY INVOKER, `search_path` vazio, EXECUTE só para `service_role`.
- Revisão do Sentinela: aprovado com ressalvas. Corrigidos: o motor seguia discando ao clicar "ligar agora" (I-1), o cooldown (P-2) e os textos dos botões (P-4).

## Pendências e limites conhecidos
- **Não foi visto em tela real.** Testar: botão aparece; contato entra como não principal; desfecho "Indicou outro contato"; cadência pausada; evento no Calendar com o telefone na nota; "abrir o lead" pausa o motor.
- **PR 4 (futuro):** o retorno aponta para o LEAD. Quando vencer, o motor disca o contato **principal** (a Kauana), não o José. Hoje o nome e o telefone do José vão na nota do retorno. Precisa de `scheduled_activities.contact_id` (migration) e do motor discando o contato do retorno vencido (`checkDialGate`/`originate` em `calls/**`).
- `src/lib/supabase/types.ts` foi editado à mão só no enum. O `pnpm gen:types` completo traz +301 linhas de tabelas de backup que existem em prod e não estão no repo (`_bkp_calls_transcription_mirror_20261123`, `_bkp_redistrib_leadbroker_20261116_*`, `_plano_redistrib_leadbroker_20261116`, `lista_ana_tallis_requeue_20261119`) e a função `tallis_checar_saude`. Regenerar depois da limpeza dessas tabelas.
- View `crm_auto_update_shadow_comparison`: `referred_contact` cai em `no_human` (só afeta o relatório da sombra). Adiado.
- `callDispositionValues` aceita o valor novo, então as actions do WhatsApp o aceitariam por chamada manual (nenhuma tela envia). Risco baixo; adiado.
- Se o motor trocar de lead com o diálogo aberto, o diálogo fecha: o contato fica salvo sem retorno (só um aviso ajudaria). Adiado.
- O dedup do `scheduleActivity` cancela qualquer retorno pendente anterior do lead (avisado na tela).
- Consumidores fora do repo (Sales Hub, BI) que leem `calls.sdr_disposition` não foram verificados.

## Análise do dia 25/11 (100+ ligações no motor)
- Correção: o status `significant` NÃO significa "lead atendeu". Por desfecho e duração: 13 `answered_no_progress`, 1 `callback_requested`, 7 `voicemail`, 2 `technical_failure` e 24 sem desfecho (1 a 9 s) em 47 ligações com mais de 0 s.
- #670 parece ter funcionado: cancelamento 0 s do motor caiu de ~41% (19/11) para ~6% (6 de 104). Falta confirmar pelo console do navegador (`[webphone]`).
- `NUMBER_CHANGED` (43%) é sinal da operadora (celular desligado/caixa postal), não bug nosso.
- **Pendente:** 30 ligações sem desfecho. Por desenho (FR-6/FR-7), o motor só grava `no_answer` na **3ª tentativa do dia**; na 1ª e na 2ª não grava. Parte das 30 pode ser o desenho funcionando. Falta cruzar com o número da tentativa do dia e a previsão da escuta para achar o buraco real. Regra de caixa postal detectada pela escuta mora em `calls/**` e precisa de autorização.
- Decisões em aberto: gravar `voicemail` já na 1ª/2ª tentativa quando a escuta detectar caixa postal (muda FR-6/FR-7); UPDATE manual das 30 de 25/11 (só com autorização); classificação `not_significant` para conversas de 1–2 min.

## Agenda ("Ligar depois")
- O retorno vai para a agenda do usuário LOGADO que agenda (não do responsável do lead). Dedup cancela retornos anteriores do lead. Falha silenciosa se não houver conexão do Google Calendar.
- Calendar do Vini foi reconectado. Retornos entre 17/11 e 25/11 ficaram sem evento no Google (dá para listar se pedirem). Evento manual criado: "Ligação: Gramkow", 26/11 18:00.

## Fora de escopo e intactos
- Branches/worktrees sem PR (NÃO apagar): `fix/webphone-confirmando-layout` (`EnriqueceAI_Pro-webphone-rotulo`), `feat/cockpit-conclui-sozinho` (`EnriqueceAI_Pro-conclui-sozinho`, precisa rebase por causa do #670), `fix/transcricao-motor-visivel` (`EnriqueceAI_Pro-transcricao`; correção: este JÁ tem o PR #682, aberto em 24/11, não mesclado, checks verdes de 24/11). Worktrees dos PRs mesclados mantidos: `-link-empresa`, `-desfecho-indicou`, `-indicou-botao`, `-painel-sem-status`, `-recuperacao-motivos`, `-discador-rapido`, `-link-lead-agenda`.
- Flags `cockpit_auto_dial*` não foram alteradas. Cópia principal do repo está na branch `feat/marcar-por-cima-closer-ocupado`, com mudanças locais, e não foi tocada.
