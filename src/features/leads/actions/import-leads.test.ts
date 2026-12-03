import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Testes de comportamento da importação em lote.
 *
 * O mock encadeado usado nos outros testes de action não dá conta daqui: o
 * importLeads faz SELECT de dedup, INSERT em lote, INSERT individual e UPDATE
 * de restore, e o que precisa ser verificado é justamente a interação entre
 * eles (quantas queries, quem entra no lote, o que cai no fallback). Então
 * este arquivo monta um mini-PostgREST com estado, incluindo os índices
 * únicos org-wide de CNPJ e lower(email) — que são a rede de segurança do
 * caminho em lote.
 */

interface FakeLead {
  id: string;
  org_id: string;
  cnpj: string | null;
  email: string | null;
  razao_social: string | null;
  telefone: string | null;
  status: string;
  deleted_at: string | null;
  import_id?: string | null;
  custom_field_values?: Record<string, string>;
  lead_source?: string | null;
  canal?: string | null;
  fit_score?: number | null;
}

interface FakeState {
  leads: FakeLead[];
  importErrors: Array<{ row_number: number; kind: string; error_message: string }>;
  importUpdates: Array<Record<string, unknown>>;
  /** Quantidade de INSERTs em `leads` que levaram mais de uma linha. */
  batchInserts: number;
  /** Quantidade de INSERTs em `leads` com uma linha só (caminho individual). */
  singleInserts: number;
  leadSelects: number;
  /** Tabelas de bloqueio lidas pela importação (org inteira). */
  holds: Array<{ id: string; org_id: string; lead_id: string; tipo: string }>;
  suppressions: Array<{ id: string; org_id: string; email: string }>;
  blacklist: Array<{ id: string; org_id: string; domain: string }>;
  contacts: Array<{ id: string; org_id: string; lead_id: string; phones: unknown; emails: unknown }>;
  customFields: Array<{ id: string; org_id: string; field_name: string; field_type: string; options: string[] | null }>;
  fitRules: Array<{ org_id: string; points: number; field: string; operator: string; value: string | null }>;
  /** Tabelas cuja leitura deve falhar. */
  failTables: Set<string>;
  reads: string[];
}

const ORG = 'org-1';
let state: FakeState;
let nextId = 0;

function uniqueViolation(row: Record<string, unknown>): string | null {
  const cnpj = row.cnpj as string | null;
  const email = row.email as string | null;
  if (cnpj && state.leads.some((l) => l.org_id === ORG && l.cnpj === cnpj)) {
    return 'duplicate key value violates unique constraint "leads_org_cnpj_unique"';
  }
  if (email && state.leads.some((l) => l.org_id === ORG && l.email?.toLowerCase() === email.toLowerCase())) {
    return 'duplicate key value violates unique constraint "leads_org_email_unique"';
  }
  return null;
}

class FakeQuery {
  private op: 'select' | 'insert' | 'update' = 'select';
  private payload: Record<string, unknown> | Record<string, unknown>[] = {};
  private filters: Array<{ kind: string; col: string; val: unknown }> = [];
  private wantsCount = false;
  private headOnly = false;

