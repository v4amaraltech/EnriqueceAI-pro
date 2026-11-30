// Evolution API helpers for Edge Functions

const EVOLUTION_API_URL = (Deno.env.get('EVOLUTION_API_URL') || '').replace(/\/+$/, '');
const EVOLUTION_API_KEY = Deno.env.get('EVOLUTION_API_KEY') || '';

type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Common headers for Evolution API requests */
function headers(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    apikey: EVOLUTION_API_KEY,
  };
}

/** Per-request timeout for Evolution API calls. The shared Evolution server is
 *  frequently overloaded and can hang indefinitely; without a bound, the whole
 *  connect chain (and the client's spinner) hangs forever. 8s is generous for a
 *  single call while keeping a stuck server from blocking the user. */
const EVOLUTION_TIMEOUT_MS = 8000;

/** Logout/delete need more headroom on the shared server — aborting at 8s was
 *  leaving zombie instances that the Evolution manager (and our purge) could
 *  not remove without a manual DB wipe. */
const EVOLUTION_LIFECYCLE_TIMEOUT_MS = 30_000;

/** Fingerprint for instances created by this app (ea_<org>[_<user>][_<suffix>]). */
export const APP_INSTANCE_NAME_RE =
  /^ea_[0-9a-f]{8}(?:_[0-9a-f]{8})?(?:_[0-9a-z]{1,8})?$/;

/** fetch() wrapped with an abort timeout so no single Evolution call can hang.
 *  On timeout, AbortSignal.timeout throws → the caller's try/catch turns it into
 *  a normal { ok: false } result (or [] / false for the tolerant helpers). */
function evoFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs = EVOLUTION_TIMEOUT_MS,
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

/** Generate an instance name from an org ID and optional user ID.
 *  When retry=true, appends a short timestamp suffix to avoid "already in use" conflicts.
 */
export function generateInstanceName(orgId: string, userId?: string, retry = false): string {
  const orgShort = orgId.replace(/-/g, '').slice(0, 8);
  const suffix = retry ? `_${Date.now().toString(36).slice(-4)}` : '';
  if (userId) {
    const userShort = userId.replace(/-/g, '').slice(0, 8);
    return `ea_${orgShort}_${userShort}${suffix}`;
  }
  return `ea_${orgShort}${suffix}`;
}

// ---------------------------------------------------------------------------
// Instance lifecycle
// ---------------------------------------------------------------------------

