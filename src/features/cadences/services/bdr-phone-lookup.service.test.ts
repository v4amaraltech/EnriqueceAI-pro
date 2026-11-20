import { beforeEach, describe, expect, it, vi } from 'vitest';

const leadEvent = vi.hoisted(() => ({ logLeadEvent: vi.fn() }));
const keySvc = vi.hoisted(() => ({
  getApolloApiKeyWith: vi.fn(),
  buildApolloWebhookUrl: vi.fn(() => 'https://app/api/webhooks/apollo?org_id=x&token=y'),
}));
const apollo = vi.hoisted(() => ({ enrichPerson: vi.fn() }));
vi.mock('@/features/leads/actions/log-lead-event', () => leadEvent);
vi.mock('@/features/leads/services/apollo-key.service', () => keySvc);
vi.mock('@/features/leads/services/apollo.service', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/features/leads/services/apollo.service')>();
  return { ...real, enrichPerson: apollo.enrichPerson };
});

import {
  BDR_PHONE_LOOKUP_BATCH,
  BDR_PHONE_LOOKUP_RETRY_DAYS,
  hasPhoneStepAhead,
  isApolloStopError,
  leadHasNumber,
  lookupPhonesForBdrLeads,
} from './bdr-phone-lookup.service';

const ORG = 'c2727473-1df8-4faa-9264-a9fc1759fe3b';

// Cadência v3 "Indústrias de Alimentos": e-mail 1,4,8,12,15 · ligação 2,3,5,6,9,10,13,14 · WhatsApp 7,11,16.
const V3 = [1, 4, 8, 12, 15].map((n) => ({ step_order: n, channel: 'email' }))
  .concat([2, 3, 5, 6, 9, 10, 13, 14].map((n) => ({ step_order: n, channel: 'phone' })))
  .concat([7, 11, 16].map((n) => ({ step_order: n, channel: 'whatsapp' })));

describe('leadHasNumber', () => {
  it('sem telefone e phones vazio: não tem', () => {
    expect(leadHasNumber({ telefone: null, phones: [] })).toBe(false);
    expect(leadHasNumber({ telefone: '  ', phones: null })).toBe(false);
    expect(leadHasNumber({ telefone: null, phones: [{ tipo: 'fixo', numero: ' ' }] })).toBe(false);
  });

  it('qualquer número conta', () => {
    expect(leadHasNumber({ telefone: '+55 11 98415-2840', phones: [] })).toBe(true);
    expect(leadHasNumber({ telefone: null, phones: [{ tipo: 'fixo', numero: '+55 11 3000-0000' }] })).toBe(true);
  });
});

describe('hasPhoneStepAhead', () => {
  it('passo atual de e-mail com ligação depois: sim', () => {
    expect(hasPhoneStepAhead(V3, 1)).toBe(true);
    expect(hasPhoneStepAhead(V3, 4)).toBe(true);
  });

  it('passo atual É a ligação: sim (ainda dá tempo de achar)', () => {
    expect(hasPhoneStepAhead(V3, 14)).toBe(true);
  });

  it('cauda sem ligação (e-mail 15, WhatsApp 16): não', () => {
    expect(hasPhoneStepAhead(V3, 15)).toBe(false);
    expect(hasPhoneStepAhead(V3, 16)).toBe(false);
  });

  it('cadência só de e-mail: não', () => {
    expect(hasPhoneStepAhead([{ step_order: 1, channel: 'email' }], 1)).toBe(false);
  });
});

describe('isApolloStopError', () => {
  it('sem crédito, rate limit e chave inválida param a rodada', () => {
    expect(isApolloStopError(new Error('Apollo API 402: insufficient credits'))).toBe(true);
    expect(isApolloStopError(new Error('Apollo API 429: too many'))).toBe(true);
    expect(isApolloStopError(new Error('Apollo API 401: bad key'))).toBe(true);
  });

  it('erro pontual (500, timeout) segue para o próximo lead', () => {
    expect(isApolloStopError(new Error('Apollo API 500: oops'))).toBe(false);
    expect(isApolloStopError(new Error('The operation was aborted'))).toBe(false);
  });
});

// ─── motor ───────────────────────────────────────────────────────────────────

