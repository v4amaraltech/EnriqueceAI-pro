import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ getAuthOrgIdResult: vi.fn() }));
const rotation = vi.hoisted(() => ({ isDialerPhoneRotationEnabled: vi.fn() }));
const flags = vi.hoisted(() => ({ flagLeadPhone: vi.fn(), clearLeadPhoneFlag: vi.fn() }));
const outcome = vi.hoisted(() => ({ loadMotorCall: vi.fn() }));
const gateSvc = vi.hoisted(() => ({ checkDialGate: vi.fn() }));
const dial = vi.hoisted(() => ({ initiateApi4ComCall: vi.fn() }));
const target = vi.hoisted(() => ({ resolveDialTarget: vi.fn() }));
const pick = vi.hoisted(() => ({ pickAutoDialLead: vi.fn(), countMotorCallsToday: vi.fn(), loadMotorHolidays: vi.fn(), buildNextCallCardForLead: vi.fn() }));
const state = vi.hoisted(() => ({ priorCalls: [] as Array<Record<string, unknown>>, priorFilters: [] as Array<[string, unknown]> }));

vi.mock('@/lib/auth/get-org-id', () => auth);
vi.mock('@/lib/supabase/service', () => ({
  createServiceRoleClient: vi.fn(() => ({
    from: () => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.maybeSingle = () => Promise.resolve({ data: { telefone: '11999990000' }, error: null });
      for (const m of ['eq', 'neq', 'gte']) b[m] = (c: string, v: unknown) => (state.priorFilters.push([`${m}:${c}`, v]), b);
      b.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: state.priorCalls, error: null }).then(ok, ko);
      return b;
    },
  })),
}));
vi.mock('@/features/calls/actions/initiate-api4com-call', () => dial);
vi.mock('@/features/calls/services/merge-calls-metadata', () => ({ mergeCallsMetadata: vi.fn(async () => ({ updated: true, error: null })) }));
vi.mock('@/features/integrations/webphone/webphone-dial-correlation', async (importActual) => ({
  ...(await importActual<typeof import('@/features/integrations/webphone/webphone-dial-correlation')>()),
}));
vi.mock('../services/cockpit-auto-dial-flag', () => ({ isCockpitAutoDialEnabled: vi.fn(async () => true), isCockpitAutoDialLive: vi.fn(async () => true) }));
vi.mock('../services/call-outcome-auto-flag', () => ({ isCallOutcomeAutoEnabled: vi.fn(async () => false) }));
vi.mock('../services/dialer-phone-rotation-flag', () => rotation);
vi.mock('../services/lead-phone-flags.service', () => flags);
vi.mock('../services/dial-target.service', () => target);
vi.mock('../services/cockpit-auto-outcome.service', () => ({ recordMotorAutoOutcome: vi.fn(), undoMotorAutoOutcome: vi.fn(), cancelMotorAutoOutcome: vi.fn() }));
vi.mock('../services/cockpit-auto-dial-outcome.service', () => ({
  NOT_CONVERSATION_MAX_AGE_MS: 30 * 60_000,
  loadMotorCall: outcome.loadMotorCall,
  classifyMotorAnsweredCall: vi.fn(),
  concludeMotorCallExternally: vi.fn(),
  confirmMotorOutcome: vi.fn(),
  readMotorCarrierHangup: vi.fn(),
  resolveMotorNoAnswer: vi.fn(),
}));
vi.mock('../services/cockpit-auto-dial.service', () => ({
  AUTO_DIAL_METADATA_KEY: 'cockpit_auto_dial',
  checkDialGate: gateSvc.checkDialGate,
  countMotorCallsToday: pick.countMotorCallsToday,
  loadMotorHolidays: pick.loadMotorHolidays,
  pickAutoDialLead: pick.pickAutoDialLead,
}));
vi.mock('../services/call-outcome.service', () => ({ armCockpitCallOutcome: vi.fn(async () => undefined) }));
vi.mock('../services/cockpit-auto-dial-extras.service', () => ({ loadLeadCardExtras: vi.fn(async () => null) }));
vi.mock('../services/next-call-card.service', () => ({ buildNextCallCardForLead: pick.buildNextCallCardForLead }));

import { clearPhoneFlagAction, dialAutoLeadAction, getNextAutoDialCardAction, markWrongNumberAction, recordDialHangupAction } from './auto-dial';

