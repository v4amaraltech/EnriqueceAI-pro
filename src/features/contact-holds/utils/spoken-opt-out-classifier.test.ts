import { describe, expect, it } from 'vitest';

import { classifySpokenOptOut } from './spoken-opt-out-classifier';

// Frases SINTÉTICAS: nenhuma saiu de ligação real.
const verdict = (transcript: string) => classifySpokenOptOut({ transcript }).verdict;

describe('bloqueio só no caso claro', () => {
  it.each([
    'Me tira da lista, por favor.',
    'Não tenho interesse, me tira dessa lista.',
    'Não, pode me tirar da sua base.',
    'Pode tirar da listagem.',
    'Por favor, remova meu nome do mailing.',
    'Tira meu número da lista de vocês.',
    'Quero sair da sua lista.',
    'Exclui meu cadastro.',
    'Eu quero que vocês apaguem o nosso cadastro.',
    'Bom dia. Olha, me exclui da base. Obrigado.',
    'Pode tirar meu cadastro aí.',
    'Quero sair da lista de vocês.',
    'Me tira da sua lista.',
    'Me tira da lista aí, por favor.',
  ])('bloqueia: %s', (text) => {
    expect(verdict(text)).toBe('block');
  });

  it.each([
    // telefone, e-mail, WhatsApp, contato e descadastro solto
    'Tira meu telefone.',
    'Pode apagar o meu contato.',
    'Remove meu e-mail.',
    'Tira meu WhatsApp.',
    'Quero me descadastrar.',
    // número errado ou troca de dado
    'Tira esse número da lista, está errado.',
    'Me tira da lista, esse é o telefone antigo.',
    'Exclui meu cadastro antigo.',
    // negação
    'Não precisa me tirar da lista.',
    'Não quero que você me tire da lista.',
    'Não é pra excluir meu cadastro.',
    'Pode tirar da lista não precisa.',
    // fala do SDR
    'Posso te tirar da lista.',
    'Vou pedir para tirar da base.',
    'Se quiser, é só se descadastrar.',
    'Se preferir, a gente pode tirar da lista.',
    'Você quer que eu exclua meu cadastro?',
    // relato e terceiro
    'Ele falou me tira da lista e desligou.',
    'Tira o celular da minha esposa, ela reclamou.',
    'Pode tirar o celular da minha esposa da lista.',
    'Pode excluir o cadastro do meu sócio.',
    'Pode tirar da lista da minha esposa.',
    'Me tira da lista dele.',
    'Depois a gente tira da lista quem não compra.',
    'O sistema me tirou da lista no ano passado.',
    // outra pessoa (na frase ou na seguinte)
    'Fulano não quer mais, exclui meu cadastro.',
    'Ele que cuidava disso, me tira da lista.',
    'Me tira da lista. Ela é que decide aqui.',
    'Exclui meu cadastro, quem usava saiu da empresa.',
    'Me tira da lista. Essa pessoa não trabalha aqui.',
    'O Beltrano pediu: me tira da lista.',
    'A Joana pediu: me tira da sua lista.',
    // troca de número
    'Exclui meu cadastro. Usa o outro.',
    'Me tira da lista, tenho um novo.',
    'Exclui meu cadastro. Agora é pelo comercial.',
    'Me tira da lista. Esse não.',
    // lista que não é a nossa
    'Me tira da lista de espera.',
    'Pode tirar meu nome da lista do sorteio.',
    'Quero sair da lista de presença.',
    'Me tira da lista de vocês do sorteio.',
    // canal específico
    'Me tira da lista do WhatsApp.',
    'Pode excluir meu cadastro do e-mail.',
    'Me tira da lista. É só o telefone.',
  ])('só avisa: %s', (text) => {
    expect(verdict(text)).toBe('review');
  });

  it('sem trecho claro na transcrição não bloqueia (o resumo não entra)', () => {
    expect(classifySpokenOptOut({ transcript: null })).toEqual({ verdict: 'review', reason: 'no_clear_request' });
    expect(classifySpokenOptOut({ transcript: 'Obrigado, tchau.' }).verdict).toBe('review');
  });

  it.each([{ outcome: 'meeting_booked' }, { nextStep: 'meeting' }, { nextStep: 'schedule_meeting' }, { disposition: 'relevant_conversation' }])('reunião marcada ou conversa relevante só avisa: %o', (extra) => {
    expect(classifySpokenOptOut({ transcript: 'Me tira da lista.', ...extra })).toEqual({ verdict: 'review', reason: 'meeting' });
  });

  it('outros resultados não impedem o bloqueio', () => {
    expect(classifySpokenOptOut({ transcript: 'Me tira da lista.', outcome: 'not_interested', nextStep: 'none', disposition: 'answered_no_progress' }).verdict).toBe('block');
  });
});
