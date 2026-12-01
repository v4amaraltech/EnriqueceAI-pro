# Story: escuta ao vivo não desliga conversa com gente

**Status:** InReview
**Origem:** Fase 0, item 0.1 do plano "SDR só conversa" (01/12/2026). 2 conversas reais, 17/11 e 24/11, cortadas por "não pode atender" em fala de gente.

## Critérios de aceite
- [x] Depois de ouvir uma pessoa, nada mais desliga a ligação.
- [x] "não pode atender", "fora do ar", "fora de serviço" e "caixa postal" ditas no meio de conversa não desligam.
- [x] Gravações da operadora continuam desligando.
- [x] Triagem do celular não conta como pessoa; triagem seguida de caixa postal desliga, sem limite de tempo.
- [x] Testado com a transcrição chegando em parciais.

## Como decide
- Pessoa = sinal claro de conversa ("alô", "eu", "ele", "tô", "tudo bom", "bom dia", "da onde"...). Palavra desconhecida sozinha não conta: gravação mal transcrita é comum. Vale até o fim da ligação.
- Na parcial, a última palavra ainda não conta.
- Triagem do celular e alguns erros de transcrição conhecidos ("enquanto eu conecto", "deixa eu só o número destino") não contam como pessoa.
- Frase ambígua só decide com a fala fechada (`end_of_turn`).
- A mesma regra vale para o rótulo gravado em `metadata.live_amd`.

## Conferência com dados reais (replay local, 30 dias)
- 1.319 ligações com texto; a regra antiga desliga 1.318; a nova, 1.316. Deixam de desligar só 2 conversas reais, 17/11 e 24/11.
- Se o AssemblyAI fechar a fala a cada palavra (pior caso simulado), 12 deixam de desligar. Onde ele fecha de verdade não está nos dados.

## Limites conhecidos
- Conversa sem nenhum sinal claro ("o site está fora do ar") desliga.
- Secretária que diga só "não pode atender" ainda desliga.
- A lista de erros de transcrição vem do replay; erros novos com "eu"/"né" podem deixar de desligar.

## File List
- `src/features/calls/live-amd-phrases.ts`
- `src/features/integrations/webphone/live-amd-session.ts`
- `src/features/calls/live-amd-person.test.ts`
