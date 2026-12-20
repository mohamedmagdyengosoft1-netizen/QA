// Monthly / weekly target tracking for Admin → Agent Targets.
import type { AgentTarget, EvaluationSubmission, QATarget } from '../types';
import { DEFAULT_WORK_DAYS, effectiveTargets } from './targets';

export type AgentStatus = 'on-track' | 'behind' | 'done' | 'paused' | 'no-target';
export type WeekState = 'done' | 'in-progress' | 'missed' | 'upcoming';

export interface WeekProgress {
  label: string; // W1..W4
  from: number; // day of month
  to: number;
  target: number;
  done: number;
  state: WeekState;
}

export interface AgentProgress {
  agent: AgentTarget;
  /** work days on leave this month (target already reduced) */
  leaveDays: number;
  baseTarget: number;
  active: boolean;
  monthDone: number;
  target: number;
  expected: number; // expected by today (pro-rata)
  deficit: number; // how many behind the expected pace
  status: AgentStatus;
  weeks: WeekProgress[];
  lastEvalDate: string;
}

export const isActive = (a: AgentTarget) => a.active !== false;

/** The month's 4 target weeks: days 1–7, 8–14, 15–21, 22–end. */
export function monthWeeks(now = new Date()): Array<{ label: string; from: number; to: number }> {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return [
    { label: 'W1', from: 1, to: 7 },
    { label: 'W2', from: 8, to: 14 },
    { label: 'W3', from: 15, to: 21 },
    { label: 'W4', from: 22, to: last },
  ];
}

/** Share of the month that has passed (0..1), counting today as passed. */
export function monthElapsed(now = new Date()): number {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return now.getDate() / last;
}

/** Split a monthly target over 4 weeks (remainder goes to the last weeks). */
export function autoSplit(total: number): [number, number, number, number] {
  const t = Math.max(0, Math.round(total));
  const base = Math.floor(t / 4);
  const rem = t - base * 4;
  return [0, 1, 2, 3].map((i) => base + (i >= 4 - rem ? 1 : 0)) as [number, number, number, number];
}

const monthPrefix = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

export function agentProgress(agent: AgentTarget, evaluations: EvaluationSubmission[], now = new Date(), workDays: number[] = DEFAULT_WORK_DAYS): AgentProgress {
  const prefix = monthPrefix(now);
  const today = now.getDate();
  const mine = evaluations.filter((e) => e.employee === agent.name && (e.callDate || '').startsWith(prefix));
  const dayOf = (e: EvaluationSubmission) => Number((e.callDate || '').slice(8, 10)) || 0;
  const active = isActive(agent);
  const eff = effectiveTargets(agent, workDays, now);
  const target = active ? eff.month : 0;

  const weeks: WeekProgress[] = monthWeeks(now).map((w, i) => {
    const wt = active ? eff.weeks[i] : 0;
    const done = mine.filter((e) => dayOf(e) >= w.from && dayOf(e) <= w.to).length;
    let state: WeekState;
    if (today < w.from) state = 'upcoming';
    else if (done >= wt && wt > 0) state = 'done';
    else if (today > w.to) state = wt > 0 ? 'missed' : 'done';
    else state = 'in-progress';
    return { ...w, target: wt, done, state };
  });

  const monthDone = mine.length;
  const expected = target * monthElapsed(now);
  const deficit = Math.max(0, Math.floor(expected) - monthDone);
  let status: AgentStatus;
  if (!active) status = 'paused';
  else if (target <= 0) status = 'no-target';
  else if (monthDone >= target) status = 'done';
  else if (deficit >= 1) status = 'behind';
  else status = 'on-track';

  return {
    agent,
    leaveDays: eff.leaveDays,
    baseTarget: eff.baseMonth,
    active,
    monthDone,
    target,
    expected,
    deficit,
    status,
    weeks,
    lastEvalDate: mine.reduce((m, e) => (e.callDate > m ? e.callDate : m), ''),
  };
}

export interface QaCapacity {
  qa: string;
  capacity: number; // QA member's monthly target
  assigned: number; // sum of active agents' monthly targets
  agents: AgentProgress[];
}

export function groupByQa(rows: AgentProgress[], qaMembers: QATarget[]): QaCapacity[] {
  const names = [...new Set([...qaMembers.map((q) => q.name), ...rows.map((r) => r.agent.qaOwner || '—')])];
  return names
    .map((qa) => {
      const agents = rows.filter((r) => (r.agent.qaOwner || '—') === qa);
      return {
        qa,
        capacity: qaMembers.find((q) => q.name === qa)?.monthlyTarget ?? 0,
        assigned: agents.filter((r) => r.active).reduce((a, r) => a + r.target, 0),
        agents,
      };
    })
    .filter((g) => g.agents.length > 0 || g.capacity > 0);
}

/** "1 Dec – 7 Dec" for a month week. */
export function weekRange(w: { from: number; to: number }, now = new Date()): string {
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][now.getMonth()];
  return `${w.from} ${m} – ${w.to} ${m}`;
}
