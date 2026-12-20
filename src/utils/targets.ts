// Effective targets after leave. A day of leave takes that day's share out of the agent's
// weekly and monthly targets, so their numbers aren't hurt and QA isn't asked to evaluate them.
import type { AgentTarget, AppConfig } from '../types';

export const DEFAULT_WORK_DAYS = [0, 1, 2, 3, 4]; // Sun–Thu

export function workDaysOf(config: Pick<AppConfig, 'systemTargets'>): number[] {
  const w = config.systemTargets?.workDays;
  return Array.isArray(w) && w.length ? w : DEFAULT_WORK_DAYS;
}

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The month's 4 target weeks: days 1–7, 8–14, 15–21, 22–end (same as Agent Targets). */
export function monthWeekRanges(now = new Date()): Array<{ from: number; to: number }> {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return [
    { from: 1, to: 7 },
    { from: 8, to: 14 },
    { from: 15, to: 21 },
    { from: 22, to: last },
  ];
}
export const weekIndexOf = (day: number) => (day <= 7 ? 0 : day <= 14 ? 1 : day <= 21 ? 2 : 3);

export function onLeave(agent: AgentTarget, day: string): boolean {
  return (agent.leaves || []).some((l) => l.from && l.to && day >= l.from && day <= l.to);
}

/** Work days and available (not on leave) work days between two days of the current month, inclusive. */
export function availability(agent: AgentTarget, workDays: number[], year: number, month: number, fromDay: number, toDay: number) {
  let work = 0;
  let available = 0;
  for (let d = fromDay; d <= toDay; d += 1) {
    const date = new Date(year, month, d);
    if (!workDays.includes(date.getDay())) continue;
    work += 1;
    if (!onLeave(agent, isoDay(date))) available += 1;
  }
  return { work, available };
}

export interface EffectiveTargets {
  baseMonth: number;
  month: number;
  baseWeeks: number[];
  weeks: number[];
  /** weekly targets were set by the admin (otherwise the month drives the plan) */
  weeklySet: boolean;
  leaveDays: number; // work days on leave this month
}

export function effectiveTargets(agent: AgentTarget, workDays: number[], now = new Date()): EffectiveTargets {
  const y = now.getFullYear();
  const m = now.getMonth();
  const last = new Date(y, m + 1, 0).getDate();
  const baseMonth = Math.max(0, Number(agent.monthlyTarget) || 0);
  const baseWeeks = [0, 1, 2, 3].map((i) => Math.max(0, Number(agent.weeklyTargets?.[i]) || 0));
  const all = availability(agent, workDays, y, m, 1, last);
  const ratio = (a: { work: number; available: number }) => (a.work ? a.available / a.work : 1);
  const weeks = monthWeekRanges(now).map((w, i) => Math.round(baseWeeks[i] * ratio(availability(agent, workDays, y, m, w.from, w.to))));
  return {
    baseMonth,
    month: Math.round(baseMonth * ratio(all)),
    baseWeeks,
    weeks,
    weeklySet: baseWeeks.some((n) => n > 0),
    leaveDays: all.work - all.available,
  };
}

/** Sum of the temporary +/- per day adjustments covering this day. */
export function planAdjustment(agent: AgentTarget, day: string): number {
  return (agent.planAdjustments || []).filter((a) => a.from && a.to && day >= a.from && day <= a.to).reduce((s, a) => s + (Number(a.perDay) || 0), 0);
}
