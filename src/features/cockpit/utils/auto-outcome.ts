import { AMD_MACHINE_MIN_CONFIDENCE, AUTO_HANGUP_MIN_CONFIDENCE, extractAmd, extractAutoHangup, getAnsweredVerdict } from './answered-verdict';

/**
 * "IA registrou: <resultado>" (call_outcome_auto_v1). Módulo PURO, sem rede nem relógio.
 *
 * Decide, a partir do que o servidor já sabe da ligação do motor, se a IA (escuta ao vivo + regra do motor) tem base para
 * dizer "sem conversa". Só entram sinais de máquina com confiança ALTA: caixa postal, ninguém na linha e número que não
 * existe. Conversa de verdade, confiança baixa, atendida curta sem escuta e "não atendeu" da operadora ficam de fora.
 */

/** Piso geral da entrega. Os pisos dos sinais (0,85 e 0,84) já ficam acima dele. */
export const AUTO_OUTCOME_MIN_CONFIDENCE = 0.75;
/** O Desfazer só vale por este tempo depois do registro. */
export const AUTO_OUTCOME_UNDO_WINDOW_MS = 30 * 60_000;
/** Chave em `calls.metadata`. */
export const AUTO_OUTCOME_METADATA_KEY = 'call_outcome_auto';
/** Desfecho/nota que o MOTOR gravou depois do registro (chave própria: nunca sobrescreve o marcador, nem o `undone_at`). */
export const AUTO_OUTCOME_WRITTEN_KEY = 'call_outcome_auto_written';
/** O hook desistiu de mostrar o registro (demora, fluxo mudou): a medição NÃO conta como "IA registrou". */
export const AUTO_OUTCOME_CANCELLED_KEY = 'call_outcome_auto_cancelled';
/** Aviso na barra com a contagem de 8 s. */
export const AUTO_OUTCOME_COUNTDOWN_SECONDS = 8;

export type AutoOutcomeSource = 'amd_machine' | 'auto_hangup';
export type AutoOutcomePrediction = 'voicemail' | 'no_answer' | 'number_not_exist';
export type AutoOutcomeDisposition = 'voicemail' | 'no_answer';

export const AUTO_OUTCOME_LABELS: Record<AutoOutcomePrediction, string> = {
  voicemail: 'Caixa postal',
  no_answer: 'Ninguém na linha',
  number_not_exist: 'Número não existe',
};

export interface AutoOutcomeDecision {
  source: AutoOutcomeSource;
  prediction: AutoOutcomePrediction;
  label: string;
  confidence: number;
  minConfidence: number;
}

export interface AutoOutcomeCallInput {
  answeredAt: string | null;
  durationSeconds: number | null;
  metadata: unknown;
}

/** `null` = a IA não tem base para registrar (a ligação segue exatamente como hoje). */
export function decideAutoOutcome(call: AutoOutcomeCallInput): AutoOutcomeDecision | null {
  // 1) A escuta ao vivo desligou a ligação (marca `live_amd.auto_hangup`, confiança >= 0,84).
  const hangup = extractAutoHangup(call.metadata);
  if (hangup && hangup.confidence >= AUTO_HANGUP_MIN_CONFIDENCE && hangup.confidence >= AUTO_OUTCOME_MIN_CONFIDENCE) {
    return {
      source: 'auto_hangup',
      prediction: hangup.prediction,
      label: AUTO_OUTCOME_LABELS[hangup.prediction],
      confidence: hangup.confidence,
      minConfidence: AUTO_OUTCOME_MIN_CONFIDENCE,
    };
  }

  // 2) Atendida que a regra do motor trata como máquina (previsão de máquina com confiança >= 0,85).
  const amd = extractAmd(call.metadata);
  if (!amd || amd.confidence === null || !call.answeredAt?.trim()) return null;
  const verdict = getAnsweredVerdict({
    answeredAt: call.answeredAt,
    durationSeconds: call.durationSeconds,
    amdPrediction: amd.prediction,
    amdConfidence: amd.confidence,
  });
  if (verdict.reason !== 'machine') return null;
  if (amd.confidence < AMD_MACHINE_MIN_CONFIDENCE || amd.confidence < AUTO_OUTCOME_MIN_CONFIDENCE) return null;
  if (amd.prediction !== 'voicemail' && amd.prediction !== 'no_answer' && amd.prediction !== 'number_not_exist') return null;
  return {
    source: 'amd_machine',
    prediction: amd.prediction,
    label: AUTO_OUTCOME_LABELS[amd.prediction],
    confidence: amd.confidence,
    minConfidence: AUTO_OUTCOME_MIN_CONFIDENCE,
  };
}

