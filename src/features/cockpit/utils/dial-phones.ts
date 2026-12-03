/**
 * Telefones do motor (puro). `phone_digits` das marcas = número NACIONAL só com dígitos (DDD + número, 10 ou 11 dígitos,
 * sem 0 de operadora e sem 55).
 *
 * Formatos reais de `calls.destination` (medição em produção, 30 dias): `0` + DDD + número (11/12 dígitos, o mais comum),
 * `55` + DDD + número (12/13), DDD + número (10/11). Todos são o MESMO número nacional. Cuidado: DDD 55 existe (RS), então
 * um número de 10/11 dígitos que começa com 55 JÁ é nacional (o 55 só é código do país com 12/13 dígitos); e 12 dígitos
 * começando com 0 é `0` + 11, nunca `55`.
 */

/** Número nacional (10 ou 11 dígitos, sem 0 de operadora e sem 55). Aceita texto solto ou `{ numero }`. `null` se não der um número discável. */
export function toDialDigits(raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw : typeof raw === 'object' && raw !== null ? (raw as { numero?: unknown }).numero : null;
  if (typeof text !== 'string') return null;
  const digits = text.replace(/\D/g, '');
  let national = digits;
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) national = digits.slice(1);
  else if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) national = digits.slice(2);
  return national.length === 10 || national.length === 11 ? national : null;
}

/** Formas nacionais de um telefone, com e sem o nono dígito (a mesma regra de `brPhoneVariants`, já sem 0/55). */
function dialVariants(phone: string | null | undefined): string[] {
  const local = toDialDigits(phone);
  if (!local) return [];
  if (local.length === 11) return local[2] === '9' ? [local, local.slice(0, 2) + local.slice(3)] : [local];
  return /[6-9]/.test(local[2] ?? '') ? [local, local.slice(0, 2) + '9' + local.slice(2)] : [local];
}

/** Este telefone é algum dos números marcados? (mesma linha com ou sem nono dígito, com ou sem 0/55 conta como o mesmo). */
export function isPhoneFlagged(phone: string | null | undefined, flaggedDigits: readonly string[]): boolean {
  if (!phone || flaggedDigits.length === 0) return false;
  const mine = new Set(dialVariants(phone));
  if (mine.size === 0) return false;
  return flaggedDigits.some((d) => dialVariants(d).some((v) => mine.has(v)));
}

// ---------------------------------------------------------------------------
// Rotação entre os números do lead (Fase 5, PR 2) — tudo puro.
// ---------------------------------------------------------------------------

export type DialPhoneKind = 'principal' | 'phones' | 'contact';

export interface DialPhone {
  /** Número nacional (10 ou 11 dígitos, sem 55). */
  digits: string;
  /** Como está guardado (é o que o discador recebe). */
  raw: string;
  kind: DialPhoneKind;
  /** Só nos números de `lead_contacts` (e no contato do retorno). */
  contactId?: string;
}

function phoneItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item : (item as { numero?: unknown } | null)?.numero))
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '');
}

/**
 * Números discáveis do lead, SEM repetição (com/sem nono dígito e com/sem +55 contam como o mesmo), na ordem: principal →
 * `leads.phones` → contatos (`lead_contacts`, outras pessoas por ÚLTIMO).
 */
export function listDialablePhones(input: {
  telefone: string | null | undefined;
  phones: unknown;
  contacts: ReadonlyArray<{ id: string; phones: unknown }>;
}): DialPhone[] {
  const out: DialPhone[] = [];
  const add = (raw: string, kind: DialPhoneKind, contactId?: string) => {
    const digits = toDialDigits(raw);
    if (!digits || isPhoneFlagged(raw, out.map((p) => p.digits))) return;
    out.push({ digits, raw: raw.trim(), kind, ...(contactId ? { contactId } : {}) });
  };
  if (input.telefone?.trim()) add(input.telefone, 'principal');
  for (const raw of phoneItems(input.phones)) add(raw, 'phones');
  for (const contact of input.contacts) for (const raw of phoneItems(contact.phones)) add(raw, 'contact', contact.id);
  return out;
}

/** "Principal", "Número 2 de 3" (posição entre os números da EMPRESA) ou "Contato". */
export function dialPhoneLabel(list: readonly DialPhone[], chosen: Pick<DialPhone, 'digits' | 'kind'>): string {
  if (chosen.kind === 'contact') return 'Contato';
  if (chosen.kind === 'principal') return 'Principal';
  const company = list.filter((p) => p.kind !== 'contact');
  const position = company.findIndex((p) => p.digits === chosen.digits) + 1;
  return `Número ${position || 1} de ${Math.max(company.length, 1)}`;
}

export interface CallToNumber {
  destination: string | null | undefined;
  /** ISO. */
  createdAt: string;
}

/** Quantas ligações foram feitas a este número a partir de `sinceMs` (qualquer origem). */
export function countCallsTo(calls: readonly CallToNumber[], digits: string, sinceMs: number): number {
  return calls.filter((c) => Date.parse(c.createdAt) >= sinceMs && isPhoneFlagged(c.destination, [digits])).length;
}

export interface RankDialPhonesInput {
  list: readonly DialPhone[];
  /** `phone_digits` das marcas ativas do lead. */
  flagged: readonly string[];
  /** Ligações do lead (qualquer origem) dos últimos 7 dias. */
  calls: readonly CallToNumber[];
  /** Início do dia (BRT) em ms. */
  dayStartMs: number;
  /** Início da janela de 7 dias em ms. */
  weekStartMs: number;
  maxPerNumberPerDay: number;
}

/**
 * Ordem de preferência dos números DISCÁVEIS agora (marcado e com o teto do dia por número estourado ficam de fora):
 *  1. dentro do dia a sequência segue no MESMO número (o da ligação mais recente de hoje), se ainda discável;
 *  2. senão, entre dias, o número MENOS tentado nos últimos 7 dias (empate: a ordem da lista);
 *  3. os números da empresa sempre antes dos contatos (outras pessoas por último).
 */
export function rankDialPhones(input: RankDialPhonesInput): DialPhone[] {
  const { list, flagged, calls, dayStartMs, weekStartMs, maxPerNumberPerDay } = input;
  const usable = list.filter((p) => !isPhoneFlagged(p.raw, flagged) && countCallsTo(calls, p.digits, dayStartMs) < maxPerNumberPerDay);

  const today = calls.filter((c) => Date.parse(c.createdAt) >= dayStartMs).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const lastToday = today[0]?.destination ?? null;

  const byWeek = (phones: DialPhone[]) =>
    phones
      .map((p, index) => ({ p, index, tried: countCallsTo(calls, p.digits, weekStartMs) }))
      .sort((a, b) => a.tried - b.tried || a.index - b.index)
      .map((x) => x.p);

  const ordered = [...byWeek(usable.filter((p) => p.kind !== 'contact')), ...byWeek(usable.filter((p) => p.kind === 'contact'))];
  if (lastToday) {
    const sameIdx = ordered.findIndex((p) => isPhoneFlagged(lastToday, [p.digits]));
    if (sameIdx > 0) return [ordered[sameIdx]!, ...ordered.slice(0, sameIdx), ...ordered.slice(sameIdx + 1)];
  }
  return ordered;
}
