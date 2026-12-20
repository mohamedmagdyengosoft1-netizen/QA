// Team (team-leader) aggregation for the "أداء الفرق" tab and the team filter.
// An evaluation belongs to the team snapshotted on it at submit time; older evaluations
// without a snapshot fall back to the agent's current team.
import type { AppConfig, EvaluationSubmission, TeamLeader } from '../types';
import { buildBreakdown, isoWeekLabel } from './agentStats';
import { salesAgents } from './people';

export const NO_TEAM = '__none';
export const TEAM_COLORS = ['#0046FF', '#0D9488', '#7C3AED', '#DB2777', '#EA580C', '#0284C7', '#65A30D', '#CA8A04'];

export type PeriodKey = 'month' | '4w' | '3m' | 'custom';
export interface Range {
  from: string; // YYYY-MM-DD inclusive
  to: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** Current range + the equally long range right before it (for the trend arrow). */
export function periodRanges(key: PeriodKey, custom?: Range, today = new Date()): { cur: Range; prev: Range } {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (key === 'month') {
    const start = new Date(t.getFullYear(), t.getMonth(), 1);
    return {
      cur: { from: ymd(start), to: ymd(t) },
      prev: { from: ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), to: ymd(addDays(start, -1)) },
    };
  }
  if (key === '3m') {
    const start = new Date(t.getFullYear(), t.getMonth() - 2, 1);
    return {
      cur: { from: ymd(start), to: ymd(t) },
      prev: { from: ymd(new Date(t.getFullYear(), t.getMonth() - 5, 1)), to: ymd(addDays(start, -1)) },
    };
  }
  if (key === 'custom' && custom?.from && custom?.to) {
    const a = parse(custom.from <= custom.to ? custom.from : custom.to);
    const b = parse(custom.from <= custom.to ? custom.to : custom.from);
    const days = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
    return {
      cur: { from: ymd(a), to: ymd(b) },
      prev: { from: ymd(addDays(a, -days)), to: ymd(addDays(a, -1)) },
    };
  }
  // last 4 weeks (28 days incl. today)
  const start = addDays(t, -27);
  return { cur: { from: ymd(start), to: ymd(t) }, prev: { from: ymd(addDays(start, -28)), to: ymd(addDays(start, -1)) } };
}

export const inRange = (e: EvaluationSubmission, r: Range) => {
  const d = (e.callDate || '').slice(0, 10);
  return d >= r.from && d <= r.to;
};

export function teamLeaders(config: AppConfig): TeamLeader[] {
  return config.teamLeaders || [];
}

export function teamColor(config: AppConfig, id: string): string {
  const i = teamLeaders(config).findIndex((t) => t.id === id);
  return i < 0 ? '#94A3B8' : TEAM_COLORS[i % TEAM_COLORS.length];
}

/** Team id for an evaluation: snapshot first, then the agent's current team. */
export function teamOf(e: EvaluationSubmission, config: AppConfig): string {
  if (e.teamLeaderId) return e.teamLeaderId;
  const agent = config.agents.find((a) => a.name.trim() === (e.employee || '').trim());
  return agent?.teamLeaderId && teamLeaders(config).some((t) => t.id === agent.teamLeaderId)
    ? agent.teamLeaderId
    : NO_TEAM;
}

export function teamName(config: AppConfig, id: string, fallback?: string): string {
  return teamLeaders(config).find((t) => t.id === id)?.name || fallback || '';
}

export function filterByTeam(evals: EvaluationSubmission[], config: AppConfig, teamId: string): EvaluationSubmission[] {
  if (!teamId) return evals;
  return evals.filter((e) => teamOf(e, config) === teamId);
}

