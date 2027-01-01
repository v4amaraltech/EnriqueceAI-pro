/** Só para testes: acrescenta ao banco de mentira a leitura "foto" e o UPDATE condicional em `calls`. */

type Row = Record<string, unknown>;

export interface FakeCallsOptions {
  fails?: boolean;
  /** Roda antes de cada UPDATE (para simular outro escritor no meio). */
  beforeUpdate?: () => void | Promise<void>;
}

export function touch(row: Row) {
  row.updated_at = `v${Number(String(row.updated_at ?? 'v0').slice(1)) + 1}`;
}

export function withCallUpdates(builder: Record<string, unknown>, row: Row, options: FakeCallsOptions, onUpdate: (values: Row) => void) {
  const read = builder.maybeSingle as () => Promise<{ data: Row | null }>;
  // Como no banco: quem lê recebe uma cópia, não a linha viva.
  builder.maybeSingle = async () => structuredClone(await read());
  builder.update = (values: Row) => {
    const filters: Array<[string, unknown]> = [];
    const chain = {
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return chain;
      },
      select: async () => {
        await options.beforeUpdate?.();
        if (options.fails) return { data: null, error: { message: 'falhou' } };
        if (!filters.every(([column, value]) => row[column] === value)) return { data: [], error: null };
        onUpdate(values);
        Object.assign(row, values);
        touch(row);
        return { data: [{ id: row.id }], error: null };
      },
    };
    return chain;
  };
  return builder;
}