  constructor(private table: string) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === 'select') this.op = 'select';
    this.wantsCount = opts?.count === 'exact';
    this.headOnly = !!opts?.head;
    return this;
  }
  insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
    this.op = 'insert';
    this.payload = payload;
    return this;
  }
  update(payload: Record<string, unknown>) {
    this.op = 'update';
    this.payload = payload;
    return this;
  }
  eq(col: string, val: unknown) { this.filters.push({ kind: 'eq', col, val }); return this; }
  is(col: string, val: unknown) { this.filters.push({ kind: 'is', col, val }); return this; }
  in(col: string, val: unknown[]) { this.filters.push({ kind: 'in', col, val }); return this; }
  ilike(col: string, val: string) { this.filters.push({ kind: 'ilike', col, val }); return this; }
  limit() { return this; }
  order() { return this; }
  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }
  private rangeFrom = 0;
  private rangeTo = Infinity;

  private matches(lead: FakeLead): boolean {
    return this.filters.every((f) => {
      const actual = (lead as unknown as Record<string, unknown>)[f.col];
      if (f.kind === 'eq') return actual === f.val;
      if (f.kind === 'is') return actual === f.val;
      if (f.kind === 'in') return (f.val as unknown[]).includes(actual);
      if (f.kind === 'ilike') {
        // O código escapa `%`/`_`; aqui isso vira comparação exata sem caixa.
        const pattern = String(f.val).replace(/\\(.)/g, '$1');
        return typeof actual === 'string' && actual.toLowerCase() === pattern.toLowerCase();
      }
      return true;
    });
  }

  private run(mode: 'single' | 'maybe' | 'many') {
    if (this.table === 'subscriptions' || this.table === 'plans') {
      return { data: null, error: null, count: null };
    }

    if (this.table === 'lead_imports') {
      if (this.op === 'insert') return { data: { id: 'import-1' }, error: null, count: null };
      if (this.op === 'update') {
        state.importUpdates.push(this.payload as Record<string, unknown>);
        return { data: null, error: null, count: null };
      }
      return { data: null, error: null, count: null };
    }

    if (this.table === 'lead_import_errors') {
      const p = this.payload as Record<string, unknown>;
      state.importErrors.push({
        row_number: p.row_number as number,
        kind: (p.kind as string) ?? 'error',
        error_message: p.error_message as string,
      });
      return { data: null, error: null, count: null };
    }

    const guarded: Record<string, Array<Record<string, unknown>>> = {
      contact_holds: state.holds,
      email_suppressions: state.suppressions,
      email_blacklist: state.blacklist,
      lead_contacts: state.contacts,
      custom_fields: state.customFields,
      fit_score_rules: state.fitRules,
    };
    if (this.table in guarded) {
      state.reads.push(this.table);
      if (state.failTables.has(this.table)) return { data: null, error: { message: 'timeout' }, count: null };
      const rows = guarded[this.table]!.filter((r) => this.matches(r as unknown as FakeLead));
      return { data: rows.slice(this.rangeFrom, this.rangeTo + 1), error: null, count: rows.length };
    }

    // leads
    if (this.op === 'insert') {
      const rows = Array.isArray(this.payload) ? this.payload : [this.payload];
      if (rows.length > 1) state.batchInserts++;
      else state.singleInserts++;

      // Postgres aborta o comando inteiro na primeira violação.
      for (const row of rows) {
        const violation = uniqueViolation(row);
        if (violation) return { data: null, error: { message: violation }, count: null };
      }

      const inserted = rows.map((row) => {
        const lead: FakeLead = {
          id: `lead-${++nextId}`,
          org_id: row.org_id as string,
          cnpj: (row.cnpj as string) ?? null,
          email: (row.email as string) ?? null,
          razao_social: (row.razao_social as string) ?? null,
          telefone: (row.telefone as string) ?? null,
          status: (row.status as string) ?? 'new',
          deleted_at: null,
          import_id: (row.import_id as string) ?? null,
          lead_source: (row.lead_source as string) ?? null,
          canal: (row.canal as string) ?? null,
          ...('custom_field_values' in row && { custom_field_values: row.custom_field_values as Record<string, string> }),
        };
        state.leads.push(lead);
        return { id: lead.id };
      });

      if (mode === 'many') return { data: inserted, error: null, count: null };
      return { data: inserted[0] ?? null, error: null, count: null };
    }

    if (this.op === 'update') {
      const target = state.leads.filter((l) => this.matches(l));
      for (const lead of target) Object.assign(lead, this.payload);
      const first = target[0];
      return { data: first ? { id: first.id } : null, error: null, count: null };
    }

    state.leadSelects++;
    const found = state.leads.filter((l) => this.matches(l));
    if (this.wantsCount) return { data: null, error: null, count: found.length };
    if (this.headOnly) return { data: null, error: null, count: found.length };
    if (mode === 'many') return { data: found, error: null, count: found.length };
    return { data: found[0] ?? null, error: null, count: found.length };
  }

  single() { return Promise.resolve(this.run('single')); }
  maybeSingle() { return Promise.resolve(this.run('maybe')); }
  then<T>(resolve: (v: unknown) => T) { return Promise.resolve(this.run('many')).then(resolve); }
}

const fakeClient = { from: (table: string) => new FakeQuery(table) };

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => Promise.resolve(fakeClient)),
}));
vi.mock('@/lib/supabase/service', () => ({
  createServiceRoleClient: vi.fn(() => fakeClient),
}));
vi.mock('@/lib/auth/require-auth-with-member', () => ({
  requireAuthWithMember: vi.fn(() => Promise.resolve({ userId: 'user-1', orgId: ORG, role: 'manager' })),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/features/notifications/services/notification.service', () => ({
  createNotification: vi.fn(() => Promise.resolve()),
}));
vi.mock('./log-lead-event', () => ({ logLeadEventBulk: vi.fn() }));

