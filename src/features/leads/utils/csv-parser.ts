/**
 * CSV parser for lead import.
 *
 * CNPJ is no longer required — a row is accepted as long as it carries some
 * identifying information (CNPJ, email, razao_social, or telefone). Rows with
 * a CNPJ still validate the checksum, but a failed checksum no longer discards
 * the row: the lead is imported without CNPJ and the operator gets a warning.
 * Dedup then relies on the import action's composite fallback (CNPJ → email →
 * razao_social+telefone).
 */

import Papa from 'papaparse';

import { isValidCnpj, stripCnpj } from './cnpj';
import { LIST_FIELDS, LIST_VALUE_MAX_CHARS, type ListFieldKey, normalizeFieldName } from './list-fields';

export interface CsvParseResult {
  rows: ParsedRow[];
  errors: ParseError[];
  /** Non-fatal issues — the row WAS imported, but something was adjusted or dropped. */
  warnings: ParseWarning[];
  totalRows: number;
  /** Colunas "motivo da escolha" / "fonte da lista" presentes no cabeçalho. */
  listColumns?: ListFieldKey[];
}

export interface ParsedRow {
  rowNumber: number;
  /** Normalized 14-digit CNPJ, or null when the row didn't supply one. */
  cnpj: string | null;
  razao_social?: string;
  nome_fantasia?: string;
  lead_source?: string;
  /** Primary phone in legacy `telefone` column. */
  telefone?: string;
  /** Phone array (filled when CSV has telefone column). */
  phones?: Array<{ tipo: 'celular' | 'fixo' | 'whatsapp'; numero: string }>;
  /** Primary email in legacy `email` column. */
  email?: string;
  /** Email array (filled when CSV has email column). */
  emails?: Array<{ tipo: 'corporativo' | 'pessoal'; email: string }>;
  /** Decision-maker name (becomes a single-entry socios array). */
  decisor?: string;
  /** Decision-maker job title. */
  job_title?: string;
  website?: string;
  instagram?: string;
  linkedin?: string;
  /** "Motivo da escolha". */
  list_reason?: string;
  /** "Fonte da lista". */
  list_source?: string;
  /** Presente quando `lead_source` veio da "Fonte da lista"; `other` = origem que valeria sem essa coluna. */
  source_from_list?: { other?: string };
}

export interface ParseError {
  rowNumber: number;
  cnpj: string | null;
  errorMessage: string;
}

export interface ParseWarning {
  rowNumber: number;
  cnpj: string | null;
  message: string;
}

const MAX_ROWS = 1000;
const CNPJ_COLUMN_NAMES = ['cnpj', 'cnpj_cpf', 'documento', 'document', 'cpf_cnpj'];

/**
 * Parses a CSV string and extracts rows with at least one identifying field.
 */
export function parseCsv(content: string): CsvParseResult {
  // Papaparse detecta o delimitador por arquivo (`,`, `;`, tab, `|`) e respeita
  // aspas — inclusive campos com quebra de linha dentro, que o tokenizer
  // anterior (split por \n antes de olhar aspas) desalinhava do resto do
  // arquivo. O BOM é removido pela própria lib.
  const parsed = Papa.parse<string[]>(content.trim(), {
    delimitersToGuess: [',', ';', '\t', '|'],
    skipEmptyLines: 'greedy',
  });

  const records = parsed.data;
  if (records.length < 2) {
    return { rows: [], errors: [{ rowNumber: 0, cnpj: null, errorMessage: 'Arquivo vazio ou sem dados' }], warnings: [], totalRows: 0 };
  }

  const headers = (records[0] ?? []).map((h) => h.toLowerCase().trim());

  // Detect CNPJ column by header name first.
  let cnpjIndex = headers.findIndex((h) => CNPJ_COLUMN_NAMES.includes(h));

  // Fallback: detect by content (first column with CNPJ-shaped values) — only
  // when the header didn't already give us one. The 12-14 digit window (instead
  // of exactly 14) catches spreadsheets that dropped leading zeros; phone
  // numbers top out at 11 digits, so the window stays unambiguous.
  if (cnpjIndex === -1) {
    const firstDataRow = records[1] ?? [];
    cnpjIndex = firstDataRow.findIndex((cell) => {
      const stripped = stripCnpj(cell);
      return stripped.length >= 12 && stripped.length <= 14 && /^\d+$/.test(stripped);
    });
  }

  return processRows(records, cnpjIndex, headers);
}

