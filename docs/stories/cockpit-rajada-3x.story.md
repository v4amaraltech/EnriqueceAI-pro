# Story: Cockpit liga até 3x seguidas no mesmo lead (5 s entre as ligações)

**Status:** InReview

## Descrição
Decisão do Vini (30/11, opção 1): no motor automático do Cockpit, quando o lead não atende, o motor espera 5 s e liga de novo para o mesmo número. Uma sequência de até 3 ligações por lead por dia. Depois da 3ª grava "Não atendeu" e segue.

## Critérios de aceite
- [x] Não atendeu na 1ª/2ª: espera 5 s e liga de novo o mesmo número do mesmo lead; só a 3ª grava "Não atendeu".
- [x] Atendeu (inclusive caixa postal marcada como atendida pela operadora): para a sequência; comportamento atual.
- [x] Limite de 3 por lead por dia de qualquer origem; teto de 400 conta cada ligação; janela, feriado e bloqueios valem em cada ligação.
- [x] Parar, Pausar e Pular funcionam durante a espera; a tela mostra a contagem e "tentativa N de 3".
- [x] O servidor é quem libera a exceção do intervalo de 1 h (ligação anterior do motor, mesmo SDR e lead, a mais nova, há menos de 5 min, encerrada e não atendida).
- [x] Sequência interrompida volta a respeitar 1 h.
- [x] Vale para todas as filas do motor; "Ligar de novo" não entra em sequência.
- [x] Falha técnica de discagem mantém o tratamento atual; número errado ou falha da operadora não repete em seguida.
- [x] Linha ocupada ou ligação recusada (`USER_BUSY`, `CALL_REJECTED`) não repete em seguida: vale o intervalo de 1 h. A tela nem começa a contagem e segue ao próximo lead (grava "Não atendeu" só se for a 3ª do dia).
- [x] A sequência não libera lead com conversa hoje, salvo retorno vencido (como na 1ª tentativa).
- [x] Desfecho, contexto e desligamento de uma tentativa não afetam a seguinte (teste).

## Fora do escopo
Execução (Power Dialer), telefonia (`calls`, `webphone`), contact-engine, banco, flags.

## Regras de borda
- "Não foi conversa" (link do SDR) e resultado desconhecido (45 s) não iniciam sequência.
- Operadora atrasada para confirmar o fim: o motor pergunta de novo a cada 5 s (até 12 vezes) e depois segue.
- Se a ligação foi desligada pela escuta antes de a operadora informar a causa, a contagem começa; o servidor recusa depois se a causa for de parada e o motor segue.
- "Pular" não grava nada; o lead volta pelas regras normais.
- Não há chave para desligar só a sequência: vale para quem tem o motor ligado.

## File List
- src/features/cockpit/utils/auto-dial-rules.ts
- src/features/cockpit/utils/cockpit-auto-dial-machine.ts
- src/features/cockpit/hooks/use-cockpit-auto-dial.ts
- src/features/cockpit/services/cockpit-auto-dial.service.ts
- src/features/cockpit/actions/auto-dial.ts
- src/features/cockpit/auto-dial.types.ts
- src/features/cockpit/components/CockpitAutoDialBar.tsx
- src/features/cockpit/components/DialerTab.tsx
- src/features/cockpit/components/NextCallCardWithEngine.tsx
- Testes: cockpit-auto-dial.sequence.test.ts (novo), use-cockpit-auto-dial.sequence.test.tsx (novo), CockpitAutoDialBar.test.tsx e testes do hook ajustados ao novo comportamento (inclusive o mock do resultado da ligação, que agora traz a causa)
- docs/stories/cockpit-rajada-3x.story.md

## Change Log
- 14/12: espera entre as ligações da sequência reduzida de 15 s para 5 s (pedido do Vini).
