/** Production default after the cutover from app.enriqueceai.com.br. */
export const DEFAULT_APP_URL = 'https://enriqueceai.v4companyamaral.com';

/** Canonical hostname after cutover — page visits on legacy hosts redirect here. */
export const CANONICAL_APP_HOST = 'enriqueceai.v4companyamaral.com';

/**
 * Hosts accepted during the domain transition. Keep the old hosts until
 * enriqueceai.com.br is fully retired — used by CL0 click-tracking redirects
 * and CSRF origin checks. Do NOT turn this into a wildcard allowlist.
 */
export const APP_TRANSITION_HOSTS = [
  'enriqueceai.v4companyamaral.com',
  'app.enriqueceai.com.br',
  'enriqueceai.com.br',
] as const;

/** Browser page hosts that should 307 to the canonical app URL (not /api). */
export const LEGACY_PAGE_HOSTS = [
  'app.enriqueceai.com.br',
  'enriqueceai.com.br',
] as const;

export function getAppUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.NODE_ENV === 'production') {
    return DEFAULT_APP_URL;
  }
  return 'http://localhost:3000';
}

export function isAllowedAppHost(host: string): boolean {
  return (APP_TRANSITION_HOSTS as readonly string[]).includes(host);
}

export function isLegacyPageHost(host: string): boolean {
  return (LEGACY_PAGE_HOSTS as readonly string[]).includes(host);
}

/**
 * Public hostname as seen by the client, behind Cloudflare/Coolify.
 * Prefer x-forwarded-host (first value); fall back to Host. Strips port.
 * Never invent a host — returns null when neither header is usable.
 */
export function getRequestPublicHost(headers: {
  get(name: string): string | null;
}): string | null {
  const forwarded = headers.get('x-forwarded-host');
  const raw = (forwarded?.split(',')[0]?.trim() || headers.get('host') || '').toLowerCase();
  if (!raw) return null;
  // Strip :port (and ignore IPv6 brackets — we only match known hostname literals).
  const host = raw.startsWith('[') ? raw : raw.split(':')[0]!;
  return host || null;
}

/** Origins allowed for same-origin / CSRF checks during the host cutover. */
export function getAllowedAppOrigins(): Set<string> {
  const origins = new Set<string>(
    APP_TRANSITION_HOSTS.map((host) => `https://${host}`),
  );
  try {
    origins.add(new URL(getAppUrl()).origin);
  } catch {
    // ignore malformed NEXT_PUBLIC_APP_URL — callers still have the fixed set
  }
  return origins;
}
