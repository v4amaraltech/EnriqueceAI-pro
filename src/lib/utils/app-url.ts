/** Production default after the cutover from app.enriqueceai.com.br. */
export const DEFAULT_APP_URL = 'https://enriqueceai.v4companyamaral.com';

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
