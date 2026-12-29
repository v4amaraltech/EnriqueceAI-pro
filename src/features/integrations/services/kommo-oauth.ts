import { getAppUrl } from '@/lib/utils/app-url';

import type { CrmCredentials } from '../types/crm';

/** Authorize + code exchange always use the configured app URL (new host). */
export function kommoAuthorizeRedirectUri(appUrl: string = getAppUrl()): string {
  return `${appUrl.replace(/\/$/, '')}/api/auth/callback/kommo`;
}

/**
 * Token refresh: prefer the URI stored at connect/reconnect time, then the
 * cutover env override (old host), then the current app URL. KOMMO_REDIRECT_URI
 * must NOT be used for authorize — only for refreshing connections that still
 * hold the pre-cutover redirect_uri.
 */
export function kommoRefreshRedirectUri(
  credentials: Pick<CrmCredentials, 'redirect_uri'>,
  envRedirect: string | undefined = process.env.KOMMO_REDIRECT_URI,
  appUrl: string = getAppUrl(),
): string {
  return credentials.redirect_uri || envRedirect || kommoAuthorizeRedirectUri(appUrl);
}

/**
 * True when reconnect would bind a different Kommo account to the existing
 * mapping/pipeline defaults. Missing either side → cannot compare → allow.
 */
export function kommoAccountMismatch(
  existingSubdomain: string | undefined,
  incomingSubdomain: string | undefined,
): boolean {
  if (!existingSubdomain || !incomingSubdomain) return false;
  return existingSubdomain.toLowerCase() !== incomingSubdomain.toLowerCase();
}
