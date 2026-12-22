# Handoff — 07/12/2026 — Limpeza das pastas locais + 3 PRs que estavam parados

Em 07/12: produção em `1ecc9e0` (conferido em `/api/version`) e `main` em `1ecc9e08`.

**Atualizado em 22/12:** conferência das telas em produção (seção 5) e nova limpeza de pastas (seção 6). Produção (conferida em `/api/version`) e `main` em `ff13cbd8`.

## 1. Limpeza das pastas de trabalho (worktrees)

O pedido foi limpar as cópias locais do projeto, que estavam ocupando muito espaço.

**Critério para apagar:** a pasta não tinha nada pendente, o PR dela já estava mesclado e não havia nenhum commit depois da mesclagem.

**Apagado:**
- 41 pastas `../EnriqueceAI_Pro-*` de PRs já mesclados (#682 a #736), junto com os ramos locais delas.
- Mais 41 ramos locais mesclados que não tinham pasta (#499, #606, #631 a #718).
- Total liberado: cerca de 50 GB.

**Apagado depois, com autorização explícita do usuário:**
- `edge-main`: pasta temporária em `/private/tmp` de uma sessão antiga, com uma cópia parcial do projeto (3 MB, sem trabalho).
- `../EnriqueceAI_main`: só tinha pastas vazias dentro de `supabase/`. Era de 03/12.
- As 4 pastas da seção 2, depois que os PRs entraram no ar.

**Ficou:** só a pasta principal e **3 ramos locais guardados de propósito**. Eles foram enviados ao GitHub em 07/12 como cópia de segurança, sem PR:
- `feat/cockpit-fila-previa`: prévia da fila do discador. Conflita com o motor atual.
- `feat/cockpit-tela-discador-pecas`: peças da tela nova do discador, sem desenho aprovado.
- `feat/bdr-telefone-pre-passo`: telefone do Apollo para o BDR IA. Está parado porque não há cadência `bdr_ai` ativa.

**Mais 17 ramos locais apagados em 07/12, a pedido do usuário.** Destes, 12 já tinham o conteúdo no `main`. Os outros 5 foram abandonados: os PRs #442, #443 e #484 foram fechados sem mesclar, um ramo era cópia de outro e um tinha só documentação de QA. `bdr-2-numero-invalido-encerra`, `bdr-celular-principal` e `ana-email-reply-webhook` continuam no GitHub. Para recuperar algum dos outros, use `git branch <nome> <commit>` com o commit da lista abaixo. Funciona enquanto o git ainda não tiver apagado os commits que ficaram soltos:

- `claude/busy-antonelli-d472c3`: `4a98a0d431`
- `claude/sharp-babbage-49481d`: `06ad19f734`
- `claude/wizardly-meninsky-bac8ab`: `3f2a37c497`
- `feat/bdr-email-primeiro-v3`: `9cea434181`
- `feat/cockpit-carteira-funil`: `f7faadd99a`
- `feat/cockpit-motor-automatico`: `058cb37870`
- `feat/cockpit-veredito-conversou`: `412052a9a7`
- `fix/bdr-telefone-invalido-pula-ligacao`: `d0f5fb666d`
- `fix/email-stats-medicao`: `e57572a8cf`
- `feat/cockpit-motor-automatico-2`: `b8c5d687b8`
- `fix/calls-ia-nao-sobrescreve-retorno-do-sdr`: `f8905fd307`
- `fix/kommo-orphans-leadids`: `7682ebb220`
- `feat/bdr-2-numero-invalido-encerra`: `df591b4d83`
- `feat/bdr-2-linha-muda-encerra`: `df591b4d83`
- `feat/bdr-celular-principal`: `67914856d0`
- `feat/ana-email-reply-webhook`: `9987494c6f`
- `docs/webphone-power-dialer-qa-gates`: `39fcbd14b5`

## 2. Trabalho achado nas pastas e levado ao ar

Três pastas tinham trabalho que ainda não estava no `main`. Duas delas nem tinham commit.

| PR | O que faz | Squash |
|---|---|---|
| [#712](https://github.com/v4amaraltech/EnriqueceAI-pro/pull/712) | O card "Leads Finalizados" ignora Recovery e e-mail automático. O PR já existia, com o CI verde. | `d6afff1f` |
| [#737](https://github.com/v4amaraltech/EnriqueceAI-pro/pull/737) | A rotina `back-associate-api4com-webhooks` (:23/:53) confere em lote as ligações já ligadas (id principal e `alt_api4com_ids`) e passa a olhar 3 h em vez de 24 h. Antes, estourava os 15 s do pg_net em toda rodada do horário comercial. Story: `docs/stories/back-associate-api4com-rapido.story.md`. | `086358ab` |
| [#738](https://github.com/v4amaraltech/EnriqueceAI-pro/pull/738) | Sai "Snooze ativo" da lateral do Power Dialer (sempre mostrava 0, e o campo `leadsWithSnooze` foi removido). O aviso do ramal no `WebphonePanel` ganha um X para fechar e volta sozinho se o estado mudar. O trabalho era de 15/11 e estava na pasta do Maestri `feattime-web-dev`. | `1ecc9e08` |

**Como cada um foi preparado:**
- **#737:** atualizei o trabalho com o `main` de hoje, sem conflito.
- **#738:** abri uma pasta nova a partir do `main` e apliquei as mudanças. Teve um único conflito, na linha de imports do `WebphonePanel` (o `main` ganhou `Grid3x3`).

**Testes:**
- #737: 15 de 15 passaram.
- #738: 734 testes de `activities` e `webphone` passaram.
- Typecheck e lint limpos nos dois. Sobrou um aviso de lint antigo em `PowerDialerTab.tsx`, arquivo que o #738 não altera.
- O CI passou nos três, e os três foram mesclados a pedido do usuário.

## 3. Arquivos soltos da pasta principal

O `main` local foi atualizado até `3b82eed2` (avançou 22 commits, sem conflito). Depois, os 31 arquivos soltos foram arrumados, a pedido do usuário:

- **Cartões do Cockpit como funil (trabalho de 20/11):** as mudanças em `cockpit-leads.service.ts`, `portfolio-period.ts` e no teste dele foram guardadas no ramo `feat/cockpit-cartoes-funil` (`da6cf051`), enviado ao GitHub sem PR.
  - Com a mudança, o cartão de cada etapa conta quem **passou** por ela. Quem fez a reunião também entra em Reunião agendada, Conexão, Tentativa e Entrada.
  - Os testes do Cockpit passaram: 1.519.
  - Falta decidir se a regra de funil segue. Não há story para ela.
- **Documentos:** foram para o [PR #740](https://github.com/v4amaraltech/EnriqueceAI-pro/pull/740):
  - 5 handoffs de novembro
  - o plano "SDR só conversa"
  - 4 runbooks (duplicadas do Power Dialer e horários do pg_cron)
  - a story `reply-intent-ai-next-step`
  - o script que desfaz a mudança das cadências de 15/10
  - o bloco do `next dev` no `AGENTS.md`
- **Rascunhos apagados:**
  - `src/app/docs/dev-preview-motor/page.tsx`, marcado no próprio arquivo como "TEMPORÁRIO"
  - `supabase/scripts/SUPERADA_20260929_bdr_caixa_postal_2x_encerra_rascunho.sql`
  - `docs/stories/api4com-embedded-webphone.story.local.md`, uma cópia antiga da story
- **Descartados:** `next-env.d.ts` e `supabase/.temp/cli-latest`, que o `next dev` e o Supabase geram sozinhos.
- **Ficaram de propósito:**
  - as 3 migrations de segurança de 19/10 (`revoke_public_exec_definer_fns_oct19`, `default_privileges_functions_no_public` e `cerebro_reader_harden`). Ainda não foram aplicadas, e antes é preciso desligar o BYPASSRLS do `cerebro_reader` no painel do Supabase;
  - `.claude/launch.json`;
  - `.aios/handoffs/`.

Antes dessa arrumação foi feita uma cópia dos 38 arquivos, do jeito que estavam, em `/private/tmp/claude-501/s/288402091604/scratchpad/backup-soltos-2026-12-07.tgz`. Essa pasta é temporária.

## 4. Para saber

- A pasta do Maestri `feattime-web-dev` foi apagada com `git worktree remove`, porque esta sessão não rodava dentro do Maestri. Se o andar ainda aparecer na barra lateral do Maestri, é só apagar por lá.

## 5. Conferência em produção (07/12)

Feita no navegador, com a conta de gestor da V4 Amaral, sem salvar nada nem iniciar ligações.

- **#712, "Leads Finalizados":** esse card **não aparece no Dashboard**. O número é calculado (`fetchLeadsFinishedRanking`), mas o `DashboardView` não o mostra. A única parte visível do PR é o texto da meta em "Editar metas", que está no ar: "Não conta Recovery nem e-mail automático".
- **#738, lateral do Power Dialer:** ✅ "Snooze ativo" sumiu. Ficaram "Sem telefone", "Limite diário atingido" e "Total disponível".
- **#738, X no aviso do ramal:** não conferido. O aviso só surge quando o ramal tem problema, e nessa conta ele não apareceu.

## 6. Limpeza de 22/12

A pedido do usuário, saíram mais 5 pastas de trabalho e os ramos locais delas (cerca de 9 GB). Todas estavam sem nada pendente e com o último commit igual ao do PR mesclado:

| Pasta | PR | Último commit do ramo |
|---|---|---|
| `../EnriqueceAI_Pro-governanca-origem` | #741 | `fe2cd0c2` |
| `../EnriqueceAI_Pro-governanca-exclusao` | #742 | `99e4a205` |
| `../EnriqueceAI_Pro-webphone-registro` | #743 | `6ef065bc` |
| `../EnriqueceAI_Pro-discador-cliente` | #744 | `139ca2bb` |
| `../EnriqueceAI_Pro-sequencia-5s` | #745 | `df783445` |

- `../EnriqueceAI_main` também foi apagada. Tinha reaparecido em 14/12, de novo só com pastas vazias dentro de `supabase/`. Não se sabe o que a recria.
- O `main` local avançou 5 commits, até `ff13cbd8` (#741 a #745), sem conflito e sem mudança de dependências.
- **Sobrou:** só a pasta principal, o `main` e os 4 ramos guardados, todos com cópia no GitHub.

## 7. Falta

- **#737:** a janela de medição (até ~14/12) já passou e a medição não foi feita nesta sessão. As rodadas :23/:53 em `net._http_response` devem dar 200, e o job 49 em `cron.job_run_details` não deve ter timeout. Na resposta, `already_linked` deve ser a maioria e `errors` deve ficar em 0.
- **#712:** decidir se o card "Leads Finalizados" deve entrar no Dashboard. Hoje o número é calculado sem ser mostrado.
- **#738:** ver o X do aviso com um SDR que esteja com o ramal desconectado ou o microfone bloqueado.
- **Os 3 ramos guardados (seção 1) e o `feat/cockpit-cartoes-funil` (seção 3):** decidir o destino quando der. Todos têm cópia no GitHub.
- **As 3 migrations de segurança de 19/10:** decidir quando aplicar. Antes, desligar o BYPASSRLS do `cerebro_reader` no painel do Supabase.
