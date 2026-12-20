// QA Scorecard (the monthly KPIs the variable pay is based on), calculated automatically.
//
// Monitoring
//   • Target Fulfillment   — calls evaluated in the month ÷ the monthly target of the agents assigned to them
//   • Weekly Distribution  — per week: evaluated ÷ that week's target (capped 100%), averaged over the weeks
//   • Daily Distribution   — per work day: evaluated ÷ (monthly target ÷ work days) (capped 100%), averaged
// Coaching
//   • Coaching Fulfillment — coaching done ÷ coaching required (target 100%)
//   • Within Time Frame    — coaching done inside the SLA ÷ coaching required
//
// Each KPI is capped at 100% and multiplied by its weight (Admin → System settings). A KPI that doesn't
// apply in the period (e.g. no coaching was required) is N/A and its weight is shared by the others.
// Half-year / year (appraisal): fulfillment & coaching from the period totals; weekly/daily distribution = average of the months.
import type { AppConfig, CoachingCase, EvaluationSubmission } from '../types';
import { coachingKpi, type CoachingKpi } from './coaching';
import { salesAgents } from './people';
import { effectiveTargets, isoDay, monthWeekRanges, workDaysOf } from './targets';

/** A QA's monthly target = their agents' monthly targets after leave (the same number everywhere). */
export function qaMonthTarget(config: AppConfig, qa: string, ref = new Date()): number {
  const wd = workDaysOf(config);
  return salesAgents(config)
    .filter((a) => a.active !== false && (a.qaOwner || '').trim() === qa.trim())
    .reduce((n, a) => n + effectiveTargets(a, wd, ref).month, 0);
}

export type KpiId = 'fulfillment' | 'weekly' | 'daily' | 'coachingDone' | 'coachingOnTime';
export const KPI_IDS: KpiId[] = ['fulfillment', 'weekly', 'daily', 'coachingDone', 'coachingOnTime'];
export const DEFAULT_KPI_WEIGHTS: Record<KpiId, number> = { fulfillment: 30, weekly: 10, daily: 10, coachingDone: 25, coachingOnTime: 25 };
export const KPI_META: Record<KpiId, { group: 'monitoring' | 'coaching'; name: string; ar: string }> = {
  fulfillment: { group: 'monitoring', name: 'Target Fulfillment', ar: 'سمع التارجت الشهري كله؟' },
  weekly: { group: 'monitoring', name: 'Weekly Distribution', ar: 'التارجت متوزّع صح على الأسابيع؟' },
  daily: { group: 'monitoring', name: 'Daily Distribution', ar: 'التارجت متوزّع صح على الأيام؟' },
  coachingDone: { group: 'coaching', name: 'Coaching Fulfillment', ar: 'عمل الكوتشينج المطلوب كله؟' },
  coachingOnTime: { group: 'coaching', name: 'Within Time Frame', ar: 'الكوتشينج اتعمل جوه الميعاد؟' },
};

export function kpiWeights(config: Pick<AppConfig, 'systemTargets'>): Record<KpiId, number> {
  const w = (config.systemTargets as { kpiWeights?: Partial<Record<KpiId, number>> } | undefined)?.kpiWeights || {};
  const out = { ...DEFAULT_KPI_WEIGHTS };
  for (const id of KPI_IDS) if (typeof w[id] === 'number' && w[id]! >= 0) out[id] = w[id]!;
  return out;
}

export interface WeekCell { label: string; target: number; done: number; pct: number | null; partial: boolean }
export interface DayCell { day: string; required: number; done: number; pct: number }

export interface MonthScore {
  month: string;
  qa: string;
  agents: number;
  /** month still running: numbers are "so far" */
  inProgress: boolean;
  target: number;
  done: number;
  weeks: WeekCell[];
  days: DayCell[];
  coaching: CoachingKpi;
  pct: Record<KpiId, number | null>;
  score: number | null;
}

