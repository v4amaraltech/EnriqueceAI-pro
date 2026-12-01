import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readScopedFlagState } from '@/features/contact-engine/services/flag-scope.service';
import {
  createNotification,
  createNotificationsForOrgMembers,
} from '@/features/notifications/services/notification.service';
import {
  type RecordedQuery,
  createFakeSupabase,
  eqValue,
} from '@/features/whatsapp-auto-send/services/test-helpers';

import type { StoreResult } from './inbound';
import { handleInboundReply } from './reply-handler';

vi.mock('@/features/contact-engine/services/flag-scope.service', () => ({
  readScopedFlagState: vi.fn(),
}));
vi.mock('@/features/notifications/services/notification.service', () => ({
  createNotification: vi.fn(),
  createNotificationsForOrgMembers: vi.fn(),
}));

const NOW = new Date('2026-11-09T15:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const MATCHED: StoreResult = { kind: 'matched', leadId: 'lead-1', record: 'inserted' };

const enrollment = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  cadence_id: `cad-${id}`,
  status: 'active',
  scheduled_start_at: null,
  enrolled_at: ago(60 * 24 * 3),
  enrolled_by: 'enroller-1',
  cadence: { name: `Cadência ${id}`, executor: null },
  ...over,
});

interface State {
  enrollments?: Array<ReturnType<typeof enrollment>>;
  owner?: string | null;
  previousNotice?: boolean;
  /** `tabela:operação` que devolve erro. */
  fail?: string | null;
  /** Outra entrega grava a resposta entre a leitura e o insert (índice único). */
  race?: { done?: boolean } | null;
}

/** Banco falso que lembra a interação gravada, para testar o reprocessamento. */
function database(state: State = {}) {
  const s = {
    enrollments: [enrollment('a')],
    owner: 'sdr-1' as string | null,
    fail: null as string | null,
    ...state,
  };
  let reply: { id: string; lead_id: string; metadata: Record<string, unknown> } | null = null;
  const fake = createFakeSupabase((q: RecordedQuery) => {
    const channel = (q.payload as { channel?: string } | undefined)?.channel;
    const key = `${q.table}:${q.op}${channel === 'system' ? ':system' : ''}`;
    if (s.fail === key) return { error: { message: 'boom', code: 'XX' } };
    if (q.table === 'leads')
      return { data: { nome_fantasia: 'Padaria Fictícia', assigned_to: s.owner } };
    if (q.table === 'cadence_enrollments' && q.op === 'select') return { data: s.enrollments };
    if (q.table === 'notifications') return { data: s.previousNotice ? [{ id: 'n1' }] : [] };
    if (q.table === 'interactions') {
      if (q.op === 'select') return { data: reply };
      if (q.op === 'insert' && s.race && (q.payload as { type?: string }).type === 'replied') {
        const metadata = (q.payload as { metadata: { reply_pause: object } }).metadata;
        reply = {
          id: 'int-outra',
          lead_id: 'lead-1',
          metadata: { reply_pause: { ...metadata.reply_pause, done: s.race.done } },
        };
        return { error: { message: 'duplicate key', code: '23505' } };
      }
      const payload = q.payload as {
        type?: string;
        channel?: string;
        lead_id?: string;
        metadata: Record<string, unknown>;
      };
      if (q.op === 'insert' && payload.type === 'replied') {
        reply = { id: 'int-1', lead_id: payload.lead_id!, metadata: payload.metadata };
        return { data: { id: 'int-1' } };
      }
      if (q.op === 'update' && reply) reply.metadata = payload.metadata;
    }
    return {};
  });
  return { ...fake, state: s, reply: () => reply };
}

const run = (
  db: ReturnType<typeof database>,
  over: Partial<Parameters<typeof handleInboundReply>[0]> = {},
) =>
  handleInboundReply({
    db: db.client,
    orgId: 'org-1',
    messageId: 'MSG-1',
    occurredAt: ago(5),
    text: 'pode me ligar amanhã',
    stored: MATCHED,
    now: NOW,
    ...over,
  });

