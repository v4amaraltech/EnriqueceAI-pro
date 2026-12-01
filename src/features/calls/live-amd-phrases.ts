// Classifica o texto parcial de uma ligação a partir de frases de operadora
// em português. Não lê áudio, não chama fornecedor e não grava no CRM.
// A decisão de silêncio (ninguém atendeu) só entra depois de 15 segundos sem fala
// e sem energia de áudio na janela dos últimos 15 segundos.

export const LIVE_AMD_LISTEN_MS = 15_000;

export type LiveAmdLabel = 'human' | 'no_answer' | 'voicemail' | 'number_not_exist';

export interface LiveAmdDecision {
  label: LiveAmdLabel | 'unknown';
  phrase: string | null;
  confidence: number;
}

export interface LiveAmdInput {
  transcript: string;
  /** Tempo sem fala dentro da janela dos últimos 15 segundos. Sem esse dado, silêncio não vira no_answer. */
  elapsedMs?: number;
  /**
   * Houve áudio com energia na janela, mas o texto veio vazio.
   * Isso fica inconclusivo: não vira não atendido.
   */
  hadEnergy?: boolean;
  /** A fala já fechou (end_of_turn)? Em parcial, frase ambígua ainda não decide. Padrão: true. */
  final?: boolean;
  /** Já se ouviu uma pessoa nesta ligação: frase de operadora não vale mais. */
  personHeard?: boolean;
}

interface PhraseRule {
  // no_answer aqui é a locução de fora de área/fora do ar/fora de serviço:
  // aparece como "Fora de área" e grava no_answer (decisão do Vinicius, 13/11).
  label: Exclude<LiveAmdLabel, 'human'>;
  phrase: string;
}

