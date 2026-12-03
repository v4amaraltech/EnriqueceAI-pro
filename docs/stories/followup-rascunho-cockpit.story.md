# Story: Rascunho de follow-up com IA no Cockpit (Fase 4)

## Status
InReview

## Objetivo
Depois de uma ligação **com conversa**, o SDR clica em **"Escrever follow-up com IA"**, recebe um rascunho de
WhatsApp e um de e-mail, **copia** e envia por conta própria. Nada é enviado pelo sistema.

## Regras
- **Flag `followup_draft_v1`** (`app_flags`), **sempre por usuário**: o usuário tem de estar em `allow_user_ids` (e a
  organização liberada). **Lista de usuários vazia = desligada para todos.** Linha ausente = desligada. Este PR
  **não cria** a linha.
- **Rota própria** `/api/cockpit/followup-draft` (GET lê, POST escreve), com sessão (`requireAuth`), organização e
  usuário da sessão e conferência de origem no POST. Não é Server Action para não segurar a fila do discador.
  Só o registro de "copiado" é Server Action.
- Aparece: no motor, depois que o SDR escolhe uma ação de conversa (agendar, ligar depois, indicou outra pessoa,
  desqualificar); no cartão manual, quando o resultado confirmado é conversa. Simulado: não aparece.
- Só sob clique. O rascunho fica salvo na ligação; no máximo 3 tentativas por ligação (ver abaixo).
- **Bloqueio por canal** (`checkManualSend`, finalidade conversa; WhatsApp confere o número discado e o principal),
  também ao reabrir o rascunho salvo. Canal bloqueado fica sem rascunho; os dois bloqueados = IA não é chamada.
- **Falha de leitura = não gera.**
- **Dados no prompt:** empresa, primeiro nome e cargo, segmento, primeiro nome de quem clicou, resumo (motor de
  qualificação, senão o da IA da ligação), próximo passo, interesse, objeção e notas. Transcrição só sem resumo,
  cortada em 6.000 caracteres. Telefone, e-mail, CPF e CNPJ são mascarados em todo texto livre. Ligação para
  contato indicado não leva nome nem cargo do lead.
- **Só fatos:** o prompt proíbe inventar case, número, preço, prazo ou promessa e pede o que faltou. A resposta é
  recusada se citar preço, porcentagem ou case fora dos fatos, ou trouxer telefone/e-mail/documento.
- **Não consome a cota `ai_usage`.** Tokens e cópias ficam em `calls.metadata.followup_draft`. Sem migration.

## Critérios de aceite
- [x] Flag desligada: nada aparece e nenhuma ligação é lida
- [x] Bloqueio e descadastro respeitados por canal
- [x] Falha de leitura não gera
- [x] Prompt sem telefone/e-mail
- [x] Sem cota; tokens e cópias registrados
- [x] Erro da IA com mensagem clara

## Como ligar (fora deste PR)
Linha `followup_draft_v1` com `enabled = false`, `allow_org_ids` = organização do piloto e `allow_user_ids` = o
usuário do piloto (1º: Vini).

## Como medir (só leitura)
```sql
select date_trunc('week', created_at)::date as semana,
  count(*) filter (where metadata->'followup_draft'->>'generated_at' is not null) as gerados,
  count(*) filter (where metadata->'followup_draft'->'copied' ? 'whatsapp_at') as copiou_whatsapp,
  count(*) filter (where metadata->'followup_draft'->'copied' ? 'email_at') as copiou_email,
  count(*) filter (where metadata->'followup_draft'->>'error' is not null) as com_erro,
  sum((metadata->'followup_draft'->>'tokens_in')::int + (metadata->'followup_draft'->>'tokens_out')::int) as tokens
from calls
where org_id = 'c2727473-1df8-4faa-9264-a9fc1759fe3b' and metadata ? 'followup_draft'
group by 1 order by 1;
```
Meta inicial: 50% ou mais dos gerados copiados. Taxa de edição não é medida (a cópia é manual).

## Como voltar
Tirar o usuário de `allow_user_ids` (lista vazia desliga) ou apagar a linha. Rascunhos gravados ficam no metadata.
Reverter o PR se preciso.

## Riscos conhecidos
- Resumo errado gera rascunho errado: aviso fixo e cópia manual.
- Com a chave desligada, cada vez que o painel monta (depois de uma conversa) ainda há uma leitura na rota, que
  responde "desligada": a página do Cockpit não informa essa chave e mudá-la ficou fora do escopo. Não entra na
  fila das ações.