const CALL = '11111111-1111-4111-8111-111111111111';
const LEAD = '22222222-2222-4222-8222-222222222222';
const FLAG = '33333333-3333-4333-8333-333333333333';
const supabase = { tag: 'user-client' };
const recent = () => new Date(Date.now() - 60_000).toISOString();

const callRow = (over: Record<string, unknown> = {}) => ({
  id: CALL, user_id: 'u1', lead_id: LEAD, destination: '11999990000', hangup_cause: 'NORMAL_CLEARING', created_at: recent(), metadata: { cockpit_auto_dial: {} }, ...over,
});
const amd = (prediction: string, confidence = 0.95) => ({ cockpit_auto_dial: {}, live_amd: { prediction, confidence } });

beforeEach(() => {
  vi.clearAllMocks();
  state.priorCalls = [];
  state.priorFilters = [];
  auth.getAuthOrgIdResult.mockResolvedValue({ success: true, data: { orgId: 'org-1', userId: 'u1', role: 'sdr', supabase } });
  rotation.isDialerPhoneRotationEnabled.mockResolvedValue(true);
  outcome.loadMotorCall.mockResolvedValue(callRow());
  flags.flagLeadPhone.mockResolvedValue({ status: 'flagged', flagId: FLAG });
  flags.clearLeadPhoneFlag.mockResolvedValue({ status: 'cleared' });
  target.resolveDialTarget.mockResolvedValue({ status: 'none', flaggedCount: 1 });
});

describe('markWrongNumberAction — botão "Número errado"', () => {
  it('marca o número DA LIGAÇÃO (lido no servidor) como wrong_person/sdr, só para o lead', async () => {
    expect(await markWrongNumberAction({ callId: CALL })).toEqual({ success: true, data: { status: 'flagged', flagId: FLAG, othersAvailable: false } });
    expect(flags.flagLeadPhone).toHaveBeenCalledWith(supabase, { orgId: 'org-1', leadId: LEAD, phone: '11999990000', status: 'wrong_person', source: 'sdr', callId: CALL, userId: 'u1' });
  });

  it('[rotação] othersAvailable: true só quando SOBRA outro número discável depois da marca', async () => {
    target.resolveDialTarget.mockResolvedValue({ status: 'ok', target: { phone: '11988887777', digits: '11988887777', label: 'Número 2 de 2', flaggedCount: 1 } });
    expect(await markWrongNumberAction({ callId: CALL })).toEqual({ success: true, data: { status: 'flagged', flagId: FLAG, othersAvailable: true } });
    target.resolveDialTarget.mockResolvedValue({ status: 'error', stage: 'data' });
    expect(await markWrongNumberAction({ callId: CALL })).toMatchObject({ data: { othersAvailable: false } }); // na dúvida, não promete
  });

  it('já marcado: exists (sem erro)', async () => {
    flags.flagLeadPhone.mockResolvedValue({ status: 'exists' });
    expect(await markWrongNumberAction({ callId: CALL })).toEqual({ success: true, data: { status: 'exists', othersAvailable: false } });
  });

  it('FLAG DESLIGADA: recusa e não lê nem grava nada', async () => {
    rotation.isDialerPhoneRotationEnabled.mockResolvedValue(false);
    expect(await markWrongNumberAction({ callId: CALL })).toEqual({ success: true, data: { status: 'refused' } });
    expect(outcome.loadMotorCall).not.toHaveBeenCalled();
    expect(flags.flagLeadPhone).not.toHaveBeenCalled();
  });

  it('só ligação própria, do motor e recente: senão recusa', async () => {
    for (const row of [null, 'error', callRow({ lead_id: null }), callRow({ created_at: new Date(Date.now() - 31 * 60_000).toISOString() }), callRow({ created_at: null })]) {
      outcome.loadMotorCall.mockResolvedValue(row);
      expect(await markWrongNumberAction({ callId: CALL })).toEqual({ success: true, data: { status: 'refused' } });
    }
    expect(flags.flagLeadPhone).not.toHaveBeenCalled();
    expect(outcome.loadMotorCall).toHaveBeenCalledWith(supabase, 'org-1', 'u1', CALL); // org e usuário da SESSÃO
  });

  it('erro ao gravar a marca (inclusive tabela ausente) vira falha clara; entrada inválida é recusada', async () => {
    flags.flagLeadPhone.mockResolvedValue({ status: 'error' });
    expect(await markWrongNumberAction({ callId: CALL })).toMatchObject({ success: false });
    expect(await markWrongNumberAction({ callId: 'x' })).toEqual({ success: false, error: 'Dados inválidos' });
  });
});

