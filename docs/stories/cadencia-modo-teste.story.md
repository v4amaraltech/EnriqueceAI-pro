# Story: modo teste de cadência

**Status:** InReview
**Origem:** Fase 0, item 0.5, entrega 2 de 2 (a entrega 1 é `confirmacao-inscricao-envio-automatico`). Em 24/11 uma cadência de teste ativa enviou WhatsApp para leads reais.

## Critérios de aceite
- [x] `cadences.test_mode boolean NOT NULL DEFAULT false` (migration `20261201130000_cadences_test_mode.sql`, **não aplicada**).
- [x] Destinos permitidos em teste, sem tabela nova: e-mail dos membros ativos da org e número das instâncias de WhatsApp da org (com ou sem 55 e nono dígito).
- [x] Motor de e-mail e fila do WhatsApp: destino fora da lista não envia; a inscrição é pausada sem retomada, com o motivo na linha do tempo. Erro ao conferir: não envia e tenta na próxima rodada.
- [x] Selo TESTE na lista e na tela da cadência; gestor liga/desliga no menu (desligar pede confirmação).
- [x] Gestor ativando cadência que envia sozinha responde se é teste. Se ela já está em teste, não há pergunta e a ativação não desliga o modo (nem com resposta "não"): desligar é só pelo menu, com confirmação.
- [x] Quem não é gestor não vê cadência de teste nas listas de inscrição (inclusive "Iniciar novos leads"), e o servidor recusa (inscrever, trocar, criar lead, nova prospecção).
- [x] Cópia de cadência de teste continua de teste.

## Publicação
1. **Aplicar a migration** (com aprovação).
2. `pnpm gen:types` e commitar `chore(types): regenerate` no mesmo PR. Até lá `types.ts` não foi editado; o código compila porque `test_mode` é declarado em `CadenceRow` e as consultas usam `from()`.
3. Mesclar (publica o app).

**Se a ordem inverter** (código antes da migration): o banco responde "coluna não existe" (42703) e o app trata como "nenhuma cadência em teste": envios, inscrições e ativações funcionam como antes; não há pergunta nem selo; ligar o modo mostra "ainda não está disponível". Testado nos dois motores. Migration antes do código também é segura (o código antigo ignora a coluna).

**Como voltar:** reverter o merge. A coluna pode ficar; sem o código novo ela não tem efeito — **atenção:** cadências marcadas como teste voltam a enviar para os leads. Pausar essas cadências antes de reverter.

## Limites
- Cobre só o envio automático (os dois motores). Tarefas manuais do SDR numa cadência de teste, régua anti no-show, lembretes de reunião, `contact-engine` e `/api/v1/bdr/steps/*` não conferem o modo.
- API de entrada, recuperação automática e gatilhos do banco ainda inscrevem em cadência de teste; os motores pausam essas inscrições na hora de enviar.
- "Só o gestor" vale no app. A política de `cadences` e a de inscrições no banco permitem que qualquer membro da org escreva direto; travar no banco exigiria gatilho (fora desta entrega).
- Em "Iniciar novos leads", se a leitura do modo teste falhar (fora a coluna ausente), a lista vai inteira em vez de vazia; a inscrição é recusada no servidor e, se o erro persistir, o início fica bloqueado com "Tentar de novo".
- Quem não é gestor também deixa de ver a cadência de teste no filtro de cadência da tela de Leads.
- Retomar uma cadência pausada (botão "Ativar" de cadência já publicada) não pergunta.
- Retomar uma inscrição pausada por teste faz o motor conferir de novo.

## File List
- `supabase/migrations/20261201130000_cadences_test_mode.sql`
- `src/features/cadences/services/test-mode.ts` (+ teste), `utils/test-mode.ts`
- `src/features/cadences/actions/execute-cadence.ts` (+ `execute-cadence.test-mode.test.ts`), `manage-cadences.ts` (+ `manage-cadences.test-mode.test.ts`), `set-test-mode.ts`
- `src/features/whatsapp-auto-send/services/process-queue.service.ts` (+ testes)
- `src/features/cadences/hooks/useActivateCadence.tsx` (+ teste), `useToggleTestMode.tsx`
- `src/features/cadences/components/TestModeBadge.tsx`, `CadenceListView.tsx`, `CadenceTableRow.tsx`, `AutoEmailTable.tsx`, `CadenceBuilder.tsx`, `AutoEmailBuilder.tsx`, `TimelineBuilder.tsx`
- `src/app/(app)/cadences/page.tsx`, `src/app/(app)/cadences/[id]/page.tsx`
- `src/features/cadences/types/index.ts`
- `src/features/activities/actions/fetch-cadences-with-availability.ts` (+ teste)
- `src/features/leads/actions/fetch-active-cadences.ts`, `create-lead.ts` (+ teste), `lead-lifecycle.ts`
