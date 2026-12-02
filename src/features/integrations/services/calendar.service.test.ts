import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_MEETING_INVITE_DESCRIPTION } from '../meeting-invite-description';
import { CalendarEventGoneError, checkFreeBusy, createCalendarEvent, deleteCalendarEvent, queryFreeBusy, updateCalendarEvent } from './calendar.service';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: () => ({
      update: () => ({ eq: () => ({}) }),
    }),
  })),
}));

vi.mock('@/lib/supabase/service', () => ({
  createServiceRoleClient: vi.fn(() => ({
    from: () => ({
      update: () => ({ eq: () => ({}) }),
    }),
  })),
}));

describe('calendar.service', () => {
  const mockConnection = {
    id: 'cal-1',
    access_token_encrypted: 'test-token',
    refresh_token_encrypted: 'test-refresh',
    token_expires_at: new Date(Date.now() + 3600000).toISOString(),
    calendar_email: 'user@gmail.com',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GCAL_CLIENT_ID = 'test-client-id';
    process.env.GCAL_CLIENT_SECRET = 'test-client-secret';
  });

  describe('createCalendarEvent', () => {
    it('should create event with meet link', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'event-123',
          htmlLink: 'https://calendar.google.com/event/123',
          hangoutLink: 'https://meet.google.com/abc-def-ghi',
          status: 'confirmed',
          summary: 'Test Meeting',
          start: { dateTime: '2026-02-20T09:00:00-03:00' },
          end: { dateTime: '2026-02-20T09:30:00-03:00' },
        }),
      });

      const result = await createCalendarEvent(mockConnection, {
        title: 'Test Meeting',
        description: 'Test description',
        startTime: '2026-02-20T12:00:00Z',
        endTime: '2026-02-20T12:30:00Z',
        attendeeEmails: ['lead@example.com'],
        generateMeetLink: true,
      });

      expect(result.id).toBe('event-123');
      expect(result.meetLink).toBe('https://meet.google.com/abc-def-ghi');
      expect(result.summary).toBe('Test Meeting');
    });

    it('should create event without meet link', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'event-456',
          htmlLink: 'https://calendar.google.com/event/456',
          status: 'confirmed',
          summary: 'Simple Meeting',
          start: { dateTime: '2026-02-20T10:00:00-03:00' },
          end: { dateTime: '2026-02-20T10:30:00-03:00' },
        }),
      });

      const result = await createCalendarEvent(mockConnection, {
        title: 'Simple Meeting',
        startTime: '2026-02-20T13:00:00Z',
        endTime: '2026-02-20T13:30:00Z',
      });

      expect(result.id).toBe('event-456');
      expect(result.meetLink).toBeNull();
    });

    it('coloca a descrição no corpo do evento do Google Calendar', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'event-789',
          htmlLink: 'https://calendar.google.com/event/789',
          hangoutLink: 'https://meet.google.com/abc-defg-hij',
          status: 'confirmed',
          summary: 'V4 Company + Lead',
          start: { dateTime: '2026-11-11T11:00:00-03:00' },
          end: { dateTime: '2026-11-11T12:00:00-03:00' },
        }),
      });

      await createCalendarEvent(mockConnection, {
        title: 'V4 Company + Lead',
        description: DEFAULT_MEETING_INVITE_DESCRIPTION,
        startTime: '2026-11-11T14:00:00Z',
        endTime: '2026-11-11T15:00:00Z',
        generateMeetLink: true,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/calendars/primary/events'),
        expect.objectContaining({
          body: expect.stringContaining(JSON.stringify(DEFAULT_MEETING_INVITE_DESCRIPTION).slice(1, -1)),
        }),
      );
    });

    it('should throw on API error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        text: async () => 'Calendar error',
      });

      await expect(
        createCalendarEvent(mockConnection, {
          title: 'Fail Meeting',
          startTime: '2026-02-20T14:00:00Z',
          endTime: '2026-02-20T14:30:00Z',
        }),
      ).rejects.toThrow('Erro ao criar evento');
    });
  });

  describe('updateCalendarEvent', () => {
    const input = {
      title: 'Reagendada',
      startTime: '2026-06-23T17:30:00',
      endTime: '2026-06-23T18:30:00',
    };

    it('moves the existing event in place (PATCH)', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'event-123',
          htmlLink: 'https://calendar.google.com/event/123',
          hangoutLink: 'https://meet.google.com/abc-def-ghi',
          status: 'confirmed',
          summary: 'Reagendada',
          start: { dateTime: '2026-06-23T17:30:00-03:00' },
          end: { dateTime: '2026-06-23T18:30:00-03:00' },
        }),
      });

      const result = await updateCalendarEvent(mockConnection, 'event-123', input);

      expect(result.id).toBe('event-123');
      const [url, options] = mockFetch.mock.calls[0]!;
      expect(url).toContain('/events/event-123');
      expect(options.method).toBe('PATCH');
    });

    it('throws CalendarEventGoneError when the event is 404', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 404, text: async () => 'Not Found' });

      await expect(updateCalendarEvent(mockConnection, 'missing', input)).rejects.toBeInstanceOf(
        CalendarEventGoneError,
      );
    });

    it('throws CalendarEventGoneError when the event is 410 Gone', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 410, text: async () => 'Gone' });

      await expect(updateCalendarEvent(mockConnection, 'deleted', input)).rejects.toBeInstanceOf(
        CalendarEventGoneError,
      );
    });

    it('throws CalendarEventGoneError on a 200 response with status "cancelled" (deleted in Google)', async () => {
      // Patching an event that was deleted directly in Google returns 200 but
      // with a cancelled tombstone — the move would silently vanish.
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'tombstone',
          status: 'cancelled',
          summary: 'Reagendada',
          start: { dateTime: '2026-06-24T16:00:00-03:00' },
          end: { dateTime: '2026-06-24T17:00:00-03:00' },
        }),
      });

      await expect(updateCalendarEvent(mockConnection, 'tombstone', input)).rejects.toBeInstanceOf(
        CalendarEventGoneError,
      );
    });

    it('throws a generic error on other API failures', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'Server error' });

      await expect(updateCalendarEvent(mockConnection, 'event-123', input)).rejects.toThrow(
        'Erro ao atualizar evento',
      );
    });
  });

  describe('checkFreeBusy', () => {
    it('should return busy slots', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          calendars: {
            'user@gmail.com': {
              busy: [
                { start: '2026-02-20T09:00:00Z', end: '2026-02-20T09:30:00Z' },
                { start: '2026-02-20T14:00:00Z', end: '2026-02-20T15:00:00Z' },
              ],
            },
          },
        }),
      });

      const result = await checkFreeBusy(
        mockConnection,
        '2026-02-20T00:00:00Z',
        '2026-02-20T23:59:59Z',
      );

      expect(result).toHaveLength(2);
      expect(result[0]!.start).toBe('2026-02-20T09:00:00Z');
    });

    it('should return empty array when free', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          calendars: {
            'user@gmail.com': { busy: [] },
          },
        }),
      });

      const result = await checkFreeBusy(
        mockConnection,
        '2026-02-21T00:00:00Z',
        '2026-02-21T23:59:59Z',
      );

      expect(result).toHaveLength(0);
    });

    it('should throw on API error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        text: async () => 'FreeBusy error',
      });

      await expect(
        checkFreeBusy(mockConnection, '2026-02-20T00:00:00Z', '2026-02-20T23:59:59Z'),
      ).rejects.toThrow('Erro ao verificar disponibilidade');
    });

    it('keeps notFound on the requested calendar instead of an empty free list', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          calendars: {
            'closer@firma.com': { busy: [], errors: [{ reason: 'notFound' }] },
          },
        }),
      });

      const calendars = await queryFreeBusy(
        mockConnection,
        '2026-02-20T00:00:00Z',
        '2026-02-20T23:59:59Z',
        ['closer@firma.com'],
      );

      expect(calendars['closer@firma.com']?.errors?.[0]?.reason).toBe('notFound');
      expect(calendars['closer@firma.com']?.busy ?? []).toEqual([]);
    });
  });

  describe('sendUpdates e notFoundOk (retorno agendado sem convidar ninguém)', () => {
    const gcalEvent = {
      id: 'ret1', htmlLink: 'https://calendar.google.com/event/1', status: 'confirmed', summary: 'Ligação: Empresa',
      start: { dateTime: '2026-12-02T10:00:00-03:00' }, end: { dateTime: '2026-12-02T10:15:00-03:00' },
    };
    const base = { title: 'Ligação: Empresa', startTime: '2026-12-02T13:00:00Z', endTime: '2026-12-02T13:15:00Z' };
    const urlOf = (call = 0) => String(mockFetch.mock.calls[call]![0]);

    it('criar: sem sendUpdates mantém o comportamento antigo (all), inclusive com Meet', async () => {
      mockFetch.mockResolvedValue({ ok: true, json: async () => gcalEvent });
      await createCalendarEvent(mockConnection, { ...base, attendeeEmails: ['lead@example.com'] });
      expect(urlOf(0)).toContain('?sendUpdates=all');
      await createCalendarEvent(mockConnection, { ...base, generateMeetLink: true });
      expect(urlOf(1)).toContain('?conferenceDataVersion=1&sendUpdates=all');
    });

    it('criar: sendUpdates none vai na URL (e o evento não leva convidados quando não há attendeeEmails)', async () => {
      mockFetch.mockResolvedValue({ ok: true, json: async () => gcalEvent });
      await createCalendarEvent(mockConnection, { ...base, sendUpdates: 'none', eventId: 'ret0123456789abcdef' });
      expect(urlOf(0)).toContain('?sendUpdates=none');
      expect(urlOf(0)).not.toContain('sendUpdates=all');
      const body = JSON.parse((mockFetch.mock.calls[0]![1] as { body: string }).body) as Record<string, unknown>;
      expect(body.attendees).toBeUndefined();
      expect(body.id).toBe('ret0123456789abcdef');
    });

    it('atualizar: padrão all; none quando pedido', async () => {
      mockFetch.mockResolvedValue({ ok: true, json: async () => gcalEvent });
      await updateCalendarEvent(mockConnection, 'ret1', base);
      expect(urlOf(0)).toContain('?sendUpdates=all');
      await updateCalendarEvent(mockConnection, 'ret1', { ...base, sendUpdates: 'none' });
      expect(urlOf(1)).toContain('?sendUpdates=none');
    });

    it('apagar: padrão all (chamada de 2 argumentos como a da reunião) e none quando pedido', async () => {
      mockFetch.mockResolvedValue({ ok: true, status: 204 });
      await deleteCalendarEvent(mockConnection, 'evt-1');
      expect(urlOf(0)).toContain('?sendUpdates=all');
      expect(mockFetch.mock.calls[0]![1]).toMatchObject({ method: 'DELETE' });
      await deleteCalendarEvent(mockConnection, 'evt-1', { sendUpdates: 'none' });
      expect(urlOf(1)).toContain('?sendUpdates=none');
    });

    it('apagar: 404 é erro por padrão (como antes) e sucesso com notFoundOk; 410 sempre sucesso; outros erros continuam erro', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 404, text: async () => 'Not Found' });
      await expect(deleteCalendarEvent(mockConnection, 'evt-1')).rejects.toThrow('Erro ao excluir evento');
      await expect(deleteCalendarEvent(mockConnection, 'evt-1', { sendUpdates: 'none' })).rejects.toThrow('Erro ao excluir evento');
      await expect(deleteCalendarEvent(mockConnection, 'evt-1', { notFoundOk: true })).resolves.toBeUndefined();

      mockFetch.mockResolvedValue({ ok: false, status: 410, text: async () => 'Gone' });
      await expect(deleteCalendarEvent(mockConnection, 'evt-1')).resolves.toBeUndefined();

      mockFetch.mockResolvedValue({ ok: false, status: 500, text: async () => 'boom' });
      await expect(deleteCalendarEvent(mockConnection, 'evt-1', { notFoundOk: true })).rejects.toThrow('Erro ao excluir evento');
      mockFetch.mockResolvedValue({ ok: false, status: 403, text: async () => 'forbidden' });
      await expect(deleteCalendarEvent(mockConnection, 'evt-1', { notFoundOk: true })).rejects.toThrow('Erro ao excluir evento');
    });
  });
});