/** Frases de operadora, já sem acento. A mais longa que couber no texto ganha. */
const CARRIER_PHRASES: readonly PhraseRule[] = [
  { label: 'number_not_exist', phrase: 'o numero chamado nao existe' },
  { label: 'number_not_exist', phrase: 'o numero discado nao existe' },
  { label: 'number_not_exist', phrase: 'numero chamado nao existe' },
  { label: 'number_not_exist', phrase: 'este numero nao existe' },
  { label: 'number_not_exist', phrase: 'esse numero nao existe' },
  { label: 'number_not_exist', phrase: 'o numero informado nao existe' },
  { label: 'number_not_exist', phrase: 'numero inexistente' },
  { label: 'number_not_exist', phrase: 'telefone inexistente' },
  { label: 'number_not_exist', phrase: 'nao foi possivel completar' },
  { label: 'number_not_exist', phrase: 'nao foi possivel completar a sua chamada' },
  { label: 'voicemail', phrase: 'vamos entregar o seu recado assim que o celular estiver disponivel' },
  { label: 'voicemail', phrase: 'entregar o seu recado assim que o celular estiver disponivel' },
  { label: 'voicemail', phrase: 'assim que o celular estiver disponivel' },
  { label: 'voicemail', phrase: 'quando o celular estiver disponivel' },
  { label: 'voicemail', phrase: 'o celular estiver disponivel' },
  { label: 'voicemail', phrase: 'celular estiver disponivel' },
  { label: 'voicemail', phrase: 'sua chamada esta sendo encaminhada para a caixa de mensagens' },
  { label: 'voicemail', phrase: 'sua chamada esta sendo encaminhada para a caixa postal' },
  { label: 'voicemail', phrase: 'sua ligacao esta sendo encaminhada para a caixa postal' },
  { label: 'voicemail', phrase: 'sua chamada foi encaminhada para a caixa postal' },
  { label: 'voicemail', phrase: 'encaminhada para a caixa de mensagens' },
  { label: 'voicemail', phrase: 'encaminhada para a caixa postal' },
  { label: 'voicemail', phrase: 'a pessoa que voce esta tentando ligar nao pode atender' },
  { label: 'voicemail', phrase: 'a pessoa chamada nao pode atender' },
  { label: 'voicemail', phrase: 'o assinante nao pode atender' },
  { label: 'voicemail', phrase: 'no momento nao pode atender' },
  { label: 'voicemail', phrase: 'nao pode atender' },
  { label: 'voicemail', phrase: 'grave a sua mensagem apos o sinal' },
  { label: 'voicemail', phrase: 'grave sua mensagem apos o sinal' },
  { label: 'voicemail', phrase: 'grave a sua mensagem apos o bipe' },
  { label: 'voicemail', phrase: 'grave sua mensagem apos o bipe' },
  { label: 'voicemail', phrase: 'grave a sua mensagem' },
  { label: 'voicemail', phrase: 'grave sua mensagem' },
  { label: 'voicemail', phrase: 'grave o seu recado' },
  { label: 'voicemail', phrase: 'deixe a sua mensagem apos o sinal' },
  { label: 'voicemail', phrase: 'deixe sua mensagem apos o sinal' },
  { label: 'voicemail', phrase: 'deixe a sua mensagem' },
  { label: 'voicemail', phrase: 'deixe sua mensagem' },
  { label: 'voicemail', phrase: 'deixe o seu recado' },
  { label: 'voicemail', phrase: 'deixe seu recado' },
  { label: 'voicemail', phrase: 'deixe um recado' },
  { label: 'voicemail', phrase: 'por favor deixe seu recado' },
  { label: 'voicemail', phrase: 'entregar o seu recado' },
  { label: 'voicemail', phrase: 'entregar seu recado' },
  { label: 'voicemail', phrase: 'caixa de mensagens' },
  { label: 'voicemail', phrase: 'caixa postal' },
  { label: 'voicemail', phrase: 'correio de voz' },
  { label: 'voicemail', phrase: 'secretaria eletronica' },
  { label: 'voicemail', phrase: 'apos o sinal sonoro' },
  { label: 'voicemail', phrase: 'apos o sinal' },
  { label: 'voicemail', phrase: 'apos o tom' },
  { label: 'voicemail', phrase: 'apos o bipe' },
  { label: 'voicemail', phrase: 'o celular esta desligado ou fora da area' },
  { label: 'voicemail', phrase: 'o telefone chamado esta desligado' },
  { label: 'voicemail', phrase: 'desligado ou fora da area' },
  { label: 'voicemail', phrase: 'esta fora da area de cobertura' },
  { label: 'voicemail', phrase: 'fora da area de cobertura' },
  // Específicas ("número destino/chamado..."): ninguém fala assim numa conversa.
  { label: 'no_answer', phrase: 'numero destino esta fora de servico' },
  { label: 'no_answer', phrase: 'numero chamado esta fora de servico' },
  { label: 'no_answer', phrase: 'destino esta fora de servico' },
  { label: 'no_answer', phrase: 'fora de area' },
  { label: 'no_answer', phrase: 'esta fora de area ou indisponivel' },
  { label: 'no_answer', phrase: 'fora de area ou indisponivel' },
  { label: 'no_answer', phrase: 'fora de servico ou indisponivel' },
  { label: 'no_answer', phrase: 'fora do ar ou indisponivel' },
  { label: 'no_answer', phrase: 'esta fora de servico' },
  { label: 'no_answer', phrase: 'fora de servico' },
  { label: 'no_answer', phrase: 'esta fora do ar' },
  { label: 'no_answer', phrase: 'fora do ar' },
];

/**
 * Fragmentos para transcrição cortada. Todos os pedaços precisam aparecer.
 * "recado" + "disponivel" pega a frase da operadora mesmo sem a sentença inteira.
 */
