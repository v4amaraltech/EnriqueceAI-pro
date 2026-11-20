import { describe, expect, it } from 'vitest';

import { apolloPhonesOf, apolloPhoneTipo } from './apollo.service';

describe('apolloPhonesOf', () => {
  it('números diretos primeiro, telefone da sede por último como fixo', () => {
    expect(
      apolloPhonesOf({
        phone_numbers: [
          { raw_number: '+55 21 97598-0954', type: 'mobile' },
          { raw_number: '+55 21 3757-2329', type: 'work_hq' },
        ],
        sanitized_phone: '+5521975980954',
        organization: { name: 'M. Dias Branco', primary_phone: { number: '+55 85 4005-5500' }, phone: '+55 85 4005-5500' } as never,
      }),
    ).toEqual([
      { tipo: 'celular', numero: '+55 21 97598-0954' },
      { tipo: 'fixo', numero: '+55 21 3757-2329' },
      { tipo: 'fixo', numero: '+55 85 4005-5500' },
    ]);
  });

  it('pessoa sem número direto: fica só o da sede (caso dos 9 leads da v3 em 15/10)', () => {
    expect(
      apolloPhonesOf({
        phone_numbers: [],
        sanitized_phone: null,
        organization: { name: 'Panco', primary_phone: { number: '+55 11 2065-5000' } } as never,
      }),
    ).toEqual([{ tipo: 'fixo', numero: '+55 11 2065-5000' }]);
  });

  it('cai para organization.phone quando não há primary_phone', () => {
    expect(apolloPhonesOf({ phone_numbers: null, sanitized_phone: null, organization: { name: 'X', phone: '+55 11 4000-0000' } as never }))
      .toEqual([{ tipo: 'fixo', numero: '+55 11 4000-0000' }]);
  });

  it('deduplica pelos dígitos e ignora número curto/vazio', () => {
    expect(
      apolloPhonesOf({
        phone_numbers: [{ raw_number: '+55 11 98415-2840', type: 'mobile' }],
        sanitized_phone: '+5511984152840',
        organization: { name: 'X', phone: '  ', primary_phone: { number: '1234' } } as never,
      }),
    ).toEqual([{ tipo: 'celular', numero: '+55 11 98415-2840' }]);
  });

  it('nada em lugar nenhum: lista vazia', () => {
    expect(apolloPhonesOf({ phone_numbers: null, sanitized_phone: null, organization: null })).toEqual([]);
  });
});

describe('apolloPhoneTipo', () => {
  it('mobile (síncrono) e mobile_phone (webhook) viram celular; o resto é fixo', () => {
    expect(apolloPhoneTipo('mobile')).toBe('celular');
    expect(apolloPhoneTipo('mobile_phone')).toBe('celular');
    expect(apolloPhoneTipo('work_hq')).toBe('fixo');
    expect(apolloPhoneTipo(null)).toBe('fixo');
  });
});
