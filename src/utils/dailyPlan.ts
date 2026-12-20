// "خطة اليوم": which agents each QA should listen to today and how many calls, so every agent
// is covered fairly and the monthly targets are met. Pure function — same result on any screen.
import type { AppConfig, EvaluationSubmission } from '../types';
import { jobTitles, salesAgents } from './people';
import { buildCoachingReport } from './coachingInsights';

import { DEFAULT_WORK_DAYS, availability, effectiveTargets, isoDay, monthWeekRanges, onLeave, planAdjustment, weekIndexOf, workDaysOf } from './targets';
export { DEFAULT_WORK_DAYS };
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export type PlanReason = 'behind' | 'stale' | 'never' | 'lowAccuracy' | 'repeated' | 'noTarget' | 'leave' | 'adjusted';

export interface PlanItem {
  agent: string;
  qa: string;
  assigned: boolean; // false = no QA owner, auto-distributed
  todayQuota: number; // calls to evaluate today (incl. ones already done today)
  doneToday: number;
  left: number;
  monthDone: number;
  monthTarget: number;
  daysSinceLast: number | null;
  avgAccuracy: number | null;
  reasons: PlanReason[];
  score: number;
  /** +/- from a temporary adjustment today */
  adjust: number;
  onLeaveToday: boolean;
  weekTarget: number;
}

export interface QaPlan {
  qa: string;
  items: PlanItem[];
  quota: number;
  done: number; // all evaluations this QA submitted today
}

export interface DailyPlan {
  date: string;
  isWorkDay: boolean;
  workDaysLeft: number; // including today
  plans: QaPlan[];
}

const iso = isoDay;
const localDay = (ts?: string) => {
  if (!ts) return '';
  const d = new Date(ts);
  return isNaN(d.getTime()) ? ts.slice(0, 10) : iso(d);
};

export const workDays = workDaysOf;