- A rota não tem limite de chamadas por minuto: falhas seguidas da IA só dependem de novo clique.
- A máscara não pega número falado por extenso na transcrição, nem nomes de pessoas citados no texto.
- A checagem de invento cobre só preço, porcentagem e case; cliente, prazo ou promessa inventados dependem do
  prompt e da conferência do SDR.
- O painel do motor some ao recarregar a página (o rascunho continua salvo na ligação).

## Teto de tentativas e ajustes (condição para ampliar)
- **3 tentativas de IA por ligação**, contando falhas e respostas recusadas. Ao atingir: "Limite de tentativas desta
  ligação atingido." (sem rascunho, some o botão; com rascunho, o texto fica e some "Escrever de novo").
- **Reserva antes da IA** (`attempts` + `pending`): dois pedidos ao mesmo tempo, só um chama a IA. Reserva com mais
  de 60 s é considerada morta (a tentativa continua contada).
- Gravação "compara e troca" sobre `updated_at`: não apaga chaves de outros escritores. Depende do gatilho
  `set_updated_at` de `calls`. Sem migration.
- Copiar muda só `copied`.
- Sem telefone não há WhatsApp; sem e-mail não há e-mail; sem os dois a IA não é chamada.
- O bloco de fatos do prompt é delimitado por um marcador sorteado a cada chamada.

**Critérios:** [x] teto com falhas [x] trava de pedidos simultâneos [x] cópia sem sobrescrever [x] canal sem destino
[x] delimitador [x] comentário atualizado

**Voltar:** reverter o PR; os campos `attempts` e `pending` no metadata são ignorados pela versão anterior.

## File List
- [x] `src/features/ai/prompts/followup-draft.ts` (+ teste)
- [x] `src/features/ai/services/followup-draft.service.ts` (+ teste; OpenRouter, `openai/gpt-4.1`)
- [x] `src/features/ai/services/provider-failure.ts` (+ teste; motivo da falha sem dado pessoal, chave ou eco)
- [x] `src/app/api/cockpit/followup-draft/route.test.ts`, `src/features/cockpit/services/followup-draft.service.test.ts` (respostas simuladas no formato do OpenRouter)
- [x] `src/features/ai/services/ai.service.ts` (exporta `callAnthropicMessages`)
- [x] `src/features/cockpit/followup-draft.types.ts`
- [x] `src/features/cockpit/services/followup-draft.service.ts` (+ teste)
- [x] `src/features/cockpit/services/followup-draft-flag.ts` (+ teste)
- [x] `src/features/cockpit/actions/followup-draft.ts` (+ teste; só o "copiado")
- [x] `src/features/cockpit/services/followup-draft-session.ts`
- [x] `src/features/cockpit/services/followup-draft-record.ts` (gravação do registro)
- [x] `src/features/cockpit/services/followup-draft.fake-calls.ts` (apoio aos testes)
- [x] `src/features/cockpit/hooks/followup-draft-client.ts`
- [x] `src/app/api/cockpit/followup-draft/route.ts` (+ teste)
- [x] `src/features/cockpit/components/FollowupDraftPanel.tsx` (+ teste)
- [x] `src/features/cockpit/components/followup-draft-placement.test.tsx`
- [x] `src/features/cockpit/hooks/use-followup-target.ts`
- [x] `src/features/cockpit/components/DialerTab.tsx`, `NextCallCardWithEngine.tsx`, `CallOutcomePanel.tsx`

## Change Log
| Data | Mudança |
|------|---------|
| 02/12/2026 | Implementação conforme desenho da Fase 4. |
| 02/12/2026 | Leitura e escrita movidas para rota própria; flag passa a exigir usuário listado. |
| 02/12/2026 | Teto de 3 tentativas, reserva antes da IA, cópia isolada, canal sem destino e delimitador dos fatos. |
| 03/12/2026 | Em produção o rascunho falhou 2x com "Claude API error (400)", causa não confirmada. Passa a usar o OpenRouter (`openai/gpt-4.1`, cliente de `calls` só por import; o texto mascarado deixa de ir à Anthropic). A falha guarda status e `error.message` do provedor (até 200 caracteres, mascarado; omitido se repetir o prompt). Mensagem na tela igual. |