const writes = (db: ReturnType<typeof database>) => db.queries.filter((q) => q.op !== 'select');
const enrollmentUpdates = (db: ReturnType<typeof database>) =>
  writes(db).filter((q) => q.table === 'cadence_enrollments');
const events = (db: ReturnType<typeof database>) =>
  writes(db).filter(
    (q) => q.op === 'insert' && (q.payload as { channel?: string }).channel === 'system',
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(readScopedFlagState).mockResolvedValue('on');
});

describe('resposta no WhatsApp pausa a cadência', () => {
  it('pausa, grava a resposta sem cadência, limpa a fila, registra o evento e avisa o dono', async () => {
    const db = database();
    await run(db);

    const inserted = writes(db).find((q) => (q.payload as { type?: string })?.type === 'replied')!
      .payload as Record<string, unknown>;
    expect(inserted).toMatchObject({
      channel: 'whatsapp',
      external_id: 'MSG-1',
      lead_id: 'lead-1',
    });
    expect(inserted).not.toHaveProperty('cadence_id');
    expect(enrollmentUpdates(db).map((q) => q.payload)).toEqual([
      { status: 'paused', scheduled_start_at: null },
      { scheduled_start_at: null },
    ]);
    const queue = writes(db).find((q) => q.table === 'whatsapp_send_queue')!;
    expect(queue.op).toBe('delete');
    expect(eqValue(queue, 'status')).toBe('pending');
    expect(events(db)).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'sdr-1', type: 'whatsapp_reply', resource_id: 'lead-1' }),
    );
    expect(db.reply()!.metadata).toMatchObject({ reply_pause: { done: true } });
    expect(readScopedFlagState).toHaveBeenCalledWith('whatsapp_reply_pause_cadence', {
      orgId: 'org-1',
    });
  });

  it('tira a data de quem voltaria sozinho; deixa a IA, a pausa sem data e a inscrição posterior', async () => {
    const db = database({
      enrollments: [
        enrollment('volta', { status: 'paused', scheduled_start_at: ago(-60) }),
        enrollment('ia', { cadence: { name: 'IA', executor: 'bdr_ai' } }),
        enrollment('parada', { status: 'paused' }),
        enrollment('depois', { enrolled_at: ago(1) }),
      ],
    });
    await run(db);
    for (const update of enrollmentUpdates(db))
      expect(update.filters).toContainEqual(['in', 'id', ['volta']]);
    expect(
      (events(db)[0]!.payload as { metadata: { previous: unknown } }).metadata.previous,
    ).toEqual([{ enrollment_id: 'volta', status: 'paused', scheduled_start_at: ago(-60) }]);
  });

  it('sem cadência: não pausa nada, mas avisa o dono', async () => {
    const db = database({ enrollments: [] });
    await run(db);
    expect(enrollmentUpdates(db)).toEqual([]);
    expect(events(db)).toEqual([]);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('sem dono no lead: avisa quem inscreveu', async () => {
    await run(database({ owner: null }));
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'enroller-1' }),
    );
  });

  it.each([
    ['flag desligada', {}, 'off'],
    ['mensagem de mais de 24 h', { occurredAt: ago(60 * 25) }, 'on'],
    ['mensagem sem horário', { occurredAt: null }, 'on'],
    [
      'captura pulada',
      { stored: { kind: 'matched', leadId: 'lead-1', record: 'skipped' } as StoreResult },
      'on',
    ],
    ['número que não é lead', { stored: { kind: 'none' } as StoreResult }, 'on'],
  ])('não faz nada: %s', async (_caso, over, flag) => {
    vi.mocked(readScopedFlagState).mockResolvedValue(flag as 'on' | 'off');
    const db = database();
    await run(db, over);
    expect(db.queries).toEqual([]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it('erro ao ler a flag ou ao gravar a mensagem: falha', async () => {
    vi.mocked(readScopedFlagState).mockResolvedValueOnce('error');
    await expect(run(database())).rejects.toThrow('flag');
    await expect(
      run(database(), { stored: { kind: 'matched', leadId: 'lead-1', record: 'failed' } }),
    ).rejects.toThrow('mensagem');
  });

  it('mesma mensagem de novo, já tratada: não pausa nem avisa outra vez', async () => {
    const db = database();
    await run(db);
    const before = writes(db).length;
    await run(db, { stored: { kind: 'matched', leadId: 'lead-1', record: 'duplicate' } });
    expect(writes(db)).toHaveLength(before);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it.each([
    'leads:select',
    'cadence_enrollments:select',
    'interactions:insert',
    'cadence_enrollments:update',
    'whatsapp_send_queue:delete',
    'interactions:insert:system',
    'interactions:update',
  ])('erro em %s: falha, e o reprocessamento completa', async (fail) => {
    const db = database({ fail });
    await expect(run(db)).rejects.toThrow('whatsapp-reply');
    db.state.fail = null;
    await run(db, { stored: { kind: 'matched', leadId: 'lead-1', record: 'duplicate' } });
    expect(db.reply()!.metadata).toMatchObject({
      reply_pause: { done: true, paused: true, logged: true },
    });
    expect(createNotification).toHaveBeenCalled();
  });

  it('aviso que falha: o reprocessamento só reenvia o aviso, mesmo se o SDR já retomou', async () => {
    vi.mocked(createNotification).mockRejectedValueOnce(new Error('boom'));
    const db = database();
    await expect(run(db)).rejects.toThrow();
    const before = enrollmentUpdates(db).length;
    await run(db, { stored: { kind: 'matched', leadId: 'lead-1', record: 'duplicate' } });
    expect(enrollmentUpdates(db)).toHaveLength(before);
    expect(events(db)).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(2);
  });
});

describe('um aviso por conversa', () => {
  it('sem nada a pausar e já avisado nas últimas 24 h: não avisa de novo', async () => {
    const db = database({ enrollments: [], previousNotice: true });
    await run(db);
    expect(createNotification).not.toHaveBeenCalled();
    expect(db.reply()!.metadata).toMatchObject({ reply_pause: { done: true } });
    const query = db.queries.find((q) => q.table === 'notifications')!;
    expect(query.filters).toContainEqual(['eq', 'resource_id', 'lead-1']);
    expect(query.filters).toContainEqual(['eq', 'user_id', 'sdr-1']);
    expect(query.filters).toContainEqual(['gte', 'created_at', ago(60 * 24)]);
  });

  it('mensagem que pausa cadência avisa mesmo já tendo avisado', async () => {
    await run(database({ previousNotice: true }));
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: { message_id: 'MSG-1', kind: 'lead_reply' } }),
    );
  });

  it('erro ao ler os avisos anteriores: falha', async () => {
    await expect(run(database({ enrollments: [], fail: 'notifications:select' }))).rejects.toThrow(
      'avisos',
    );
  });
});