function processRows(records: string[][], cnpjIndex: number, headers: string[]): CsvParseResult {
  const dataRecords = records.slice(1);
  const totalRows = dataRecords.length;

  if (totalRows > MAX_ROWS) {
    return {
      rows: [],
      errors: [{ rowNumber: 0, cnpj: null, errorMessage: `Limite de ${MAX_ROWS} linhas por importação excedido (${totalRows} linhas)` }],
      warnings: [],
      totalRows,
    };
  }

  // Column detection: header names from data brokers, CRMs, and SDR-built
  // spreadsheets vary wildly ("Nome do Decisor", "E-mail Comercial",
  // "Telefone 1", "First Name", etc). Exact match misses all of these.
  //
  // Strategy: try exact match first (fast + unambiguous), then substring
  // match against `loose`. Detection order is intentional — fantasia and
  // razao_social are detected before decisor so "Nome Fantasia" doesn't
  // get stolen by the decisor's "nome" pattern. Each `usedIndexes` set
  // prevents the same column being claimed twice.
  const usedIndexes = new Set<number>();

  function detectColumn(exact: string[], loose: string[]): number {
    for (let i = 0; i < headers.length; i++) {
      if (usedIndexes.has(i)) continue;
      if (exact.includes(headers[i]!)) {
        usedIndexes.add(i);
        return i;
      }
    }
    for (let i = 0; i < headers.length; i++) {
      if (usedIndexes.has(i)) continue;
      const h = headers[i]!;
      if (loose.some((p) => h.includes(p))) {
        usedIndexes.add(i);
        return i;
      }
    }
    return -1;
  }

  // Order matters — most specific labels first so they don't get hijacked.
  const cnpjIdx = cnpjIndex; if (cnpjIdx >= 0) usedIndexes.add(cnpjIdx);
  // Pelo nome exato. Só LÊ: a detecção das demais colunas segue igual (quem decide o destino é a importação).
  const listColumns = LIST_FIELDS.flatMap(({ key, name }) => {
    const index = headers.findIndex((h, i) => i !== cnpjIdx && normalizeFieldName(h) === normalizeFieldName(name));
    return index < 0 ? [] : [{ key, index }];
  });
  const listSourceIndex = listColumns.find((c) => c.key === 'list_source')?.index ?? -1;
  const fantasiaIndex = detectColumn(
    ['nome_fantasia', 'nome fantasia', 'fantasia', 'trade_name'],
    ['fantasia', 'trade_name', 'trade name'],
  );
  const razaoIndex = detectColumn(
    ['razao_social', 'razao social', 'razão social', 'empresa', 'company'],
    ['razao social', 'razão social', 'razao_social', 'company', 'empresa'],
  );
  const jobTitleIndex = detectColumn(
    ['cargo', 'job_title', 'job title', 'posição', 'posicao', 'role', 'function', 'função'],
    ['cargo', 'function', 'função', 'posição', 'posicao', 'job title', 'job_title', 'position', 'role', 'title'],
  );
  const SOURCE_NAMES = ['lead_source', 'origem', 'fonte', 'source'];
  const sourceIndex = detectColumn(SOURCE_NAMES, SOURCE_NAMES);
  // "Fonte da lista" virou a origem: guarda qual seria a origem sem ela, para quando o campo personalizado a receber.
  const originIsList = sourceIndex >= 0 && sourceIndex === listSourceIndex;
  const otherSource = (match: (h: string) => boolean) => headers.findIndex((h, i) => !usedIndexes.has(i) && i !== listSourceIndex && match(h));
  let otherSourceIndex = -1;
  if (originIsList) {
    otherSourceIndex = otherSource((h) => SOURCE_NAMES.includes(h));
    if (otherSourceIndex < 0) otherSourceIndex = otherSource((h) => SOURCE_NAMES.some((p) => h.includes(p)));
  }
  // Apollo / Lemit exports split decisor across first_name + last_name. When
  // both exist we combine them; the per-row read picks up whichever is set.
  const firstNameIndex = detectColumn(
    ['first_name', 'first name', 'nome', 'primeiro nome', 'primeiro_nome'],
    ['first name', 'first_name', 'primeiro nome', 'primeiro_nome'],
  );
  const lastNameIndex = detectColumn(
    ['last_name', 'last name', 'sobrenome', 'ultimo nome', 'último nome'],
    ['last name', 'last_name', 'sobrenome', 'ultimo nome', 'último nome'],
  );
  // Phone columns get scored, not picked first-match. V4-enriched CSVs ship
  // four phone columns (Telefone Decisor, Telefone Fixo, Celular, Tel 2);
  // the old single-column detection grabbed "Celular" because it was an exact
  // match, leaving "Telefone Decisor" — the actually useful contact — behind.
  //
  // Detection has to run BEFORE decisor: the decisor's loose match ('decisor')
  // would otherwise hijack headers like "Telefone Decisor" or "WhatsApp do
  // Decisor" and leave the phone column hunt with only the leftovers.
  const phoneColumns = collectPhoneColumns(headers, usedIndexes);
  // Compatibility shim for the diagnostic flag below: we only care whether
  // *any* phone column was found, not which one.
  const telefoneIndex = phoneColumns.length > 0 ? phoneColumns[0]!.index : -1;
  const decisorIndex = detectColumn(
    ['decisor', 'contato', 'responsavel', 'responsável', 'contact_name', 'contact name', 'nome completo', 'full_name', 'full name'],
    ['decisor', 'responsável', 'responsavel', 'contato', 'contact', 'nome completo', 'full name', 'full_name'],
  );
  const emailIndex = detectColumn(
    ['email', 'e-mail', 'mail'],
    ['email', 'e-mail', 'e_mail'],
  );
  const websiteIndex = detectColumn(
    ['website', 'site', 'url'],
    ['website', 'site', 'url'],
  );
  const instagramIndex = detectColumn(
    ['instagram', 'ig'],
    ['instagram'],
  );
  const linkedinIndex = detectColumn(
    ['linkedin', 'linked_in', 'linked in'],
    ['linkedin'],
  );

  // File-level guard: reject when none of the identifying columns exist AND
  // we couldn't detect a CNPJ. Otherwise every row would fail with "linha
  // sem identificação" and the user gets no actionable feedback.
  const hasAnyIdColumn =
    cnpjIndex !== -1 || razaoIndex !== -1 || emailIndex !== -1 || telefoneIndex !== -1;

  if (!hasAnyIdColumn) {
    return {
      rows: [],
      errors: [{
        rowNumber: 0,
        cnpj: null,
        errorMessage: 'Nenhuma coluna identificável encontrada. Use ao menos uma de: cnpj, razao_social, email, telefone.',
      }],
      warnings: [],
      totalRows,
    };
  }

  const rows: ParsedRow[] = [];
  const errors: ParseError[] = [];
  const warnings: ParseWarning[] = [];

  for (let i = 0; i < dataRecords.length; i++) {
    const cells = dataRecords[i]!;
    // Número do REGISTRO (+1 pelo cabeçalho). Com campos multi-linha isso pode
    // divergir da linha física do arquivo, mas é o que casa com o que o
    // operador vê na planilha — que é onde ele vai corrigir.
    const rowNumber = i + 2;
    // Papaparse já descarta linhas vazias, mas uma linha só de delimitadores
    // (";;;") vira um registro de células vazias.
    if (cells.every((c) => !c.trim())) continue;

    const cellAt = (idx: number): string | undefined =>
      idx >= 0 ? cells[idx]?.trim() || undefined : undefined;

    // CNPJ extraction. The CNPJ is an OPTIONAL enrichment key, never a gate:
    //   - valid (after zero-padding)  → keep
    //   - invalid                     → cnpj = null + warning; the row is still
    //                                   imported if anything else identifies it
    //   - absent                      → null
    //
    // Dropping the whole row on a bad checksum cost us 234 leads historically —
    // 165 of them only because Excel/Sheets treated the CNPJ as a number and
    // ate the leading zeros (12-13 digits). restoreCnpjPadding fixes those.
    const rawCnpj = cnpjIndex >= 0 ? (cells[cnpjIndex]?.trim() ?? '') : '';
    let cnpj: string | null = null;
    let cnpjWarning: string | null = null;
    if (rawCnpj) {
      const stripped = stripCnpj(rawCnpj);
      const padded = restoreCnpjPadding(stripped);
      if (isValidCnpj(padded)) {
        cnpj = padded;
        if (padded !== stripped) {
          cnpjWarning = `CNPJ com zeros à esquerda restaurados (${stripped} → ${padded})`;
        }
      } else {
        cnpjWarning = `CNPJ inválido (${rawCnpj}) — lead importado sem CNPJ, sem enriquecimento automático`;
      }
    }

    // Walk phone columns in score order; first non-empty cell wins as the
    // primary `telefone`. Falling back to lower-scored columns when the top
    // one is blank means a row with empty "Telefone Decisor" but a filled
    // "Celular" still ships a usable phone to the lead.
    const phoneCandidates: Array<{ col: PhoneColumn; value: string }> = [];
    for (const col of phoneColumns) {
      const v = cellAt(col.index);
      if (v) phoneCandidates.push({ col, value: v });
    }
    const telefone = phoneCandidates[0]?.value;
    // phones[] keeps every non-empty number in the row (de-duped on digits) so
    // the SDR sees the full contact set on the lead, not just the primary.
    const seenPhoneDigits = new Set<string>();
    const phonesArr: Array<{ tipo: 'celular' | 'fixo' | 'whatsapp'; numero: string }> = [];
    for (const candidate of phoneCandidates) {
      const digits = candidate.value.replace(/\D/g, '');
      if (!digits || seenPhoneDigits.has(digits)) continue;
      seenPhoneDigits.add(digits);
      phonesArr.push({
        tipo: candidate.col.tipoHint ?? detectPhoneTipo(candidate.value),
        numero: candidate.value,
      });
    }
    const email = cellAt(emailIndex);
    const jobTitle = cellAt(jobTitleIndex);
    const razaoSocial = cellAt(razaoIndex);

    // Decisor resolution: a single "Decisor"/"Nome Completo" column wins. When
    // the CSV splits the name (Apollo: First Name + Last Name), join them so
    // import-leads can run its usual first/last_name split. The fallback keeps
    // legacy single-column CSVs working unchanged.
    const rawDecisor = cellAt(decisorIndex);
    const rawFirst = cellAt(firstNameIndex);
    const rawLast = cellAt(lastNameIndex);
    const decisor =
      rawDecisor ??
      ([rawFirst, rawLast].filter(Boolean).join(' ').trim() || undefined);

    // At least one identifier is required so the row is dedupable downstream.
    if (!cnpj && !email && !razaoSocial && !telefone) {
      errors.push({
        rowNumber,
        cnpj: rawCnpj || null,
        errorMessage: rawCnpj
          ? `CNPJ inválido (${rawCnpj}) e nenhum outro identificador (email, razão social ou telefone)`
          : 'Linha sem identificação (CNPJ, email, razão social ou telefone)',
      });
      continue;
    }

    // Only surfaced for rows that actually made it in — a warning on a row that
    // failed anyway would just duplicate the error above.
    if (cnpjWarning) {
      warnings.push({ rowNumber, cnpj: cnpj ?? rawCnpj, message: cnpjWarning });
    }

    rows.push({
      rowNumber,
      cnpj,
      razao_social: razaoSocial,
      nome_fantasia: cellAt(fantasiaIndex),
      lead_source: cellAt(sourceIndex),
      ...(originIsList && cellAt(sourceIndex) && { source_from_list: { other: cellAt(otherSourceIndex) } }),
      telefone,
      phones: phonesArr.length > 0 ? phonesArr : undefined,
      email,
      emails: email ? [{ tipo: detectEmailTipo(email), email }] : undefined,
      decisor,
      job_title: jobTitle,
      website: cellAt(websiteIndex),
      instagram: cellAt(instagramIndex),
      linkedin: cellAt(linkedinIndex),
      ...Object.fromEntries(listColumns.flatMap(({ key, index }) => {
        const value = cellAt(index)?.slice(0, LIST_VALUE_MAX_CHARS);
        return value ? [[key, value]] : [];
      })),
    });
  }

  return { rows, errors, warnings, totalRows, ...(listColumns.length > 0 && { listColumns: listColumns.map((c) => c.key) }) };
}

