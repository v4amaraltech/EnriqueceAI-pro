// (testes da rotação no fim do arquivo)
import { describe, expect, it } from 'vitest';

import { isPhoneFlagged, toDialDigits } from './dial-phones';

describe('toDialDigits', () => {
  it('normaliza máscara, +55 e texto solto para o número nacional (10 ou 11 dígitos)', () => {
    expect(toDialDigits('(11) 99999-0000')).toBe('11999990000');
    expect(toDialDigits('+55 11 99999-0000')).toBe('11999990000');
    expect(toDialDigits('5511999990000')).toBe('11999990000');
    expect(toDialDigits('1133330000')).toBe('1133330000');
    expect(toDialDigits('551133330000')).toBe('1133330000');
  });

  it('aceita { numero }', () => {
    expect(toDialDigits({ tipo: 'celular', numero: '(11) 99999-0000' })).toBe('11999990000');
  });

  it('lixo, curto, longo ou vazio: null', () => {
    for (const bad of [null, undefined, '', 'abc', '12345', '551199', '119999900001234', 42, {}, { numero: 5 }]) expect(toDialDigits(bad)).toBeNull();
  });
});

describe('isPhoneFlagged', () => {
  it('mesmo número com ou sem nono dígito, com ou sem +55 e com máscara conta como o mesmo', () => {
    const flagged = ['11999990000'];
    for (const p of ['11999990000', '(11) 99999-0000', '+55 11 99999-0000', '1199990000', '551199990000']) expect(isPhoneFlagged(p, flagged)).toBe(true);
    expect(isPhoneFlagged('1199990000', ['11999990000'])).toBe(true);
    expect(isPhoneFlagged('11999990000', ['1199990000'])).toBe(true);
  });

  it('outro número, lista vazia ou telefone vazio/inválido: false', () => {
    expect(isPhoneFlagged('11988887777', ['11999990000'])).toBe(false);
    expect(isPhoneFlagged('11999990000', [])).toBe(false);
    expect(isPhoneFlagged(null, ['11999990000'])).toBe(false);
    expect(isPhoneFlagged('123', ['11999990000'])).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rotação entre os números do lead (Fase 5, PR 2)
// ---------------------------------------------------------------------------
import { countCallsTo, dialPhoneLabel, listDialablePhones, rankDialPhones, type CallToNumber, type DialPhone } from './dial-phones';

const DAY = new Date('2026-12-02T15:00:00Z').getTime(); // 12:00 BRT
const dayStartMs = new Date('2026-12-02T03:00:00Z').getTime();
const weekStartMs = DAY - 7 * 24 * 3_600_000;
const hoursAgo = (h: number) => new Date(DAY - h * 3_600_000).toISOString();
const daysAgo = (d: number) => new Date(DAY - d * 24 * 3_600_000).toISOString();
const call = (destination: string | null, createdAt: string): CallToNumber => ({ destination, createdAt });
const rank = (list: DialPhone[], over: Partial<Parameters<typeof rankDialPhones>[0]> = {}) =>
  rankDialPhones({ list, flagged: [], calls: [], dayStartMs, weekStartMs, maxPerNumberPerDay: 3, ...over }).map((p) => p.digits);

describe('listDialablePhones', () => {
  it('ordem: principal → leads.phones → contatos (outras pessoas por ÚLTIMO), com a origem de cada um', () => {
    const list = listDialablePhones({
      telefone: '(11) 3333-0001',
      phones: [{ tipo: 'celular', numero: '(11) 99999-0002' }, '11 98888-0003'],
      contacts: [{ id: 'c1', phones: [{ numero: '11977770004' }] }],
    });
    expect(list.map((p) => [p.digits, p.kind, p.contactId])).toEqual([
      ['1133330001', 'principal', undefined],
      ['11999990002', 'phones', undefined],
      ['11988880003', 'phones', undefined],
      ['11977770004', 'contact', 'c1'],
    ]);
  });

  it('tira repetidos (com/sem nono dígito, com/sem +55) e ignora lixo; sem nada, lista vazia', () => {
    const list = listDialablePhones({
      telefone: '11999990000',
      phones: ['+55 (11) 99999-0000', '1199990000', { numero: 'abc' }, null, 42],
      contacts: [{ id: 'c1', phones: ['5511999990000', '11988887777'] }],
    });
    expect(list.map((p) => p.digits)).toEqual(['11999990000', '11988887777']);
    expect(list.at(-1)).toMatchObject({ kind: 'contact', contactId: 'c1' });
    expect(listDialablePhones({ telefone: null, phones: null, contacts: [] })).toEqual([]);
  });
});

describe('dialPhoneLabel', () => {
  const list = listDialablePhones({ telefone: '1133330001', phones: ['11999990002', '11988880003'], contacts: [{ id: 'c1', phones: ['11977770004'] }] });
  it('"Principal", "Número N de M" (entre os números da empresa) e "Contato"', () => {
    expect(dialPhoneLabel(list, list[0]!)).toBe('Principal');
    expect(dialPhoneLabel(list, list[1]!)).toBe('Número 2 de 3');
    expect(dialPhoneLabel(list, list[2]!)).toBe('Número 3 de 3');
    expect(dialPhoneLabel(list, list[3]!)).toBe('Contato');
  });
});

describe('countCallsTo', () => {
  it('conta só ligações a ESTE número (variantes valem) a partir do instante dado', () => {
    const calls = [call('+55 11 99999-0000', hoursAgo(1)), call('1199990000', hoursAgo(2)), call('11988887777', hoursAgo(1)), call('11999990000', daysAgo(2))];
    expect(countCallsTo(calls, '11999990000', dayStartMs)).toBe(2);
    expect(countCallsTo(calls, '11999990000', weekStartMs)).toBe(3);
    expect(countCallsTo(calls, '11988887777', dayStartMs)).toBe(1);
    expect(countCallsTo([call(null, hoursAgo(1))], '11999990000', dayStartMs)).toBe(0);
  });
});

describe('rankDialPhones', () => {
  const list = listDialablePhones({ telefone: '1133330001', phones: ['11999990002', '11988880003'], contacts: [{ id: 'c1', phones: ['11977770004'] }] });

  it('sem histórico: a ordem da lista, contatos por último', () => {
    expect(rank(list)).toEqual(['1133330001', '11999990002', '11988880003', '11977770004']);
  });

  it('número MARCADO como errado fica de fora (inclusive a variante com/sem 9 e o principal)', () => {
    expect(rank(list, { flagged: ['1133330001'] })).toEqual(['11999990002', '11988880003', '11977770004']);
    expect(rank(list, { flagged: ['1199990002'] })).toEqual(['1133330001', '11988880003', '11977770004']); // sem o 9 = mesmo número
    expect(rank(list, { flagged: ['1133330001', '11999990002', '11988880003', '11977770004'] })).toEqual([]);
  });

  it('TETO de 3 por número no dia: o número com 3 ligações hoje sai', () => {
    const calls = [call('1133330001', hoursAgo(1)), call('1133330001', hoursAgo(2)), call('1133330001', hoursAgo(3))];
    expect(rank(list, { calls })).toEqual(['11999990002', '11988880003', '11977770004']);
    // 2 ligações ainda deixam o número; ligações de ONTEM não contam no teto do dia
    expect(rank(list, { calls: calls.slice(0, 2) })[0]).toBe('1133330001');
    expect(rank(list, { calls: [call('1133330001', daysAgo(1)), call('1133330001', daysAgo(1)), call('1133330001', daysAgo(1))] })).toContain('1133330001');
  });

  it('DENTRO do dia a sequência segue no mesmo número (o da ligação mais recente de hoje)', () => {
    const calls = [call('11988880003', hoursAgo(2)), call('11999990002', hoursAgo(5))]; // a mais recente foi no 3º
    expect(rank(list, { calls })[0]).toBe('11988880003');
  });

  it('dentro do dia, se o número da última ligação foi marcado, passa para o próximo', () => {
    const calls = [call('11988880003', hoursAgo(1))];
    expect(rank(list, { calls, flagged: ['11988880003'] })[0]).not.toBe('11988880003');
  });

  it('ENTRE dias começa pelo número MENOS tentado nos últimos 7 dias (empate: a ordem da lista)', () => {
    const calls = [
      call('1133330001', daysAgo(1)), call('1133330001', daysAgo(2)), call('1133330001', daysAgo(3)),
      call('11999990002', daysAgo(1)),
      // 11988880003: nenhuma tentativa
    ];
    expect(rank(list, { calls })).toEqual(['11988880003', '11999990002', '1133330001', '11977770004']);
    // ligação de 8 dias atrás não conta na janela
    expect(rank(list, { calls: [call('11988880003', daysAgo(8))] })[0]).toBe('1133330001');
  });

  it('CONTATOS por último, mesmo sendo o menos tentado', () => {
    const calls = [call('1133330001', daysAgo(1)), call('11999990002', daysAgo(1)), call('11988880003', daysAgo(1))];
    expect(rank(list, { calls }).at(-1)).toBe('11977770004');
    expect(rank(list, { calls })[0]).toBe('1133330001');
  });

  it('lista vazia: nada', () => {
    expect(rank([])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Formatos reais de calls.destination (medição em produção): 0 de operadora, 55, nono dígito, DDD 55
// ---------------------------------------------------------------------------

describe('toDialDigits — formatos reais de destino (números fictícios)', () => {
  it.each([
    ['011999990000', '11999990000'], // 12 dígitos começando com 0 (0 + DDD + 9 dígitos): o mais comum
    ['5511999990000', '11999990000'], // 13 começando com 55
    ['11999990000', '11999990000'], // 11 sem 0 nem 55
    ['551133330001', '1133330001'], // 12 começando com 55
    ['1133330001', '1133330001'], // 10
    ['01133330001', '1133330001'], // 11 começando com 0 (0 + DDD + 8 dígitos)
    ['+55 (11) 99999-0000', '11999990000'], // com símbolos
  ])('%s => %s', (raw, national) => {
    expect(toDialDigits(raw)).toBe(national);
  });

  it('DDD 55 (RS) NÃO é cortado: 10/11 dígitos começando com 55 já são nacionais', () => {
    expect(toDialDigits('55999990000')).toBe('55999990000'); // 11 dígitos
    expect(toDialDigits('5533330001')).toBe('5533330001'); // 10 dígitos
    expect(toDialDigits('5555999990000')).toBe('55999990000'); // 55 + DDD 55 + número
    expect(toDialDigits('055999990000')).toBe('55999990000'); // 0 + DDD 55 + número
  });

  it('12 dígitos começando com 0 vira 0 + 11 (nunca "55"); tamanhos fora do padrão não são número', () => {
    expect(toDialDigits('055999990000')).not.toBe('999990000');
    expect(toDialDigits('0119999900001')).toBeNull(); // 13 com 0
    expect(toDialDigits('119999')).toBeNull();
    expect(toDialDigits('0')).toBeNull();
  });
});

describe('os 7 formatos reais são o MESMO número do lead (marcas, contagem e "mesmo número hoje")', () => {
  const forms = ['011999990000', '5511999990000', '11999990000', '1199990000', '01199990000', '551199990000'];
  it('isPhoneFlagged reconhece todos (com/sem nono dígito, 0 e 55)', () => {
    for (const f of forms) expect(isPhoneFlagged(f, ['11999990000'])).toBe(true);
    for (const f of forms) expect(isPhoneFlagged('11999990000', [toDialDigits(f) ?? ''])).toBe(true);
    expect(isPhoneFlagged('01133330001', ['1133330001'])).toBe(true);
    expect(isPhoneFlagged('551133330001', ['1133330001'])).toBe(true);
  });

  it('número diferente nunca casa (inclusive DDD 55 x DDD 11)', () => {
    expect(isPhoneFlagged('011999990000', ['11988887777'])).toBe(false);
    expect(isPhoneFlagged('55999990000', ['11999990000'])).toBe(false);
    expect(isPhoneFlagged('011999990000', ['55999990000'])).toBe(false);
  });

  it('countCallsTo conta ligações gravadas com 0 de operadora', () => {
    const calls = [call('011999990000', hoursAgo(1)), call('5511999990000', hoursAgo(2)), call('11999990000', hoursAgo(3)), call('011988887777', hoursAgo(1))];
    expect(countCallsTo(calls, '11999990000', dayStartMs)).toBe(3);
  });

  it('rankDialPhones: teto 3/número, "menos tentado" e "mesmo número hoje" enxergam o formato com 0', () => {
    const list = listDialablePhones({ telefone: '(11) 99999-0000', phones: ['11988887777'], contacts: [] });
    const three = [call('011999990000', hoursAgo(1)), call('011999990000', hoursAgo(2)), call('011999990000', hoursAgo(3))];
    expect(rank(list, { calls: three })).toEqual(['11988887777']);
    expect(rank(list, { calls: [call('011988887777', hoursAgo(2))] })[0]).toBe('11988887777'); // mesmo número hoje
    expect(rank(list, { calls: [call('011999990000', daysAgo(1)), call('011999990000', daysAgo(2))] })[0]).toBe('11988887777'); // menos tentado
  });

  it('listDialablePhones junta o principal e o mesmo número com 0 / 55 sem repetir', () => {
    expect(listDialablePhones({ telefone: '11999990000', phones: ['011999990000', '+5511999990000'], contacts: [] }).map((p) => p.digits)).toEqual(['11999990000']);
  });
});
