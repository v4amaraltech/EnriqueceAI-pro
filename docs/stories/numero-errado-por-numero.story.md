# "Número errado" por número + motor não disca número marcado (Fase 5, PR 1)

## Status
InReview

## Problema
Hoje um número ruim (inexistente, de outra pessoa) só some do motor do Cockpit se o lead inteiro for descartado. O motor
insiste no mesmo número e o SDR não tem como dizer "este número está errado" sem perder os outros números do lead.

## Autorização e decisões (Vini)
"Teto de 3 por lead/dia, 3 por número": tabela nova + chave. Padrões recomendados adotados:
- a marca vale só para o LEAD (o índice por org já fica pronto);
- contatos de outras pessoas entram na rotação por último e o dia começa pelo número menos tentado em 7 dias: **PR 2, não
  agora**;
- o teto de 3 por lead/dia (`auto-dial-rules.ts`) continua como está; o teto 3/dia POR NÚMERO e a rotação são do PR 2.

## O que muda (só com a chave `dialer_phone_rotation_v1` ligada para a org; exige o motor do Cockpit ligado)
- **Migration** `supabase/migrations/20261202110000_lead_phone_flags.sql` (exatamente a do desenho): tabela
  `lead_phone_flags` (marca ativa única por lead e número, `cleared_at` para desmarcar, RLS por org, só o autor ou o gestor
  desmarca, sem DELETE). Checklist do `dev-checkpoints.md`: `BEGIN/COMMIT`, `IF NOT EXISTS`, timestamp de 14 dígitos
  único (`20261202110000`; o último da main é `20261201130000` e a Fase 3 usa `20261202100000`), `update_updated_at()` +
  gatilho `set_updated_at`, RLS com `(SELECT public.user_org_id())` e `public.is_manager()`, colunas padrão.
  **NÃO foi aplicada no banco.**
- **Portão (`checkDialGate`)**: se o número que o motor ia discar está marcado, recusa. Sem outro número para trocar (a
  rotação é do PR 2), o código é `no_dialable_phone`; religação e sequência recusam com `redial_unavailable` e
  `sequence_unavailable`. O hook avisa "O número deste lead está marcado como errado. O lead fica fora do motor até ter outro
  número." e o lead sai da sessão.
- **Marcação automática (só estes sinais)**: 422 da operadora (ou "Telefone inválido") na discagem
  (`operator_422`); `hangup_cause` `UNALLOCATED_NUMBER` ou `INVALID_NUMBER_FORMAT` (`operator_hangup`); escuta "número não
  existe" **confirmada** por outra ligação ao mesmo número nos últimos 30 dias (`amd_confirmed`); a ligação anterior precisa do
  MESMO piso de confiança da atual (desligamento automático >= 0,84 ou previsão >= 0,85). **NUNCA** por caixa
  postal, não atendeu, ocupado, rejeitada ou `NUMBER_CHANGED`. Tudo lido da linha da ligação no servidor.
- **Botão "Número errado"** (ao lado de "Não foi conversa"): marca o número DA LIGAÇÃO como `wrong_person` (`sdr`), só
  ligação própria, do motor e dos últimos 30 min. Toast: "Número marcado como errado. O motor não liga mais para ele; o lead
  fica fora do motor até ter outro número." com **Desfazer** (8 s) e o motor segue como "Não foi conversa". O Desfazer do
  toast só DESMARCA o número: o "Não foi conversa" já seguiu e o lead não volta para a sessão.
- Arquivos novos: `services/dialer-phone-rotation-flag.ts`, `services/lead-phone-flags.service.ts`, `utils/dial-phones.ts`
  (puro), `utils/phone-flag-decision.ts` (puro). Alterados: `cockpit-auto-dial.service.ts` (portão),
  `cockpit-auto-dial-outcome.service.ts` (`destination` na linha lida), `actions/auto-dial.ts` (marca no 422, 3 actions
  novas e `phoneFlags` no próximo lead), `auto-dial.types.ts`, `hooks/use-cockpit-auto-dial.ts`,
  `AutoDialAnsweredActions.tsx`, `DialerTab.tsx`, `NextCallCardWithEngine.tsx`.

## ⚠️ NÃO ligar a chave antes do PR 2 (rotação)
No PR 1 o portão só confere o número que ia discar. Marcar o principal tira o lead do motor mesmo que ele tenha outros números,
e os textos dizem isso: toast do botão "Número marcado como errado. O motor não liga mais para ele; o lead fica fora do motor
até ter outro número." e recusa "O número deste lead está marcado como errado. O lead fica fora do motor até ter outro
número." Só o PR 2 (rotação entre números) faz os outros números do lead seguirem. Até lá, `dialer_phone_rotation_v1` deve
ficar DESLIGADA em produção.

## Medir o falso positivo do 422
O 422 é reconhecido por texto (`isInvalidNumberError`: "failed (422)" ou "telefone inválido"). A mensagem recebida (sem
telefone nem e-mail, até 200 caracteres) vai para o log `[dial-422]` e para a coluna `lead_phone_flags.reason`
(também `hangup_cause` nas marcas por `operator_hangup`). Para conferir:
```sql
select reason, count(*) from lead_phone_flags where org_id = :org_id and source = 'operator_422' group by 1 order by 2 desc;
```

