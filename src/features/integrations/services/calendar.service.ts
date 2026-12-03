import { decrypt, encrypt } from '@/lib/security/encryption';
import { from } from '@/lib/supabase/from';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service';

import {
  CALENDAR_EVENT_FIELDS,
  isCalendarAccessDeniedError,
  isInsufficientCalendarScopeError,
  type GoogleCalendarEventItem,
} from '@/features/closer-calendar/events';

import { GOOGLE_TOKEN_URL } from '../constants/oauth-endpoints';

const GCAL_API = 'https://www.googleapis.com/calendar/v3';

function getGcalClientId() {
  return process.env.GCAL_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID ?? '';
}
function getGcalClientSecret() {
  return process.env.GCAL_CLIENT_SECRET ?? process.env.GOOGLE_CLIENT_SECRET ?? '';
}

export interface CalendarConnectionTokens {
  id: string;
  access_token_encrypted: string;
  refresh_token_encrypted: string;
  token_expires_at: string;
  calendar_email: string;
}

interface GCalEvent {
  id: string;
  htmlLink: string;
  hangoutLink?: string;
  status: string;
  summary: string;
  start: { dateTime: string };
  end: { dateTime: string };
}

interface FreeBusyCalendar {
  busy: Array<{ start: string; end: string }>;
}

interface FreeBusyResponse {
  calendars: Record<string, FreeBusyCalendar>;
}

export interface CreateEventInput {
  title: string;
  description?: string;
  startTime: string; // ISO 8601
  endTime: string; // ISO 8601
  attendeeEmails?: string[];
  generateMeetLink?: boolean;
  closerId?: string;
  /** BDR-4: id determinístico fornecido pelo cliente (idempotência). 409 = já existe → conferir. */
  eventId?: string;
  /** BDR-4: propriedades privadas (ex.: meeting_request_id) para conferir pertencimento. */
  extendedProperties?: Record<string, string>;
  /**
   * Quem o Google avisa por e-mail ao criar/alterar. Padrão `'all'` (reunião: o lead convidado recebe o convite).
   * `'none'` para eventos só do SDR (retorno agendado): nunca avisa ninguém.
   */
  sendUpdates?: 'all' | 'none';
}

/** BDR-4: o Google já tem um evento com este id — quem chamou precisa conferir se é o mesmo. */
export class CalendarConflictError extends Error {
  constructor(public readonly eventId: string) {
    super(`Já existe um evento com o id ${eventId}`);
    this.name = 'CalendarConflict';
  }
}

export interface CalendarEvent {
  id: string;
  htmlLink: string;
  meetLink: string | null;
  summary: string;
  startTime: string;
  endTime: string;
}

export interface BusySlot {
  start: string;
  end: string;
}

/**
 * Thrown when a Google Calendar event we still track no longer exists (the API
 * answers 404 Not Found or 410 Gone — e.g. it was deleted directly in Google).
 * Callers can catch this to recreate the event instead of failing the whole
 * operation, so a reschedule still lands on the calendar.
 */
export class CalendarEventGoneError extends Error {
  constructor(eventId: string) {
    super(`Evento de calendário não existe mais: ${eventId}`);
    this.name = 'CalendarEventGone';
  }
}

