import { describe, expect, it } from 'vitest';

import { createLiveAmdSession } from '@/features/integrations/webphone/live-amd-session';

import { classifyLiveAmd, isCarrierAutoHangupDecision } from './live-amd-phrases';

/**
 * Como o classificador roda ao vivo: o turno chega em parciais que crescem
 * palavra a palavra e fecha com end_of_turn. Devolve a primeira frase que
 * mandaria desligar, ou null.
 */
function live(...turns: string[]): string | null {
  const session = createLiveAmdSession(() => 1_000);
  let clock = 0;
  for (const turn of turns) {
    const words = turn.split(' ').filter(Boolean);
    const timed: Array<{ text: string; end: number }> = [];
    for (let i = 0; i <= words.length; i++) {
      const end = i === words.length;
      if (!end) timed.push({ text: words[i]!, end: (clock += 300) });
      const effect = session.onMessage(
        JSON.stringify({ type: 'Turn', end_of_turn: end, words: timed }),
      );
      const view = effect.view;
      if (
        view &&
        isCarrierAutoHangupDecision({
          label: view.prediction,
          phrase: view.phrase,
          confidence: view.confidence,
        })
      ) {
        return view.phrase;
      }
    }
  }
  return null;
}

const whole = (transcript: string) => {
  const d = classifyLiveAmd({ transcript });
  return isCarrierAutoHangupDecision(d);
};

const CONVERSAS = [
  'bom dia tudo bom então esse seu contato caiu no celular do financeiro e eu tô conferindo uma planilha',
  'da onde vocês são mesmo porque eu tô dirigindo agora mas pode explicar rapidinho',
  'o nosso site está fora do ar desde ontem',
  'eu quase não atendo, cai na caixa postal',
  'agora ele não pode atender, quer deixar recado?',
  // frase igual à da operadora no meio de fala de gente, com sinal de pessoa antes e depois
  'tudo bom por lá olha meu sócio viajou então a pessoa não pode atender hoje mas eu tô ouvindo pode contar',
];

const GRAVACOES = [
  'está fora de serviço',
  'o número que você ligou está fora de serviço',
  'Olá, o número que você ligou está fora de serviço ou indisponível',
  'correio de voz',
  'deixe a sua mensagem',
  'a pessoa chamada não pode atender no momento',
  'sua chamada está sendo encaminhada para a caixa postal e estará sujeita a cobrança após o sinal',
  'este telefone está fora de área',
  'o número chamado não existe',
  'vamos entregar o seu recado assim que o celular estiver disponível',
  'bem vindo à caixa postal do número nove nove um dois três quatro cinco seis',
  'sua chamada foi encaminhada para a caixa postal do número onze nove oito sete seis cinco quatro três dois um zero',
  'a tim informa o telefone chamado está desligado ou fora da área de cobertura',
  'grave seu recado após o sinal e quando terminar desligue ou pressione jogo da velha para mais opções',
  // transcrição ruim antes da frase da operadora (exemplos inventados, sem dado real)
  'blabla seu recado número destino está fora de serviço',
  'xyz abc qwe rty está fora de serviço',
  'zzz tá fora de serviço',
  'blabla sua mensagem na caixa',
  'zzz foi ao correio de voz pois quem você procura não está disponível grave a sua mensagem',
  'qwe deixa eu só o número chamado não existe',
  'vrum eu completar rty está fora de serviço',
  'zzz uma mensagem né caixa',
  'oi número destino está fora de serviço agora',
];

const TRIAGEM =
  'olá se você disser seu nome e o motivo da chamada poderei ver se esta pessoa está disponível';
const DEPOIS_DA_TRIAGEM =
  'esta pessoa não está disponível se desejar deixe outra mensagem após o sinal';

describe('conversa com gente não desliga', () => {
  it.each(CONVERSAS)('%s', (fala) => {
    expect(whole(fala)).toBe(false);
    expect(live(fala)).toBeNull();
  });

  it.each([
    'pessoa não pode atender',
    'não pode atender',
    'está fora do ar',
    'caixa postal',
    'deixe a sua mensagem',
    'o número chamado não existe',
  ])('depois de ouvir uma pessoa, nada mais desliga: %s', (frase) => {
    expect(live('alô quem fala', frase)).toBeNull();
    expect(live(CONVERSAS[1]!, frase)).toBeNull();
  });

  it('a lembrança vale mesmo depois de a fala sair da janela de 15 segundos', () => {
    const session = createLiveAmdSession(() => 1_000);
    const turn = (text: string, end: number) =>
      session.onMessage(
        JSON.stringify({ type: 'Turn', end_of_turn: true, words: [{ text, end }] }),
      );
    turn('alô quem fala', 1_000);
    for (let i = 0; i < 30; i++) session.onPcm(new Int16Array(16_000).fill(8_000));
    expect(turn('deixe a sua mensagem', 29_000).view?.phrase ?? null).toBeNull();
  });

  it('parcial de frase ambígua espera a fala fechar', () => {
    expect(classifyLiveAmd({ transcript: 'está fora do ar', final: false }).label).toBe('unknown');
    expect(classifyLiveAmd({ transcript: 'está fora do ar', final: true }).label).toBe('no_answer');
  });
});

describe('gravação continua desligando', () => {
  it.each(GRAVACOES)('%s', (fala) => {
    expect(whole(fala)).toBe(true);
    expect(live(fala)).not.toBeNull();
  });

  it('triagem de assistente ("enquanto eu conecto") não é pessoa: a caixa postal depois desliga', () => {
    const assistente =
      'saudações aqui fala a atendente virtual conte o assunto e espere um instante enquanto eu conecto a ligação';
    expect(live(assistente)).toBeNull();
    expect(live(assistente, DEPOIS_DA_TRIAGEM)).not.toBeNull();
    expect(
      live('oi se você disser seu nome e o motivo da chamada', DEPOIS_DA_TRIAGEM),
    ).not.toBeNull();
  });

  it('o trecho mal transcrito não vira desculpa para gente: "deixa eu só ver" é pessoa', () => {
    expect(live('deixa eu só ver aqui', 'deixe a sua mensagem')).toBeNull();
  });

  it('triagem sozinha não desliga (o lead costuma atender depois)', () => {
    expect(live(TRIAGEM)).toBeNull();
  });

  it('triagem seguida de caixa postal desliga, em turnos separados ou juntos, sem limite de tempo', () => {
    expect(live(TRIAGEM, DEPOIS_DA_TRIAGEM)).not.toBeNull();
    expect(live(`${TRIAGEM} ${DEPOIS_DA_TRIAGEM}`)).not.toBeNull();
    const session = createLiveAmdSession(() => 1_000);
    for (let i = 0; i < 50; i++) session.onPcm(new Int16Array(16_000).fill(8_000));
    const effect = session.onMessage(
      JSON.stringify({
        type: 'Turn',
        end_of_turn: true,
        words: [{ text: DEPOIS_DA_TRIAGEM, end: 49_000 }],
      }),
    );
    expect(effect.view?.prediction).toBe('voicemail');
  });
});