describe('entrega simultânea da mesma mensagem', () => {
  it('insert recusado pelo índice único: relê e segue, sem erro', async () => {
    const db = database({ race: {} });
    await expect(run(db)).resolves.toBeUndefined();
    expect(db.reply()!.metadata).toMatchObject({ reply_pause: { done: true, paused: true } });
    const update = writes(db).find((q) => q.table === 'interactions' && q.op === 'update')!;
    expect(eqValue(update, 'id')).toBe('int-outra');
  });

  it('a outra entrega já terminou: não faz mais nada', async () => {
    const db = database({ race: { done: true } });
    await run(db);
    expect(enrollmentUpdates(db)).toEqual([]);
    expect(createNotification).not.toHaveBeenCalled();
  });
});

describe('repetição com a primeira ainda rodando', () => {
  const REPEAT: StoreResult = { kind: 'matched', leadId: 'lead-1', record: 'duplicate' };

  /** Segura o primeiro aviso até o teste soltar (ou falhar). */
  function holdFirstNotice() {
    let release!: () => void;
    let fail!: () => void;
    vi.mocked(createNotification).mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          release = () => resolve(undefined as never);
          fail = () => reject(new Error('boom'));
        }),
    );
    return { release: () => release(), fail: () => fail() };
  }
  const settle = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('espera a primeira e não duplica evento nem aviso', async () => {
    const notice = holdFirstNotice();
    const db = database();
    const first = run(db);
    await settle();
    const queries = db.queries.length;
    let repeated = false;
    const second = run(db, { stored: REPEAT }).then(() => (repeated = true));
    await settle();
    expect(repeated).toBe(false);
    // A repetição ainda não consultou nada.
    expect(db.queries).toHaveLength(queries);

    notice.release();
    await Promise.all([first, second]);
    expect(events(db)).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('a primeira falha: a repetição roda e completa o que faltou', async () => {
    const notice = holdFirstNotice();
    const db = database();
    const first = expect(run(db)).rejects.toThrow('boom');
    await settle();
    const second = run(db, { stored: REPEAT });
    notice.fail();
    await first;
    await expect(second).resolves.toBeUndefined();
    expect(db.reply()!.metadata).toMatchObject({ reply_pause: { done: true } });
    expect(events(db)).toHaveLength(1);
    expect(createNotification).toHaveBeenCalledTimes(2);
  });

  it('as duas falham: cada uma devolve o seu erro, e a próxima ainda roda', async () => {
    const db = database({ fail: 'leads:select' });
    const results = await Promise.allSettled([run(db), run(db, { stored: REPEAT })]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    db.state.fail = null;
    await run(db, { stored: REPEAT });
    expect(createNotification).toHaveBeenCalledTimes(1);
  });

  it('outro lead não espera', async () => {
    const notice = holdFirstNotice();
    const first = run(database());
    await settle();
    await run(database(), {
      messageId: 'MSG-2',
      stored: { kind: 'matched', leadId: 'lead-2', record: 'inserted' },
    });
    expect(createNotification).toHaveBeenCalledTimes(2);
    notice.release();
    await first;
  });

  it('número ambíguo: um aviso só aos gestores', async () => {
    let sent = false;
    vi.mocked(createNotificationsForOrgMembers).mockImplementation(async () => {
      sent = true;
      return undefined as never;
    });
    const fake = createFakeSupabase(() => ({ data: sent ? [{ id: 'n1' }] : [] }));
    const stored: StoreResult = { kind: 'ambiguous', leadIds: ['lead-b', 'lead-a'] };
    const db = { ...fake } as unknown as ReturnType<typeof database>;
    await Promise.all([run(db, { stored }), run(db, { stored })]);
    expect(createNotificationsForOrgMembers).toHaveBeenCalledTimes(1);
  });
});

describe('número em mais de um lead', () => {
  const stored: StoreResult = { kind: 'ambiguous', leadIds: ['lead-b', 'lead-a'] };

  it('avisa só os gestores, sem número nem texto, e não mexe em cadência', async () => {
    const db = database();
    await run(db, { stored });
    expect(writes(db)).toEqual([]);
    expect(createNotification).not.toHaveBeenCalled();
    const notice = vi.mocked(createNotificationsForOrgMembers).mock.calls[0]![0];
    expect(notice).toMatchObject({
      roleFilter: 'manager',
      resourceId: 'lead-a',
      metadata: { lead_key: 'lead-a,lead-b' },
    });
    expect(JSON.stringify(notice)).not.toContain('amanhã');
  });

  it('não repete o aviso em sequência; erro de leitura falha', async () => {
    await run(database({ previousNotice: true }), { stored });
    expect(createNotificationsForOrgMembers).not.toHaveBeenCalled();
    await expect(run(database({ fail: 'notifications:select' }), { stored })).rejects.toThrow(
      'avisos',
    );
  });
});