import { importLeads } from './import-leads';

function csvFile(content: string): FormData {
  const form = new FormData();
  form.append('file', new File([content], 'leads.csv', { type: 'text/csv' }));
  return form;
}

function seedLead(lead: Partial<FakeLead>) {
  state.leads.push({
    id: `seed-${++nextId}`,
    org_id: ORG,
    cnpj: null,
    email: null,
    razao_social: null,
    telefone: null,
    status: 'new',
    deleted_at: null,
    ...lead,
  });
}

beforeEach(() => {
  state = {
    leads: [], importErrors: [], importUpdates: [], batchInserts: 0, singleInserts: 0, leadSelects: 0,
    holds: [], suppressions: [], blacklist: [], contacts: [],
    customFields: [],
    fitRules: [], failTables: new Set(), reads: [],
  };
  nextId = 0;
});

describe('importLeads — importação em lote', () => {
  it('grava várias linhas num único INSERT', async () => {
    const csv = [
      'cnpj,razao_social,email',
      '11222333000181,Alfa,alfa@x.com',
      '45678901000175,Beta,beta@x.com',
      '01023456000130,Gama,gama@x.com',
    ].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.successCount).toBe(3);
    expect(state.leads).toHaveLength(3);
    // O ponto da Onda 2: um INSERT para o bloco inteiro, nenhum individual.
    expect(state.batchInserts).toBe(1);
    expect(state.singleInserts).toBe(0);
  });

  it('não repete queries de dedup por linha', async () => {
    const rows = Array.from({ length: 20 }, (_, i) => `,Empresa ${i},empresa${i}@x.com`);
    const csv = ['cnpj,razao_social,email', ...rows].join('\n');

    await importLeads(csvFile(csv));

    // 3 SELECTs de dedup por bloco (cnpj, email, telefone) — e não 1 por
    // linha. O count do limite de plano não roda (sem subscription).
    expect(state.leadSelects).toBeLessThanOrEqual(3);
    expect(state.leads).toHaveLength(20);
  });

  it('marca linha repetida dentro do próprio arquivo como duplicada', async () => {
    const csv = [
      'cnpj,razao_social,email',
      '11222333000181,Alfa,alfa@x.com',
      '11222333000181,Alfa de novo,alfa@x.com',
    ].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.successCount).toBe(1);
    expect(result.data.duplicateCount).toBe(1);
    expect(result.data.errorCount).toBe(0);
    expect(state.leads).toHaveLength(1);
    expect(state.importErrors.filter((e) => e.kind === 'duplicate')).toHaveLength(1);
  });

  it('reconhece lead que já existe na base sem tentar inserir', async () => {
    seedLead({ cnpj: '11222333000181', razao_social: 'Alfa', status: 'contacted' });
    const csv = [
      'cnpj,razao_social,email',
      '11222333000181,Alfa,alfa@x.com',
      '45678901000175,Beta,beta@x.com',
    ].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.successCount).toBe(1);
    expect(result.data.duplicateCount).toBe(1);
    expect(state.leads).toHaveLength(2);
  });

  it('isola a linha ruim quando o banco recusa o lote inteiro', async () => {
    // E-mail gravado com outra caixa: escapa do pré-carregamento (`.in()` é
    // byte a byte) e só o índice único lower(email) pega, derrubando o
    // INSERT das 3 linhas. O fallback individual tem que salvar as boas.
    seedLead({ email: 'ALFA@X.COM', razao_social: 'Alfa' });
    const csv = [
      'cnpj,razao_social,email',
      '11222333000181,Alfa,alfa@x.com',
      '45678901000175,Beta,beta@x.com',
      '01023456000130,Gama,gama@x.com',
    ].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(state.batchInserts).toBe(1); // o lote foi tentado
    expect(state.singleInserts).toBe(3); // e reprocessado linha a linha
    expect(result.data.successCount).toBe(2); // Beta e Gama entraram
    expect(result.data.duplicateCount).toBe(1); // Alfa foi barrada
    expect(result.data.errorCount).toBe(0);
  });

  it('conclui o import gravando status e contadores', async () => {
    const csv = 'cnpj,razao_social\n11222333000181,Alfa';

    await importLeads(csvFile(csv));

    const final = state.importUpdates.at(-1);
    expect(final?.status).toBe('completed');
    expect(final?.success_count).toBe(1);
    expect(final?.duplicate_count).toBe(0);
    expect(final?.error_count).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Importação segura: não reativa Perdido/arquivado, respeita bloqueios, falha fechada
// ---------------------------------------------------------------------------

const MSG = {
  lost: 'Ignorado: já existe como perdido/arquivado',
  blocked: 'Ignorado: contato com bloqueio ativo (pediu para não ser procurado, ou já respondeu/tem reunião)',
  suppressed: 'Ignorado: e-mail descadastrado',
  blacklisted: 'Ignorado: domínio do e-mail na blacklist da organização',
  phone: 'Ignorado: telefone já existe (mesma razão social e telefone)',
};
const ignoredMessages = () => state.importErrors.filter((e) => e.error_message.startsWith('Ignorado')).map((e) => e.error_message);
const hold = (lead_id: string, tipo = 'total') => state.holds.push({ id: `h${++nextId}`, org_id: ORG, lead_id, tipo });

describe('importLeads — Perdido/arquivado NÃO é reativado', () => {
  it.each([
    ['arquivado', { status: 'archived' }],
    ['perdido (unqualified)', { status: 'unqualified' }],
    ['excluído', { status: 'contacted', deleted_at: '2026-11-01T00:00:00Z' }],
  ])('%s com o mesmo CNPJ: ignorado, status e contato intactos, listado no relatório', async (_n, seed) => {
    seedLead({ cnpj: '11222333000181', razao_social: 'Alfa', email: 'antigo@alfa.com', telefone: '1130000000', ...seed });
    const before = { ...state.leads[0]! };

    const result = await importLeads(csvFile('cnpj,razao_social,email\n11222333000181,Alfa Nova,novo@alfa.com'));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.successCount).toBe(0);
    expect(result.data.duplicateCount).toBe(0);
    expect(result.data.ignoredCount).toBe(1);
    expect(result.data.ignoredByReason).toEqual({ lost_or_archived: 1 });
    expect(result.data.ignored).toEqual([expect.objectContaining({ row_number: 2, cnpj: '11222333000181', error_message: MSG.lost })]);
    expect(state.leads).toHaveLength(1);
    expect(state.leads[0]).toEqual(before); // NÃO virou 'new', não trocou razão social, e-mail nem telefone
    expect(ignoredMessages()).toEqual([MSG.lost]);
  });

  it('sem CNPJ, achado pelo e-mail: arquivado é ignorado (não é restaurado)', async () => {
    seedLead({ email: 'velho@x.com', razao_social: 'Velha', status: 'archived' });
    const result = await importLeads(csvFile('razao_social,email\nVelha Reimportada,velho@x.com'));
    expect(result.success && result.data.ignoredByReason).toEqual({ lost_or_archived: 1 });
    expect(state.leads[0]).toMatchObject({ status: 'archived', razao_social: 'Velha' });
  });

  it('lead EM ANDAMENTO continua sendo duplicado (não vira ignorado)', async () => {
    seedLead({ cnpj: '11222333000181', razao_social: 'Alfa', status: 'contacted' });
    const result = await importLeads(csvFile('cnpj,razao_social\n11222333000181,Alfa'));
    expect(result.success && [result.data.duplicateCount, result.data.ignoredCount]).toEqual([1, 0]);
  });
});

describe('importLeads — bloqueios de contato, descadastro e blacklist', () => {
  it.each([
    ['total', 'total'],
    ['prospeccao', 'prospeccao'],
  ])('lead com bloqueio %s: linha com o mesmo CNPJ, e-mail ou telefone é ignorada (sem diferenciar caixa e formato)', async (_n, tipo) => {
    seedLead({ id: 'held', cnpj: '11222333000181', email: 'Bloqueado@Alfa.com', telefone: '(11) 99999-8888', razao_social: 'Alfa', status: 'new' });
    hold('held', tipo);
    const csv = [
      'cnpj,razao_social,email,telefone',
      '11222333000181,Mesmo Cnpj,outro1@x.com,1133330001', // por CNPJ
      '45678901000175,Mesmo Email,BLOQUEADO@alfa.COM,1133330002', // por e-mail
      '01023456000130,Mesmo Telefone,outro3@x.com,+55 11 99999-8888', // por telefone (com +55)
      '12345678000195,Livre,livre@x.com,1133330004', // pode entrar
    ].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.ignoredByReason).toEqual({ contact_blocked: 3 });
    expect(result.data.successCount).toBe(1);
    expect(state.leads.filter((l) => l.id !== 'held').map((l) => l.razao_social)).toEqual(['Livre']);
    expect(ignoredMessages()).toEqual([MSG.blocked, MSG.blocked, MSG.blocked]);
  });

  it('bloqueio de OUTRO lead da org: o telefone/e-mail de um contato (lead_contacts) dele também barra', async () => {
    seedLead({ id: 'held', cnpj: '99888777000166', razao_social: 'Outra' });
    hold('held');
    state.contacts.push({ id: 'c1', org_id: ORG, lead_id: 'held', phones: [{ tipo: 'celular', numero: '11988887777' }], emails: [{ tipo: 'pessoal', email: 'contato@outra.com' }] });
    const csv = ['razao_social,email,telefone', 'Por contato email,CONTATO@outra.com,1133330001', 'Por contato fone,x@y.com,(11) 98888-7777'].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success && result.data.ignoredByReason).toEqual({ contact_blocked: 2 });
    expect(state.leads).toHaveLength(1);
  });

  it('bloqueio do tipo "conversa" NÃO barra a importação', async () => {
    seedLead({ id: 'held', cnpj: '11222333000181', email: 'a@x.com' });
    hold('held', 'conversa');
    const result = await importLeads(csvFile('razao_social,email\nNova,a2@x.com'));
    expect(result.success && result.data.successCount).toBe(1);
  });

  it('e-mail descadastrado (sem diferenciar caixa) e domínio da blacklist: ignorados, com o motivo certo', async () => {
    state.suppressions.push({ id: 's1', org_id: ORG, email: 'Saiu@Exemplo.com' });
    state.blacklist.push({ id: 'b1', org_id: ORG, domain: 'Proibido.com.br' });
    const csv = ['razao_social,email', 'Descadastrado,SAIU@exemplo.com', 'Dominio,fulano@proibido.com.br', 'Normal,ok@exemplo.com'].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.ignoredByReason).toEqual({ email_suppressed: 1, email_blacklisted: 1 });
    expect(result.data.successCount).toBe(1);
    expect(state.leads.map((l) => l.razao_social)).toEqual(['Normal']);
    expect(ignoredMessages()).toEqual([MSG.suppressed, MSG.blacklisted]);
  });

  it('[M3] provedor gratuito na blacklist NÃO ignora a linha; domínio corporativo na blacklist ignora; descadastro do endereço exato continua valendo', async () => {
    for (const domain of ['gmail.com', 'Hotmail.com', 'yahoo.com.br', 'proibido.com.br']) state.blacklist.push({ id: `b${++nextId}`, org_id: ORG, domain });
    state.suppressions.push({ id: 's1', org_id: ORG, email: 'saiu@gmail.com' });
    const csv = ['razao_social,email', 'Pessoal gmail,pessoa@gmail.com', 'Pessoal hotmail,outra@hotmail.com', 'Pessoal yahoo,mais@yahoo.com.br', 'Corporativo,fulano@proibido.com.br', 'Descadastrado gmail,SAIU@gmail.com'].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.successCount).toBe(3);
    expect(result.data.ignoredByReason).toEqual({ email_blacklisted: 1, email_suppressed: 1 });
    expect(state.leads.map((l) => l.razao_social).sort()).toEqual(['Pessoal gmail', 'Pessoal hotmail', 'Pessoal yahoo']);
  });

  it('bloqueios de OUTRA org não valem', async () => {
    state.suppressions.push({ id: 's1', org_id: 'org-2', email: 'saiu@exemplo.com' });
    state.blacklist.push({ id: 'b1', org_id: 'org-2', domain: 'exemplo.com' });
    const result = await importLeads(csvFile('razao_social,email\nNormal,saiu@exemplo.com'));
    expect(result.success && result.data.successCount).toBe(1);
  });

  it('lê os bloqueios UMA vez (em lote), não por linha', async () => {
    const rows = Array.from({ length: 60 }, (_, i) => `Empresa ${i},e${i}@x.com`);
    await importLeads(csvFile(['razao_social,email', ...rows].join('\n')));
    const count = (t: string) => state.reads.filter((r) => r === t).length;
    expect(count('contact_holds')).toBe(1);
    expect(count('email_suppressions')).toBe(1);
    expect(count('email_blacklist')).toBe(1);
    expect(state.leads).toHaveLength(60);
  });
});