const localDay = (iso: string) => isoDay(new Date(iso));
const cap = (n: number) => Math.max(0, Math.min(100, n));
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** Weighted total; N/A KPIs give their weight to the others. */
export function weightedScore(pct: Record<KpiId, number | null>, w: Record<KpiId, number>): number | null {
  let sumW = 0;
  let sum = 0;
  for (const id of KPI_IDS) {
    if (pct[id] == null || !w[id]) continue;
    sumW += w[id];
    sum += w[id] * cap(pct[id]!);
  }
  return sumW ? sum / sumW : null;
}

export function monthScores(config: AppConfig, evaluations: EvaluationSubmission[], cases: CoachingCase[], monthKey: string, now = new Date()): MonthScore[] {
  const [y, m] = monthKey.split('-').map(Number);
  const ref = new Date(y, m - 1, 15);
  const lastDay = new Date(y, m, 0).getDate();
  const todayKey = isoDay(now);
  const inProgress = now.getFullYear() === y && now.getMonth() === m - 1;
  if (new Date(y, m - 1, 1) > now) return [];
  const wd = workDaysOf(config);
  const w = kpiWeights(config);
  const agents = salesAgents(config).filter((a) => a.active !== false);

  // work days of the month, and which of them are already over (today is still running → not judged yet)
  const workDays: string[] = [];
  for (let d = 1; d <= lastDay; d++) {
    const dt = new Date(y, m - 1, d);
    if (wd.includes(dt.getDay())) workDays.push(isoDay(dt));
  }
  const judged = workDays.filter((d) => d < todayKey);
  const ranges = monthWeekRanges(ref);

  const monthCases = cases.filter((c) => c.status !== 'cancelled' && localDay(c.createdAt).slice(0, 7) === monthKey);
  const names = [...new Set([...(config.qaMembers || []).map((q) => q.name), ...monthCases.map((c) => c.assignee)])].filter(Boolean);

  return names.map((qa) => {
    const mine = agents.filter((a) => (a.qaOwner || '').trim() === qa.trim());
    const effs = mine.map((a) => effectiveTargets(a, wd, ref));
    const target = effs.reduce((s, e) => s + e.month, 0);
    const evs = evaluations.filter((e) => e.evaluator.trim() === qa.trim() && localDay(e.timestamp || e.callDate).slice(0, 7) === monthKey);
    const doneOn = (day: string) => evs.filter((e) => localDay(e.timestamp || e.callDate) === day).length;

    // ---- daily distribution
    const perDay = workDays.length ? target / workDays.length : 0;
    const days: DayCell[] = workDays.map((d) => {
      const done = doneOn(d);
      return { day: d, required: perDay, done, pct: perDay ? cap((done / perDay) * 100) : 0 };
    });
    const dailyPct = target ? avg(days.filter((d) => judged.includes(d.day)).map((d) => d.pct)) : null;

    // ---- weekly distribution (weeks 1–7, 8–14, 15–21, 22–end; the running week counts pro rata)
    const weeks: WeekCell[] = ranges.map((r, i) => {
      const wDays = workDays.filter((d) => {
        const n = Number(d.slice(8, 10));
        return n >= r.from && n <= r.to;
      });
      const full = effs.reduce((s, e) => s + (e.weeklySet ? e.weeks[i] : workDays.length ? (e.month * wDays.length) / workDays.length : 0), 0);
      const over = wDays.filter((d) => judged.includes(d));
      const partial = over.length < wDays.length;
      const t = wDays.length ? (full * over.length) / wDays.length : 0;
      const done = evs.filter((e) => {
        const d = localDay(e.timestamp || e.callDate);
        const n = Number(d.slice(8, 10));
        return n >= r.from && n <= r.to && d < todayKey;
      }).length;
      return { label: `W${i + 1}`, target: Math.round(t * 10) / 10, done, pct: t > 0 ? cap((done / t) * 100) : null, partial };
    });
    const weeklyPct = target ? avg(weeks.filter((x) => x.pct != null).map((x) => x.pct!)) : null;

    const coaching = coachingKpi(monthCases.filter((c) => c.assignee.trim() === qa.trim()), now.getTime());
    const pct: Record<KpiId, number | null> = {
      fulfillment: target ? cap((evs.length / target) * 100) : null,
      weekly: weeklyPct,
      daily: dailyPct,
      coachingDone: coaching.pct,
      coachingOnTime: coaching.onTimePct,
    };
    return {
      month: monthKey,
      qa,
      agents: mine.length,
      inProgress,
      target,
      done: evs.length,
      weeks,
      days,
      coaching,
      pct,
      score: weightedScore(pct, w),
    };
  });
}

