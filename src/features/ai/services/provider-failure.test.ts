import { describe, expect, it } from 'vitest';

import { providerFailure } from './provider-failure';

const SECRET = { apiKey: 'chave-de-teste-123', prompt: 'Resumo da ligação: a empresa fictícia pediu o material completo na sexta.' };
const body = (message: string, extra: object = {}) => JSON.stringify({ error: { message, ...extra } });

describe('providerFailure', () => {
  it('guarda o status e a mensagem curta', () => {
    expect(providerFailure(400, body('modelo inválido'), SECRET)).toBe('OpenRouter 400: modelo inválido');
  });

  it('ignora o resto do corpo', () => {
    const got = providerFailure(400, body('recusado', { metadata: { raw: 'conteúdo enviado', flagged_input: 'trecho' } }), SECRET);

    expect(got).toBe('OpenRouter 400: recusado');
  });

  it.each([['texto solto com eco do prompt'], [''], ['<html>erro</html>'], [JSON.stringify({ error: 'x' })]])('corpo sem error.message: só o status (%s)', (raw) => {
    expect(providerFailure(502, raw, SECRET)).toBe('OpenRouter 502');
  });

  it('mascara telefone, e-mail e documento', () => {
    const got = providerFailure(400, body('contato 11 90000-0000, pessoa@exemplo.test, doc 00.000.000/0000-00'), SECRET);

    expect(got).not.toMatch(/90000|exemplo\.test|00\.000/);
  });

  it('nunca traz a chave', () => {
    const got = providerFailure(401, body(`chave ${SECRET.apiKey} recusada; Bearer abc.def e sk-or-v1-abcdef123456`), SECRET);

    expect(got).not.toMatch(/chave-de-teste-123|abc\.def|abcdef123456/);
    expect(got).toContain('[chave]');
  });

  it('mensagem que repete o prompt é omitida', () => {
    const got = providerFailure(400, body('invalid input: A EMPRESA FICTÍCIA pediu   o material completo'), SECRET);

    expect(got).toBe('OpenRouter 400: mensagem do provedor omitida (repetia o conteúdo)');
  });

  it('total de no máximo 200 caracteres', () => {
    expect(providerFailure(400, body('z '.repeat(400)), SECRET)).toHaveLength(200);
  });
});