describe('importLeads — telefone já existe', () => {
  it('mesma razão social + telefone de lead em andamento vira "telefone já existe" (ignorado), e e-mail repetido continua duplicado', async () => {
    seedLead({ razao_social: 'Alfa', telefone: '1133330001', status: 'contacted' });
    seedLead({ email: 'dup@x.com', status: 'contacted' });
    const csv = ['razao_social,email,telefone', 'ALFA,novo1@x.com,1133330001', 'Beta,dup@x.com,1133330009'].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.ignoredByReason).toEqual({ phone_exists: 1 });
    expect(result.data.duplicateCount).toBe(1);
    expect(result.data.successCount).toBe(0);
    expect(ignoredMessages()).toEqual([MSG.phone]);
  });
});

describe('importLeads — FALHA FECHADA', () => {
  it.each(['contact_holds', 'email_suppressions', 'email_blacklist'])('falha ao ler %s: aborta com mensagem clara e NADA é criado', async (table) => {
    state.failTables.add(table);
    const result = await importLeads(csvFile('razao_social,email\nNova,a@x.com'));
    expect(result).toEqual({
      success: false,
      error: 'Não foi possível conferir os bloqueios de contato da organização. Nada foi importado. Tente de novo em instantes.',
    });
    expect(state.leads).toHaveLength(0);
    expect(state.batchInserts + state.singleInserts).toBe(0);
    expect(state.importUpdates).toHaveLength(0);
    expect(state.importErrors).toHaveLength(0);
  });

  it('falha ao ler os leads/contatos do bloqueado também aborta', async () => {
    seedLead({ id: 'held', email: 'a@x.com' });
    hold('held');
    state.failTables.add('lead_contacts');
    const result = await importLeads(csvFile('razao_social,email\nNova,b@x.com'));
    expect(result).toMatchObject({ success: false });
    expect(state.leads).toHaveLength(1);
  });
});