describe('clearPhoneFlagAction — Desfazer', () => {
  it('desfaz a marca da org da sessão', async () => {
    expect(await clearPhoneFlagAction({ flagId: FLAG })).toEqual({ success: true, data: { cleared: true } });
    expect(flags.clearLeadPhoneFlag).toHaveBeenCalledWith(supabase, { orgId: 'org-1', flagId: FLAG, userId: 'u1' });
  });

  it('flag desligada: não faz nada; marca inexistente: cleared false; erro: falha', async () => {
    rotation.isDialerPhoneRotationEnabled.mockResolvedValue(false);
    expect(await clearPhoneFlagAction({ flagId: FLAG })).toEqual({ success: true, data: { cleared: false } });
    expect(flags.clearLeadPhoneFlag).not.toHaveBeenCalled();
    rotation.isDialerPhoneRotationEnabled.mockResolvedValue(true);
    flags.clearLeadPhoneFlag.mockResolvedValue({ status: 'not_found' });
    expect(await clearPhoneFlagAction({ flagId: FLAG })).toEqual({ success: true, data: { cleared: false } });
    flags.clearLeadPhoneFlag.mockResolvedValue({ status: 'error' });
    expect(await clearPhoneFlagAction({ flagId: FLAG })).toMatchObject({ success: false });
  });
});

describe('recordDialHangupAction — marcação automática só por sinal forte', () => {
  it.each(['UNALLOCATED_NUMBER', 'INVALID_NUMBER_FORMAT'])('%s marca o número (operator_hangup)', async (cause) => {
    outcome.loadMotorCall.mockResolvedValue(callRow({ hangup_cause: cause }));
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'flagged', source: 'operator_hangup' } });
    expect(flags.flagLeadPhone).toHaveBeenCalledWith(expect.anything(), { orgId: 'org-1', leadId: LEAD, phone: '11999990000', status: 'invalid', source: 'operator_hangup', callId: CALL, userId: 'u1', reason: cause });
  });

  it.each([
    ['NUMBER_CHANGED', {}],
    ['NO_ANSWER', {}],
    ['USER_BUSY', {}],
    ['NORMAL_CLEARING', amd('voicemail')],
    ['NORMAL_CLEARING', amd('no_answer')],
    ['NORMAL_CLEARING', amd('human')],
    ['NORMAL_CLEARING', amd('number_not_exist')], // 1ª previsão, sem confirmação
  ])('%s %j NÃO marca (caixa postal, não atendeu, trocado e previsão sozinha nunca marcam)', async (cause, meta) => {
    outcome.loadMotorCall.mockResolvedValue(callRow({ hangup_cause: cause, metadata: { cockpit_auto_dial: {}, ...meta } }));
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'none' } });
    expect(flags.flagLeadPhone).not.toHaveBeenCalled();
  });

  it('escuta "número não existe" CONFIRMADA por outra ligação ao mesmo número (30 dias) marca como amd_confirmed', async () => {
    outcome.loadMotorCall.mockResolvedValue(callRow({ metadata: amd('number_not_exist') }));
    state.priorCalls = [{ id: 'old', destination: '(11) 99999-0000', metadata: amd('number_not_exist') }];
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'flagged', source: 'amd_confirmed' } });
    expect(state.priorFilters).toContainEqual(['eq:org_id', 'org-1']);
    expect(state.priorFilters).toContainEqual(['eq:lead_id', LEAD]);
    expect(state.priorFilters).toContainEqual(['neq:id', CALL]);
  });

  it('[M2] a ligação ANTERIOR também precisa do piso de confiança: previsão fraca (< 0,85) não confirma', async () => {
    outcome.loadMotorCall.mockResolvedValue(callRow({ metadata: amd('number_not_exist') }));
    state.priorCalls = [{ id: 'old', destination: '11999990000', metadata: amd('number_not_exist', 0.6) }];
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'none' } });
    expect(flags.flagLeadPhone).not.toHaveBeenCalled();
    // com o piso (0,85) ou desligamento automático (0,84) confirma
    state.priorCalls = [{ id: 'old', destination: '11999990000', metadata: amd('number_not_exist', 0.85) }];
    expect(await recordDialHangupAction({ callId: CALL })).toMatchObject({ data: { status: 'flagged', source: 'amd_confirmed' } });
    state.priorCalls = [{ id: 'old', destination: '11999990000', metadata: { live_amd: { prediction: 'number_not_exist', confidence: 0.3, auto_hangup: { prediction: 'number_not_exist', confidence: 0.84, phrase: 'x' } } } }];
    expect(await recordDialHangupAction({ callId: CALL })).toMatchObject({ data: { status: 'flagged', source: 'amd_confirmed' } });
  });

  it('a "confirmação" tem que ser no MESMO número e com a mesma previsão', async () => {
    outcome.loadMotorCall.mockResolvedValue(callRow({ metadata: amd('number_not_exist') }));
    state.priorCalls = [
      { id: 'o1', destination: '11988887777', metadata: amd('number_not_exist') }, // outro número
      { id: 'o2', destination: '11999990000', metadata: amd('voicemail') }, // outra previsão
    ];
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'none' } });
  });

  it('FLAG DESLIGADA: nada é lido nem gravado; ligação alheia/antiga é recusada', async () => {
    rotation.isDialerPhoneRotationEnabled.mockResolvedValue(false);
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'refused' } });
    expect(outcome.loadMotorCall).not.toHaveBeenCalled();
    rotation.isDialerPhoneRotationEnabled.mockResolvedValue(true);
    outcome.loadMotorCall.mockResolvedValue(null);
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'refused' } });
    expect(flags.flagLeadPhone).not.toHaveBeenCalled();
  });

  it('erro ao gravar a marca nunca derruba: devolve none', async () => {
    outcome.loadMotorCall.mockResolvedValue(callRow({ hangup_cause: 'UNALLOCATED_NUMBER' }));
    flags.flagLeadPhone.mockResolvedValue({ status: 'error' });
    expect(await recordDialHangupAction({ callId: CALL })).toEqual({ success: true, data: { status: 'none' } });
  });
});

