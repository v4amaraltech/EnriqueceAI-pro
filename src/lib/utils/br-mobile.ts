/** Celular brasileiro em dígitos (55 + DDD + 9 + 8 dígitos) ou null. Fixo e número estrangeiro → null. */
export function celularBr(bruto: unknown): string | null {
  let d = String(bruto ?? '').replace(/\D/g, '');
  if (d.length === 11) d = `55${d}`;
  if (d.length !== 13 || !d.startsWith('55')) return null;
  const ddd = Number(d.slice(2, 4));
  if (ddd < 11 || ddd > 99) return null;
  return d[4] === '9' ? d : null;
}

/** Primeiro celular entre o telefone principal e a lista `phones` do lead. */
export function escolherCelular(telefone: unknown, phones: unknown): string | null {
  const lista = Array.isArray(phones) ? phones : [];
  const candidatos = [telefone, ...lista.map((p) => (p && typeof p === 'object' ? (p as Record<string, unknown>).numero : p))];
  for (const c of candidatos) {
    const cel = celularBr(c);
    if (cel) return cel;
  }
  return null;
}
