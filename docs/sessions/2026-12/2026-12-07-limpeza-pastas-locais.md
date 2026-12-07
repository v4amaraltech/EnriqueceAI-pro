# Handoff — 07/12/2026 — Limpeza das pastas locais + 3 PRs que estavam parados

Produção em `1ecc9e0` (conferido em `/api/version`). `main` em `1ecc9e08`.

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

**Ficou:** só a pasta principal e **3 ramos locais guardados de propósito**, que existem só no computador:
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

## 3. Para saber

- A pasta do Maestri `feattime-web-dev` foi apagada com `git worktree remove`, porque esta sessão não rodava dentro do Maestri. Se o andar ainda aparecer na barra lateral do Maestri, é só apagar por lá.
- Continuam soltos na `main` local, sem commit e fora desta tarefa:
  - `AGENTS.md`
  - `next-env.d.ts`
  - `cockpit-leads.service.ts`
  - `portfolio-period.ts` e o teste dele
  - `supabase/.temp/cli-latest`

## 4. Falta

- **#737:** medir até ~14/12. As rodadas :23/:53 em `net._http_response` devem dar 200, e o job 49 em `cron.job_run_details` não deve ter timeout. Na resposta, `already_linked` deve ser a maioria e `errors` deve ficar em 0.
- **#712 e #738:** ver na tela de produção:
  - o card "Leads Finalizados";
  - a lateral do Power Dialer sem "Snooze ativo";
  - o X no aviso do ramal.
- **Os 3 ramos guardados (seção 1):** decidir o destino quando der. Se quiser uma cópia de segurança, dá para enviá-los ao GitHub.