/**
 * Restores leading zeros eaten by spreadsheets that stored the CNPJ as a
 * number ("01234567000190" → 1234567000190). Only 12-13 digit values are
 * padded — anything shorter isn't a truncated CNPJ, it's a different field.
 */
function restoreCnpjPadding(digits: string): string {
  if (digits.length >= 12 && digits.length < 14) return digits.padStart(14, '0');
  return digits;
}

interface PhoneColumn {
  index: number;
  header: string;
  score: number;
  /** Forced `tipo` when the header itself names the channel (Celular, Fixo, WhatsApp); null for ambiguous headers like "Telefone Decisor". */
  tipoHint: 'celular' | 'fixo' | 'whatsapp' | null;
}

/**
 * Header keywords that mark a column as a phone column. `\b` boundaries keep
 * "telefonema"/"celularidade" out; `^tel\b|tel\s|tel\d` covers short forms
 * like "Tel", "Tel 2", "Tel2".
 */
const PHONE_HEADER_RE = /\b(telefone|celular|whatsapp|mobile|fone|phone)\b|^tel(\s|\d|$)/;

/**
 * Picks every phone-shaped column and ranks them. Higher score = more likely
 * to be the decision-maker's mobile.
 *
 *   +10 "decisor" / "contato" / "responsável" / "pessoal" / "principal"
 *   +8  "whatsapp"
 *   +5  "celular" / "mobile"
 *   -3  "fixo" / "landline"
 *   -5  "empresa" / "comercial" / "empresarial" / "recepção"
 *   -8  "tel 2", "tel2", "2", "secundário", "alternativo", "outro"
 *
 * Ties resolve by column order (left wins). Columns are marked as used so
 * downstream detectColumn calls can't reclaim them.
 */