describe('dialAutoLeadAction — o cartão e a discagem concordam no número (A2)', () => {
  const rotated = { ok: true, live: true, phone: '(11) 99999-0002', phoneLabel: 'Número 2 de 2', attemptNo: 1, leadId: LEAD };
  const input = { leadId: LEAD, queue: 'normal', expectLive: true };

  beforeEach(() => {
    dial.initiateApi4ComCall.mockClear();
    dial.initiateApi4ComCall.mockResolvedValue({ success: true, data: { callId: 'call-1', api4comId: 'p-1' } });
  });

  it('rotação ligada (o portão devolve phoneLabel): cartão com OUTRO número => card_changed e nada é discado', async () => {
    gateSvc.checkDialGate.mockResolvedValue(rotated);
    expect(await dialAutoLeadAction({ ...input, expectPhone: '11911112222' })).toEqual({ success: true, data: { status: 'refused', code: 'card_changed' } });
    expect(dial.initiateApi4ComCall).not.toHaveBeenCalled();
  });

  it('mesmos dígitos (formato diferente, com +55): disca normalmente', async () => {
    gateSvc.checkDialGate.mockResolvedValue(rotated);
    const r = await dialAutoLeadAction({ ...input, expectPhone: '+5511999990002' });
    expect(r).not.toMatchObject({ data: { status: 'refused' } });
    expect(dial.initiateApi4ComCall).toHaveBeenCalledWith(expect.objectContaining({ phone: '(11) 99999-0002' }));
  });

  it('chave desligada (portão sem phoneLabel): a discagem normal NÃO confere o número, como sempre', async () => {
    gateSvc.checkDialGate.mockResolvedValue({ ...rotated, phoneLabel: undefined });
    await dialAutoLeadAction({ ...input, expectPhone: '11911112222' });
    expect(dial.initiateApi4ComCall).toHaveBeenCalled();
  });
});

