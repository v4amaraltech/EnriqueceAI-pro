import { describe, expect, it } from 'vitest';

import { createFakeSupabase, type RecordedQuery } from '@/features/whatsapp-auto-send/services/test-helpers';

import { isEmailSuppressed } from './email-suppression';

const db = (rows: Array<{ email: string }> | null, error?: string) =>
  createFakeSupabase((q: RecordedQuery) => (q.table === 'email_suppressions' ? (error ? { error: { message: error } } : { data: rows }) : undefined));

describe('isEmailSuppressed', () => {
  it('descadastrado: true, sem diferenciar maiúsculas nem espaços, e filtra pela org', async () => {
    const fake = db([{ email: 'Pessoa@Exemplo.com' }]);
    expect(await isEmailSuppressed(fake.client, 'org-1', '  PESSOA@exemplo.COM ')).toBe(true);
    const q = fake.queries[0]!;
    expect(q.filters).toContainEqual(['eq', 'org_id', 'org-1']);
    expect(q.filters).toContainEqual(['ilike', 'email', 'pessoa@exemplo.com']);
  });

  it('não descadastrado: false', async () => {
    expect(await isEmailSuppressed(db([]).client, 'org-1', 'a@b.com')).toBe(false);
  });

  it('e-mail vazio não consulta nada', async () => {
    const fake = db([]);
    expect(await isEmailSuppressed(fake.client, 'org-1', '   ')).toBe(false);
    expect(fake.queries).toHaveLength(0);
  });

  it('curingas do ILIKE são escapados (não casa "a%" com qualquer coisa)', async () => {
    const fake = db([{ email: 'abc@x.com' }]);
    expect(await isEmailSuppressed(fake.client, 'org-1', 'a%_@x.com')).toBe(false); // a linha devolvida não é igual ao pedido
    expect(fake.queries[0]!.filters).toContainEqual(['ilike', 'email', 'a\\%\\_@x.com']);
  });

  it('erro do banco ou resposta sem dados: LANÇA (quem chama falha fechado)', async () => {
    await expect(isEmailSuppressed(db(null, 'timeout').client, 'org-1', 'a@b.com')).rejects.toThrow('timeout');
    await expect(isEmailSuppressed(db(null).client, 'org-1', 'a@b.com')).rejects.toThrow();
  });
});
