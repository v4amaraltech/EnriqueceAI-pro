# Rotação entre os números do lead no motor do Cockpit (Fase 5, PR 2)

## Status
InReview

## Contexto
PR 1 (`numero-errado-por-numero.story.md`, já na main): marca "número errado" por lead e número (`lead_phone_flags`, que já
existe em produção; tipos regenerados no #725) e o portão deixa de discar número marcado, mas SEM outro número para trocar: o
lead sai do motor. Este PR 2 faz o motor **trocar de número**.

## Autorização (Vini)
"Teto de 3 por lead/dia, 3 por número" + padrões recomendados: a marca vale só para o LEAD; contatos de outras pessoas entram
por ÚLTIMO; o dia começa pelo número MENOS tentado nos últimos 7 dias. Tudo em `src/features/cockpit/**` (não é pasta
protegida). Nada em `activities`, `calls`, `webphone` nem `contact-engine`.

## Tudo atrás da chave `dialer_phone_rotation_v1`
Esta chave controla o PR 1 E o PR 2. Linha ausente em `app_flags` = desligada. **Este PR NÃO cria a linha e NÃO liga a
chave.** Desligada, nada muda (nem o portão, nem o cartão, nem as ações). Leitura da tabela de marcas com erro = segue como
hoje (sem marcas).

## Regras
1. **Ordem dos números:** principal → `leads.phones`. Sem repetidos (com/sem nono dígito e com/sem +55 contam como o mesmo
   número). **Contatos de outras pessoas (`lead_contacts`) estão FORA da rotação nesta entrega** (constante nomeada
   `DIAL_ROTATION_INCLUDE_CONTACTS = false` em `dial-target.service.ts`; a tabela nem é lida). Contatos na rotação: PR
   futuro, exige `contactId` no cartão + nome do contato no cartão (hoje o servidor confere `expectContactId` e a discagem
   voltaria como `card_changed` em laço). A infraestrutura (ordem "contatos por último", rótulo "Contato") fica pronta e
   testada com `includeContacts: true`.
   **Retorno com contato INDICADO:** não passa pela rotação. Disca o número do indicado como sempre; se ele estiver marcado
   como errado, a discagem recusa `no_dialable_phone`; se estiver bloqueado, `held`; sem conseguir ler as marcas,
   `phone_check_failed`. Em todos o lead sai da sessão (sem laço). O cartão do retorno com indicado não é alterado.
2. **Fora da lista:** número marcado como errado (`lead_phone_flags`, só do lead, só marca ativa) e número que já teve 3
   ligações hoje (qualquer origem).
3. **Qual número:** dentro do dia a sequência segue no MESMO número (o da ligação mais recente de hoje); a primeira ligação do
   dia começa pelo número MENOS tentado nos últimos 7 dias (empate: a ordem da lista).
4. **Tetos:** 3 por LEAD por dia continua (`maxAttemptsPerDay`) e vale 3 por NÚMERO por dia
   (`maxAttemptsPerNumberPerDay`, em `auto-dial-rules.ts`).
5. **Bloqueio de contato POR NÚMERO** (`checkSendBlock` com o número escolhido, que pega bloqueio de outro lead com o mesmo
   telefone): número bloqueado é pulado. O bloqueio do próprio lead continua saindo como `held` (a escolha do número vem
   depois das regras do lead).
6. **Só recusa (`no_dialable_phone`)** quando NENHUM número reconhecível do lead é discável (todos marcados, no teto do dia
   ou bloqueados). Falha de leitura com a chave LIGADA nunca libera a discagem:
   - não consegui ler as marcas: recusa `phone_check_failed` ("Não consegui conferir os números deste lead agora..."; o lead
     sai da sessão);
   - não consegui ler os números (leads/ligações): volta ao principal de sempre, mas CONFERINDO a marca (marcado => recusa
     `no_dialable_phone`; marcas ilegíveis => `phone_check_failed`);
   - não consegui ler o bloqueio de contato: recusa `error`.
   Chave desligada: nada disso roda.
   **Principal fora do padrão** (sem DDD, ramal, 0 de operadora, internacional): se NENHUM número do lead for reconhecível,
   o motor mantém o principal bruto como hoje (a rotação não interfere). Lead sem nenhum número: `no_phone`.
7. **Religação e sequência** seguem no mesmo número da ligação anterior; se ele foi marcado, recusam
   (`redial_unavailable` / `sequence_unavailable`), como no PR 1.

## O que mudou
- `services/dial-target.service.ts` (novo): `resolveDialTarget`, o único lugar que escolhe o número (portão, cartão e botão).
- `utils/dial-phones.ts` (puro): `listDialablePhones`, `dialPhoneLabel`, `countCallsTo`, `rankDialPhones`.
- `services/cockpit-auto-dial.service.ts` (portão): escolhe o número no fim, devolve `phoneLabel` e o `contactId` quando é
  contato.
- `actions/auto-dial.ts`:
  - o cartão mostra o número que o motor VAI discar (troca o telefone do cartão pelo escolhido, porque a religação e a
    sequência conferem o número do cartão com o da ligação) e o rótulo; o webphone é reservado com esse número, então o
    hook manda `expectPhone` também na discagem normal (só quando o cartão tem `dialTarget`) e o servidor recusa
    `card_changed` se na hora o portão escolher outro; o cartão novo vem recalculado;
  - 422 com outro número discável devolve `otherNumbersAvailable`: o lead NÃO sai da sessão;
  - "Número errado" devolve `othersAvailable`.
- `hooks/use-cockpit-auto-dial.ts`: textos verdadeiros (ver abaixo) e o lead não sai da sessão no 422 quando sobra número.
- `components/NextCallCard.tsx`: "Ligando para: Principal / Número 2 de 3 / Contato" e "N número(s) marcado(s) como
  errado(s)".
- `auto-dial.testkit.ts`: `range` no banco falso.

## Textos (pt-BR)
- Cartão: `Ligando para: Principal` · `Ligando para: Número 2 de 3` · `Ligando para: Contato` (+ ` · 1 número marcado como errado`).
- Toast do botão "Número errado": quando SOBRA número discável (a ação confere no servidor depois da marca), NÃO promete:
  "Número marcado como errado. O motor não liga mais para ele; pode seguir com outro número do lead, se estiver dentro do
  limite do dia." (o limite de 3 por lead/dia pode recusar a próxima). Se era o último: "Número marcado como errado. O
  motor não liga mais para ele; o lead fica fora do motor até ter outro número."
- 422 com outro número: "Número inválido: o motor pode tentar outro número do lead, se estiver dentro do limite do dia."
- `phone_check_failed`: "Não consegui conferir os números deste lead agora. Ele fica fora desta sessão."
- `no_dialable_phone`: "Nenhum número deste lead pode ser discado agora (marcados como errados ou bloqueados). O lead fica
  fora do motor até ter outro número."

## Como medir (somente leitura; V4 no lugar de `:org_id`)
```sql
-- A) Marcas por dia e origem
select created_at::date dia, source, status, count(*) from lead_phone_flags
where org_id = :org_id group by 1,2,3 order by 1;

-- B) Ligações do motor para número marcado depois da marca (meta: 0)
select count(*) from calls c join lead_phone_flags f
  on f.org_id = c.org_id and f.lead_id = c.lead_id and f.cleared_at is null
 and right(regexp_replace(c.destination, '\D', '', 'g'), 10) = right(f.phone_digits, 10)
where c.org_id = :org_id and c.created_at > f.created_at and c.metadata ? 'cockpit_auto_dial';

-- C) Atendidas em número alternativo (o ganho da rotação)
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

-- D2) Teto por número: números com mais de 3 ligações do motor no dia (meta: 0)
select count(*) from (
  select lead_id, right(regexp_replace(destination,'\D','','g'),10) numero, (created_at at time zone 'America/Sao_Paulo')::date d, count(*) n
  from calls where org_id = :org_id and metadata ? 'cockpit_auto_dial' and created_at > now() - interval '7 days'
  group by 1,2,3 having count(*) > 3) x;

-- E) Marcas do SDR desfeitas (erro do botão)
select count(*) filter (where cleared_at is not null) desfeitas, count(*) total from lead_phone_flags
where org_id = :org_id and source = 'sdr';
```
Recuo: B > 0, D > 0, D2 > 0, ou desfeitas > 20% das marcas do SDR na semana.

## Como voltar
Desligar a chave (`dialer_phone_rotation_v1`: tirar a org de `allow_org_ids`): o motor volta a discar só o principal e não
grava mais marcas (as marcas ficam na tabela e não atrapalham). Reverter o PR.

## Ressalvas conhecidas
- (A3) RESOLVIDO. Medição em produção (V4, 30 dias, ligações com `lead_id`, só contagens) do formato de
  `calls.destination`: 12 dígitos começando com 0 = 5.406 (~46%); 13 começando com 55 = 3.631; 11 sem 0 nem 55 = 2.280; 12
  começando com 55 = 203; 10 dígitos = 154; 11 começando com 0 = 60; 11 começando com 55 = 22. Sem símbolos/letras. O prefixo
  `0` de operadora (0 + DDD + número) é o formato dominante. **Regra de normalização** (`toDialDigits` em
  `utils/dial-phones.ts`, usada por marcas, contagem 3/número, "menos tentado", "mesmo número hoje" e `isPhoneFlagged`):
  `0` + 10/11 dígitos (11/12 no total) => tira o 0; `55` + 10/11 dígitos (12/13 no total) => tira o 55; 10/11 dígitos ficam
  como estão. DDD 55 (RS) NÃO é cortado: 10/11 dígitos começando com 55 já são nacionais (o 55 só é país com 12/13 dígitos);
  12 dígitos começando com 0 é `0` + 11, nunca 55. Depois, nono dígito com/sem. Testes com os 7 formatos.
- (A6) RESOLVIDO junto com A3: número com `0` na frente é o mesmo número (regra acima).
- Contatos de outras pessoas ficam fora da rotação (ver regra 1).
- A contagem de 3/número e o "menos tentado" só contam ligações com `lead_id` deste lead; ligação manual ao mesmo número sem `lead_id` não conta.
- Retorno com indicado sem telefone válido ou recusado (422) vem com `contactId` nulo: o cartão e o portão entram na rotação normal (coerentes, `expectPhone` enviado).
- A função de banco que monta a fila ainda exige `leads.telefone` preenchido: lead sem principal e com outros números
  continua fora da fila (não mexido).
- A rotação lê, por discagem, marcas, ligações dos últimos 7 dias, contatos e o bloqueio de contato por número (várias
  consultas); só com a chave ligada.
- Antes de ligar a chave, conferir os textos no ambiente (PR 1 e 2 sob a mesma chave).

## File List
- `src/features/cockpit/services/dial-target.service.ts` (+ teste), `utils/dial-phones.ts` (+ teste)
- `src/features/cockpit/services/cockpit-auto-dial.rotation-fallback.test.ts` (novo)
- `src/features/cockpit/services/cockpit-auto-dial.service.ts` (+ `cockpit-auto-dial.rotation.test.ts`), `auto-dial.testkit.ts`
- `src/features/cockpit/actions/auto-dial.ts` (+ teste), `auto-dial.types.ts`, `types.ts`
- `src/features/cockpit/hooks/use-cockpit-auto-dial.ts` (+ teste), `components/NextCallCard.tsx` (+ teste)
- `src/features/cockpit/utils/auto-dial-rules.ts` (+ teste)
- `docs/stories/rotacao-numeros-cockpit.story.md`

## Change Log
- 2026-12-02: PR 2 implementado (Forge).
- 2026-12-02: correções da revisão do Sentinela: contatos fora da rotação (A1), retorno com indicado fora da rotação (A1b), `expectPhone` na discagem normal (A2), falha de leitura recusa com a chave ligada (A4), principal bruto (A5), textos sem promessa (A7), ressalvas A3/A6.
- 2026-12-02: ajuste final: indicado sem telefone/recusado entra na rotação (cartão e portão coerentes); principal sem dígitos não manda `expectPhone`; normalização com `0` de operadora (medição de `calls.destination`); comentário do serviço atualizado.
