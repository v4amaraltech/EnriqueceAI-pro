import { describe, expect, it } from 'vitest';

import { pickLeadInsights } from './lead-card-insights';

const FIELDS = [
  { id: 'f-op', field_name: 'Oportunidades' },
  { id: 'f-tier', field_name: ' TIER: ' },
  { id: 'f-fat', field_name: 'faturamento do ultimo  mes' },
  { id: 'f-gap', field_name: 'Gaps da ligação' },
  { id: 'f-broker', field_name: 'Faturamento Broker' },
];

describe('pickLeadInsights', () => {
  it('acha pelo nome (sem caixa, acento ou espaço sobrando) e mantém a ordem do cartão', () => {
    const got = pickLeadInsights(FIELDS, { 'f-op': 'Site novo', 'f-tier': 'Tier B', 'f-fat': 150000, 'f-gap': ' Sem funil ', 'f-broker': 'não é este' });

    expect(got).toEqual([
      { id: 'tier', label: 'Tier', value: 'Tier B' },
      { id: 'faturamento', label: 'Faturamento (último mês)', value: '150000' },
      { id: 'gaps', label: 'Gaps da ligação', value: 'Sem funil' },
      { id: 'oportunidades', label: 'Oportunidades', value: 'Site novo' },
    ]);
  });

  it('só o que existe: vazio, só espaço, objeto, campo ausente ou lead sem valores não entram', () => {
    expect(pickLeadInsights(FIELDS, { 'f-op': '', 'f-tier': '   ', 'f-gap': { a: 1 } })).toEqual([]);
    expect(pickLeadInsights([], { 'f-tier': 'Tier B' })).toEqual([]);
    expect(pickLeadInsights(FIELDS, null)).toEqual([]);
  });

  it('campo de moeda leva o valor como veio; os outros tipos, não', () => {
    const fields = [{ id: 'f', field_name: 'Faturamento do último mês', field_type: 'currency' }];

    expect(pickLeadInsights(fields, { f: 150000 })[0]?.amount).toBe(150000);
    expect(pickLeadInsights(fields, { f: '15000000' })[0]?.amount).toBe('15000000');
    expect(pickLeadInsights(fields, { f: '1094.4' })[0]?.amount).toBe('1094.4');
    expect(pickLeadInsights(fields, { f: '150.000,00' })[0]).not.toHaveProperty('amount');
    expect(pickLeadInsights(fields, { f: 'uns 50 mil' })[0]).not.toHaveProperty('amount');
    expect(pickLeadInsights(fields, { f: '  ' })).toEqual([]);
    expect(pickLeadInsights([{ ...fields[0]!, field_type: 'number' }], { f: 150000 })[0]).not.toHaveProperty('amount');
  });

  it('campos repetidos com o mesmo nome: usa o primeiro preenchido', () => {
    const got = pickLeadInsights([{ id: 'a', field_name: 'Tier' }, { id: 'b', field_name: 'tier' }], { b: 'Tier C' });

    expect(got).toEqual([{ id: 'tier', label: 'Tier', value: 'Tier C' }]);
  });
});
