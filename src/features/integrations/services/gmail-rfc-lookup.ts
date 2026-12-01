const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const TIMEOUT_MS = 20_000;

async function gmailGet<T>(token: string, path: string): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const res = await fetch(`${GMAIL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return { ok: false, status: res.status, error: await res.text().catch(() => `HTTP ${res.status}`) };
  return { ok: true, data: (await res.json()) as T };
}

/** Conciliação de envio: procura a mensagem pelo Message-ID gerado antes do envio. */
export async function findMessageByRfcId(token: string, rfcMessageId: string): Promise<string | null> {
  const clean = rfcMessageId.replace(/^<|>$/g, '');
  const q = new URLSearchParams({ q: `rfc822msgid:${clean}`, maxResults: '1' });
  const r = await gmailGet<{ messages?: Array<{ id: string }> }>(token, `/messages?${q.toString()}`);
  if (!r.ok) throw new Error(`messages.list(rfc822msgid) ${r.status}: ${r.error}`);
  return r.data.messages?.[0]?.id ?? null;
}
