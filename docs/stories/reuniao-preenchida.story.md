# Reunião já preenchida (Cockpit, Fase 3)

**Status:** InReview

## Objetivo
Ao abrir "Agendar reunião" depois de uma conversa, o SDR já vê o dia, a hora e o e-mail ditos na ligação. Ele sempre confere e confirma.

## Critérios de aceite
- [x] Só consulta quando o diálogo é aberto; rota própria (`/api/cockpit/meeting-prefill`), sem Server Action; falha ou demora = diálogo como antes.
- [x] Flag `meeting_prefill_v1` sempre por usuário; linha ausente ou lista vazia = desligada. A flag não é criada aqui.
- [x] Só a ligação MAIS RECENTE do SDR com o lead (gestor: da organização), nas últimas 12 h, e só se for conversa encerrada; em curso ou seguida de outra tentativa = nada. Só lê a transcrição.
- [x] Uma chamada à IA por ligação (`openai/gpt-5-nano` pela chave OpenRouter existente); duas aberturas juntas não geram em dobro.
- [x] Data futura até 60 dias, dia útil sem feriado, 08–19 h. E-mail só quando o endereço INTEIRO é conferido na fala (ditado com "arroba"/"ponto" apenas se dá para saber onde começa e termina; nome em duas palavras ou "underline" = não sugere).
- [x] Horário livre vem marcado; ocupado fica destacado com aviso, sem marcar. Escolha do SDR nunca é trocada.
- [x] E-mail dito vai só no convite e só se o SDR marcar (nunca vem marcado); nunca grava no cadastro nem no banco.
- [x] O aviso mostra a data e a hora da ligação de origem.
- [x] A sugestão é esperada por até 30 s sem travar o diálogo nem trocar o que o SDR já escolheu ou digitou.
- [x] Selo "Preenchido pela IA — confira".

## Decisões
- A rota recebe `leadId` (o desenho previa `callId`): o painel não tem o id da ligação ao abrir o diálogo.
- Resultado em `calls.metadata.meeting_prefill` (sem o e-mail). O e-mail fica 2 h na memória do servidor; depois de reiniciar, volta só a data.
- Falha da IA não é repetida (teto de 1 por ligação).

## Limites
- Qualidade da extração com a IA real não foi medida (e-mail soletrado é o caso mais frágil).
- Se a transcrição não chegar em 30 s, o diálogo segue vazio; reabrir tenta de novo.
- Revisão (Sentinela), BAIXO-4 e BAIXO-5: registrados como pendência; o texto dos itens não veio no pedido de correção e precisa ser colado aqui.

## Medição
```sql
select count(*) filter (where metadata ? 'meeting_prefill') extraidos,
       count(*) filter (where metadata->'meeting_prefill'->>'date' is not null) com_data,
       count(*) filter (where (metadata->'meeting_prefill'->>'used_date')::boolean) data_aceita
from calls where org_id = '<org>' and created_at > now() - interval '7 days';
```

## Voltar
Tirar o usuário de `allow_user_ids`.

## File List
- `src/app/api/cockpit/meeting-prefill/route.ts` (+ teste)
- `src/features/cockpit/services/meeting-prefill.service.ts`
- `src/features/cockpit/services/per-user-flag.ts`, `call-metadata-cas.ts` (extraídos do follow-up para reaproveitar)
- `src/features/cockpit/services/followup-draft-flag.ts`, `followup-draft-record.ts`
- `src/features/cockpit/utils/meeting-prefill.ts` (+ teste), `meeting-prefill.types.ts`, `hooks/use-meeting-prefill.ts`
- `src/features/cockpit/components/CallMeetingDialogs.tsx`, `use-motor-lead-actions.tsx`, `CallSidePanel.tsx`, `TasksTab.tsx`, `CallMeetingPrefill.test.tsx`
- `src/features/ai/prompts/followup-draft.ts` (exporta `maskNumbers`)

### Limites aceitos (revisão, BAIXO-4 e BAIXO-5)
- O e-mail sugerido fica só na memória do servidor (2 h): após reinício, ou com mais de uma instância, volta só a data.
- Com a chave desligada ainda sai 1 GET por clique em "Agendar reunião" (barato, fora da fila).