const CARRIER_FRAGMENTS: readonly { label: PhraseRule['label']; parts: readonly string[]; phrase: string }[] = [
  { label: 'voicemail', parts: ['recado', 'disponivel'], phrase: 'recado disponivel' },
  { label: 'voicemail', parts: ['entregar', 'recado'], phrase: 'entregar recado' },
  { label: 'voicemail', parts: ['celular', 'disponivel'], phrase: 'celular disponivel' },
  { label: 'voicemail', parts: ['grave', 'mensagem'], phrase: 'grave mensagem' },
  { label: 'voicemail', parts: ['deixe', 'recado'], phrase: 'deixe recado' },
  { label: 'voicemail', parts: ['apos', 'sinal'], phrase: 'apos o sinal' },
  { label: 'voicemail', parts: ['caixa', 'postal'], phrase: 'caixa postal' },
  { label: 'voicemail', parts: ['caixa', 'mensagens'], phrase: 'caixa de mensagens' },
  { label: 'voicemail', parts: ['nao', 'pode', 'atender'], phrase: 'nao pode atender' },
  { label: 'voicemail', parts: ['desligado', 'fora', 'area'], phrase: 'desligado ou fora da area' },
  { label: 'voicemail', parts: ['fora', 'area', 'cobertura'], phrase: 'fora da area de cobertura' },
  { label: 'number_not_exist', parts: ['numero', 'nao', 'existe'], phrase: 'numero nao existe' },
  { label: 'no_answer', parts: ['fora', 'servico'], phrase: 'fora de servico' },
  { label: 'no_answer', parts: ['fora', 'indisponivel'], phrase: 'fora ou indisponivel' },
];

const GREETINGS = ['quem fala', 'pois nao', 'alo', 'ola', 'oi', 'pronto', 'diga', 'fala'] as const;

const UNKNOWN: LiveAmdDecision = { label: 'unknown', phrase: null, confidence: 0 };

/**
 * Frases que gente também diz numa conversa ("o site está fora do ar", "cai na
 * caixa postal"). Só decidem com a fala fechada.
 */
const AMBIGUOUS_PHRASES: ReadonlySet<string> = new Set([
  'nao pode atender',
  'no momento nao pode atender',
  'fora do ar',
  'esta fora do ar',
  'fora de servico',
  'esta fora de servico',
  'fora de area',
  'caixa postal',
  'caixa de mensagens',
  'fora ou indisponivel',
]);

/**
 * Sinais claros de conversa: falas que operadora e triagem do celular não dizem.
 * Palavra desconhecida sozinha NÃO é prova de pessoa: gravação mal transcrita é comum.
 */
const PERSON_MARKERS = [
  'alo',
  'quem fala',
  'quem e',
  'quem esta falando',
  'quem gostaria',
  'quem seria',
  'pois nao',
  'pode falar',
  'tudo bem',
  'tudo bom',
  'bom dia',
  'boa tarde',
  'boa noite',
  'eu',
  'ele',
  'ela',
  'nosso',
  'nossa',
  'ontem',
  'quer',
  'to',
  'ne',
  'a gente',
  'da onde',
  'de onde',
  'nao nao',
  'me liga',
  'sou eu',
  'aqui e',
] as const;

/**
 * Gravação (triagem do celular ou operadora mal transcrita) que contém um marcador
 * e não é pessoa. Vistos no replay das ligações desligadas em 30 dias.
 */
const RECORDING_GARBLES: readonly RegExp[] = [
  /\benquanto eu\b/g,
  /\beu conecto\b/g,
  /\beu completar\b/g,
  /\bdeixa eu so(?: nao| mentir)?(?= o$| o numero| mensagem|$)/g,
  /\bnossa pessoa\b/g,
  /\bne caixa\b/g,
];

function stripAccents(text: string): string {
  return text
    .replace(/[áàâã]/g, 'a')
    .replace(/[éê]/g, 'e')
    .replace(/[íî]/g, 'i')
    .replace(/[óôõ]/g, 'o')
    .replace(/[úû]/g, 'u')
    .replace(/ç/g, 'c');
}