function collectPhoneColumns(headers: string[], usedIndexes: Set<number>): PhoneColumn[] {
  const cols: PhoneColumn[] = [];
  for (let i = 0; i < headers.length; i++) {
    if (usedIndexes.has(i)) continue;
    const h = headers[i]!;
    if (!PHONE_HEADER_RE.test(h)) continue;
    cols.push({ index: i, header: h, score: scorePhoneHeader(h), tipoHint: tipoHintFromHeader(h) });
    usedIndexes.add(i);
  }
  cols.sort((a, b) => b.score - a.score || a.index - b.index);
  return cols;
}

function scorePhoneHeader(h: string): number {
  let score = 0;
  if (/(decisor|contato|respons|pessoal|principal)/.test(h)) score += 10;
  if (/whatsapp/.test(h)) score += 8;
  if (/(celular|mobile)/.test(h)) score += 5;
  if (/(empresa|comercial|empresarial|recep)/.test(h)) score -= 5;
  if (/\bfixo\b|landline/.test(h)) score -= 3;
  if (/\btel\s*\d\b|\b(2|3)\b|(secund|alternativ|outro)/.test(h)) score -= 8;
  return score;
}

function tipoHintFromHeader(h: string): 'celular' | 'fixo' | 'whatsapp' | null {
  if (/whatsapp/.test(h)) return 'whatsapp';
  if (/(celular|mobile)/.test(h)) return 'celular';
  if (/\bfixo\b|landline/.test(h)) return 'fixo';
  return null;
}

function detectPhoneTipo(raw: string): 'celular' | 'fixo' | 'whatsapp' {
  const digits = raw.replace(/\D/g, '');
  // Brazilian mobile numbers start with 9 after the area code (10 or 11 digits total)
  // Last 9 digits start with 9 → celular; otherwise fixo.
  if (digits.length >= 10) {
    const startsWithNine = digits.length === 11
      ? digits.charAt(2) === '9'
      : digits.length === 10
        ? digits.charAt(2) === '9'
        : false;
    return startsWithNine ? 'celular' : 'fixo';
  }
  return 'fixo';
}

function detectEmailTipo(raw: string): 'corporativo' | 'pessoal' {
  const lower = raw.toLowerCase();
  const personalDomains = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.com.br', 'live.com', 'icloud.com', 'uol.com.br', 'bol.com.br'];
  return personalDomains.some((d) => lower.endsWith('@' + d)) ? 'pessoal' : 'corporativo';
}

export { MAX_ROWS };
