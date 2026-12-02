import { describe, expect, it } from 'vitest';

import {
  AUTO_OUTCOME_MIN_CONFIDENCE,
  AUTO_OUTCOME_UNDO_WINDOW_MS,
  autoOutcomeText,
  buildAutoOutcomeMarker,
  canUndoAutoOutcome,
  decideAutoOutcome,
  isAutoOutcomeCancelled,
  readAutoOutcomeMarker,
  readAutoOutcomeWritten,
} from './auto-outcome';

const ANSWERED = '2026-12-01T14:00:00Z';
const amd = (prediction: string, confidence: number | null, extra: Record<string, unknown> = {}) => ({ live_amd: { prediction, confidence, ...extra } });
const hangup = (prediction: string, confidence: number, phrase: string | null = 'frase de teste') => ({
  live_amd: { prediction, confidence: 0.5, auto_hangup: { prediction, confidence, phrase } },
});

describe('decideAutoOutcome', () => {
  it('máquina pela escuta (>= 0,85): caixa postal, ninguém na linha e número que não existe', () => {
    const base = { answeredAt: ANSWERED, durationSeconds: 4 };
    expect(decideAutoOutcome({ ...base, metadata: amd('voicemail', 0.9) })).toMatchObject({ source: 'amd_machine', prediction: 'voicemail', label: 'Caixa postal', minConfidence: AUTO_OUTCOME_MIN_CONFIDENCE });
    expect(decideAutoOutcome({ ...base, metadata: amd('no_answer', 0.85) })).toMatchObject({ prediction: 'no_answer', label: 'Ninguém na linha' });
    expect(decideAutoOutcome({ ...base, metadata: amd('number_not_exist', 0.95) })).toMatchObject({ prediction: 'number_not_exist', label: 'Número não existe' });
  });

  it('escuta que desligou a ligação (>= 0,84) vale, mesmo sem answered_at', () => {
    expect(decideAutoOutcome({ answeredAt: null, durationSeconds: null, metadata: hangup('voicemail', 0.84) })).toMatchObject({ source: 'auto_hangup', prediction: 'voicemail', confidence: 0.84 });
  });

  it('confiança abaixo dos pisos: nada (0,84 na máquina, 0,83 no desligamento)', () => {
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 4, metadata: amd('voicemail', 0.84) })).toBeNull();
    expect(decideAutoOutcome({ answeredAt: null, durationSeconds: null, metadata: hangup('voicemail', 0.83) })).toBeNull();
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 4, metadata: amd('voicemail', null) })).toBeNull();
  });

  it('conversa de verdade nunca é registrada: humano, atendida longa, sem dados', () => {
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 3, metadata: amd('human', 0.99) })).toBeNull();
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 120, metadata: {} })).toBeNull();
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: null, metadata: null })).toBeNull();
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 60, metadata: amd('unknown', 0.99) })).toBeNull();
  });

  it('too_short NÃO entra: atendida curta sem escuta é regra de duração, não IA', () => {
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 3, metadata: {} })).toBeNull();
  });

  it('não atendida pela operadora (sem escuta) não é IA', () => {
    expect(decideAutoOutcome({ answeredAt: null, durationSeconds: 0, metadata: amd('voicemail', 0.99) })).toBeNull();
  });

  it('marca de desligamento sem frase ou com previsão de humano é ignorada', () => {
    expect(decideAutoOutcome({ answeredAt: null, durationSeconds: null, metadata: hangup('voicemail', 0.99, null) })).toBeNull();
    expect(decideAutoOutcome({ answeredAt: null, durationSeconds: null, metadata: hangup('human', 0.99) })).toBeNull();
  });

  it('o desligamento tem prioridade sobre a previsão solta', () => {
    const metadata = { live_amd: { prediction: 'no_answer', confidence: 0.9, auto_hangup: { prediction: 'voicemail', confidence: 0.9, phrase: 'x' } } };
    expect(decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 3, metadata })).toMatchObject({ source: 'auto_hangup', prediction: 'voicemail' });
  });
});