/** Texto da barra. */
export function autoOutcomeText(label: string): string {
  return `IA registrou: ${label} · volta para a fila`;
}

export interface AutoOutcomeMarker {
  v: 1;
  source: AutoOutcomeSource;
  prediction: AutoOutcomePrediction;
  confidence: number;
  min_confidence: number;
  attempt_no: number | null;
  recorded_at: string;
  undone_at?: string;
  undone_by?: string;
}

export function buildAutoOutcomeMarker(decision: AutoOutcomeDecision, input: { attemptNo: number | null; recordedAt: Date }): AutoOutcomeMarker {
  return {
    v: 1,
    source: decision.source,
    prediction: decision.prediction,
    confidence: decision.confidence,
    min_confidence: decision.minConfidence,
    attempt_no: input.attemptNo,
    recorded_at: input.recordedAt.toISOString(),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Lê o marcador de `calls.metadata`. Tolerante: lixo, versão diferente ou campos faltando => null. */
export function readAutoOutcomeMarker(metadata: unknown): AutoOutcomeMarker | null {
  if (!isObject(metadata)) return null;
  const m = metadata[AUTO_OUTCOME_METADATA_KEY];
  if (!isObject(m) || m.v !== 1) return null;
  if (m.source !== 'amd_machine' && m.source !== 'auto_hangup') return null;
  if (m.prediction !== 'voicemail' && m.prediction !== 'no_answer' && m.prediction !== 'number_not_exist') return null;
  if (typeof m.confidence !== 'number' || !Number.isFinite(m.confidence)) return null;
  if (typeof m.recorded_at !== 'string' || Number.isNaN(Date.parse(m.recorded_at))) return null;
  return {
    v: 1,
    source: m.source,
    prediction: m.prediction,
    confidence: m.confidence,
    min_confidence: typeof m.min_confidence === 'number' ? m.min_confidence : AUTO_OUTCOME_MIN_CONFIDENCE,
    attempt_no: typeof m.attempt_no === 'number' ? m.attempt_no : null,
    recorded_at: m.recorded_at,
    ...(typeof m.undone_at === 'string' ? { undone_at: m.undone_at } : {}),
    ...(typeof m.undone_by === 'string' ? { undone_by: m.undone_by } : {}),
  };
}

/** O Desfazer ainda vale? (não desfeito e dentro da janela). */
export function canUndoAutoOutcome(marker: AutoOutcomeMarker, now: Date): boolean {
  if (marker.undone_at) return false;
  const age = now.getTime() - Date.parse(marker.recorded_at);
  return age >= 0 && age <= AUTO_OUTCOME_UNDO_WINDOW_MS;
}

export interface AutoOutcomeWritten {
  /** O que o motor gravou em `calls.sdr_disposition` (3ª tentativa do dia). */
  disposition: AutoOutcomeDisposition;
  /** A nota padrão de "não atendeu" que o motor pôs em `calls.notes`/interação; null = não pôs nota. */
  note: string | null;
}

/** Lê `calls.metadata.call_outcome_auto_written`. Tolerante a lixo. */
export function readAutoOutcomeWritten(metadata: unknown): AutoOutcomeWritten | null {
  if (!isObject(metadata)) return null;
  const w = metadata[AUTO_OUTCOME_WRITTEN_KEY];
  if (!isObject(w) || (w.disposition !== 'voicemail' && w.disposition !== 'no_answer')) return null;
  return { disposition: w.disposition, note: typeof w.note === 'string' && w.note.trim() ? w.note : null };
}

/** O registro foi marcado como "não mostrado" (o hook desistiu dele). */
export function isAutoOutcomeCancelled(metadata: unknown): boolean {
  return isObject(metadata) && metadata[AUTO_OUTCOME_CANCELLED_KEY] != null;
}