export interface PeriodScore {
  qa: string;
  months: MonthScore[];
  pct: Record<KpiId, number | null>;
  score: number | null;
  target: number;
  done: number;
  coaching: { required: number; done: number; onTime: number; late: number; overdue: number };
}

/** Half-year / year: average of each KPI over the months it applied. */
export function periodScores(config: AppConfig, evaluations: EvaluationSubmission[], cases: CoachingCase[], monthKeys: string[], now = new Date()): PeriodScore[] {
  const w = kpiWeights(config);
  const byQa = new Map<string, MonthScore[]>();
  // months before the system was in use (no evaluation by anyone) don't count against anybody
  const used = new Set(evaluations.map((e) => localDay(e.timestamp || e.callDate).slice(0, 7)));
  for (const k of monthKeys.filter((x) => used.has(x)))
    for (const s of monthScores(config, evaluations, cases, k, now)) byQa.set(s.qa, [...(byQa.get(s.qa) || []), s]);
  return [...byQa.entries()].map(([qa, months]) => {
    const target = months.reduce((s, x) => s + x.target, 0);
    const done = months.reduce((s, x) => s + x.done, 0);
    const coaching = months.reduce(
      (s, x) => ({ required: s.required + x.coaching.required, done: s.done + x.coaching.done, onTime: s.onTime + x.coaching.onTime, late: s.late + x.coaching.late, overdue: s.overdue + x.coaching.overdue }),
      { required: 0, done: 0, onTime: 0, late: 0, overdue: 0 },
    );
    const mean = (id: KpiId) => avg(months.map((x) => x.pct[id]).filter((v): v is number => v != null));
    // counts → from the period totals (matches the numbers shown); distribution → average of the months
    const pct: Record<KpiId, number | null> = {
      fulfillment: target ? cap((done / target) * 100) : null,
      weekly: mean('weekly'),
      daily: mean('daily'),
      coachingDone: coaching.required ? (coaching.done / coaching.required) * 100 : null,
      coachingOnTime: coaching.required ? (coaching.onTime / coaching.required) * 100 : null,
    };
    return { qa, months, pct, score: weightedScore(pct, w), target, done, coaching };
  });
}

export const kpiTone = (v: number | null) => (v == null ? 'slate' : v >= 90 ? 'green' : v >= 75 ? 'amber' : 'red');

export type Period = { id: string; label: string; months: string[] };
/** Months of this year so far + the previous year, plus H1 / H2 / full year for the appraisal. */
export function periodOptions(now = new Date()): Period[] {
  const out: Period[] = [];
  const mk = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}`;
  const monthName = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const k = mk(d.getFullYear(), d.getMonth() + 1);
    out.push({ id: k, label: monthName(k), months: [k] });
  }
  for (const yy of [now.getFullYear(), now.getFullYear() - 1]) {
    const upTo = yy === now.getFullYear() ? now.getMonth() + 1 : 12;
    const h1 = [1, 2, 3, 4, 5, 6].filter((x) => x <= upTo).map((x) => mk(yy, x));
    const h2 = [7, 8, 9, 10, 11, 12].filter((x) => x <= upTo).map((x) => mk(yy, x));
    if (h2.length) out.push({ id: `${yy}-H2`, label: `H2 ${yy} (Jul–Dec)`, months: h2 });
    if (h1.length) out.push({ id: `${yy}-H1`, label: `H1 ${yy} (Jan–Jun)`, months: h1 });
    out.push({ id: `${yy}-Y`, label: `${yy} — Full year`, months: [...h1, ...h2] });
  }
  return out;
}
