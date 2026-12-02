import { describe, expect, it } from 'vitest';

import { BR_NATIONAL_HOLIDAYS } from '@/lib/utils/br-holidays';

import { businessDaysOverdue, evaluateStaleCadence, isRecentActivity } from './stale-cadence.logic';

const HOLIDAYS: ReadonlySet<string> = new Set(Object.keys(BR_NATIONAL_HOLIDAYS));
/** Instante no relógio de Brasília. */
const brt = (iso: string) => new Date(`${iso}-03:00`);

describe('businessDaysOverdue', () => {
  const wednesday = brt('2026-12-02T10:00:00');

  it('vencimento no futuro (mesmo hoje, mais tarde) não está atrasado', () => {
    expect(businessDaysOverdue(brt('2026-12-07T09:00:00'), wednesday, HOLIDAYS)).toBe(0);
    expect(businessDaysOverdue(brt('2026-12-02T11:00:00'), wednesday, HOLIDAYS)).toBe(0);
  });

  it('conta os dias úteis depois do dia do vencimento', () => {
    expect(businessDaysOverdue(brt('2026-12-02T09:00:00'), wednesday, HOLIDAYS)).toBe(0);
    expect(businessDaysOverdue(brt('2026-12-01T09:00:00'), wednesday, HOLIDAYS)).toBe(1);
    expect(businessDaysOverdue(brt('2026-11-30T09:00:00'), wednesday, HOLIDAYS)).toBe(2);
  });

  it('usa o dia de Brasília, não o dia UTC', () => {
    // 30/11 22h em Brasília já é 01/12 em UTC.
    expect(businessDaysOverdue(brt('2026-11-30T22:00:00'), wednesday, HOLIDAYS)).toBe(2);
  });

  it('fim de semana não conta', () => {
    // Venceu sexta; no domingo ainda não passou nenhum dia útil, na segunda passou 1.
    expect(
      businessDaysOverdue(brt('2026-12-04T09:00:00'), brt('2026-12-06T10:00:00'), HOLIDAYS),
    ).toBe(0);
    expect(
      businessDaysOverdue(brt('2026-12-04T09:00:00'), brt('2026-12-07T10:00:00'), HOLIDAYS),
    ).toBe(1);
  });

  it('feriado não conta', () => {
    // 20/11 é feriado: de quarta 18/11 até sexta 20/11 só passou a quinta.
    expect(
      businessDaysOverdue(brt('2026-11-18T09:00:00'), brt('2026-11-20T10:00:00'), HOLIDAYS),
    ).toBe(1);
    expect(
      businessDaysOverdue(brt('2026-11-18T09:00:00'), brt('2026-11-23T10:00:00'), HOLIDAYS),
    ).toBe(2);
  });

  it('vencimento em fim de semana vale a partir do dia útil seguinte', () => {
    const saturdayDue = brt('2026-12-05T12:00:00');
    expect(businessDaysOverdue(saturdayDue, brt('2026-12-08T10:00:00'), HOLIDAYS)).toBe(1);
    expect(businessDaysOverdue(saturdayDue, brt('2026-12-09T10:00:00'), HOLIDAYS)).toBe(2);
  });
});

describe('isRecentActivity', () => {
  it('vale hoje e os 3 dias úteis anteriores', () => {
    const thursday = brt('2026-12-03T10:00:00');
    expect(isRecentActivity(brt('2026-12-03T08:00:00'), thursday, HOLIDAYS)).toBe(true);
    expect(isRecentActivity(brt('2026-11-30T00:30:00'), thursday, HOLIDAYS)).toBe(true);
    expect(isRecentActivity(brt('2026-11-27T23:30:00'), thursday, HOLIDAYS)).toBe(false);
  });

  it('pula fim de semana e feriado ao voltar os dias', () => {
    // Terça 08/12: os 3 dias úteis anteriores são 07, 04 e 03.
    expect(isRecentActivity(brt('2026-12-03T09:00:00'), brt('2026-12-08T10:00:00'), HOLIDAYS)).toBe(
      true,
    );
    expect(isRecentActivity(brt('2026-12-02T09:00:00'), brt('2026-12-08T10:00:00'), HOLIDAYS)).toBe(
      false,
    );
    // Segunda 23/11 com feriado na sexta 20: 19, 18 e 17.
    expect(isRecentActivity(brt('2026-11-17T09:00:00'), brt('2026-11-23T10:00:00'), HOLIDAYS)).toBe(
      true,
    );
    expect(isRecentActivity(brt('2026-11-16T09:00:00'), brt('2026-11-23T10:00:00'), HOLIDAYS)).toBe(
      false,
    );
  });
});

describe('evaluateStaleCadence', () => {
  const now = brt('2026-12-02T10:00:00');
  const evaluate = (dueDates: Array<string | null>, lastActivityAt: string | null = null) =>
    evaluateStaleCadence({ dueDates, lastActivityAt, now, holidays: HOLIDAYS });

  it('sem inscrição ativa não é parada', () => {
    expect(evaluate([])).toEqual({ stale: false, overdueCount: 0, withoutDateCount: 0 });
  });

  it('conta só as vencidas há 2 dias úteis ou mais', () => {
    const dueDates = [
      brt('2026-12-07T09:00:00').toISOString(),
      brt('2026-12-01T09:00:00').toISOString(),
      brt('2026-11-30T09:00:00').toISOString(),
      brt('2026-11-10T09:00:00').toISOString(),
    ];
    expect(evaluate(dueDates)).toEqual({ stale: true, overdueCount: 2, withoutDateCount: 0 });
  });

  it('inscrição ativa sem data conta como vencida', () => {
    expect(evaluate([null])).toEqual({ stale: true, overdueCount: 1, withoutDateCount: 1 });
  });

  it('atividade recente segura o alerta, mas não apaga a contagem', () => {
    expect(evaluate([null], brt('2026-12-01T09:00:00').toISOString())).toEqual({
      stale: false,
      overdueCount: 1,
      withoutDateCount: 1,
    });
  });
});