describe('dialAutoLeadAction — 422 da operadora marca o número', () => {
  const gateOk = { ok: true, live: true, live_unused: 0, phone: '11999990000', attemptNo: 1, leadId: LEAD };
  const dialInput = { leadId: LEAD, queue: 'normal', expectLive: true };

  beforeEach(() => {
    gateSvc.checkDialGate.mockResolvedValue(gateOk);
    dial.initiateApi4ComCall.mockResolvedValue({ success: false, error: 'API4COM POST /calls failed (422)' });
  });

  it('com a flag: marca invalid/operator_422 (número do portão) e devolve invalid_number como sempre', async () => {
    const r = await dialAutoLeadAction(dialInput);
    expect(r).toMatchObject({ success: true, data: { status: 'invalid_number' } });
    expect(flags.flagLeadPhone).toHaveBeenCalledWith(expect.anything(), { orgId: 'org-1', leadId: LEAD, phone: '11999990000', status: 'invalid', source: 'operator_422', userId: 'u1', reason: 'API4COM POST /calls failed (422)' });
  });

  it('[M3] guarda a mensagem recebida (sem telefone/e-mail, até 200 caracteres) no motivo e no log', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    dial.initiateApi4ComCall.mockResolvedValue({ success: false, error: `API4COM POST /calls failed (422): número 11999990000 de a@b.com ${'x'.repeat(400)}` });
    await dialAutoLeadAction(dialInput);
    const reason = (flags.flagLeadPhone.mock.calls[0]![1] as { reason: string }).reason;
    expect(reason.length).toBeLessThanOrEqual(200);
    expect(reason).toContain('failed (422)');
    expect(reason).not.toMatch(/11999990000|a@b\.com/);
    expect(reason).toContain('[número]');
    expect(reason).toContain('[e-mail]');
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(/\[dial-422\] lead=.*failed \(422\)/);
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).not.toMatch(/11999990000|a@b\.com/);
    warn.mockRestore();
  });

  it('[rotação] com outro número discável o 422 marca e devolve otherNumbersAvailable (o lead NÃO sai da sessão); sem outro, igual a antes', async () => {
    target.resolveDialTarget.mockResolvedValue({ status: 'ok', target: { phone: '11988887777', digits: '11988887777', label: 'Número 2 de 2', flaggedCount: 1 } });
    expect(await dialAutoLeadAction(dialInput)).toEqual({ success: true, data: { status: 'invalid_number', error: 'API4COM POST /calls failed (422)', otherNumbersAvailable: true } });
    target.resolveDialTarget.mockResolvedValue({ status: 'none', flaggedCount: 1 });
    const r = await dialAutoLeadAction(dialInput);
    expect(r).toMatchObject({ data: { status: 'invalid_number' } });
    expect(r).not.toHaveProperty('data.otherNumbersAvailable');
  });

  it('FLAG DESLIGADA: devolve igual e NÃO marca nada', async () => {
    rotation.isDialerPhoneRotationEnabled.mockResolvedValue(false);
    const r = await dialAutoLeadAction(dialInput);
    expect(r).toMatchObject({ success: true, data: { status: 'invalid_number' } });
    expect(flags.flagLeadPhone).not.toHaveBeenCalled();
  });

  it('falha ao gravar a marca (tabela ausente) não muda o retorno', async () => {
    flags.flagLeadPhone.mockRejectedValue(new Error('relation does not exist'));
    expect(await dialAutoLeadAction(dialInput)).toMatchObject({ success: true, data: { status: 'invalid_number' } });
  });

  it('outros erros da operadora (ramal ocupado, falha genérica) NÃO marcam', async () => {
    dial.initiateApi4ComCall.mockResolvedValue({ success: false, error: 'Ramal ocupado', code: 'ramal_busy' });
    await dialAutoLeadAction(dialInput);
    dial.initiateApi4ComCall.mockResolvedValue({ success: false, error: 'Falha de rede' });
    await dialAutoLeadAction(dialInput);
    expect(flags.flagLeadPhone).not.toHaveBeenCalled();
  });
});