describe('texto', () => {
  it('é exatamente o do desenho', () => {
    expect(autoOutcomeText('Caixa postal')).toBe('IA registrou: Caixa postal · volta para a fila');
    expect(autoOutcomeText('Ninguém na linha')).toBe('IA registrou: Ninguém na linha · volta para a fila');
    expect(autoOutcomeText('Número não existe')).toBe('IA registrou: Número não existe · volta para a fila');
  });
});

describe('marcador', () => {
  const decision = decideAutoOutcome({ answeredAt: ANSWERED, durationSeconds: 4, metadata: amd('voicemail', 0.9 ) })!;
  const at = new Date('2026-12-01T15:00:00Z');

  it('ida e volta pelo metadata', () => {
    const marker = buildAutoOutcomeMarker(decision, { attemptNo: 2, recordedAt: at });
    expect(marker).toMatchObject({ v: 1, source: 'amd_machine', prediction: 'voicemail', confidence: 0.9, min_confidence: 0.75, attempt_no: 2 });
    expect(marker).not.toHaveProperty('disposition'); // o que o motor gravou vai em chave própria (call_outcome_auto_written)
    expect(readAutoOutcomeMarker({ call_outcome_auto: marker })).toEqual(marker);
  });

  it('lixo no metadata: nulo, sem estourar', () => {
    for (const bad of [null, undefined, 'x', [], {}, { call_outcome_auto: 'x' }, { call_outcome_auto: { v: 2 } }, { call_outcome_auto: { v: 1, source: 'x' } }, { call_outcome_auto: { v: 1, source: 'amd_machine', prediction: 'voicemail', confidence: 'alta', recorded_at: at.toISOString() } }, { call_outcome_auto: { v: 1, source: 'amd_machine', prediction: 'voicemail', confidence: 0.9, recorded_at: 'ontem' } }]) {
      expect(readAutoOutcomeMarker(bad)).toBeNull();
    }
  });

  it('undone_at/by são lidos', () => {
    const m = readAutoOutcomeMarker({ call_outcome_auto: { ...buildAutoOutcomeMarker(decision, { attemptNo: 3, recordedAt: at }), undone_at: 'x', undone_by: 'u1' } });
    expect(m).toMatchObject({ undone_at: 'x', undone_by: 'u1' });
  });

  it('Desfazer vale por 30 min e uma vez só', () => {
    const marker = buildAutoOutcomeMarker(decision, { attemptNo: 1, recordedAt: at });
    expect(canUndoAutoOutcome(marker, new Date(at.getTime() + AUTO_OUTCOME_UNDO_WINDOW_MS))).toBe(true);
    expect(canUndoAutoOutcome(marker, new Date(at.getTime() + AUTO_OUTCOME_UNDO_WINDOW_MS + 1))).toBe(false);
    expect(canUndoAutoOutcome({ ...marker, undone_at: at.toISOString() }, at)).toBe(false);
    expect(canUndoAutoOutcome(marker, new Date(at.getTime() - 1))).toBe(false);
  });
});

describe('desfecho gravado pelo motor e registro cancelado', () => {
  it('lê o desfecho e a nota; lixo vira null', () => {
    expect(readAutoOutcomeWritten({ call_outcome_auto_written: { disposition: 'voicemail', note: '01/12 12h00: não atendeu (tentativa 3/3).' } })).toEqual({ disposition: 'voicemail', note: '01/12 12h00: não atendeu (tentativa 3/3).' });
    expect(readAutoOutcomeWritten({ call_outcome_auto_written: { disposition: 'no_answer', note: '  ' } })).toEqual({ disposition: 'no_answer', note: null });
    for (const bad of [null, {}, { call_outcome_auto_written: 'x' }, { call_outcome_auto_written: { disposition: 'conversa' } }]) expect(readAutoOutcomeWritten(bad)).toBeNull();
  });

  it('registro cancelado (não mostrado)', () => {
    expect(isAutoOutcomeCancelled({ call_outcome_auto_cancelled: { at: 'x' } })).toBe(true);
    expect(isAutoOutcomeCancelled({})).toBe(false);
    expect(isAutoOutcomeCancelled(null)).toBe(false);
  });
});
