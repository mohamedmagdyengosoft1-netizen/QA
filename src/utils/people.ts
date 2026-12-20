// Employee directory helpers. Every person lives in config.agents with a role + department.
// qaMembers (role 'quality') and teamLeaders (role 'leader') are derived from it, so the
// rest of the app keeps reading them as before.
import type { AgentTarget, AppConfig, Department, EmployeeRole, JobTitle, QATarget, TeamLeader, UserPerms } from '../types';

export const DEFAULT_SALES_DEPT: Department = { id: 'dep_sales', name: 'Sales', isSales: true };

export const ROLES: Array<{ id: EmployeeRole; label: string; en: string }> = [
  { id: 'agent', label: 'Agent', en: 'Agent' },
  { id: 'leader', label: 'Team Leader', en: 'Team Leader' },
  { id: 'quality', label: 'Quality', en: 'Quality' },
  { id: 'manager', label: 'Manager', en: 'Manager' },
  { id: 'ceo', label: 'CEO', en: 'CEO' },
];

export const roleOf = (a: AgentTarget): EmployeeRole => a.role || 'agent';

// ---------------------------------------------------------------- job titles & permissions
export const DEFAULT_TITLES: JobTitle[] = [
  { id: 't_ceo', name: 'CEO', admin: true, evaluates: false, leadsTeam: false, evaluated: false },
  { id: 't_sales_manager', name: 'Sales Manager', admin: true, evaluates: false, leadsTeam: false, evaluated: false },
  { id: 't_quality_manager', name: 'Quality Manager', admin: true, evaluates: true, leadsTeam: false, evaluated: false, owner: true },
  { id: 't_quality_specialist', name: 'Quality Specialist', admin: false, evaluates: true, leadsTeam: false, evaluated: false },
  { id: 't_team_leader', name: 'Team Leader', admin: false, evaluates: false, leadsTeam: true, evaluated: false },
  { id: 't_sales_agent', name: 'Sales Agent', admin: false, evaluates: false, leadsTeam: false, evaluated: true },
  { id: 't_manager', name: 'Manager', admin: true, evaluates: false, leadsTeam: false, evaluated: false },
];

/** old fixed roles → the title each person gets on first load */
const TITLE_FOR_ROLE: Record<EmployeeRole, string> = {
  ceo: 't_ceo',
  manager: 't_manager',
  quality: 't_quality_specialist',
  leader: 't_team_leader',
  agent: 't_sales_agent',
};

export function jobTitles(config: Pick<AppConfig, 'jobTitles'>): JobTitle[] {
  const list = config.jobTitles && config.jobTitles.length ? config.jobTitles : DEFAULT_TITLES;
  // exactly one system-admin title, and it always has admin access
  let ownerId = list.find((t) => t.owner)?.id;
  if (!ownerId) ownerId = (list.find((t) => t.id === 't_quality_manager') || list.find((t) => t.admin) || list[0])?.id;
  return list.map((t) => (t.id === ownerId ? { ...t, owner: true, admin: true } : t.owner ? { ...t, owner: false } : t));
}

export function titleOf(a: AgentTarget, titles: JobTitle[]): JobTitle | undefined {
  return titles.find((t) => t.id === a.titleId) || titles.find((t) => t.id === TITLE_FOR_ROLE[roleOf(a)]);
}

/** The internal role the rest of the app reads, derived from the title's permissions. */
export function roleFromTitle(t: JobTitle): EmployeeRole {
  if (t.evaluated) return 'agent';
  if (t.evaluates) return 'quality';
  if (t.leadsTeam) return 'leader';
  return 'manager';
}

/** Can this person see the Admin Panel (they still need the admin password to open it)? */
export function canSeeAdmin(a: AgentTarget | undefined, config: Pick<AppConfig, 'jobTitles'>): boolean {
  if (!a || a.active === false) return false;
  return Boolean(titleOf(a, jobTitles(config))?.admin);
}

export function departments(config: Pick<AppConfig, 'departments'>): Department[] {
  return config.departments && config.departments.length ? config.departments : [DEFAULT_SALES_DEPT];
}

export function isSalesAgent(a: AgentTarget, config: Pick<AppConfig, 'departments'>): boolean {
  if (roleOf(a) !== 'agent') return false;
  const dep = departments(config).find((d) => d.id === a.department);
  return dep ? dep.isSales : !a.department; // old data without a department = sales
}

export const salesAgents = (config: AppConfig) => config.agents.filter((a) => isSalesAgent(a, config));