describe('getNextAutoDialCardAction — cartão com o número que o motor vai discar (rotação)', () => {
  const baseCard = () => ({
    context: { leadId: LEAD, company: { name: 'Empresa' }, decisionMaker: { name: 'Fulano', jobTitle: null, phone: '(11) 3333-0001' } },
    approach: {},
    generatedAt: '2026-11-13T15:00:00.000Z',
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T15:00:00Z')); // sexta 12:00 BRT: dentro da janela
    pick.loadMotorHolidays.mockResolvedValue(new Set<string>());
    pick.countMotorCallsToday.mockResolvedValue(0);
    pick.pickAutoDialLead.mockResolvedValue({ kind: 'picked', leadId: LEAD, tier: 'hot', result: {} });
    pick.buildNextCallCardForLead.mockResolvedValue({ status: 'ok', data: baseCard() });
  });
  afterEach(() => vi.useRealTimers());

  it('com a chave: troca o telefone do cartão pelo escolhido e mostra o rótulo e as marcas', async () => {
    target.resolveDialTarget.mockResolvedValue({ status: 'ok', target: { phone: '(11) 99999-0002', digits: '11999990002', label: 'Número 2 de 3', flaggedCount: 1 } });
    const r = await getNextAutoDialCardAction({});
    expect(r).toMatchObject({ success: true, data: { status: 'ok', phoneFlags: true } });
    const card = (r as { data: { card: ReturnType<typeof baseCard> & { dialTarget: unknown } } }).data.card;
    expect(card.context.decisionMaker.phone).toBe('(11) 99999-0002');
    expect(card.dialTarget).toEqual({ label: 'Número 2 de 3', flaggedCount: 1 });
    expect(target.resolveDialTarget).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'org-1', leadId: LEAD, telefone: '11999990000' }));
  });

  it('[M1] indicado SEM telefone válido ou recusado (contactId nulo): o cartão entra na rotação (coerente com o portão)', async () => {
    pick.buildNextCallCardForLead.mockResolvedValue({ status: 'ok', data: { ...baseCard(), callbackContact: { name: 'Indicado', contactId: null } } });
    target.resolveDialTarget.mockResolvedValue({ status: 'ok', target: { phone: '(11) 99999-0002', digits: '11999990002', label: 'Número 2 de 3', flaggedCount: 1 } });
    const r = await getNextAutoDialCardAction({});
    const card = (r as { data: { card: ReturnType<typeof baseCard> & { dialTarget?: unknown } } }).data.card;
    expect(card.context.decisionMaker.phone).toBe('(11) 99999-0002');
    expect(card.dialTarget).toEqual({ label: 'Número 2 de 3', flaggedCount: 1 });
  });

  it('retorno com contato INDICADO (A1b): cartão intocado, sem rótulo e SEM passar pela rotação', async () => {
    pick.buildNextCallCardForLead.mockResolvedValue({ status: 'ok', data: { ...baseCard(), callbackContact: { name: 'Indicado', contactId: 'c9' } } });
    target.resolveDialTarget.mockResolvedValue({ status: 'ok', target: { phone: '(11) 99999-0002', digits: '11999990002', label: 'Número 2 de 3', flaggedCount: 1 } });
    const r = await getNextAutoDialCardAction({});
    const card = (r as { data: { card: ReturnType<typeof baseCard> & { dialTarget?: unknown } } }).data.card;
    expect(card.context.decisionMaker.phone).toBe('(11) 3333-0001');
    expect(card.dialTarget).toBeUndefined();
    expect(target.resolveDialTarget).not.toHaveBeenCalled();
  });

  it('sem número discável ou com erro: o cartão vai como veio (o portão decide na hora de discar)', async () => {
    for (const result of [{ status: 'none', flaggedCount: 2 }, { status: 'error', stage: 'data' }]) {
      target.resolveDialTarget.mockResolvedValue(result);
      const r = await getNextAutoDialCardAction({});
      const card = (r as { data: { card: ReturnType<typeof baseCard> & { dialTarget?: unknown } } }).data.card;
      expect(card.context.decisionMaker.phone).toBe('(11) 3333-0001');
      expect(card.dialTarget).toBeUndefined();
    }
  });

  it('FLAG DESLIGADA: cartão intocado, sem rótulo, sem phoneFlags e sem tocar na escolha', async () => {
    rotation.isDialerPhoneRotationEnabled.mockResolvedValue(false);
    const r = await getNextAutoDialCardAction({});
    expect(r).toMatchObject({ success: true, data: { status: 'ok' } });
    expect(r).not.toHaveProperty('data.phoneFlags');
    expect((r as { data: { card: unknown } }).data.card).toEqual(baseCard());
    expect(target.resolveDialTarget).not.toHaveBeenCalled();
  });
});