export function normalizeLiveAmdText(text: string): string {
  return stripAccents(text.toLowerCase())
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

/** Palavra inteira, ou um corte da transcrição que ainda começa com o radical. */
function hasToken(text: string, token: string): boolean {
  if (hasPhrase(text, token)) return true;
  if (token.length < 6) return false;
  const stem = token.slice(0, Math.min(6, token.length - 1));
  return text.split(' ').some((word) => word.startsWith(stem) && word.length + 2 >= token.length);
}

/**
 * Há uma pessoa falando? Na parcial a última palavra ainda muda, então não conta
 * (nem o "oi" sozinho com que a triagem começa). Quem chama guarda o "sim" até o
 * fim da ligação.
 */
export function detectPersonSpeech(transcript: string, options: { final?: boolean } = {}): boolean {
  const final = options.final ?? true;
  let text = normalizeLiveAmdText(transcript);
  for (const garble of RECORDING_GARBLES) text = text.replace(garble, ' ');
  const words = text.split(' ').filter(Boolean);
  text = (final ? words : words.slice(0, -1)).join(' ');
  if (final && text === 'oi') return true;
  return PERSON_MARKERS.some((marker) => hasPhrase(text, marker));
}

type CarrierMatch = { label: PhraseRule['label']; phrase: string; confidence: number };

/** `allowed` descarta a frase que, neste contexto, não pode ser lida como gravação. */
function matchCarrier(text: string, allowed: (phrase: string) => boolean): CarrierMatch | null {
  let best: PhraseRule | null = null;
  for (const rule of CARRIER_PHRASES) {
    if (!hasPhrase(text, rule.phrase) || !allowed(rule.phrase)) continue;
    if (!best || rule.phrase.length > best.phrase.length) best = rule;
  }
  if (best) return { label: best.label, phrase: best.phrase, confidence: 0.92 };

  let fragment: (typeof CARRIER_FRAGMENTS)[number] | null = null;
  for (const rule of CARRIER_FRAGMENTS) {
    if (!rule.parts.every((part) => hasToken(text, part)) || !allowed(rule.phrase)) continue;
    const size = rule.parts.join(' ').length;
    const current = fragment ? fragment.parts.join(' ').length : 0;
    if (!fragment || size > current) fragment = rule;
  }
  if (fragment) return { label: fragment.label, phrase: fragment.phrase, confidence: 0.84 };
  return null;
}

function soundsLikePerson(text: string): boolean {
  if (GREETINGS.some((greeting) => hasPhrase(text, greeting))) return true;
  const words = text.split(' ').filter((word) => word.length > 0);
  return words.length >= 4;
}

export function classifyLiveAmd(input: LiveAmdInput): LiveAmdDecision {
  const text = normalizeLiveAmdText(input.transcript);
  const final = input.final ?? true;
  const person = input.personHeard === true || detectPersonSpeech(text, { final });
  let waitingForEnd = false;
  const allowed = (phrase: string) => {
    if (person) return false;
    if (!AMBIGUOUS_PHRASES.has(phrase)) return true;
    // O sinal de conversa pode vir depois da frase: espera a fala fechar.
    if (!final) waitingForEnd = true;
    return final;
  };
  const carrier = text ? matchCarrier(text, allowed) : null;
  if (carrier) {
    return { label: carrier.label, phrase: carrier.phrase, confidence: carrier.confidence };
  }
  if (waitingForEnd) return UNKNOWN;
  if (text && (person || soundsLikePerson(text))) {
    return { label: 'human', phrase: null, confidence: 0.6 };
  }
  const elapsed = input.elapsedMs ?? 0;
  if (!text && elapsed >= LIVE_AMD_LISTEN_MS && !input.hadEnergy) {
    return { label: 'no_answer', phrase: null, confidence: 0.7 };
  }
  return UNKNOWN;
}

/**
 * Decisão que pode encerrar a ligação sozinha: só frase de operadora
 * (caixa postal, fora de área, número inexistente) com confiança alta.
 * Silêncio e "parece pessoa" nunca encerram.
 */
export const LIVE_AMD_AUTOHANGUP_MIN_CONFIDENCE = 0.84;

export function isCarrierAutoHangupDecision(decision: {
  label: LiveAmdLabel | 'unknown';
  phrase: string | null;
  confidence: number;
}): boolean {
  if (!decision.phrase) return false;
  if (decision.confidence < LIVE_AMD_AUTOHANGUP_MIN_CONFIDENCE) return false;
  return (
    decision.label === 'voicemail' ||
    decision.label === 'no_answer' ||
    decision.label === 'number_not_exist'
  );
}
