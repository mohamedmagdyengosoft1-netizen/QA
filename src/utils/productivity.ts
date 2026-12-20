// QA productivity: how long each QA member spends evaluating calls.
import type { AppConfig, EvaluationSubmission } from '../types';
import { qaMonthTarget } from './kpis';

export type ProductivityPeriod = 'today' | '7d' | 'month' | 'all';

/** 75 → "01:15", 3725 → "1:02:05" */
export function formatDuration(totalSec: number | null | undefined): string {
  if (totalSec === null || totalSec === undefined || !Number.isFinite(totalSec)) return '—';
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "06:30" | "1:02:05" | "6" (minutes) → seconds; null when it can't be read. */
export function parseCallDuration(value: string | undefined): number | null {
  const v = (value || '').trim();
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(Number(v) * 60);
  const parts = v.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The day the QA actually did the evaluation (not the call date). */
export function workDate(e: EvaluationSubmission): string {
  const iso = e.evaluationStartedAt || e.timestamp;
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? localDate(d) : e.callDate || '';
}

export function filterByPeriod(evals: EvaluationSubmission[], period: ProductivityPeriod): EvaluationSubmission[] {
  if (period === 'all') return evals;
  const now = new Date();
  let from: string;
  if (period === 'today') from = localDate(now);
  else if (period === '7d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    from = localDate(d);
  } else from = `${localDate(now).slice(0, 7)}-01`;
  return evals.filter((e) => workDate(e) >= from);
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export interface QaProductivity {
  name: string;
  evaluations: EvaluationSubmission[]; // newest first
  count: number;
  timedCount: number; // evaluations recorded with the timer
  totalSec: number;
  avgSec: number | null;
  medianSec: number | null;
  minSec: number | null;
  maxSec: number | null;
  avgCallSec: number | null;
  ratio: number | null; // evaluation time ÷ call duration
  activeDays: number;
  perDay: number;
  monthlyTarget: number;
  monthCount: number;
}

export interface DayPoint {
  date: string;
  count: number;
  avgSec: number | null;
}

export interface ProductivityReport {
  qa: QaProductivity[];
  days: DayPoint[];
  total: number;
  timedTotal: number;
  totalSec: number;
  avgSec: number | null;
  avgCallSec: number | null;
  ratio: number | null;
}

function summarizeQa(name: string, evals: EvaluationSubmission[], all: EvaluationSubmission[], config: AppConfig): QaProductivity {
  const timed = evals
    .map((e) => e.evaluationDurationSec)
    .filter((x): x is number => typeof x === 'number' && x > 0);
  const calls = evals.map((e) => parseCallDuration(e.callDuration)).filter((x): x is number => x !== null && x > 0);
  const pairs = evals
    .map((e) => [e.evaluationDurationSec, parseCallDuration(e.callDuration)] as const)
    .filter(([a, b]) => typeof a === 'number' && a > 0 && b !== null && b > 0) as Array<readonly [number, number]>;
  const days = new Set(evals.map(workDate));
  const monthPrefix = localDate(new Date()).slice(0, 7);
  return {
    name,
    evaluations: [...evals].sort((a, b) => (b.evaluationStartedAt || b.timestamp).localeCompare(a.evaluationStartedAt || a.timestamp)),
    count: evals.length,
    timedCount: timed.length,
    totalSec: timed.reduce((a, b) => a + b, 0),
    avgSec: mean(timed),
    medianSec: median(timed),
    minSec: timed.length ? Math.min(...timed) : null,
    maxSec: timed.length ? Math.max(...timed) : null,
    avgCallSec: mean(calls),
    ratio: pairs.length ? pairs.reduce((a, [ev, call]) => a + ev, 0) / pairs.reduce((a, [, call]) => a + call, 0) : null,
    activeDays: days.size,
    perDay: days.size ? evals.length / days.size : 0,
    // same target as the KPIs: the agents assigned to this QA (after leave)
    monthlyTarget: qaMonthTarget(config, name),
    monthCount: all.filter((e) => e.evaluator === name && workDate(e).startsWith(monthPrefix)).length,
  };
}

export function buildProductivityReport(
  evaluations: EvaluationSubmission[],
  config: AppConfig,
  period: ProductivityPeriod,
): ProductivityReport {
  const scoped = filterByPeriod(evaluations, period);
  const byQa = new Map<string, EvaluationSubmission[]>();
  for (const e of scoped) {
    const k = (e.evaluator || '').trim() || '—';
    byQa.set(k, [...(byQa.get(k) || []), e]);
  }
  const qa = [...byQa.entries()].map(([name, list]) => summarizeQa(name, list, evaluations, config));
  // QAs with no evaluations in the period still get a card — but only if agents are assigned to them
  // (e.g. the Quality Manager, who has no target, doesn't show unless they actually evaluated)
  for (const m of config.qaMembers) {
    const hasAgents = config.agents.some((a) => a.active !== false && (a.qaOwner || '').trim() === m.name.trim());
    if (!byQa.has(m.name) && hasAgents) qa.push(summarizeQa(m.name, [], evaluations, config));
  }
  qa.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const byDay = new Map<string, EvaluationSubmission[]>();
  for (const e of scoped) byDay.set(workDate(e), [...(byDay.get(workDate(e)) || []), e]);
  const days = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, list]) => ({
      date,
      count: list.length,
      avgSec: mean(list.map((e) => e.evaluationDurationSec).filter((x): x is number => typeof x === 'number' && x > 0)),
    }));

  const timed = scoped.map((e) => e.evaluationDurationSec).filter((x): x is number => typeof x === 'number' && x > 0);
  const calls = scoped.map((e) => parseCallDuration(e.callDuration)).filter((x): x is number => x !== null && x > 0);
  const pairs = scoped
    .map((e) => [e.evaluationDurationSec, parseCallDuration(e.callDuration)] as const)
    .filter(([a, b]) => typeof a === 'number' && a > 0 && b !== null && b > 0) as Array<readonly [number, number]>;

  return {
    qa,
    days,
    total: scoped.length,
    timedTotal: timed.length,
    totalSec: timed.reduce((a, b) => a + b, 0),
    avgSec: mean(timed),
    avgCallSec: mean(calls),
    ratio: pairs.length ? pairs.reduce((a, [ev]) => a + ev, 0) / pairs.reduce((a, [, c]) => a + c, 0) : null,
  };
}