async function ensureValidToken(connection: CalendarConnectionTokens): Promise<string> {
  const expiresAt = new Date(connection.token_expires_at);
  const now = new Date();

  // If token still valid (with 5-min buffer), return decrypted token
  if (expiresAt.getTime() - now.getTime() > 5 * 60 * 1000) {
    return decrypt(connection.access_token_encrypted);
  }

  // Check if refresh token exists
  if (!connection.refresh_token_encrypted) {
    console.error(`[gcal] No refresh token for connection ${connection.id} — user must reconnect`);
    const serviceClient = createServiceRoleClient();
    await from(serviceClient, 'calendar_connections')
      .update({ status: 'error' } as Record<string, unknown>)
      .eq('id', connection.id);
    const err = new Error('Google Calendar desconectado. Reconecte em Configurações > Integrações.');
    err.name = 'GCalTokenExpired';
    throw err;
  }

  // Refresh the token
  const clientId = getGcalClientId();
  const clientSecret = getGcalClientSecret();

  let refreshToken: string;
  try {
    refreshToken = decrypt(connection.refresh_token_encrypted);
  } catch (decryptErr) {
    console.error(`[gcal] Failed to decrypt refresh token for connection ${connection.id}:`, decryptErr);
    const serviceClient = createServiceRoleClient();
    await from(serviceClient, 'calendar_connections')
      .update({ status: 'error' } as Record<string, unknown>)
      .eq('id', connection.id);
    const err = new Error('A conexão com o Google expirou. Reconecte em Configurações > Integrações.');
    err.name = 'GCalTokenExpired';
    throw err;
  }

  if (!refreshToken) {
    console.error(`[gcal] Empty refresh token after decrypt for connection ${connection.id}`);
    const serviceClient = createServiceRoleClient();
    await from(serviceClient, 'calendar_connections')
      .update({ status: 'error' } as Record<string, unknown>)
      .eq('id', connection.id);
    const err = new Error('Google Calendar desconectado. Reconecte em Configurações > Integrações.');
    err.name = 'GCalTokenExpired';
    throw err;
  }

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => 'unknown');
    console.error(
      `[gcal] Token refresh failed (HTTP ${response.status}) for connection ${connection.id}:`,
      errorBody,
    );

    const serviceClient = createServiceRoleClient();

    // Recovery: try the Gmail connection's refresh token (unified OAuth — same Google account).
    // This handles drift between gmail_connections and calendar_connections refresh tokens.
    const { data: calConn } = (await from(serviceClient, 'calendar_connections')
      .select('user_id, org_id')
      .eq('id', connection.id)
      .maybeSingle()) as { data: { user_id: string; org_id: string } | null };

    if (calConn) {
      const { data: gmailConn } = (await from(serviceClient, 'gmail_connections')
        .select('refresh_token_encrypted')
        .eq('user_id', calConn.user_id)
        .eq('org_id', calConn.org_id)
        .maybeSingle()) as { data: { refresh_token_encrypted: string } | null };

      const gmailToken = gmailConn?.refresh_token_encrypted;
      if (gmailToken && gmailToken !== connection.refresh_token_encrypted) {
        try {
          const recoveredRefreshToken = decrypt(gmailToken);
          const retryResponse = await fetch(GOOGLE_TOKEN_URL, {
            method: 'POST',
            signal: AbortSignal.timeout(10_000),
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: clientId,
              client_secret: clientSecret,
              refresh_token: recoveredRefreshToken,
              grant_type: 'refresh_token',
            }),
          });
          if (retryResponse.ok) {
            const recoveredTokens = (await retryResponse.json()) as { access_token: string; expires_in: number };
            const newExpiresAt = new Date(Date.now() + recoveredTokens.expires_in * 1000).toISOString();
            await from(serviceClient, 'calendar_connections')
              .update({
                access_token_encrypted: encrypt(recoveredTokens.access_token),
                refresh_token_encrypted: gmailToken,
                token_expires_at: newExpiresAt,
                status: 'connected',
              } as Record<string, unknown>)
              .eq('id', connection.id);
            console.warn('[gcal] Recovered token via gmail_connections sync');
            return recoveredTokens.access_token;
          }
        } catch (e) {
          console.warn('[gcal] Recovery via gmail_connections failed:', e);
        }
      }
    }

    await from(serviceClient, 'calendar_connections')
      .update({ status: 'error' } as Record<string, unknown>)
      .eq('id', connection.id);

    const err = new Error(
      'Sessão do Google Calendar expirada. Reconecte em Configurações > Integrações.',
    );
    err.name = 'GCalTokenExpired';
    throw err;
  }

  const tokens = (await response.json()) as {
    access_token: string;
    expires_in: number;
  };

  const newExpiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();

  // Update stored token (encrypted)
  const supabase = await createServerSupabaseClient();
  await from(supabase, 'calendar_connections')
    .update({
      access_token_encrypted: encrypt(tokens.access_token),
      token_expires_at: newExpiresAt,
      status: 'connected',
    } as Record<string, unknown>)
    .eq('id', connection.id);

  return tokens.access_token;
}