/** Recompute the derived lists from the directory. */
export function syncDerived<T extends AppConfig>(config: T): T {
  const titles = jobTitles(config);
  config = {
    ...config,
    jobTitles: titles,
    agents: config.agents.map((a) => {
      const t = titleOf(a, titles);
      return t ? { ...a, titleId: t.id, role: roleFromTitle(t) } : a;
    }),
  };
  const leaders: TeamLeader[] = config.agents
    .filter((a) => roleOf(a) === 'leader')
    .map((a) => ({ id: a.id, name: a.name, email: a.email || '' }));
  const qa: QATarget[] = config.agents
    .filter((a) => roleOf(a) === 'quality' && a.active !== false)
    .map((a) => ({ id: a.id, name: a.name, monthlyTarget: Number(a.monthlyTarget) || 0 }));
  return { ...config, teamLeaders: leaders, qaMembers: qa, departments: departments(config) };
}

const blankPerson = (id: string, name: string, role: EmployeeRole, department: string, extra: Partial<AgentTarget> = {}): AgentTarget => ({
  id,
  name,
  email: '',
  qaOwner: '',
  monthlyTarget: 0,
  weeklyTargets: [0, 0, 0, 0],
  notes: '',
  role,
  department,
  ...extra,
});

/**
 * One-time (idempotent) move of the old separate lists into the directory:
 * old agents → role 'agent' in Sales; old QA members → role 'quality'; old team leaders → role 'leader'.
 */
export function migratePeople<T extends AppConfig>(config: T): T {
  const deps = departments(config);
  const salesId = (deps.find((d) => d.isSales) || deps[0]).id;
  // Only records from before roles existed (no role) are defaulted to Agent in Sales;
  // an explicit '' department means "none" and is kept.
  const agents: AgentTarget[] = config.agents.map((a) =>
    a.role ? { ...a, department: a.department ?? '' } : { ...a, role: 'agent', department: a.department || salesId },
  );
  const has = (id: string, name: string) => agents.some((a) => a.id === id || a.name.trim() === name.trim());

  // Only migrate the old lists when the directory has no people of that role yet.
  if (!agents.some((a) => a.role === 'quality')) {
    for (const q of config.qaMembers || []) {
      if (q && q.name && !has(q.id, q.name)) agents.push(blankPerson(q.id, q.name, 'quality', '', { monthlyTarget: Number(q.monthlyTarget) || 0 }));
    }
  }
  if (!agents.some((a) => a.role === 'leader')) {
    for (const t of config.teamLeaders || []) {
      if (t && t.name && !has(t.id, t.name)) agents.push(blankPerson(t.id, t.name, 'leader', salesId, { email: t.email || '' }));
    }
  }
  return syncDerived({ ...config, agents, departments: deps });
}

// ---------------------------------------------------------------- page access per title
/** Page access for a title — explicit settings win, otherwise sensible defaults from its permissions. */
export function titlePerms(t: JobTitle | undefined): UserPerms {
  if (!t) return { owner: false, admin: false, evaluates: false, leadsTeam: false, evaluated: false, analytics: 'none', productivity: 'none', plan: 'none', coaching: 'none' };
  const admin = Boolean(t.admin || t.owner);
  return {
    owner: Boolean(t.owner),
    admin,
    evaluates: Boolean(t.evaluates),
    leadsTeam: Boolean(t.leadsTeam),
    evaluated: Boolean(t.evaluated),
    analytics: t.analytics ?? (admin || t.evaluates ? 'all' : t.leadsTeam ? 'team' : 'none'),
    productivity: t.productivity ?? (admin ? 'all' : t.evaluates ? 'self' : 'none'),
    plan: t.plan ?? (admin ? 'all' : t.evaluates ? 'self' : 'none'),
    coaching: t.coaching ?? (admin ? 'all' : t.leadsTeam ? 'team' : t.evaluates || t.evaluated ? 'self' : 'none'),
  };
}

/**
 * The system owner. This is the ONLY account that can open the Admin Panel.
 * Fixed in the code on purpose (not a setting): no title, .env value or admin screen can grant admin to anyone else.
 */
export const OWNER_EMAIL = 'mohamed.magdy@engosoft.com' as const;
export const isOwnerEmail = (email: string | undefined) => (email || '').trim().toLowerCase() === OWNER_EMAIL;

/** Final permissions: the owner gets everything; everyone else keeps their title's page access but never admin. */
export function lockPerms(perms: UserPerms, isOwner: boolean): UserPerms {
  // the owner's pages follow their title like everyone else (set in Titles & permissions); only admin is theirs alone
  if (isOwner) return { ...perms, owner: true, admin: true };
  return { ...perms, owner: false, admin: false };
}

