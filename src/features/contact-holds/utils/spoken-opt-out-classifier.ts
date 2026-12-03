/**
 * Depois que o detector de `calls` acha um possível pedido de saída: bloqueia sozinho ou só avisa o gestor?
 * Módulo puro. Na dúvida, avisa: bloquear errado cala um lead bom.
 *
 * Bloqueia só com, na TRANSCRIÇÃO (o resumo da IA não basta), um pedido claro de sair da lista/listagem/base/mailing
 * ou de tirar o CADASTRO; sem negação, sem cara de fala do SDR ou de história de terceiro, e sem reunião marcada.
 */

export type SpokenOptOutVerdict = 'block' | 'review';

export type ReviewReason = 'meeting' | 'no_clear_request';

export interface SpokenOptOutEvidence {
  transcript: string | null | undefined;
  /** Desfecho e próximo passo da IA e desfecho do SDR. */
  outcome?: string | null;
  nextStep?: string | null;
  disposition?: string | null;
}

const IMPERATIVE = '(?:tira|tire|tirem|remove|remova|removam|exclui|exclua|excluam|apaga|apague|apaguem|retira|retire|retirem)';
const ANY_VERB = `(?:${IMPERATIVE}|tirar|remover|excluir|apagar|retirar)`;
/** O que transforma o verbo em pedido: "pode…", "quero que você…", "por favor…". */
const ASK = '(?:(?:pode|poderia|podem|quero|queria|preciso|gostaria de|quero que|queria que|gostaria que|peco que|peco para|favor|por favor)\\s+(?:(?:voce|voces|o senhor|a senhora|que|tambem|ja)\\s+){0,3})';
const MINE = '(?:me|nos|a gente|(?:o |a )?(?:meu|minha|nosso|nossa) (?:nome|numero|telefone|contato|empresa))';
const LIST = '(?:da|das|do|dos|dessa|desta|dessas|desse|deste|de)\\s+(?:(?:sua|seu|vossa|essa|esta|tal)\\s+)?(?:lista|listas|listagem|base|mailing)\\b';
const RECORD = '(?:o |esse |este )?(?:meu|nosso) cadastro\\b';

const CLEAR_REQUESTS = [
  // "pode tirar da lista", "quero que vocês me tirem... da base"
  `${ASK}(?:(?:me|nos)\\s+)?${ANY_VERB}\\s+(?:${MINE}\\s+)?${LIST}`,
  // "me tira da lista"
  `\\b(?:me|nos)\\s+${IMPERATIVE}\\s+${LIST}`,
  // "tira meu nome da base"
  `\\b${IMPERATIVE}\\s+${MINE}\\s+${LIST}`,
  // "quero sair da sua lista"
  `\\b(?:quero|queria|preciso|gostaria de)\\s+sair\\s+${LIST}`,
  // "exclui meu cadastro", "pode apagar o nosso cadastro"
  `\\b(?:${IMPERATIVE}|${ASK}(?:me\\s+)?${ANY_VERB})\\s+${RECORD}`,
].map((source) => new RegExp(`\\b${source.replace(/^\\b/, '')}`, 'g'));

/** Negação presa ao verbo: "não precisa tirar", "não quero que você me tire". Uma vírgula solta o "não". */
const NEGATED_BEFORE = /\b(?:nao|nem|nunca|sem)\s+(?:(?:precisa|precisava|preciso|precisam|quero|queria|que|e|era|pra|para|vai|vou|voce|voces|o|a|senhor|senhora|me|nos|necessario|pode|deve|ia|pedi|estou|to|pedindo)\s+){0,6}$/;
const NEGATED_AFTER = /^\s*(?:,\s*)?nao precisa\b|^\s*nao\s*$/;
/** Fala do SDR (oferta, pergunta, instrução) ou relato de outra pessoa. Vale para a frase inteira. */
const NOT_A_REQUEST = /\b(?:posso|podemos|consigo|vou|vamos|irei|iremos|deixa que eu|quer que|voce quer|o senhor quer|a senhora quer|se quiser|se voce quiser|se o senhor quiser|se a senhora quiser|se preferir|caso queira|caso voce|e so|basta|(?:ele|ela|eles|elas) (?:falou|falaram|disse|disseram|pediu|pediram))\b/;
/** Troca de dado, não saída. */
const FIX_REQUEST = /\b(?:errado|errada|antigo|antiga|velho|velha|duplicado|duplicada|atualizar|trocar)\b/;
/** "o cadastro do meu sócio", "da lista de compras". */
const SOMEONE_ELSE = /^\s*(?:dele|dela|deles|delas|do meu|da minha|do nosso|da nossa)\b/;

/** Na frase do pedido OU na seguinte: outra pessoa, troca de número ou um canal só. */
const DOUBT = [
  /\b(?:fulano|fulana|sicrano|beltrano|ele|ela|eles|elas|dele|dela|deles|delas)\b|\bsaiu da empresa\b|\bnao trabalha\w*\b|\b(?:o|a) \p{L}+ (?:pediu|falou|disse)\b/u,
  /\b(?:outro|outra|novo|nova)\b|\bagora e\b|\b(?:esse|essa) nao\b/,
  /\b(?:whatsapp|whats|zap|e[- ]?mail|telefone)\b/,
];
/** Depois de "lista/base/mailing" só cabe o que ainda é a nossa: nada, "de vocês" ou um advérbio curto. */
const LIST_NOUN = /\b(?:lista|listas|listagem|base|mailing)$/;
const OUR_LIST_TAIL = /^(?:\s+(?:sua|de voces|de vcs|ai|aqui|por favor|por gentileza|entao|ta|ok|viu|ja|logo|tambem|de vez|obrigad[oa]))*\s*(?:,|$)/;

function normalize(sentence: string): string {
  return sentence
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/,/g, ' , ')
    .replace(/[^\p{L}\p{N}\s,-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasClearRequest(transcript: string): boolean {
  const sentences = transcript.split(/[.!?;\n]+/).map(normalize).filter(Boolean);
  return sentences.some((sentence, index) => {
    if (NOT_A_REQUEST.test(sentence) || FIX_REQUEST.test(sentence)) return false;
    const around = [sentence, sentences[index + 1] ?? ''];
    if (around.some((text) => DOUBT.some((doubt) => doubt.test(text)))) return false;
    return CLEAR_REQUESTS.some((pattern) =>
      [...sentence.matchAll(pattern)].some((match) => {
        const before = sentence.slice(0, match.index);
        const after = sentence.slice(match.index + match[0].length);
        const otherList = LIST_NOUN.test(match[0]) && !OUR_LIST_TAIL.test(after);
        return !otherList && !NEGATED_BEFORE.test(before) && !NEGATED_AFTER.test(after) && !SOMEONE_ELSE.test(after);
      }),
    );
  });
}

/** Reunião marcada, ou conversa que o SDR deu como relevante: o pedido contradiz o resultado. */
function bookedMeeting({ outcome, nextStep, disposition }: SpokenOptOutEvidence): boolean {
  return outcome === 'meeting_booked' || nextStep === 'meeting' || nextStep === 'schedule_meeting' || disposition === 'relevant_conversation';
}

export function classifySpokenOptOut(evidence: SpokenOptOutEvidence): { verdict: 'block' } | { verdict: 'review'; reason: ReviewReason } {
  if (!evidence.transcript || !hasClearRequest(evidence.transcript)) return { verdict: 'review', reason: 'no_clear_request' };
  if (bookedMeeting(evidence)) return { verdict: 'review', reason: 'meeting' };
  return { verdict: 'block' };
}