## Migration — endurecimento (revisão do Sentinela)
- Coluna `reason text` (nullable, no máximo 200 caracteres; `ADD COLUMN IF NOT EXISTS`, idempotente).
- RLS de INSERT: `org_id` da sessão **e** `created_by` nulo ou o próprio usuário **e** lead da mesma org (`EXISTS` em `leads`).
- `REVOKE ALL ... FROM authenticated` antes do `GRANT SELECT, INSERT, UPDATE` (sem DELETE).

## Falha segura (a tabela ainda não existe no banco)
- Chave desligada ou linha ausente em `app_flags` = desligada: nada muda, a tabela nem é lida.
- Tabela inexistente, erro de leitura ou de gravação: `loadActivePhoneFlags`/`flagLeadPhone`/`clearLeadPhoneFlag` devolvem
  `error` e nunca lançam; o portão trata como "sem marcas" (o motor segue como hoje, sem marcar nem bloquear número).
- Mesmo com a chave ligada, o código só passa a ter efeito depois da migration aplicada.

## `gen:types`
**NÃO foi rodado** (a tabela não existe no banco). Roda DEPOIS de a migration ser aplicada, em commit separado
(`chore(types): regenerate`). Até lá o `types.ts` não conhece `lead_phone_flags` (a `from()` do projeto é frouxa, então
o código compila e roda).

## Como medir (somente leitura; org da V4 no lugar de `:org_id`)
```sql
-- A) Marcas por dia e origem
select created_at::date dia, source, status, count(*) from lead_phone_flags
where org_id = :org_id group by 1,2,3 order by 1;

-- B) Ligações do motor para número marcado depois da marca (meta: 0)
select count(*) from calls c join lead_phone_flags f
  on f.org_id = c.org_id and f.lead_id = c.lead_id and f.cleared_at is null
 and right(regexp_replace(c.destination, '\D', '', 'g'), 10) = right(f.phone_digits, 10)
where c.org_id = :org_id and c.created_at > f.created_at and c.metadata ? 'cockpit_auto_dial';

-- C) Atendidas em número alternativo (ganho; só no PR 2)
select count(*) filter (where right(regexp_replace(c.destination,'\D','','g'),10) <> right(regexp_replace(l.telefone,'\D','','g'),10)) alternativo,
       count(*) total
from calls c join leads l on l.id = c.lead_id
where c.org_id = :org_id and c.metadata ? 'cockpit_auto_dial'
  and c.answered_at is not null and c.duration_seconds >= 50 and c.created_at > now() - interval '7 days';

-- D) Teto: leads com mais de 3 ligações do motor no dia (meta: 0)
select count(*) from (
  select lead_id, (created_at at time zone 'America/Sao_Paulo')::date d, count(*) n from calls
  where org_id = :org_id and metadata ? 'cockpit_auto_dial' and created_at > now() - interval '7 days'
  group by 1,2 having count(*) > 3) x;

-- E) Marcas do SDR desfeitas (erro do botão)
select count(*) filter (where cleared_at is not null) desfeitas, count(*) total from lead_phone_flags
where org_id = :org_id and source = 'sdr';
```
Recuo: B > 0, D > 0, ou desfeitas > 20% das marcas do SDR na semana.

## Como voltar
Tirar a org de `dialer_phone_rotation_v1` (o motor volta a discar só o principal e não grava marcas; as marcas ficam na
tabela e não atrapalham). Reverter o PR. Remover a tabela só com o SQL comentado na migration, com autorização.

## Ressalvas conhecidas
- Sem rotação (PR 2): lead cujo principal está marcado é recusado (`no_dialable_phone`) mesmo que tenha outros números; ele
  sai da sessão e o aviso aparece. A fila de escolha ainda pode oferecer o lead de novo em outra sessão.
- A escuta ao vivo desliga a ligação antes de o webhook trazer o `hangup_cause`: nesse caso a marca por `UNALLOCATED_NUMBER`
  não acontece na hora; vale a confirmação por outra ligação (30 dias).
- O reconhecimento do 422 é por texto da mensagem (`isInvalidNumberError`); "Telefone inválido" local também marca.
- A função de banco que monta a fila exige `leads.telefone` preenchido: lead sem principal e com outros números continua fora
  (não mexido aqui).
- Ficha do lead mostrando números marcados e "Reativar número" é o PR 3 opcional.

## File List
- `supabase/migrations/20261202110000_lead_phone_flags.sql` (novo, NÃO aplicado)
- `src/features/cockpit/services/dialer-phone-rotation-flag.ts`, `lead-phone-flags.service.ts` (+ teste)
- `src/features/cockpit/utils/dial-phones.ts`, `phone-flag-decision.ts` (+ testes)
- `src/features/cockpit/services/cockpit-auto-dial.service.ts` (+ `cockpit-auto-dial.phone-flags.test.ts`)
- `src/features/cockpit/services/cockpit-auto-dial-outcome.service.ts`
- `src/features/cockpit/actions/auto-dial.ts` (+ `auto-dial.phone-flags.test.ts`; os dois testes de `getNextAutoDialCardAction`
  só ganharam o mock da chave nova), `auto-dial.types.ts`
- `src/features/cockpit/hooks/use-cockpit-auto-dial.ts` (+ `use-cockpit-auto-dial.wrong-number.test.tsx`)
- `src/features/cockpit/components/AutoDialAnsweredActions.tsx` (+ teste), `DialerTab.tsx`, `NextCallCardWithEngine.tsx`
- `docs/stories/numero-errado-por-numero.story.md`

## Change Log
- 2026-12-02: PR 1 implementado (Forge).
