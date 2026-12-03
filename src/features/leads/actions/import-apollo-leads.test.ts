import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  holds: [] as Row[],
  heldLeads: [] as Row[],
  /** Leads já existentes (dedupe do Apollo): colunas source_id, email, linkedin, deleted_at. */
  existing: [] as Row[],
  suppressions: [] as Row[],
  blacklist: [] as Row[],
  failTables: new Set<string>(),
  inserted: [] as Row[],
  enriched: [] as string[],
}));

/** Leitura em lote das tabelas de bloqueio (client service role) + leads/inserts do client do usuário. */
function makeClient() {
  return {
    from: (table: string) => {
      let insertPayload: Row | null = null;
      const b: Record<string, unknown> = {};
      let columns = '';
      for (const m of ['eq', 'in', 'is', 'like', 'order', 'limit', 'range']) b[m] = () => b;
      b.select = (c?: string) => {
        columns = c ?? '';
        return b;
      };
      b.insert = (p: Row) => {
        insertPayload = p;
        return b;
      };
      const result = () => {
        if (state.failTables.has(table)) return { data: null, error: { message: 'timeout' }, count: null };
        if (insertPayload) {
          state.inserted.push(insertPayload);
          return { data: { id: `lead-${state.inserted.length}` }, error: null, count: null };
        }
        const byTable: Record<string, Row[]> = { contact_holds: state.holds, leads: columns.startsWith('cnpj') ? state.heldLeads : state.existing, lead_contacts: [], email_suppressions: state.suppressions, email_blacklist: state.blacklist };
        return { data: byTable[table] ?? [], error: null, count: 0 };
      };
      b.single = () => Promise.resolve(result());
      b.maybeSingle = b.single;
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko);
      return b;
    },
  };
}
const client = makeClient();
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: vi.fn(async () => client) }));
vi.mock('@/lib/supabase/service', () => ({ createServiceRoleClient: vi.fn(() => client) }));
vi.mock('@/lib/auth/require-auth-with-member', () => ({ requireAuthWithMember: vi.fn(async () => ({ userId: 'user-1', orgId: 'org-1', role: 'manager' })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const applyFit = vi.hoisted(() => vi.fn());
vi.mock('../services/apply-fit-score.service', () => ({ applyFitScores: applyFit }));
vi.mock('./log-lead-event', () => ({ logLeadEventBulk: vi.fn() }));
vi.mock('../services/org-lead-count', () => ({ countOrgLeads: vi.fn(async () => 0) }));
vi.mock('../services/apollo-key.service', () => ({ getApolloApiKey: vi.fn(async () => 'chave'), buildApolloWebhookUrl: vi.fn(() => null) }));
vi.mock('../services/apollo.service', () => ({
  apolloPhoneTipo: () => 'celular',
  enrichPerson: vi.fn(async (_k: string, p: { id: string }) => {
    state.enriched.push(p.id);
    const email = p.id === 'p-blocked' ? 'bloqueado@exemplo.com' : p.id === 'p-supp' ? 'saiu@exemplo.com' : p.id === 'p-bl' ? 'x@proibido.com' : `${p.id}@livre.com`;
    return { person: { id: p.id, first_name: 'Ana', last_name: 'Teste', email, organization: { name: 'Empresa' }, phone_numbers: [] } };
  }),
}));

import { importApolloLeads } from './import-apollo-leads';

const person = (id: string) => ({ id, firstName: null, lastName: null, organizationName: 'Empresa', domain: null, linkedinUrl: null });

beforeEach(() => {
  state.holds.length = 0;
  state.heldLeads.length = 0;
  state.existing.length = 0;
  state.suppressions.length = 0;
  state.blacklist.length = 0;
  state.failTables.clear();
  state.inserted.length = 0;
  state.enriched.length = 0;
});

describe('importApolloLeads — mesma regra de bloqueio da importação CSV', () => {
  it('lead novo normal continua sendo criado (e o formato da resposta é o de sempre)', async () => {
    const r = await importApolloLeads([person('p-ok')]);
    expect(r).toEqual({ success: true, data: { imported: 1, duplicates: 0, errors: 0, errorSamples: [] } });
    expect(state.inserted).toHaveLength(1);
    expect(applyFit).toHaveBeenLastCalledWith(expect.anything(), 'org-1', [expect.any(String)]);
  });

  it('bloqueio de contato (lead bloqueado com o mesmo e-mail), descadastro e blacklist: ignorados e contados por motivo; os demais entram', async () => {
    state.holds.push({ lead_id: 'held', tipo: 'total' });
    state.heldLeads.push({ cnpj: null, telefone: null, phones: [], email: 'Bloqueado@Exemplo.com', emails: null });
    state.suppressions.push({ email: 'SAIU@exemplo.com' });
    state.blacklist.push({ domain: 'proibido.com' });

    const r = await importApolloLeads([person('p-blocked'), person('p-supp'), person('p-bl'), person('p-ok')]);

    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data).toMatchObject({ imported: 1, ignored: 3, ignoredByReason: { contact_blocked: 1, email_suppressed: 1, email_blacklisted: 1 } });
    expect(state.inserted).toHaveLength(1);
    expect(state.inserted[0]).toMatchObject({ email: 'p-ok@livre.com' });
  });

  it('FALHA FECHADA: se os bloqueios não puderam ser lidos, NADA é revelado (sem gastar crédito) nem importado', async () => {
    for (const table of ['contact_holds', 'email_suppressions', 'email_blacklist']) {
      state.failTables.clear();
      state.failTables.add(table);
      const r = await importApolloLeads([person('p-ok')]);
      expect(r).toEqual({
        success: false,
        error: 'Não foi possível conferir os bloqueios de contato da organização. Nada foi importado. Tente de novo em instantes.',
      });
    }
    expect(state.enriched).toHaveLength(0);
    expect(state.inserted).toHaveLength(0);
  });

  it('[M2] pessoa EXCLUÍDA que reaparece não volta como lead novo: ignorada ("já existe como perdido/arquivado")', async () => {
    state.existing.push({ source_id: 'p-del', email: 'p-del@livre.com', linkedin: null, deleted_at: '2026-11-01T00:00:00Z' });
    const r = await importApolloLeads([person('p-del'), person('p-ok')]);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data).toMatchObject({ imported: 1, duplicates: 0, ignored: 1, ignoredByReason: { lost_or_archived: 1 } });
    expect(state.inserted).toHaveLength(1);
    expect(state.inserted[0]).toMatchObject({ email: 'p-ok@livre.com' });
  });

  it('[M2] excluída achada só pelo e-mail (outro source_id) também é ignorada; lead VIVO continua duplicado; vivo + excluído = duplicado', async () => {
    state.existing.push(
      { source_id: 'antigo', email: 'p-mail@livre.com', linkedin: null, deleted_at: '2026-11-01T00:00:00Z' },
      { source_id: 'p-live', email: 'p-live@livre.com', linkedin: null, deleted_at: null },
      { source_id: 'x', email: 'p-both@livre.com', linkedin: null, deleted_at: '2026-11-01T00:00:00Z' },
      { source_id: 'y', email: 'p-both@livre.com', linkedin: null, deleted_at: null },
    );
    const r = await importApolloLeads([person('p-mail'), person('p-live'), person('p-both')]);
    expect(r.success && r.data).toMatchObject({ imported: 0, duplicates: 2, ignored: 1, ignoredByReason: { lost_or_archived: 1 } });
    expect(state.inserted).toHaveLength(0);
  });
});