interface Captured {
  table: string;
  op: 'update' | 'insert';
  payload: Record<string, unknown>;
  filters: string[];
}

type Cand = {
  id: string;
  cadence_id: string;
  lead_id: string;
  current_step: number;
  org_id: string;
  lead: { id: string; telefone: string | null; phones: Array<{ tipo: string; numero: string }> | null; source_id: string | null };
};

let captured: Captured[];
let candidates: Cand[];
let stepRows: Array<{ cadence_id: string; step_order: number; channel: string }>;
let attemptRows: Array<{ lead_id: string }>;
let primaryContact: { id: string; phones: Array<{ tipo: string; numero: string }> | null } | null;
let filtersUsed: string[];
let selects: string[];

function makeChain(table: string) {
  const chain: Record<string, unknown> = {};
  const filters: string[] = [];
  let op: 'select' | 'update' | 'insert' = 'select';

  chain.select = vi.fn((cols: string) => {
    selects.push(`${table}:${cols}`);
    return chain;
  });
  const passthrough = (name: string) =>
    vi.fn((...args: unknown[]) => {
      const f = `${name}:${String(args[0])}`;
      filters.push(f);
      filtersUsed.push(`${table}.${f}`);
      return chain;
    });
  chain.eq = passthrough('eq');
  chain.is = passthrough('is');
  chain.not = passthrough('not');
  chain.in = passthrough('in');
  chain.gte = passthrough('gte');
  chain.limit = vi.fn(() => chain);
  chain.order = vi.fn((col: string) => {
    filtersUsed.push(`${table}.order:${col}`);
    return chain;
  });
  chain.update = vi.fn((payload: Record<string, unknown>) => {
    op = 'update';
    captured.push({ table, op, payload, filters });
    return chain;
  });
  chain.insert = vi.fn((payload: Record<string, unknown>) => {
    op = 'insert';
    captured.push({ table, op, payload, filters });
    return chain;
  });
  chain.maybeSingle = vi.fn(() => chain);

  chain.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
    let result: unknown = { data: null, error: null };
    if (op === 'select') {
      if (table === 'cadence_enrollments') result = { data: candidates, error: null };
      else if (table === 'cadence_steps') result = { data: stepRows, error: null };
      else if (table === 'enrichment_attempts') result = { data: attemptRows, error: null };
      else if (table === 'lead_contacts') result = { data: primaryContact, error: null };
    }
    return Promise.resolve(result).then(resolve, reject);
  };
  return chain;
}

const supabase = { from: (t: string) => makeChain(t) } as never;

const SEM_NUMERO = (n: number, step = 1): Cand => ({
  id: `enr-${n}`,
  cadence_id: 'cad-v3',
  lead_id: `lead-${n}`,
  current_step: step,
  org_id: ORG,
  lead: { id: `lead-${n}`, telefone: null, phones: [], source_id: `apollo-${n}` },
});

beforeEach(() => {
  vi.clearAllMocks();
  captured = [];
  filtersUsed = [];
  selects = [];
  candidates = [SEM_NUMERO(1)];
  stepRows = V3.map((s) => ({ cadence_id: 'cad-v3', ...s }));
  attemptRows = [];
  primaryContact = { id: 'contact-1', phones: [] };
  keySvc.getApolloApiKeyWith.mockResolvedValue('apollo-key');
  leadEvent.logLeadEvent.mockResolvedValue(undefined);
  apollo.enrichPerson.mockResolvedValue({
    person: {
      id: 'apollo-1',
      phone_numbers: null,
      sanitized_phone: null,
      organization: { name: 'Panco', primary_phone: { number: '+55 11 2065-5000' }, phone: '+55 11 2065-5000' },
    },
  });
});

