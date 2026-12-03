/**
 * Regra pura do alerta de "cadência parada" (story alerta-cadencia-parada-vencidas).
 * Separada da action ('use server' só exporta funções async).
 *
 * Cadência parada = tem inscrição ativa VENCIDA há 2 dias úteis ou mais E não teve nenhuma
 * atividade real nos últimos 3 dias úteis. Inscrição esperando o próximo passo não é parada.
 *
 * Dia útil = seg–sex fora do conjunto de feriados recebido (o mesmo do motor), no calendário BRT.
 * Em dia que não é útil nada é avisado: o time não está trabalhando para agir.
 */

/** Dias úteis de atraso para uma inscrição contar como vencida no alerta. */
export const STALE_OVERDUE_BUSINESS_DAYS = 2;

/** Dias úteis antes de hoje (hoje também conta) em que uma atividade ainda "segura" o alerta. */
export const STALE_ACTIVITY_BUSINESS_DAYS = 3;

const BRT_OFFSET_MS = 3 * 3600 * 1000; // BRT = UTC-3 fixo (sem horário de verão desde 2019)
const DAY_MS = 86400 * 1000;

/** Dia do calendário BRT de `date`, como ms "UTC-midnight" (só para contar dias). */
function brtDay(date: Date): number {
  return Math.floor((date.getTime() - BRT_OFFSET_MS) / DAY_MS) * DAY_MS;
}

function isBusinessDay(day: number, holidays: ReadonlySet<string>): boolean {
  const date = new Date(day);
  const dow = date.getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.has(date.toISOString().slice(0, 10));
}

/** O dia (calendário BRT) de `date` é útil? */
export function isBusinessDate(date: Date, holidays: ReadonlySet<string>): boolean {
  return isBusinessDay(brtDay(date), holidays);
}

/**
 * Dias úteis de atraso: conta os dias úteis depois do dia do vencimento, até hoje inclusive.
 * Vencimento em fim de semana ou feriado vale a partir do dia útil seguinte. No futuro = 0.
 */
export function businessDaysOverdue(due: Date, now: Date, holidays: ReadonlySet<string>): number {
  if (due.getTime() >= now.getTime()) return 0;
  const today = brtDay(now);
  let day = brtDay(due);
  while (!isBusinessDay(day, holidays)) day += DAY_MS;

  let count = 0;
  for (day += DAY_MS; day <= today; day += DAY_MS) {
    if (isBusinessDay(day, holidays)) count++;
  }
  return count;
}

/** Atividade de hoje ou dos últimos 3 dias úteis antes de hoje (e do que houver entre eles). */
export function isRecentActivity(
  activityAt: Date,
  now: Date,
  holidays: ReadonlySet<string>,
): boolean {
  let day = brtDay(now);
  for (let left = STALE_ACTIVITY_BUSINESS_DAYS; left > 0; ) {
    day -= DAY_MS;
    if (isBusinessDay(day, holidays)) left--;
  }
  return brtDay(activityAt) >= day;
}

export interface StaleCadenceInput {
  /** `next_step_due` de cada inscrição ATIVA da cadência. */
  dueDates: ReadonlyArray<string | null>;
  /** Interação real mais recente da cadência (sem eventos de sistema). `null` = nenhuma. */
  lastActivityAt: string | null;
  now: Date;
  holidays: ReadonlySet<string>;
}

export interface StaleCadenceVerdict {
  stale: boolean;
  /** Inscrições vencidas há 2 dias úteis ou mais, incluídas as sem data. */
  overdueCount: number;
  /** Quantas das vencidas estão sem data do próximo passo. */
  withoutDateCount: number;
}

/**
 * `next_step_due` nulo em inscrição ativa conta como vencida: o motor e a fila só pegam inscrição
 * com data, então ela nunca anda sozinha.
 */
export function evaluateStaleCadence({
  dueDates,
  lastActivityAt,
  now,
  holidays,
}: StaleCadenceInput): StaleCadenceVerdict {
  let overdueCount = 0;
  let withoutDateCount = 0;
  for (const due of dueDates) {
    if (due === null) {
      overdueCount++;
      withoutDateCount++;
    } else if (businessDaysOverdue(new Date(due), now, holidays) >= STALE_OVERDUE_BUSINESS_DAYS) {
      overdueCount++;
    }
  }
  const recent =
    lastActivityAt !== null && isRecentActivity(new Date(lastActivityAt), now, holidays);
  return { stale: overdueCount > 0 && !recent, overdueCount, withoutDateCount };
}
