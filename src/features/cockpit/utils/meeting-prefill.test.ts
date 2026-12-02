import { describe, expect, it } from 'vitest';

import { buildMeetingPrefillMessages, validateMeetingWhen, validateSpokenEmail } from './meeting-prefill';

/** Quarta, 02/12/2026, 14:00 BRT. */
const NOW = new Date('2026-12-02T17:00:00Z');
const HOLIDAYS = new Set(['2026-12-08']);
const when = (date: unknown, time: unknown = '15:00') => validateMeetingWhen({ date, time }, NOW, HOLIDAYS);
const NONE = { date: null, time: null };

describe('validação do dia e da hora', () => {
  it('aceita "amanhã 15h" e "quinta 10h" contados da ligação', () => {
    expect(when('2026-12-03')).toEqual({ date: '2026-12-03', time: '15:00' });
    expect(when('2026-12-10', '10:00')).toEqual({ date: '2026-12-10', time: '10:00' });
  });

  it.each([
    ['passado', '2026-12-01'],
    ['sábado', '2026-12-05'],
    ['domingo', '2026-12-06'],
    ['feriado', '2026-12-08'],
    ['além de 60 dias', '2027-02-02'],
    ['data que não existe', '2026-12-32'],
    ['texto', 'quinta'],
    ['nada', null],
  ])('recusa %s', (_label, date) => {
    expect(when(date)).toEqual(NONE);
  });

  it('o 60º dia ainda vale', () => {
    expect(when('2027-01-29').date).toBe('2027-01-29');
  });

  it('hora fora de 08–19 h ou mal escrita: fica só o dia', () => {
    for (const time of ['07:59', '19:01', '25:00', '15h', null]) {
      expect(when('2026-12-03', time)).toEqual({ date: '2026-12-03', time: null });
    }
    expect(when('2026-12-03', '08:00').time).toBe('08:00');
    expect(when('2026-12-03', '19:00').time).toBe('19:00');
  });

  it('hoje só no futuro', () => {
    expect(when('2026-12-02', '13:00')).toEqual(NONE);
    expect(when('2026-12-02', '16:00')).toEqual({ date: '2026-12-02', time: '16:00' });
  });
});

describe('e-mail dito', () => {
  const spoken = 'manda no pessoa arroba empresaficticia ponto com ponto br';

  it.each([
    ['pessoa@empresaficticia.com.br', spoken],
    ['ana.souza@exemplo.test', 'o e-mail é ana ponto souza arroba exemplo ponto test, tá?'],
    ['a@exemplo.test', 'pode ser a@exemplo.test mesmo'],
    ['a@exemplo.test', 'anota: a@exemplo.test.'],
  ])('aceita o e-mail inteiro: %s', (email, transcript) => {
    expect(validateSpokenEmail(email.toUpperCase(), transcript)).toBe(email);
  });

  it.each([
    ['domínio que não foi dito', 'pessoa@outrodominio.com', spoken],
    ['parte antes do @ inventada', 'financeiro@empresaficticia.com.br', spoken],
    ['parte antes do @ cortada (escrito)', 'soa@exemplo.test', 'é pessoa@exemplo.test'],
    ['nome em duas palavras', 'souza@exemplo.test', 'o e-mail é ana souza arroba exemplo ponto test'],
    ['nome em duas palavras, juntado pela IA', 'anasouza@exemplo.test', 'o e-mail é ana souza arroba exemplo ponto test'],
    ['"underline" falado', 'souza@exemplo.test', 'é ana underline souza arroba exemplo ponto test'],
    ['"ponto" antes de e-mail escrito', 'souza@exemplo.test', 'é ana ponto souza@exemplo.test'],
    ['sem saber onde começa', 'souza@exemplo.test', 'a ana souza arroba exemplo ponto test'],
    ['sem o ".br" dito', 'pessoa@empresaficticia.com', spoken],
    ['"br" solto depois', 'pessoa@exemplo.com', 'é pessoa arroba exemplo ponto com br'],
    ['domínio em duas palavras', 'pessoa@empresaficticia.com', 'é pessoa arroba empresa ficticia ponto com'],
    ['só o domínio na fala', 'pessoa@exemplo.test', 'o site é exemplo.test, fala com a pessoa'],
    ['sem formato', 'pessoa arroba empresaficticia', spoken],
  ])('recusa: %s', (_label, email, transcript) => {
    expect(validateSpokenEmail(email, transcript)).toBeNull();
  });

  it('recusa o que não é texto', () => {
    expect(validateSpokenEmail(null, spoken)).toBeNull();
  });
});

describe('prompt', () => {
  const messages = buildMeetingPrefillMessages({
    callAt: new Date('2026-12-02T17:00:00Z'),
    summary: 'Marcou conversa.',
    transcript: `${'x '.repeat(7000)}amanhã às 15 horas, meu número é 11 90000-0000, e-mail a@exemplo.test`,
  });
  const [system, user] = [messages[0]?.content ?? '', messages[1]?.content ?? ''];

  it('leva a data da ligação em São Paulo e manda devolver null sem certeza', () => {
    expect(user).toContain('quarta-feira, 2026-12-02 14:00');
    expect(system).toContain('Sem certeza, devolva null');
  });

  it('corta o começo, mascara telefone e mantém o e-mail', () => {
    expect(user).toContain('amanhã às 15 horas');
    expect(user).toContain('a@exemplo.test');
    expect(user).not.toContain('90000-0000');
    expect(user.length).toBeLessThan(12_400);
  });
});