describe('lookupPhonesForBdrLeads', () => {
  it('só olha inscrição ativa de cadência bdr_ai, lead sem telefone e com source_id do Apollo', async () => {
    await lookupPhonesForBdrLeads(supabase);

    expect(filtersUsed).toContain('cadence_enrollments.eq:status');
    expect(filtersUsed).toContain('cadence_enrollments.eq:cadence.executor');
    expect(filtersUsed).toContain('cadence_enrollments.is:lead.telefone');
    expect(filtersUsed).toContain('cadence_enrollments.not:lead.source_id');
    expect(filtersUsed).toContain('cadence_enrollments.order:next_step_due');
    expect(selects.some((s) => s.includes('leads!inner') && s.includes('cadences!inner'))).toBe(true);
  });

  it('acha o telefone da recepção, grava no contato principal e registra tentativa + timeline', async () => {
    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result).toEqual({ scanned: 1, requested: 1, found: 1, failed: 0 });
    expect(apollo.enrichPerson).toHaveBeenCalledWith('apollo-key', { id: 'apollo-1' }, expect.stringContaining('/api/webhooks/apollo'));

    const contato = captured.find((c) => c.table === 'lead_contacts' && c.op === 'update');
    expect(contato?.payload).toEqual({ phones: [{ tipo: 'fixo', numero: '+55 11 2065-5000' }] });
    expect(contato?.filters).toContain('eq:id');
    // o lead não é escrito direto: o trigger do contato espelha em leads.phones/telefone
    expect(captured.some((c) => c.table === 'leads')).toBe(false);

    const tentativa = captured.find((c) => c.table === 'enrichment_attempts');
    expect(tentativa?.payload).toMatchObject({ lead_id: 'lead-1', provider: 'apollo', status: 'enriched' });
    expect((tentativa?.payload.response_data as Record<string, unknown>).source).toBe('bdr_phone_lookup');

    expect(leadEvent.logLeadEvent).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({
        event: 'bdr_phone_found',
        userId: null,
        message: expect.stringContaining('recepção'),
        metadata: expect.objectContaining({ enrollment_id: 'enr-1', so_fixo: true }),
      }),
    );
  });

  it('lead antigo sem contato principal: grava direto no lead com telefone = primeiro número', async () => {
    primaryContact = null;

    await lookupPhonesForBdrLeads(supabase);

    const lead = captured.find((c) => c.table === 'leads' && c.op === 'update');
    expect(lead?.payload).toEqual({ telefone: '+55 11 2065-5000', phones: [{ tipo: 'fixo', numero: '+55 11 2065-5000' }] });
  });

  it('número direto + recepção: celular primeiro, fixo depois, sem duplicar o que o contato já tem', async () => {
    primaryContact = { id: 'contact-1', phones: [{ tipo: 'fixo', numero: '+551120655000' }] };
    apollo.enrichPerson.mockResolvedValue({
      person: {
        id: 'apollo-1',
        phone_numbers: [{ raw_number: '+55 11 98415-2840', type: 'mobile' }],
        sanitized_phone: '+5511984152840',
        organization: { name: 'Panco', primary_phone: { number: '+55 11 2065-5000' } },
      },
    });

    await lookupPhonesForBdrLeads(supabase);

    const contato = captured.find((c) => c.table === 'lead_contacts' && c.op === 'update');
    expect(contato?.payload).toEqual({
      phones: [
        { tipo: 'fixo', numero: '+551120655000' },
        { tipo: 'celular', numero: '+55 11 98415-2840' },
      ],
    });
    expect(leadEvent.logLeadEvent).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ event: 'bdr_phone_found', metadata: expect.objectContaining({ so_fixo: false }) }),
    );
  });

  it('Apollo sem nenhum número: registra tentativa "pending" (webhook pode chegar) e não escreve no lead', async () => {
    apollo.enrichPerson.mockResolvedValue({
      person: { id: 'apollo-1', phone_numbers: [], sanitized_phone: null, organization: { name: 'X', phone: null } },
    });

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result).toEqual({ scanned: 1, requested: 1, found: 0, failed: 0 });
    expect(captured.filter((c) => c.table === 'lead_contacts' || c.table === 'leads')).toHaveLength(0);
    expect(captured.find((c) => c.table === 'enrichment_attempts')?.payload).toMatchObject({ status: 'pending' });
    expect(leadEvent.logLeadEvent).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ event: 'bdr_phone_lookup_sem_numero', message: expect.stringContaining('webhook') }),
    );
  });

  it('pessoa não encontrada: tentativa "not_found"', async () => {
    apollo.enrichPerson.mockResolvedValue({ person: null });

    await lookupPhonesForBdrLeads(supabase);

    expect(captured.find((c) => c.table === 'enrichment_attempts')?.payload).toMatchObject({ status: 'not_found' });
  });

  it('lead já tentado nos últimos dias: não chama o Apollo de novo', async () => {
    attemptRows = [{ lead_id: 'lead-1' }];

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result).toEqual({ scanned: 1, requested: 0, found: 0, failed: 0 });
    expect(apollo.enrichPerson).not.toHaveBeenCalled();
    expect(filtersUsed).toContain('enrichment_attempts.eq:provider');
    expect(filtersUsed).toContain('enrichment_attempts.gte:created_at');
    expect(BDR_PHONE_LOOKUP_RETRY_DAYS).toBe(30);
  });

  it('lead que já tem número no array phones (telefone escalar nulo): não chama o Apollo', async () => {
    candidates = [{ ...SEM_NUMERO(1), lead: { ...SEM_NUMERO(1).lead, phones: [{ tipo: 'fixo', numero: '+55 11 3000-0000' }] } }];

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result.requested).toBe(0);
    expect(apollo.enrichPerson).not.toHaveBeenCalled();
  });

  it('sem ligação pela frente (cauda e-mail/WhatsApp): não gasta chamada', async () => {
    candidates = [SEM_NUMERO(1, 15)];

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result.requested).toBe(0);
    expect(apollo.enrichPerson).not.toHaveBeenCalled();
  });

  it('org sem Apollo conectado: pula sem erro', async () => {
    keySvc.getApolloApiKeyWith.mockResolvedValue(null);

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result).toEqual({ scanned: 1, requested: 0, found: 0, failed: 0 });
    expect(apollo.enrichPerson).not.toHaveBeenCalled();
  });

  it('mesmo lead em duas cadências bdr_ai: uma chamada só', async () => {
    candidates = [SEM_NUMERO(1), { ...SEM_NUMERO(1), id: 'enr-outra', cadence_id: 'cad-v3' }];

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result.requested).toBe(1);
    expect(apollo.enrichPerson).toHaveBeenCalledTimes(1);
  });

  it('respeita o teto de chamadas ao Apollo por execução', async () => {
    candidates = Array.from({ length: BDR_PHONE_LOOKUP_BATCH + 5 }, (_, i) => SEM_NUMERO(i));

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result.requested).toBe(BDR_PHONE_LOOKUP_BATCH);
    expect(apollo.enrichPerson).toHaveBeenCalledTimes(BDR_PHONE_LOOKUP_BATCH);
  });

  it('Apollo sem crédito (402): registra a falha e interrompe a rodada', async () => {
    candidates = [SEM_NUMERO(1), SEM_NUMERO(2)];
    apollo.enrichPerson.mockRejectedValue(new Error('Apollo API 402: insufficient credits'));

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result).toEqual({ scanned: 2, requested: 1, found: 0, failed: 1 });
    expect(apollo.enrichPerson).toHaveBeenCalledTimes(1);
    expect(captured.find((c) => c.table === 'enrichment_attempts')?.payload).toMatchObject({
      status: 'enrichment_failed',
      error_message: expect.stringContaining('402'),
    });
  });

  it('erro pontual num lead: segue para o próximo', async () => {
    candidates = [SEM_NUMERO(1), SEM_NUMERO(2)];
    apollo.enrichPerson
      .mockRejectedValueOnce(new Error('Apollo API 500: oops'))
      .mockResolvedValueOnce({ person: { id: 'apollo-2', phone_numbers: null, sanitized_phone: null, organization: { name: 'Y', phone: '+55 11 4000-0000' } } });

    const result = await lookupPhonesForBdrLeads(supabase);

    expect(result).toEqual({ scanned: 2, requested: 2, found: 1, failed: 1 });
  });

  it('nenhum candidato: no-op', async () => {
    candidates = [];
    expect(await lookupPhonesForBdrLeads(supabase)).toEqual({ scanned: 0, requested: 0, found: 0, failed: 0 });
    expect(apollo.enrichPerson).not.toHaveBeenCalled();
  });

  it('erro inesperado é engolido (motor segue)', async () => {
    const quebrado = { from: () => { throw new Error('sem conexão'); } } as never;
    expect(await lookupPhonesForBdrLeads(quebrado)).toEqual({ scanned: 0, requested: 0, found: 0, failed: 0 });
  });
});