/** Create a new instance in Evolution API */
export async function createInstance(
  instanceName: string,
  webhookUrl: string,
  webhookSecret: string,
): Promise<ApiResult<{ instance: Record<string, unknown>; qrcode?: { base64?: string } }>> {
  try {
    const res = await evoFetch(`${EVOLUTION_API_URL}/instance/create`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        instanceName,
        integration: 'WHATSAPP-BAILEYS',
        qrcode: true,
        webhook: {
          url: webhookUrl,
          headers: { 'X-EVOLUTION-SECRET': webhookSecret },
          byEvents: false,
          // false: com true a mídia vem embutida no evento (dezenas de MB) e a Edge estoura a memória.
          // Não afeta o QR code. Só vale para instância criada a partir daqui.
          base64: false,
          events: [
            'CONNECTION_UPDATE',
            'QRCODE_UPDATED',
            'MESSAGES_UPSERT',
            'MESSAGES_UPDATE',
          ],
        },
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Evolution API ${res.status}: ${body}` };
    }

    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Request a QR code / connect for an existing instance */
export async function connectInstance(
  instanceName: string,
): Promise<ApiResult<{ base64?: string; code?: string }>> {
  try {
    const res = await evoFetch(`${EVOLUTION_API_URL}/instance/connect/${instanceName}`, {
      method: 'GET',
      headers: headers(),
    });

    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Evolution API ${res.status}: ${body}` };
    }

    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Get the current connection state from Evolution */
export async function getConnectionState(
  instanceName: string,
): Promise<ApiResult<{ instance: { state: string; [key: string]: unknown } }>> {
  try {
    const res = await evoFetch(`${EVOLUTION_API_URL}/instance/connectionState/${instanceName}`, {
      method: 'GET',
      headers: headers(),
    });

    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Evolution API ${res.status}: ${body}` };
    }

    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Fetch instance details */
export async function fetchInstance(
  instanceName: string,
): Promise<ApiResult<Record<string, unknown>>> {
  try {
    const res = await evoFetch(`${EVOLUTION_API_URL}/instance/fetchInstances?instanceName=${instanceName}`, {
      method: 'GET',
      headers: headers(),
    });

    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Evolution API ${res.status}: ${body}` };
    }

    const data = await res.json();
    return { ok: true, data: Array.isArray(data) ? data[0] : data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** List every instance name currently registered in Evolution. Tolerates the
 *  different response shapes across Evolution versions (v2 returns
 *  `[{ name, ... }]`, older builds return `[{ instance: { instanceName } }]`).
 *  Returns an empty array on any failure so callers can degrade gracefully. */
export async function listInstanceNames(): Promise<string[]> {
  try {
    const res = await evoFetch(`${EVOLUTION_API_URL}/instance/fetchInstances`, {
      method: 'GET',
      headers: headers(),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const arr = Array.isArray(data) ? data : [];
    return arr
      .map((it: Record<string, unknown>) => {
        const inst = it?.instance as Record<string, unknown> | undefined;
        return (it?.name ?? inst?.instanceName ?? inst?.name ?? it?.instanceName) as unknown;
      })
      .filter((n: unknown): n is string => typeof n === 'string' && n.length > 0);
  } catch {
    return [];
  }
}

/** Restart an instance */
export async function restartInstance(
  instanceName: string,
): Promise<ApiResult<Record<string, unknown>>> {
  try {
    const res = await evoFetch(`${EVOLUTION_API_URL}/instance/restart/${instanceName}`, {
      method: 'PUT',
      headers: headers(),
    });

    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Evolution API ${res.status}: ${body}` };
    }

    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Delete an instance from Evolution API */
export async function deleteInstance(
  instanceName: string,
): Promise<ApiResult<Record<string, unknown>>> {
  try {
    const res = await evoFetch(
      `${EVOLUTION_API_URL}/instance/delete/${instanceName}`,
      { method: 'DELETE', headers: headers() },
      EVOLUTION_LIFECYCLE_TIMEOUT_MS,
    );

    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Evolution API ${res.status}: ${body}` };
    }

    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Logout/disconnect an instance from Evolution API */
export async function logoutInstance(
  instanceName: string,
): Promise<ApiResult<Record<string, unknown>>> {
  try {
    const res = await evoFetch(
      `${EVOLUTION_API_URL}/instance/logout/${instanceName}`,
      { method: 'DELETE', headers: headers() },
      EVOLUTION_LIFECYCLE_TIMEOUT_MS,
    );

    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Evolution API ${res.status}: ${body}` };
    }

    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Verified removal of an instance: logout, delete, then CONFIRM it is actually
 *  gone. The shared Evolution server frequently reports delete success while the
 *  instance keeps lingering (and CONNECTED) in the manager, so a single delete
 *  call is not trustworthy. Retries up to `attempts` times with a short pause.
 *  Returns true only when absence is confirmed. */
export async function purgeInstance(instanceName: string, attempts = 3): Promise<boolean> {
  const stillPresent = async (): Promise<boolean> => {
    const check = await fetchInstance(instanceName);
    if (!check.ok) return false; // can't fetch → assume our delete took effect
    const data = check.data as Record<string, unknown> | undefined;
    return !!data && Object.keys(data).length > 0;
  };

  for (let i = 0; i < attempts; i++) {
    // Always run both steps even if logout fails — Evolution's delete handler
    // used to abort when logout threw, leaving zombies in waInstances memory.
    await logoutInstance(instanceName);
    await deleteInstance(instanceName);
    if (!(await stillPresent())) return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return !(await stillPresent());
}

/** Check if Evolution API is healthy */
export async function checkHealth(): Promise<boolean> {
  try {
    const res = await evoFetch(`${EVOLUTION_API_URL}/instance/fetchInstances`, {
      method: 'GET',
      headers: headers(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Normalize Evolution state strings to our DB status enum */
export function normalizeConnectionState(
  state: string,
): 'connecting' | 'connected' | 'disconnected' | 'error' {
  const s = (state || '').toLowerCase();
  if (s === 'open' || s === 'connected') return 'connected';
  if (s === 'connecting' || s === 'qr') return 'connecting';
  if (s === 'close' || s === 'disconnected') return 'disconnected';
  return 'error';
}

/** Try to extract a phone number from various Evolution payloads. Different
 *  Evolution versions/events expose the WhatsApp ID under different keys —
 *  `instance.owner`, `instance.ownerJid`, `data.instance.ownerJid`, `data.wuid`,
 *  `data.user.id`, the root `ownerJid` (returned by /instance/fetchInstances),
 *  etc. — all in the JID format `5511999999999@s.whatsapp.net`. */
export function extractPhoneFromPayload(payload: Record<string, unknown>): string | null {
  const candidates: unknown[] = [
    // Root-level fields (e.g. /instance/fetchInstances response: { ownerJid, name, ... })
    (payload as { ownerJid?: string })?.ownerJid,
    (payload as { owner?: string })?.owner,
    (payload as { wuid?: string })?.wuid,
    // Nested under `instance` (older webhook payloads)
    (payload as { instance?: { owner?: string } })?.instance?.owner,
    (payload as { instance?: { ownerJid?: string } })?.instance?.ownerJid,
    (payload as { instance?: { wuid?: string } })?.instance?.wuid,
    // Nested under `data` (newer webhook envelope)
    (payload as { data?: { instance?: { owner?: string; ownerJid?: string; wuid?: string } } })?.data?.instance?.owner,
    (payload as { data?: { instance?: { ownerJid?: string } } })?.data?.instance?.ownerJid,
    (payload as { data?: { instance?: { wuid?: string } } })?.data?.instance?.wuid,
    (payload as { data?: { wuid?: string } })?.data?.wuid,
    (payload as { data?: { ownerJid?: string } })?.data?.ownerJid,
    (payload as { data?: { user?: { id?: string } } })?.data?.user?.id,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate) {
      const match = candidate.match(/^(\d+)/); // strip @s.whatsapp.net or :device suffix
      if (match) return match[1]!;
    }
  }

  // Direct phone field
  const phone =
    (payload as { phone?: string })?.phone ||
    (payload as { data?: { phone?: string } })?.data?.phone;
  if (typeof phone === 'string' && phone) return phone;

  return null;
}
