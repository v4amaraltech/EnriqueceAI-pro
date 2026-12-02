import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const DIR = join(process.cwd(), 'supabase/migrations');
/** O Postgres recusa repetição acima disto ("invalid repetition count(s)") só na hora de avaliar a expressão. */
const POSTGRES_MAX = 255;
/** Já aplicada com o defeito e corrigida em 20261202120000; migration antiga não se edita. */
const FIXED_LATER = new Set(['20261202100000_scheduled_activities_calendar_event_id.sql']);

/** Repetições `{n}`, `{n,}` ou `{n,m}` grandes demais, logo depois de `]`, `)`, `.` ou `\d`/`\w`/`\s`. */
function oversizedRepetitions(sql: string): string[] {
  const code = sql.replace(/--.*$/gm, '');
  return [...code.matchAll(/(?:\]|\)|\.|\\[dws])\{(\d+)(?:,(\d*))?\}/g)]
    .filter((m) => Number(m[1]) > POSTGRES_MAX || Number(m[2] || 0) > POSTGRES_MAX)
    .map((m) => m[0]);
}

describe('repetição de regex nas migrations', () => {
  it('reconhece o defeito e aceita o que o Postgres aceita', () => {
    expect(oversizedRepetitions("x ~ '^[a-v0-9]{5,1024}$'")).toHaveLength(1);
    expect(oversizedRepetitions("x ~ '\\d{300}' OR x ~ '(ab){256,}'")).toHaveLength(2);
    expect(oversizedRepetitions("x ~ '^[a-z]{2,255}$' AND y = '{500,1000}'::int[] -- [a]{999}")).toEqual([]);
  });

  it('nenhuma migration passa de 255', () => {
    const bad = readdirSync(DIR)
      .filter((file) => file.endsWith('.sql') && !FIXED_LATER.has(file))
      .flatMap((file) => oversizedRepetitions(readFileSync(join(DIR, file), 'utf8')).map((found) => `${file}: ${found}`));

    expect(bad).toEqual([]);
  });
});
