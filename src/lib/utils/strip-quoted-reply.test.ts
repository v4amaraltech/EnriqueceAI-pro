import { describe, expect, it } from 'vitest';

import { stripQuotedReply } from './strip-quoted-reply';

describe('stripQuotedReply', () => {
  it('corta a citação', () => {
    expect(stripQuotedReply('Pode ser terça.\n\nEm seg., 21 de set. de 2026, Ana escreveu:\n> texto')).toBe('Pode ser terça.');
  });
});
