import { describe, expect, it } from 'vitest';

import { decidePhoneFlag, sanitizePhoneFlagReason, saysNumberNotExist } from './phone-flag-decision';

const amd = (prediction: string, confidence = 0.95) => ({ live_amd: { prediction, confidence } });
const hangup = (prediction: string, confidence = 0.9) => ({ live_amd: { prediction, confidence: 0.5, auto_hangup: { prediction, confidence, phrase: 'frase de teste' } } });

describe('decidePhoneFlag — só sinal forte de que o número não existe', () => {
  it.each(['UNALLOCATED_NUMBER', 'INVALID_NUMBER_FORMAT'])('hangup_cause %s marca (operator_hangup)', (cause) => {
    expect(decidePhoneFlag({ hangupCause: cause, metadata: {}, priorNotExistSameNumber: false })).toEqual({ source: 'operator_hangup', status: 'invalid' });
  });

  it.each(['NUMBER_CHANGED', 'NO_ANSWER', 'NORMAL_CLEARING', 'USER_BUSY', 'CALL_REJECTED', 'NO_USER_RESPONSE', 'ORIGINATOR_CANCEL', 'NORMAL_TEMPORARY_FAILURE', null, undefined, ''])('hangup_cause %s NÃO marca', (cause) => {
    expect(decidePhoneFlag({ hangupCause: cause, metadata: {}, priorNotExistSameNumber: false })).toBeNull();
  });

  it('caixa postal e ninguém na linha NUNCA marcam, nem confirmados', () => {
    for (const p of ['voicemail', 'no_answer', 'human', 'unknown']) {
      expect(decidePhoneFlag({ hangupCause: 'NORMAL_CLEARING', metadata: amd(p), priorNotExistSameNumber: true })).toBeNull();
      expect(decidePhoneFlag({ hangupCause: 'NORMAL_CLEARING', metadata: hangup(p), priorNotExistSameNumber: true })).toBeNull();
    }
  });

  it('escuta "número não existe": uma previsão só NÃO marca; confirmada por outra ligação ao mesmo número marca (amd_confirmed)', () => {
    expect(decidePhoneFlag({ hangupCause: 'NORMAL_CLEARING', metadata: amd('number_not_exist'), priorNotExistSameNumber: false })).toBeNull();
    expect(decidePhoneFlag({ hangupCause: 'NORMAL_CLEARING', metadata: amd('number_not_exist'), priorNotExistSameNumber: true })).toEqual({ source: 'amd_confirmed', status: 'invalid' });
    expect(decidePhoneFlag({ hangupCause: null, metadata: hangup('number_not_exist'), priorNotExistSameNumber: true })).toEqual({ source: 'amd_confirmed', status: 'invalid' });
  });

  it('previsão com confiança baixa não confirma', () => {
    expect(decidePhoneFlag({ hangupCause: null, metadata: amd('number_not_exist', 0.8), priorNotExistSameNumber: true })).toBeNull();
  });
});

describe('saysNumberNotExist — mesmo piso para a ligação atual e para a anterior', () => {
  it('desligamento automático (>= 0,84) ou previsão >= 0,85; abaixo disso, ou outra previsão, não', () => {
    expect(saysNumberNotExist(hangup('number_not_exist', 0.84))).toBe(true);
    expect(saysNumberNotExist(amd('number_not_exist', 0.85))).toBe(true);
    expect(saysNumberNotExist(amd('number_not_exist', 0.84))).toBe(false);
    expect(saysNumberNotExist(amd('number_not_exist', 0.2))).toBe(false);
    expect(saysNumberNotExist(amd('voicemail', 0.99))).toBe(false);
    expect(saysNumberNotExist(null)).toBe(false);
    expect(saysNumberNotExist({ live_amd: { prediction: 'number_not_exist', confidence: null } })).toBe(false);
  });
});

describe('sanitizePhoneFlagReason', () => {
  it('tira telefone e e-mail, junta espaços e corta em 200 caracteres', () => {
    expect(sanitizePhoneFlagReason('API4COM POST /calls failed (422): ligar para +55 (11) 99999-0000 e foo.bar@exemplo.com')).toBe('API4COM POST /calls failed (422): ligar para [número] e [e-mail]');
    expect(sanitizePhoneFlagReason('a'.repeat(500))).toHaveLength(200);
    expect(sanitizePhoneFlagReason('  Telefone   inválido  ')).toBe('Telefone inválido');
  });

  it('vazio ou nulo: null', () => {
    for (const v of [null, undefined, '', '   ']) expect(sanitizePhoneFlagReason(v)).toBeNull();
  });
});