describe('importLeads — lead normal e contadores', () => {
  it('lead novo normal continua sendo criado junto de linhas ignoradas; contadores e resposta somam', async () => {
    seedLead({ cnpj: '11222333000181', razao_social: 'Alfa', status: 'archived' });
    state.suppressions.push({ id: 's1', org_id: ORG, email: 'saiu@x.com' });
    const csv = ['cnpj,razao_social,email', '11222333000181,Alfa,a@x.com', ',Saiu,saiu@x.com', ',Novo,novo@x.com', ',Novo 2,novo2@x.com'].join('\n');

    const result = await importLeads(csvFile(csv));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({ totalRows: 4, successCount: 2, errorCount: 0, duplicateCount: 0, ignoredCount: 2 });
    expect(result.data.ignoredByReason).toEqual({ lost_or_archived: 1, email_suppressed: 1 });
    expect(result.data.errors).toEqual([]);
    const final = state.importUpdates.at(-1);
    expect(final).toMatchObject({ status: 'completed', success_count: 2, error_count: 0, duplicate_count: 2, processed_rows: 4 });
  });
});

describe('lista com motivo e fit', () => {
  const field = (id: string, name: string, type = 'text', options: string[] | null = null) => ({ id, org_id: ORG, field_name: name, field_type: type, options });
  const CSV = 'razao_social,email,Motivo da Escolha,fonte_da_lista\nAlfa,a@exemplo.test,Anuncia no Google,NaPinca\nBeta,b@exemplo.test,,Feira';
  const run = async (content = CSV) => {
    const result = await importLeads(csvFile(content));
    if (!result.success) throw new Error(result.error);
    return result.data;
  };

  const SOURCE_CSV = 'razao_social,Fonte da lista\nAlfa,Blackbox\nBeta,Feira';
  const origins = () => state.leads.map((l) => [l.lead_source, l.canal]);
  /** Como a importação já tratava um valor vindo da coluna de origem. */
  const asToday = async () => {
    await run('razao_social,fonte\nAlfa,Blackbox\nBeta,Feira');
    const result = origins();
    state.leads = [];
    return result;
  };

  it.each([
    ['sem o campo', []],
    ['campo que não é texto', [field('cf-fonte', 'Fonte da lista', 'number')]],
    ['valor fora das opções', [field('cf-fonte', 'Fonte da lista', 'select', ['Outra'])]],
  ])('%s: "Fonte da lista" segue virando a origem, como hoje', async (_label, fields) => {
    const today = await asToday();
    state.customFields = fields;
    const data = await run(SOURCE_CSV);
    expect(origins()).toEqual(today);
    expect(data.notices?.[0]).toContain('segue valendo como origem do lead');
  });

  it('falha ao ler os campos: origem como hoje', async () => {
    const today = await asToday();
    state.failTables.add('custom_fields');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await run(SOURCE_CSV);
    expect(origins()).toEqual(today);
  });

  it('campo aceita só um dos valores: a decisão é por linha', async () => {
    const today = await asToday();
    state.customFields = [field('cf-fonte', 'Fonte da lista', 'select', ['Feira'])];
    await run(SOURCE_CSV);
    expect(origins()).toEqual([today[0], ['Outbound', 'Prospecção Ativa']]);
    expect(state.leads.map((l) => l.custom_field_values)).toEqual([{}, { 'cf-fonte': 'Feira' }]);
  });

  it('grava nos campos personalizados que existem, sem virar origem do lead', async () => {
    state.customFields = [field('cf-motivo', 'Motivo da escolha'), field('cf-fonte', 'Fonte da Lista', 'select', ['NaPinça', 'Feira'])];
    const data = await run();
    expect(data.successCount).toBe(2);
    expect(data.notices).toBeUndefined();
    expect(origins()).toEqual([['Outbound', 'Prospecção Ativa'], ['Outbound', 'Prospecção Ativa']]);
    expect(state.leads.map((l) => l.custom_field_values)).toEqual([{ 'cf-motivo': 'Anuncia no Google', 'cf-fonte': 'NaPinça' }, { 'cf-fonte': 'Feira' }]);
  });

  it('sem o campo na organização: importa, não cria nada e avisa', async () => {
    state.customFields = [field('cf-motivo', 'Motivo da escolha'), { ...field('cf-outra', 'Fonte da lista'), org_id: 'org-2' }];
    const data = await run();
    expect(data.successCount).toBe(2);
    expect(data.notices).toEqual([expect.stringContaining('"Fonte da lista" não foi gravada')]);
    expect(state.customFields).toHaveLength(2);
    expect(state.leads[0]?.custom_field_values).toEqual({ 'cf-motivo': 'Anuncia no Google' });
    expect(state.leads[1]?.custom_field_values).toEqual({});
  });

  it('valor fora das opções e campo que não é texto: avisa e não grava', async () => {
    state.customFields = [field('cf-motivo', 'Motivo da escolha', 'number'), field('cf-fonte', 'Fonte da lista', 'select', ['Feira'])];
    const data = await run();
    expect(data.notices).toEqual([expect.stringContaining('não é de texto nem de lista'), expect.stringContaining('1 linha(s) com valor fora das opções')]);
    expect(state.leads.map((l) => l.custom_field_values)).toEqual([{}, { 'cf-fonte': 'Feira' }]);
  });

  it('falha ao ler os campos: importa e avisa', async () => {
    state.failTables.add('custom_fields');
    const data = await run();
    expect(data.successCount).toBe(2);
    expect(data.notices).toEqual([expect.stringContaining('Não foi possível ler')]);
    expect(state.leads[0]).not.toHaveProperty('custom_field_values');
  });

  it('CSV sem essas colunas não consulta campos personalizados', async () => {
    const data = await run('razao_social,email\nAlfa,a@exemplo.test');
    expect(data.notices).toBeUndefined();
    expect(state.reads).not.toContain('custom_fields');
  });

  it('calcula o fit dos leads importados quando há regra', async () => {
    state.fitRules = [{ org_id: ORG, points: 10, field: 'razao_social', operator: 'contains', value: 'alf' }];
    seedLead({ id: 'antigo', razao_social: 'Alfa antiga', email: 'x@exemplo.test' });
    await run();
    expect(state.leads.map((l) => [l.razao_social, l.fit_score])).toEqual([['Alfa antiga', undefined], ['Alfa', 10], ['Beta', 0]]);
  });

  it('sem regra, ou com falha nas regras, a importação segue sem nota', async () => {
    expect((await run()).successCount).toBe(2);
    expect(state.leads[0]?.fit_score).toBeUndefined();
    state.leads = [];
    state.failTables.add('fit_score_rules');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await run()).successCount).toBe(2);
  });
});