// ------------------------------------------------------------------ trend (per QA, by day / week)
export type TrendGrain = 'day' | 'week';
export type TrendMetric = 'count' | 'avgSec' | 'totalSec' | 'accuracy' | 'passRate' | 'critical';

export interface TrendPoint {
  key: string; // YYYY-MM-DD (day) or ISO week key
  label: string;
  count: number;
  totalSec: number;
  avgSec: number | null;
  accuracy?: number | null; // avg accuracy % (null = no evaluations)
  passRate?: number | null; // % PASS
  critical?: number; // FAIL — Critical Error count
}

export interface TrendSeries {
  name: string;
  points: TrendPoint[];
}

function isoWeekOf(date: string): { key: string; label: string } {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { key: `${dt.getUTCFullYear()}-${String(week).padStart(2, '0')}`, label: `W${week}` };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

/**
 * One series per QA. Days are continuous (days with no evaluations show 0) so gaps are visible.
 * "today" is too short for a trend, so it uses the last 7 days.
 */
export function buildTrend(
  evaluations: EvaluationSubmission[],
  qaNames: string[],
  period: ProductivityPeriod,
  grain: TrendGrain,
): { keys: TrendPoint[]; series: TrendSeries[] } {
  const scoped = filterByPeriod(evaluations, period === 'today' ? '7d' : period);
  return buildGroupedTrend(scoped, qaNames, grain, (e) => (e.evaluator || '').trim(), workDate);
}

/** Same trend, grouped by any key (agent, QA…). `dateOf` picks which date each evaluation counts on. */
export function buildGroupedTrend(
  scoped: EvaluationSubmission[],
  names: string[],
  grain: TrendGrain,
  groupOf: (e: EvaluationSubmission) => string,
  dateOf: (e: EvaluationSubmission) => string = workDate,
): { keys: TrendPoint[]; series: TrendSeries[] } {
  scoped = scoped.filter((e) => /^\d{4}-\d{2}-\d{2}/.test(dateOf(e) || ''));
  const bucket = (e: EvaluationSubmission) => (grain === 'day' ? dateOf(e).slice(0, 10) : isoWeekOf(dateOf(e).slice(0, 10)).key);

  const keySet = new Map<string, string>();
  if (grain === 'day' && scoped.length) {
    const dates = scoped.map((e) => dateOf(e).slice(0, 10)).sort();
    const end = new Date(`${dates[dates.length - 1]}T00:00:00`);
    let cur = new Date(`${dates[0]}T00:00:00`);
    const startLimit = new Date(end);
    startLimit.setDate(end.getDate() - 59); // at most 60 days on the axis
    if (cur < startLimit) cur = startLimit;
    while (cur <= end) {
      const k = localDate(cur);
      keySet.set(k, dayLabel(k));
      cur.setDate(cur.getDate() + 1);
    }
  } else {
    for (const e of scoped) {
      const w = isoWeekOf(dateOf(e).slice(0, 10));
      keySet.set(w.key, w.label);
    }
  }
  const keys = [...keySet.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(grain === 'week' ? -16 : -60);

  const series = names.map((name) => {
    const mine = scoped.filter((e) => groupOf(e) === name);
    return {
      name,
      points: keys.map(([key, label]) => {
        const list = mine.filter((e) => bucket(e) === key);
        const timed = list.map((e) => e.evaluationDurationSec).filter((x): x is number => typeof x === 'number' && x > 0);
        const pass = list.filter((e) => e.finalResult === 'PASS' || e.finalResult === 'PASS — Excellent').length;
        return {
          key,
          label,
          count: list.length,
          totalSec: timed.reduce((a, b) => a + b, 0),
          avgSec: mean(timed),
          accuracy: mean(list.map((e) => Number(e.accuracy ?? 0))),
          passRate: list.length ? (pass / list.length) * 100 : null,
          critical: list.filter((e) => e.finalResult === 'FAIL — Critical Error').length,
        };
      }),
    };
  });
  return { keys: keys.map(([key, label]) => ({ key, label, count: 0, totalSec: 0, avgSec: null })), series };
}