export async function getCalendarConnection(
  userId: string,
  orgId: string,
): Promise<CalendarConnectionTokens | null> {
  const supabase = await createServerSupabaseClient();

  // Include 'error' status — ensureValidToken will attempt auto-refresh
  const { data } = (await from(supabase, 'calendar_connections')
    .select('id, access_token_encrypted, refresh_token_encrypted, token_expires_at, calendar_email')
    .eq('org_id', orgId)
    .eq('user_id', userId)
    .in('status', ['connected', 'error'])
    .maybeSingle()) as { data: CalendarConnectionTokens | null };

  return data;
}

export async function createCalendarEvent(
  connection: CalendarConnectionTokens,
  input: CreateEventInput,
): Promise<CalendarEvent> {
  const accessToken = await ensureValidToken(connection);

  const event: Record<string, unknown> = {
    summary: input.title,
    description: input.description ?? '',
    start: { dateTime: input.startTime, timeZone: 'America/Sao_Paulo' },
    end: { dateTime: input.endTime, timeZone: 'America/Sao_Paulo' },
  };

  if (input.attendeeEmails && input.attendeeEmails.length > 0) {
    event.attendees = input.attendeeEmails.map((email) => ({ email }));
  }

  if (input.generateMeetLink) {
    event.conferenceData = {
      createRequest: {
        requestId: `enriqueceai-${Date.now()}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  if (input.eventId) event.id = input.eventId;
  if (input.extendedProperties) event.extendedProperties = { private: input.extendedProperties };

  const sendUpdates = input.sendUpdates ?? 'all';
  const params = input.generateMeetLink ? `?conferenceDataVersion=1&sendUpdates=${sendUpdates}` : `?sendUpdates=${sendUpdates}`;

  const response = await fetch(
    `${GCAL_API}/calendars/primary/events${params}`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(event),
    },
  );

  if (!response.ok) {
    if (response.status === 409 && input.eventId) throw new CalendarConflictError(input.eventId);
    const errorText = await response.text();
    throw new Error(`Erro ao criar evento: ${errorText}`);
  }

  const created = (await response.json()) as GCalEvent;

  return {
    id: created.id,
    htmlLink: created.htmlLink,
    meetLink: created.hangoutLink ?? null,
    summary: created.summary,
    startTime: created.start.dateTime,
    endTime: created.end.dateTime,
  };
}

export interface DeleteEventOptions {
  /** Padrão `'all'` (reunião). `'none'` para evento sem convidados (retorno agendado). */
  sendUpdates?: 'all' | 'none';
  /** `true`: 404 (evento que não existe mais) conta como sucesso. Padrão `false`: 404 continua sendo erro, como antes. */
  notFoundOk?: boolean;
}

export async function deleteCalendarEvent(
  connection: CalendarConnectionTokens,
  eventId: string,
  options: DeleteEventOptions = {},
): Promise<void> {
  const accessToken = await ensureValidToken(connection);

  const response = await fetch(
    `${GCAL_API}/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=${options.sendUpdates ?? 'all'}`,
    {
      method: 'DELETE',
      signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  // 204 = success, 410 = already deleted (treat as success); 404 só quando o chamador pede (`notFoundOk`)
  if (!response.ok && response.status !== 410 && !(options.notFoundOk && response.status === 404)) {
    const errorText = await response.text();
    throw new Error(`Erro ao excluir evento: ${errorText}`);
  }
}

export async function updateCalendarEvent(
  connection: CalendarConnectionTokens,
  eventId: string,
  input: CreateEventInput,
): Promise<CalendarEvent> {
  const accessToken = await ensureValidToken(connection);

  const event: Record<string, unknown> = {
    summary: input.title,
    description: input.description ?? '',
    start: { dateTime: input.startTime, timeZone: 'America/Sao_Paulo' },
    end: { dateTime: input.endTime, timeZone: 'America/Sao_Paulo' },
  };

  if (input.attendeeEmails && input.attendeeEmails.length > 0) {
    event.attendees = input.attendeeEmails.map((email) => ({ email }));
  }

  // For updates, don't send conferenceData.createRequest — it causes 400 if a Meet link already exists.
  // The existing conference is preserved automatically by Google Calendar on PATCH.
  const params = `?sendUpdates=${input.sendUpdates ?? 'all'}`;

  const response = await fetch(
    `${GCAL_API}/calendars/primary/events/${encodeURIComponent(eventId)}${params}`,
    {
      method: 'PATCH',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(event),
    },
  );

  if (!response.ok) {
    // 404/410 → the tracked event is gone. Surface a typed error so the caller
    // can recreate it instead of leaving the reschedule stranded.
    if (response.status === 404 || response.status === 410) {
      throw new CalendarEventGoneError(eventId);
    }
    const errorText = await response.text();
    throw new Error(`Erro ao atualizar evento: ${errorText}`);
  }

  const updated = (await response.json()) as GCalEvent;

  // An event deleted directly in Google Calendar is NOT a 404 here: a PATCH
  // against it still returns HTTP 200, but the resource comes back with
  // status "cancelled" — the new time is applied to a tombstone that never
  // renders on anyone's calendar. (This is exactly how Ismael's rescheduled
  // meeting vanished: he deleted the event in Google, then hit "Reagendar".)
  // Treat it as gone so the caller recreates a fresh, confirmed event instead
  // of silently reporting success.
  if (updated.status === 'cancelled') {
    throw new CalendarEventGoneError(eventId);
  }

  return {
    id: updated.id,
    htmlLink: updated.htmlLink,
    meetLink: updated.hangoutLink ?? null,
    summary: updated.summary,
    startTime: updated.start.dateTime,
    endTime: updated.end.dateTime,
  };
}

export async function checkFreeBusy(
  connection: CalendarConnectionTokens,
  timeMin: string,
  timeMax: string,
): Promise<BusySlot[]> {
  const accessToken = await ensureValidToken(connection);

  const response = await fetch(`${GCAL_API}/freeBusy`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      timeMin,
      timeMax,
      timeZone: 'America/Sao_Paulo',
      items: [{ id: connection.calendar_email }],
    }),
  });

  if (!response.ok) {
    throw new Error('Erro ao verificar disponibilidade');
  }

  const data = (await response.json()) as FreeBusyResponse;
  const calendarBusy = data.calendars[connection.calendar_email];

  return calendarBusy?.busy ?? [];
}

export interface FreeBusyCalendarPayload {
  busy?: BusySlot[];
  errors?: Array<{ reason?: string; domain?: string }>;
}

/**
 * freeBusy de calendários arbitrários. Não converte erro em lista vazia:
 * `errors` (notFound incluso) volta no calendário pedido. HTTP não-ok lança.
 */
export async function queryFreeBusyWithToken(
  accessToken: string,
  timeMin: string,
  timeMax: string,
  calendarIds: string[],
): Promise<Record<string, FreeBusyCalendarPayload>> {
  const response = await fetch(`${GCAL_API}/freeBusy`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      timeMin,
      timeMax,
      timeZone: 'America/Sao_Paulo',
      items: calendarIds.map((id) => ({ id })),
    }),
  });

  if (!response.ok) {
    throw new Error('Erro ao verificar disponibilidade');
  }

  const data = (await response.json()) as { calendars?: Record<string, FreeBusyCalendarPayload> };
  return data.calendars ?? {};
}

export async function queryFreeBusy(
  connection: CalendarConnectionTokens,
  timeMin: string,
  timeMax: string,
  calendarIds: string[],
): Promise<Record<string, FreeBusyCalendarPayload>> {
  const accessToken = await ensureValidToken(connection);
  return queryFreeBusyWithToken(accessToken, timeMin, timeMax, calendarIds);
}

export type CalendarEventsErrorKind = 'insufficient_scope' | 'no_access' | 'failed';

/** Falha do events.list já classificada. Não carrega token nem corpo da resposta. */
export class CalendarEventsError extends Error {
  constructor(
    public readonly kind: CalendarEventsErrorKind,
    public readonly status: number | null,
  ) {
    super(`events.list falhou (${kind}${status ? `, HTTP ${status}` : ''})`);
    this.name = 'CalendarEventsError';
  }
}

/** Teto de páginas do events.list. Uma semana raramente passa de uma página. */
export const CALENDAR_EVENTS_MAX_PAGES = 10;

/**
 * Eventos de um calendário na janela, já expandidos (singleEvents). Pede só
 * os campos que a grade usa. Erro HTTP vira CalendarEventsError, com o tipo
 * (escopo, sem acesso ou falha genérica) para quem chamou decidir o fallback.
 */
export async function listCalendarEventsWithToken(
  accessToken: string,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<GoogleCalendarEventItem[]> {
  const items: GoogleCalendarEventItem[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < CALENDAR_EVENTS_MAX_PAGES; page++) {
    const params = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      timeMin,
      timeMax,
      timeZone: 'America/Sao_Paulo',
      maxResults: '250',
      fields: CALENDAR_EVENT_FIELDS,
    });
    if (pageToken) params.set('pageToken', pageToken);
    let response: Response;
    try {
      response = await fetch(`${GCAL_API}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`, {
        signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      throw new CalendarEventsError('failed', null);
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      if (isInsufficientCalendarScopeError(response.status, body)) {
        throw new CalendarEventsError('insufficient_scope', response.status);
      }
      if (isCalendarAccessDeniedError(response.status, body)) {
        throw new CalendarEventsError('no_access', response.status);
      }
      throw new CalendarEventsError('failed', response.status);
    }
    const data = (await response.json()) as { items?: GoogleCalendarEventItem[]; nextPageToken?: string };
    items.push(...(data.items ?? []));
    pageToken = data.nextPageToken || undefined;
    if (!pageToken) return items;
  }
  // Lista incompleta deixaria horário ocupado parecer livre. Quem chama cai no freeBusy.
  console.warn(`[gcal] events.list passou do teto de ${CALENDAR_EVENTS_MAX_PAGES} páginas`);
  throw new CalendarEventsError('failed', null);
}

export async function listCalendarEvents(
  connection: CalendarConnectionTokens,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<GoogleCalendarEventItem[]> {
  const accessToken = await ensureValidToken(connection);
  return listCalendarEventsWithToken(accessToken, calendarId, timeMin, timeMax);
}

// ─── BDR-4 ───────────────────────────────────────────────────────────────────

export interface CalendarEventDetail extends CalendarEvent {
  status: string;
  attendees: string[];
  extendedProperties: Record<string, string>;
}

/** Lê um evento (null em 404/410). Usado para conferir 409 e para conciliar alterações externas. */
export async function getCalendarEvent(
  connection: CalendarConnectionTokens,
  eventId: string,
): Promise<CalendarEventDetail | null> {
  const accessToken = await ensureValidToken(connection);
  const response = await fetch(`${GCAL_API}/calendars/primary/events/${encodeURIComponent(eventId)}`, {
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error(`Erro ao ler evento: ${await response.text()}`);
  const ev = (await response.json()) as GCalEvent & {
    attendees?: Array<{ email?: string }>;
    extendedProperties?: { private?: Record<string, string> };
    start: { dateTime?: string; date?: string };
    end: { dateTime?: string; date?: string };
  };
  return {
    id: ev.id,
    htmlLink: ev.htmlLink,
    meetLink: ev.hangoutLink ?? null,
    summary: ev.summary,
    startTime: ev.start.dateTime ?? ev.start.date ?? '',
    endTime: ev.end.dateTime ?? ev.end.date ?? '',
    status: ev.status,
    attendees: (ev.attendees ?? []).map((a) => (a.email ?? '').toLowerCase()).filter(Boolean),
    extendedProperties: ev.extendedProperties?.private ?? {},
  };
}

/** Conexão do closer com um client já criado (service role em crons/rotas de API). */
export async function getCalendarConnectionWith(
  supabase: import('@supabase/supabase-js').SupabaseClient,
  userId: string,
  orgId: string,
): Promise<CalendarConnectionTokens | null> {
  const { data } = (await from(supabase, 'calendar_connections')
    .select('id, access_token_encrypted, refresh_token_encrypted, token_expires_at, calendar_email')
    .eq('org_id', orgId)
    .eq('user_id', userId)
    .in('status', ['connected', 'error'])
    .maybeSingle()) as { data: CalendarConnectionTokens | null };
  return data;
}