/** Config narrowed to one team's current agents (so "no evaluations yet" rows stay in the team). */
export function scopeConfigToTeam(config: AppConfig, teamId: string): AppConfig {
  if (!teamId) return config;
  return { ...config, agents: config.agents.filter((a) => (a.teamLeaderId || NO_TEAM) === teamId) };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const isPass = (e: EvaluationSubmission) => e.finalResult === 'PASS' || e.finalResult === 'PASS — Excellent';
const isAutoFail = (e: EvaluationSubmission) => e.finalResult === 'FAIL — Critical Error';

export interface Metrics {
  evals: number;
  avgAccuracy: number;
  passRate: number;
  autoFails: number;
}

export function metricsOf(evals: EvaluationSubmission[]): Metrics {
  return {
    evals: evals.length,
    avgAccuracy: avg(evals.map((e) => Number(e.accuracy ?? 0))),
    passRate: evals.length ? (evals.filter(isPass).length / evals.length) * 100 : 0,
    autoFails: evals.filter(isAutoFail).length,
  };
}

/** Accuracy change vs the previous period, in points (null when either side has no evaluations). */
const deltaOf = (cur: EvaluationSubmission[], prev: EvaluationSubmission[]) =>
  cur.length && prev.length ? metricsOf(cur).avgAccuracy - metricsOf(prev).avgAccuracy : null;

export interface TeamSummary extends Metrics {
  id: string;
  name: string;
  color: string;
  agentsNow: number;
  delta: number | null;
  topAttribute: string;
}

export function buildTeamSummaries(
  all: EvaluationSubmission[],
  config: AppConfig,
  cur: Range,
  prev: Range,
): TeamSummary[] {
  const curEvals = all.filter((e) => inRange(e, cur));
  const prevEvals = all.filter((e) => inRange(e, prev));
  const ids = [...teamLeaders(config).map((t) => t.id)];
  // Teams whose leader was later removed still show their history (named from the snapshot).
  const removed = new Map<string, string>();
  for (const e of curEvals) {
    const id = teamOf(e, config);
    if (id !== NO_TEAM && !ids.includes(id)) removed.set(id, e.teamLeaderName || '');
  }
  ids.push(...removed.keys());
  if (curEvals.some((e) => teamOf(e, config) === NO_TEAM)) ids.push(NO_TEAM);

  return ids.map((id) => {
    const mine = curEvals.filter((e) => teamOf(e, config) === id);
    const before = prevEvals.filter((e) => teamOf(e, config) === id);
    const top = buildBreakdown(mine, config).rows[0];
    return {
      id,
      name: id === NO_TEAM ? '' : teamName(config, id, removed.get(id)),
      color: teamColor(config, id),
      agentsNow: salesAgents(config).filter((a) => a.active !== false && (a.teamLeaderId || NO_TEAM) === id).length,
      delta: deltaOf(mine, before),
      topAttribute: top?.name || '',
      ...metricsOf(mine),
    };
  });
}

export interface TeamAgentRow extends Metrics {
  name: string;
  delta: number | null;
}

export interface TeamDetail {
  summary: TeamSummary;
  companyAvg: number;
  rank: number; // 1-based among teams with evaluations (0 = unranked)
  rankedCount: number;
  agents: TeamAgentRow[];
  topErrors: { name: string; count: number }[];
  weekly: { week: string; avgAccuracy: number; evals: number }[];
}

export function buildTeamDetail(
  id: string,
  all: EvaluationSubmission[],
  config: AppConfig,
  cur: Range,
  prev: Range,
): TeamDetail | null {
  const summaries = buildTeamSummaries(all, config, cur, prev);
  const summary = summaries.find((s) => s.id === id);
  if (!summary) return null;
  const curEvals = all.filter((e) => inRange(e, cur));
  const mine = curEvals.filter((e) => teamOf(e, config) === id);
  const before = all.filter((e) => inRange(e, prev) && teamOf(e, config) === id);

  const names = new Set(mine.map((e) => (e.employee || '').trim()).filter(Boolean));
  salesAgents(config)
    .filter((a) => a.active !== false && (a.teamLeaderId || NO_TEAM) === id)
    .forEach((a) => names.add(a.name.trim()));
  const agents = [...names]
    .map((name) => {
      const ev = mine.filter((e) => e.employee.trim() === name);
      const pv = before.filter((e) => e.employee.trim() === name);
      return { name, delta: deltaOf(ev, pv), ...metricsOf(ev) };
    })
    .sort((a, b) => (b.evals ? 1 : 0) - (a.evals ? 1 : 0) || b.avgAccuracy - a.avgAccuracy);

  const ranked = summaries.filter((s) => s.id !== NO_TEAM && s.evals > 0).sort((a, b) => b.avgAccuracy - a.avgAccuracy);

  const weekMap = new Map<string, EvaluationSubmission[]>();
  for (const e of [...mine].sort((a, b) => a.callDate.localeCompare(b.callDate))) {
    const w = isoWeekLabel(e.callDate);
    weekMap.set(w, [...(weekMap.get(w) || []), e]);
  }

  return {
    summary,
    companyAvg: metricsOf(curEvals).avgAccuracy,
    rank: ranked.findIndex((s) => s.id === id) + 1,
    rankedCount: ranked.length,
    agents,
    topErrors: buildBreakdown(mine, config)
      .rows.slice(0, 5)
      .map((r) => ({ name: r.name, count: r.failCount })),
    weekly: [...weekMap.entries()].slice(-8).map(([week, ev]) => ({ week, evals: ev.length, avgAccuracy: metricsOf(ev).avgAccuracy })),
  };
}