export const ALL_PERMS: UserPerms = { owner: true, admin: true, evaluates: false, leadsTeam: false, evaluated: false, analytics: 'all', productivity: 'all', plan: 'all', coaching: 'all' };

/** Agents this QA may evaluate: the ones assigned to them (owner/admin: everyone). */
export function assignedAgents<T extends AgentTarget>(agents: T[], qaName: string, perms: UserPerms): T[] {
  if (perms.owner) return agents;
  return agents.filter((a) => (a.qaOwner || '').trim() === qaName.trim());
}

/** QAs that should be listed as evaluators: the system owner only when they actually have agents or evaluations. */
export function activeQaNames(config: AppConfig, evaluatorNames: string[] = []): string[] {
  const ownerId = jobTitles(config).find((t) => t.owner)?.id;
  const owners = new Set(config.agents.filter((a) => a.titleId === ownerId).map((a) => a.name.trim()));
  const used = new Set(evaluatorNames.map((n) => n.trim()));
  return (config.qaMembers || [])
    .map((q) => q.name)
    .filter((n) => !owners.has(n.trim()) || used.has(n.trim()) || config.agents.some((a) => a.active !== false && (a.qaOwner || '').trim() === n.trim()));
}

/**
 * Fixed automatic distribution of sales agents over the QA team — fair per team:
 * every team leader's agents are spread across the QAs (each QA gets agents from every team),
 * then the monthly load (sum of the agents' monthly targets) is kept even.
 * - An agent chosen by hand keeps their QA (as long as that QA still exists).
 * - An agent with no QA, or auto-given to a QA who left / was paused, gets one automatically.
 * - The system owner never gets agents automatically.
 * Assignments are written into the config (qaOwner + qaAuto), so they don't move day to day.
 * A QA on leave keeps their agents (they wait for them).
 * rebalance: make every automatic assignment again from scratch (hand-picked ones stay).
 */
export function autoAssignQa(config: AppConfig, opts: { rebalance?: boolean } = {}): { config: AppConfig; changed: number } {
  const ownerTitle = jobTitles(config).find((t) => t.owner)?.id;
  const people = config.agents || [];
  const allQa = people.filter((p) => roleOf(p) === 'quality' && p.active !== false).map((p) => p.name.trim());
  const pool = people
    .filter((p) => roleOf(p) === 'quality' && p.active !== false && p.titleId !== ownerTitle)
    .map((p) => p.name.trim());
  if (!pool.length) return { config, changed: 0 };
  const sales = people.filter((a) => a.active !== false && isSalesAgent(a, config));
  const weight = (a: AgentTarget) => Math.max(1, Number(a.monthlyTarget) || 0);
  const team = (a: AgentTarget) => a.teamLeaderId || '';
  const keep = (a: AgentTarget) => {
    const q = (a.qaOwner || '').trim();
    if (!q) return false;
    if (a.qaAuto && opts.rebalance) return false;
    return a.qaAuto ? pool.includes(q) : allQa.includes(q);
  };
  const load = new Map(pool.map((q) => [q, { target: 0, count: 0, teams: new Map<string, number>() }]));
  const add = (q: string, a: AgentTarget) => {
    const l = load.get(q);
    if (!l) return;
    l.target += weight(a);
    l.count += 1;
    l.teams.set(team(a), (l.teams.get(team(a)) || 0) + 1);
  };
  sales.filter(keep).forEach((a) => add((a.qaOwner || '').trim(), a));
  const pick = (t: string) =>
    [...load.entries()].sort(
      (x, y) =>
        (x[1].teams.get(t) || 0) - (y[1].teams.get(t) || 0) ||
        x[1].target - y[1].target ||
        x[1].count - y[1].count ||
        x[0].localeCompare(y[0]),
    )[0][0];
  // team by team, biggest targets first → each QA gets a share of every team, with even load
  const todo = sales
    .filter((x) => !keep(x))
    .sort((x, y) => team(x).localeCompare(team(y)) || weight(y) - weight(x) || x.name.localeCompare(y.name));
  const next = new Map<string, string>();
  for (const a of todo) {
    const q = pick(team(a));
    add(q, a);
    if ((a.qaOwner || '').trim() !== q || !a.qaAuto) next.set(a.id, q);
  }
  if (!next.size) return { config, changed: 0 };
  const agents = people.map((a) => (next.has(a.id) ? { ...a, qaOwner: next.get(a.id)!, qaAuto: true } : a));
  return { config: { ...config, agents }, changed: next.size };
}
