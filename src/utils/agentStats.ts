import { effectiveTargets, workDaysOf } from './targets';
// Per-agent aggregation for the Analysis Dashboard (agents table + agent detail modal).
import { isSalesAgent } from './people';
import type { AppConfig, AttributeCategory, EvaluationSubmission, ScoringCriterion } from '../types';

export type Signal = 'low' | 'medium' | 'high';

export interface AgentSummary {
  name: string;
  qaOwner: string;
  evaluators: string[];
  totalEvals: number;
  avgAccuracy: number;
  customerCritical: number;
  businessCritical: number;
  passRate: number;
  criticalErrors: number;
  lastCallDate: string;
  monthlyTarget: number;
  evalsThisMonth: number;
  targetProgress: number | null; // evalsThisMonth / monthlyTarget (null when no target)
}

export interface AttributeBreakdownRow {
  attributeId: string;
  name: string;
  category: AttributeCategory | null;
  autoFail: boolean;
  perWeek: Record<string, number>;
  failCount: number;
  evaluatedCount: number; // Pass + Fail (N/A excluded)
  failRate: number; // 0..100
  signal: Signal;
  agents: Record<string, number>; // agent → number of Fails on this attribute
}

export interface ReasonCount {
  reason: string;
  attributeId: string;
  attributeName: string;
  count: number;
  agents: Record<string, number>;
}

export interface Breakdown {
  weeks: string[]; // sorted oldest → newest
  rows: AttributeBreakdownRow[]; // only attributes with at least one Fail, worst first
  reasons: ReasonCount[]; // most frequent first
  totalIssues: number;
}

export interface WeekPoint {
  week: string;
  evals: number;
  avgAccuracy: number;
}

export interface AgentDetail {
  summary: AgentSummary;
  evaluations: EvaluationSubmission[]; // newest first
  weeks: string[]; // sorted oldest → newest
  trend: WeekPoint[];
  breakdown: AttributeBreakdownRow[]; // only attributes with at least one Fail, worst first
  reasons: ReasonCount[]; // most frequent first
  totalIssues: number;
}

/** ISO-8601 week label, e.g. "W51". */
export function isoWeekLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '—';
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `W${week}`;
}

function weekSortKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '0000-00';
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-${String(week).padStart(2, '0')}`;
}

function signalFor(failRate: number, config: AppConfig): Signal {
  const high = config.systemTargets.signalHighPct ?? 50;
  const medium = config.systemTargets.signalMediumPct ?? 20;
  if (failRate >= high) return 'high';
  if (failRate >= medium) return 'medium';
  return 'low';
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function currentMonthPrefix(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function summarize(name: string, evals: EvaluationSubmission[], config: AppConfig): AgentSummary {
  const agentCfg = config.agents.find((a) => a.name === name);
  const monthPrefix = currentMonthPrefix();
  const evalsThisMonth = evals.filter((e) => (e.callDate || '').startsWith(monthPrefix)).length;
  // after leave days are taken out (Agent Targets → leave)
  const monthlyTarget = agentCfg ? effectiveTargets(agentCfg, workDaysOf(config)).month : 0;
  const pass = evals.filter((e) => e.finalResult === 'PASS' || e.finalResult === 'PASS — Excellent').length;
  return {
    name,
    qaOwner: agentCfg?.qaOwner || '',
    evaluators: [...new Set(evals.map((e) => e.evaluator).filter(Boolean))],
    totalEvals: evals.length,
    avgAccuracy: avg(evals.map((e) => Number(e.accuracy ?? 0))),
    customerCritical: avg(evals.map((e) => Number(e.customerCriticalAccuracy ?? e.accuracy ?? 0))),
    businessCritical: avg(evals.map((e) => Number(e.businessCriticalAccuracy ?? e.accuracy ?? 0))),
    passRate: evals.length ? (pass / evals.length) * 100 : 0,
    criticalErrors: evals.filter((e) => e.finalResult === 'FAIL — Critical Error').length,
    lastCallDate: evals.reduce((m, e) => (e.callDate > m ? e.callDate : m), ''),
    monthlyTarget,
    evalsThisMonth,
    targetProgress: monthlyTarget > 0 ? (evalsThisMonth / monthlyTarget) * 100 : null,
  };
}

function groupByAgent(evaluations: EvaluationSubmission[]): Map<string, EvaluationSubmission[]> {
  const map = new Map<string, EvaluationSubmission[]>();
  for (const ev of evaluations) {
    const key = (ev.employee || '').trim();
    if (!key) continue;
    const list = map.get(key) || [];
    list.push(ev);
    map.set(key, list);
  }
  return map;
}

/** One row per agent: every evaluated agent, plus configured agents with no evaluations yet. */
export function buildAgentSummaries(evaluations: EvaluationSubmission[], config: AppConfig): AgentSummary[] {
  const grouped = groupByAgent(evaluations);
  const rows: AgentSummary[] = [];
  for (const [name, list] of grouped) rows.push(summarize(name, list, config));
  for (const agent of config.agents.filter((a) => isSalesAgent(a, config))) {
    if (agent.active === false) continue;
    if (!grouped.has(agent.name)) rows.push(summarize(agent.name, [], config));
  }
  return rows;
}

/** Attribute × week failure breakdown + error reasons for any set of evaluations. */
export function buildBreakdown(evals: EvaluationSubmission[], config: AppConfig, maxWeeks = 0): Breakdown {
  const criteriaById = new Map<string, ScoringCriterion>(config.criteria.map((c) => [c.id, c]));
  const weekKeys = new Map<string, string>();
  for (const e of evals) weekKeys.set(weekSortKey(e.callDate), isoWeekLabel(e.callDate));
  let sortedKeys = [...weekKeys.keys()].sort();
  if (maxWeeks > 0) sortedKeys = sortedKeys.slice(-maxWeeks);
  const weeks = sortedKeys.map((k) => weekKeys.get(k) as string);

  const rows = new Map<string, AttributeBreakdownRow>();
  const reasons = new Map<string, ReasonCount>();
  let totalIssues = 0;

  for (const e of evals) {
    const week = isoWeekLabel(e.callDate);
    const agent = (e.employee || '').trim();
    for (const r of e.attributeResults || []) {
      const crit = criteriaById.get(r.attribute_id);
      let row = rows.get(r.attribute_id);
      if (!row) {
        row = {
          attributeId: r.attribute_id,
          name: crit?.name || r.attribute_id,
          category: crit?.category ?? r.category ?? null,
          autoFail: Boolean(crit?.autoFail),
          perWeek: {},
          failCount: 0,
          evaluatedCount: 0,
          failRate: 0,
          signal: 'low',
          agents: {},
        };
        rows.set(r.attribute_id, row);
      }
      if (r.result === 'N/A') continue;
      row.evaluatedCount += 1;
      if (r.result !== 'Fail') continue;
      row.failCount += 1;
      row.perWeek[week] = (row.perWeek[week] || 0) + 1;
      if (agent) row.agents[agent] = (row.agents[agent] || 0) + 1;
      totalIssues += 1;

      const list =
        r.error_reasons && r.error_reasons.length
          ? r.error_reasons
          : (r.error_reason || '')
              .split('|')
              .map((x) => x.trim())
              .filter(Boolean);
      for (const reason of list) {
        const key = `${r.attribute_id}::${reason}`;
        let cur = reasons.get(key);
        if (!cur) {
          cur = { reason, attributeId: r.attribute_id, attributeName: crit?.name || r.attribute_id, count: 0, agents: {} };
          reasons.set(key, cur);
        }
        cur.count += 1;
        if (agent) cur.agents[agent] = (cur.agents[agent] || 0) + 1;
      }
    }
  }

  const list = [...rows.values()]
    .filter((r) => r.failCount > 0)
    .map((r) => {
      const failRate = r.evaluatedCount ? (r.failCount / r.evaluatedCount) * 100 : 0;
      return { ...r, failRate, signal: r.autoFail ? ('high' as Signal) : signalFor(failRate, config) };
    })
    .sort((a, b) => b.failCount - a.failCount || b.failRate - a.failRate);

  return {
    weeks,
    rows: list,
    reasons: [...reasons.values()].sort((a, b) => b.count - a.count),
    totalIssues,
  };
}

export function buildAgentDetail(
  name: string,
  evaluations: EvaluationSubmission[],
  config: AppConfig,
): AgentDetail {
  const evals = evaluations
    .filter((e) => (e.employee || '').trim() === name)
    .sort((a, b) => (b.callDate + b.timestamp).localeCompare(a.callDate + a.timestamp));
  const summary = summarize(name, evals, config);

  const weekKeys = new Map<string, string>();
  for (const e of evals) weekKeys.set(weekSortKey(e.callDate), isoWeekLabel(e.callDate));
  const trend: WeekPoint[] = [...weekKeys.keys()].sort().map((k) => {
    const inWeek = evals.filter((e) => weekSortKey(e.callDate) === k);
    return {
      week: weekKeys.get(k) as string,
      evals: inWeek.length,
      avgAccuracy: avg(inWeek.map((e) => Number(e.accuracy ?? 0))),
    };
  });

  const b = buildBreakdown(evals, config);
  return {
    summary,
    evaluations: evals,
    weeks: b.weeks,
    trend,
    breakdown: b.rows,
    reasons: b.reasons,
    totalIssues: b.totalIssues,
  };
}