export function buildDailyPlan(config: AppConfig, evaluations: EvaluationSubmission[], now = new Date()): DailyPlan {
  const today = iso(now);
  const month = today.slice(0, 7);
  const wd = workDays(config);
  const isWorkDay = wd.includes(now.getDay());
  // work days left in the month, counting today (at least 1 so the math never divides by 0)
  let workDaysLeft = 0;
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  for (let d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d <= end; d.setDate(d.getDate() + 1)) {
    if (wd.includes(d.getDay())) workDaysLeft += 1;
  }
  workDaysLeft = Math.max(1, workDaysLeft);

  const qas = (config.qaMembers || []).map((q) => q.name).filter(Boolean);
  const agents = salesAgents(config).filter((a) => a.active !== false);
  const repeated = new Set(buildCoachingReport(evaluations, config).agents.filter((a) => a.repeated.length).map((a) => a.name));
  const passTh = config.systemTargets.passThreshold ?? 75;

  // unassigned agents → the QA with the fewest agents so far
  // (the system owner is never handed unassigned agents automatically — only the ones assigned to them)
  const ownerTitle = jobTitles(config).find((t) => t.owner)?.id;
  const ownerNames = new Set(config.agents.filter((x) => x.titleId === ownerTitle).map((x) => x.name.trim()));
  const pool = qas.filter((q) => !ownerNames.has(q.trim()));
  const load = new Map((pool.length ? pool : qas).map((q) => [q, agents.filter((a) => a.qaOwner === q).length]));
  const owner = new Map<string, { qa: string; assigned: boolean }>();
  for (const a of agents) {
    if (a.qaOwner && qas.includes(a.qaOwner)) owner.set(a.name, { qa: a.qaOwner, assigned: true });
  }
  for (const a of agents) {
    if (owner.has(a.name) || !load.size) continue;
    const qa = [...load.entries()].sort((x, y) => x[1] - y[1] || x[0].localeCompare(y[0]))[0][0];
    load.set(qa, (load.get(qa) || 0) + 1);
    owner.set(a.name, { qa, assigned: false });
  }

  const y = now.getFullYear();
  const mo = now.getMonth();
  const dayNum = now.getDate();
  const lastDay = new Date(y, mo + 1, 0).getDate();
  const wi = weekIndexOf(dayNum);
  const wr = monthWeekRanges(now);

  const items: PlanItem[] = agents
    .filter((a) => owner.has(a.name))
    .map((a) => {
      const mine = evaluations.filter((e) => (e.employee || '').trim() === a.name.trim());
      const monthEvals = mine.filter((e) => (e.callDate || '').startsWith(month));
      const todayEvals = mine.filter((e) => localDay(e.timestamp) === today);
      const notToday = (e: EvaluationSubmission) => localDay(e.timestamp) !== today;
      const dayOf = (e: EvaluationSubmission) => Number((e.callDate || '').slice(8, 10)) || 0;
      const doneToday = todayEvals.length;
      const monthDone = monthEvals.length;
      const doneBeforeToday = monthEvals.filter(notToday).length;

      const eff = effectiveTargets(a, wd, now);
      const target = eff.month;
      const leaveToday = onLeave(a, today);
      const adjust = planAdjustment(a, today);
      // available work days left (today included), leave days excluded
      // if the QA works on a day off (e.g. Friday), today still counts as one day
      const extra = !isWorkDay && !leaveToday ? 1 : 0;
      const monthLeft = Math.max(1, availability(a, wd, y, mo, dayNum, lastDay).available + extra);
      const weekLeft = Math.max(1, availability(a, wd, y, mo, dayNum, wr[wi].to).available + extra);
      const monthAvail = availability(a, wd, y, mo, 1, lastDay).available;
      const elapsedAvail = availability(a, wd, y, mo, 1, dayNum - 1).available;

      const last = mine.map((e) => e.callDate).filter(Boolean).sort().pop();
      const daysSinceLast = last ? Math.max(0, Math.round((new Date(`${today}T00:00:00`).getTime() - new Date(`${last}T00:00:00`).getTime()) / 86_400_000)) : null;
      const avgAccuracy = mine.length ? mine.reduce((s, e) => s + (Number(e.accuracy) || 0), 0) / mine.length : null;

      const reasons: PlanReason[] = [];
      let quota = 0;
      if (leaveToday) {
        reasons.push('leave');
      } else {
        if (target > 0) {
          if (eff.weeklySet) {
            // this week's target over the days left in the week, plus any shortfall from earlier weeks over the rest of the month
            const doneWeekBefore = monthEvals.filter((e) => notToday(e) && dayOf(e) >= wr[wi].from && dayOf(e) <= wr[wi].to).length;
            const prevTarget = eff.weeks.slice(0, wi).reduce((s, n) => s + n, 0);
            const doneBeforeWeek = monthEvals.filter((e) => dayOf(e) < wr[wi].from).length;
            const carry = Math.max(0, prevTarget - doneBeforeWeek);
            quota = Math.ceil(Math.max(0, eff.weeks[wi] - doneWeekBefore) / weekLeft + carry / monthLeft);
          } else {
            quota = Math.ceil(Math.max(0, target - doneBeforeToday) / monthLeft);
          }
          const expected = monthAvail ? (target * elapsedAvail) / monthAvail : 0;
          if (doneBeforeToday < expected - 0.5) reasons.push('behind');
        } else {
          reasons.push('noTarget');
        }
        if (daysSinceLast === null) reasons.push('never');
        else if (daysSinceLast >= 7) reasons.push('stale');
        if (avgAccuracy !== null && avgAccuracy < passTh) reasons.push('lowAccuracy');
        if (repeated.has(a.name)) reasons.push('repeated');
        // no target but needs attention → at least one call today
        if (quota === 0 && reasons.some((r) => r === 'never' || r === 'stale' || r === 'lowAccuracy' || r === 'repeated')) quota = 1;
        if (target > 0 && doneBeforeToday >= target && !reasons.includes('lowAccuracy') && !reasons.includes('repeated')) quota = 0;
        if (adjust) {
          quota = Math.max(0, quota + adjust);
          reasons.push('adjusted');
        }
      }

      const score = leaveToday
        ? -1
        : (reasons.includes('behind') ? 40 : 0) +
          (reasons.includes('never') ? 30 : 0) +
          Math.min(30, (daysSinceLast ?? 0) * 2) +
          (reasons.includes('lowAccuracy') ? 20 : 0) +
          (reasons.includes('repeated') ? 15 : 0) +
          (adjust > 0 ? 25 : 0) +
          (target > 0 ? Math.max(0, 1 - doneBeforeToday / target) * 20 : 0);

      const o = owner.get(a.name)!;
      return {
        agent: a.name,
        qa: o.qa,
        assigned: o.assigned,
        todayQuota: quota,
        doneToday,
        left: Math.max(0, quota - doneToday),
        monthDone,
        monthTarget: target,
        daysSinceLast,
        avgAccuracy,
        reasons: reasons.filter((r) => r !== 'noTarget' || quota > 0),
        score,
        adjust,
        onLeaveToday: leaveToday,
        weekTarget: eff.weeks[wi],
      };
    });

  const plans: QaPlan[] = qas.map((qa) => {
    const mine = items.filter((i) => i.qa === qa).sort((a, b) => Number(b.left > 0) - Number(a.left > 0) || b.score - a.score);
    return {
      qa,
      items: mine,
      quota: mine.reduce((s, i) => s + i.todayQuota, 0),
      done: evaluations.filter((e) => e.evaluator === qa && localDay(e.timestamp) === today).length,
    };
  })
    // a QA with no agents assigned (e.g. the Quality Manager) has no plan to show
    .filter((p) => p.items.length > 0);

  return { date: today, isWorkDay, workDaysLeft, plans };
}

// ---------------------------------------------------------------- score-sheet helpers
export type AgentPlanStatus =
  | { kind: 'mine'; left: number; item: PlanItem } // in my plan, still needed today
  | { kind: 'doneToday'; item: PlanItem; next?: PlanItem } // mine, today's share is done
  | { kind: 'monthDone'; item: PlanItem } // monthly target reached
  | { kind: 'otherQa'; qa: string; item: PlanItem } // belongs to another QA
  | { kind: 'notToday'; item: PlanItem } // mine but nothing needed today
  | { kind: 'leave'; item: PlanItem } // on leave today
  | { kind: 'none' }; // not in any plan

export function agentPlanStatus(plan: DailyPlan, agent: string, qa: string): AgentPlanStatus {
  const all = plan.plans.flatMap((p) => p.items);
  const item = all.find((i) => i.agent === agent);
  if (!item) return { kind: 'none' };
  if (item.onLeaveToday) return { kind: 'leave', item };
  if (qa && item.qa !== qa) return { kind: 'otherQa', qa: item.qa, item };
  if (item.left > 0) return { kind: 'mine', left: item.left, item };
  if (item.monthTarget > 0 && item.monthDone >= item.monthTarget) return { kind: 'monthDone', item };
  const next = plan.plans.find((p) => p.qa === item.qa)?.items.find((i) => i.left > 0 && i.agent !== agent);
  if (item.todayQuota > 0) return { kind: 'doneToday', item, next };
  return { kind: 'notToday', item };
}
