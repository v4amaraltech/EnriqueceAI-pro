import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { initialWebphoneState, reduceWebphone, type WebphoneEvent, type WebphoneState } from './webphone-state';

const store = vi.hoisted(() => ({
  state: null as unknown,
  listeners: new Set<() => void>(),
  context: null as unknown,
}));

vi.mock('./webphone-client', () => ({
  getWebphoneState: () => store.state,
  subscribeWebphone: (l: () => void) => {
    store.listeners.add(l);
    return () => store.listeners.delete(l);
  },
}));
vi.mock('./webphone-call-context', () => ({
  getWebphoneCallContextState: () => ({ context: store.context }),
  contextMatchesCall: (context: unknown, call: unknown) => Boolean(context && call),
}));

import { reportWebphoneConflictAck, startWebphoneConflictReporting } from './webphone-conflict-report';

const CALL_ID = '6f1c2a3e-0000-4000-8000-000000000031';
const fetchMock = vi.fn();
let stop: () => void;

function emit(event: WebphoneEvent) {
  store.state = reduceWebphone(store.state as WebphoneState, event);
  for (const l of store.listeners) l();
}
const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string));
const cancelledElsewhere = () => {
  emit({ type: 'call_new', id: 'wp-1', remoteNumber: '11999990000', direction: 'incoming', integrated: true, at: 1 });
  emit({ type: 'call_ended', id: 'wp-1', at: 2, cause: 'Canceled', answeredElsewhere: true });
};

describe('registro de conflito do webphone', () => {
  beforeEach(() => {
    store.state = { ...initialWebphoneState, registration: 'registered' };
    store.listeners.clear();
    store.context = { callId: CALL_ID };
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    stop = startWebphoneConflictReporting();
  });

  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
  });

  it('extensão atendeu: 1 POST com o tipo e o id interno, sem telefone', () => {
    cancelledElsewhere();
    emit({ type: 'call_cleared', id: 'wp-1' });
    emit({ type: 'registered' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/webphone/session-conflict');
    expect(bodies()[0]).toEqual({ event: 'conflict', kind: 'extension_answered', callId: CALL_ID });
  });

  it('ramal perdido: 1 POST por ocorrência; repete só depois de voltar ao normal', () => {
    store.context = null;
    emit({ type: 'unregistered' });
    emit({ type: 'registration_failed', cause: 'Rejected' });
    expect(bodies()).toEqual([{ event: 'conflict', kind: 'lost_to_other' }]);

    emit({ type: 'registered' });
    emit({ type: 'unregistered' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('outra aba e queda de rede não são registrados', () => {
    emit({ type: 'session_conflict', conflict: 'other_tab' });
    emit({ type: 'session_conflict', conflict: null });
    emit({ type: 'disconnected' });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falha no envio (rejeição ou exceção) não chega à ligação', () => {
    fetchMock.mockRejectedValueOnce(new Error('rede'));
    expect(cancelledElsewhere).not.toThrow();

    emit({ type: 'session_conflict', conflict: null });
    fetchMock.mockImplementationOnce(() => {
      throw new Error('sem fetch');
    });
    expect(cancelledElsewhere).not.toThrow();
    expect((store.state as WebphoneState).sessionConflict).toBe('extension_answered');
  });

  it('"Já desativei" envia o ack com o id da ligação do conflito', () => {
    cancelledElsewhere();
    reportWebphoneConflictAck();

    expect(bodies()[1]).toEqual({ event: 'ack', callId: CALL_ID });
  });

  it('depois de parar de observar não envia mais nada', () => {
    stop();
    cancelledElsewhere();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
