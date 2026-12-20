// Shared filter bar for the Analysis tabs (Overview / Teams / Errors / Pareto).
import type { AppConfig, EvaluationSubmission } from '../types';
import { NO_TEAM, teamOf } from './teams';
import { salesAgents, activeQaNames } from './people';
import { formatDateShort, formatMonthYear } from './format';

export interface AnalysisFilters {
  weeks: string[]; // ISO week keys "2026-51"
  months: string[]; // "2026-12"
  from: string; // YYYY-MM-DD ('' = open)
  to: string;
  teams: string[]; // TeamLeader ids (NO_TEAM allowed)
  evaluators: string[];
  agents: string[];
  courses: string[];
}

export const EMPTY_FILTERS: AnalysisFilters = {
  weeks: [],
  months: [],
  from: '',
  to: '',
  teams: [],
  evaluators: [],
  agents: [],
  courses: [],
};

export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO week key ("2026-51") and that week's Monday/Sunday (YYYY-MM-DD). */
export function isoWeek(dateStr: string): { key: string; week: number; start: string; end: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || '');
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const day = d.getUTCDay() || 7;
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - day + 1);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const ymd = (x: Date) => `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
  return { key: `${thursday.getUTCFullYear()}-${pad(week)}`, week, start: ymd(monday), end: ymd(sunday) };
}

export const hasDateFilter = (f: AnalysisFilters) => f.weeks.length > 0 || f.months.length > 0 || !!f.from || !!f.to;

export function activeFilterCount(f: AnalysisFilters, skipDates = false): number {
  return (
    (skipDates ? 0 : f.weeks.length + f.months.length + (f.from || f.to ? 1 : 0)) +
    f.teams.length +
    f.evaluators.length +
    f.agents.length +
    f.courses.length
  );
}

function matchesDates(e: EvaluationSubmission, f: AnalysisFilters): boolean {
  const d = (e.callDate || '').slice(0, 10);
  if (f.from && d < f.from) return false;
  if (f.to && d > f.to) return false;
  if (f.months.length && !f.months.includes(d.slice(0, 7))) return false;
  if (f.weeks.length && !f.weeks.includes(isoWeek(d)?.key || '')) return false;
  return true;
}

export function applyFilters(
  evals: EvaluationSubmission[],
  config: AppConfig,
  f: AnalysisFilters,
  opts: { skipDates?: boolean; skip?: keyof AnalysisFilters } = {},
): EvaluationSubmission[] {
  return evals.filter((e) => {
    if (!opts.skipDates && !matchesDates(e, f)) return false;
    if (opts.skip !== 'teams' && f.teams.length && !f.teams.includes(teamOf(e, config))) return false;
    if (opts.skip !== 'evaluators' && f.evaluators.length && !f.evaluators.includes((e.evaluator || '').trim())) return false;
    if (opts.skip !== 'agents' && f.agents.length && !f.agents.includes((e.employee || '').trim())) return false;
    if (opts.skip !== 'courses' && f.courses.length && !f.courses.includes((e.course || '').trim())) return false;
    return true;
  });
}

/** Config narrowed to the agents the filters point at (keeps "no evaluations yet" rows in scope). */
export function scopeConfig(config: AppConfig, f: AnalysisFilters): AppConfig {
  let agents = salesAgents(config);
  if (f.teams.length) agents = agents.filter((a) => f.teams.includes(a.teamLeaderId || NO_TEAM));
  if (f.agents.length) agents = agents.filter((a) => f.agents.includes(a.name.trim()));
  const teamLeaders = f.teams.length
    ? (config.teamLeaders || []).filter((t) => f.teams.includes(t.id))
    : config.teamLeaders;
  if (!f.teams.length && !f.agents.length) return config;
  return { ...config, agents, teamLeaders };
}

const countBy = (evals: EvaluationSubmission[], key: (e: EvaluationSubmission) => string) => {
  const m = new Map<string, number>();
  for (const e of evals) {
    const k = key(e);
    if (k) m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
};

/**
 * Options for each dropdown. Each list is built from the evaluations that pass all the
 * *other* filters, so the choices and their counts follow what is already selected.
 */
export function filterOptions(evals: EvaluationSubmission[], config: AppConfig, f: AnalysisFilters) {
  const forKey = (skip: keyof AnalysisFilters) => applyFilters(evals, config, f, { skip, skipDates: false });
  const dateless = applyFilters(evals, config, { ...f, weeks: [], months: [], from: '', to: '' });

  const weekCounts = countBy(applyFilters(dateless, config, { ...EMPTY_FILTERS, months: f.months, from: f.from, to: f.to }), (e) => isoWeek(e.callDate)?.key || '');
  const weeks: FilterOption[] = [...weekCounts.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, count]) => {
      const sample = dateless.find((e) => isoWeek(e.callDate)?.key === key)!;
      const w = isoWeek(sample.callDate)!;
      return { value: key, count, label: `W${w.week} · ${formatDateShort(w.start, false)} – ${formatDateShort(w.end, false)}` };
    });

  const monthCounts = countBy(applyFilters(dateless, config, { ...EMPTY_FILTERS, weeks: f.weeks, from: f.from, to: f.to }), (e) => (e.callDate || '').slice(0, 7));
  const months: FilterOption[] = [...monthCounts.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, count]) => ({ value: key, count, label: formatMonthYear(new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, 1)) }));

  const teamCounts = countBy(forKey('teams'), (e) => teamOf(e, config));
  const teams: FilterOption[] = [
    ...(config.teamLeaders || []).map((t) => ({ value: t.id, label: t.name, count: teamCounts.get(t.id) || 0 })),
    ...(teamCounts.get(NO_TEAM) ? [{ value: NO_TEAM, label: '', count: teamCounts.get(NO_TEAM)! }] : []),
  ];

  const named = (m: Map<string, number>, extra: string[] = []) => {
    for (const n of extra) if (!m.has(n)) m.set(n, 0);
    return [...m.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'))
      .map(([value, count]) => ({ value, label: value, count }));
  };
  const agentSrc = forKey('agents');
  const scoped = scopeConfig(config, { ...f, agents: [] });
  const agents = named(
    countBy(agentSrc, (e) => (e.employee || '').trim()),
    scoped.agents.filter((a) => a.active !== false).map((a) => a.name.trim()),
  );
  const evaluators = named(countBy(forKey('evaluators'), (e) => (e.evaluator || '').trim()), activeQaNames(config).map((n) => n.trim()));
  const courses = named(
    countBy(forKey('courses'), (e) => {
      const c = (e.course || '').trim();
      return c === '-' ? '' : c;
    }),
  );

  return { weeks, months, teams, evaluators, agents, courses };
}
