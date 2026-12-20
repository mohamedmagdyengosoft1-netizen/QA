/**
 * Coaching Tracking — shared by the server, the client and the demo.
 *
 * A case opens by itself when an agent's call is evaluated as Critical Error or Needs Coaching,
 * or when the same attribute fails N times within D days. It is assigned to the QA who evaluated
 * the call (the system owner can move it to a team leader or anyone else) and must be done within
 * the SLA, counted on work days only.
 */
import type { AppConfig, CoachingCase, CoachingTrigger, EvaluationSubmission, SessionUser } from '../types';
import { DEFAULT_WORK_DAYS } from './targets';

export const COACHING_RESULTS = new Set<string>(['FAIL — Critical Error', 'Needs Coaching']);

export const slaHoursOf = (c: Pick<AppConfig, 'systemTargets'>) => Math.max(1, Number(c.systemTargets?.coachingSlaHours) || 72);
export const repeatCountOf = (c: Pick<AppConfig, 'systemTargets'>) => Math.max(2, Number(c.systemTargets?.coachingRepeatCount) || 3);
export const repeatDaysOf = (c: Pick<AppConfig, 'systemTargets'>) => Math.max(1, Number(c.systemTargets?.coachingRepeatDays) || 30);
export const monitoringWeightOf = (c: Pick<AppConfig, 'systemTargets'>) => {
  const w = Number(c.systemTargets?.kpiMonitoringWeight);
  return Number.isFinite(w) && w >= 0 && w <= 100 ? w : 50;
};
const workDays = (c: Pick<AppConfig, 'systemTargets'>) =>
  Array.isArray(c.systemTargets?.workDays) && c.systemTargets!.workDays!.length ? c.systemTargets!.workDays! : DEFAULT_WORK_DAYS;

/** start + N hours, where only hours that fall on work days count (Fri/Sat by default don't). */
export function addWorkHours(startIso: string, hours: number, days: number[] = DEFAULT_WORK_DAYS): string {
  let t = new Date(startIso).getTime();
  if (!Number.isFinite(t)) t = Date.now();
  let left = hours * 3_600_000;
  for (let guard = 0; left > 0 && guard < 400; guard++) {
    const d = new Date(t);
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    if (days.includes(d.getDay())) {
      const step = Math.min(left, nextMidnight - t);
      t += step;
      left -= step;
    } else {
      t = nextMidnight;
    }
  }
  return new Date(t).toISOString();
}

export function failedAttributes(ev: EvaluationSubmission, config: Pick<AppConfig, 'criteria'>) {
  return (ev.attributeResults || [])
    .filter((r) => r.result === 'Fail')
    .map((r) => ({
      id: r.attribute_id,
      name: config.criteria.find((c) => c.id === r.attribute_id)?.name || r.attribute_id,
      reasons: (r.error_reasons && r.error_reasons.length ? r.error_reasons : String(r.error_reason || '').split('|'))
        .map((x) => x.trim())
        .filter(Boolean),
    }));
}

function mergeAttrs(a: CoachingCase['attributes'], b: CoachingCase['attributes']) {
  const out = a.map((x) => ({ ...x, reasons: [...x.reasons] }));
  for (const x of b) {
    const hit = out.find((o) => o.id === x.id);
    if (hit) x.reasons.forEach((r) => hit.reasons.includes(r) || hit.reasons.push(r));
    else out.push({ ...x, reasons: [...x.reasons] });
  }
  return out;
}

/** Which rule (if any) this evaluation trips. */
export function triggerOf(ev: EvaluationSubmission, all: EvaluationSubmission[], config: AppConfig): CoachingTrigger | null {
  if (ev.finalResult === 'FAIL — Critical Error') return 'critical';
  if (ev.finalResult === 'Needs Coaching') return 'needs_coaching';
  const failed = new Set(failedAttributes(ev, config).map((a) => a.id));
  if (!failed.size) return null;
  const since = new Date(ev.timestamp).getTime() - repeatDaysOf(config) * 86_400_000;
  const mine = all.filter((e) => e.employee.trim() === ev.employee.trim() && new Date(e.timestamp).getTime() >= since);
  if (!mine.some((e) => e.id === ev.id)) mine.push(ev);
  for (const id of failed) {
    const n = mine.filter((e) => (e.attributeResults || []).some((r) => r.attribute_id === id && r.result === 'Fail')).length;
    if (n >= repeatCountOf(config)) return 'repeat';
  }
  return null;
}

const rank: Record<CoachingTrigger, number> = { critical: 3, needs_coaching: 2, repeat: 1 };

/**
 * After an evaluation is saved: open a new case, or add the evaluation to the agent's open case.
 * Returns the case that changed (or null).
 */
export function applyEvaluation(
  ev: EvaluationSubmission,
  ctx: { config: AppConfig; evaluations: EvaluationSubmission[]; cases: CoachingCase[]; newId: () => string },
): { kind: 'created' | 'updated'; case: CoachingCase } | null {
  const trigger = triggerOf(ev, ctx.evaluations, ctx.config);
  if (!trigger) return null;
  const attrs = failedAttributes(ev, ctx.config);
  const open = ctx.cases.find((c) => c.status === 'open' && c.agent.trim() === ev.employee.trim());
  if (open) {
    if (open.evaluationIds.includes(ev.id)) return null;
    const next: CoachingCase = {
      ...open,
      evaluationIds: [...open.evaluationIds, ev.id],
      attributes: mergeAttrs(open.attributes, attrs),
      trigger: rank[trigger] > rank[open.trigger] ? trigger : open.trigger,
    };
    return { kind: 'updated', case: next };
  }
  const agent = ctx.config.agents.find((a) => a.name.trim() === ev.employee.trim());
  const createdAt = ev.timestamp || new Date().toISOString();
  return {
    kind: 'created',
    case: {
      id: ctx.newId(),
      agent: ev.employee,
      agentId: agent?.id,
      teamLeaderId: ev.teamLeaderId || agent?.teamLeaderId,
      teamLeaderName: ev.teamLeaderName,
      trigger,
      evaluationIds: [ev.id],
      attributes: attrs,
      createdAt,
      dueAt: addWorkHours(createdAt, slaHoursOf(ctx.config), workDays(ctx.config)),
      assignee: ev.evaluator,
      status: 'open',
    },
  };
}

/** An evaluation was deleted: drop it from its case; a case left with no evaluation disappears. */
export function removeEvaluation(cases: CoachingCase[], evalId: string): { changed: CoachingCase[]; removed: string[] } {
  const changed: CoachingCase[] = [];
  const removed: string[] = [];
  for (const c of cases) {
    if (!c.evaluationIds.includes(evalId)) continue;
    const ids = c.evaluationIds.filter((x) => x !== evalId);
    if (!ids.length) removed.push(c.id);
    else changed.push({ ...c, evaluationIds: ids });
  }
  return { changed, removed };
}

/**
 * The system owner corrected an evaluation. Cases already done (or cancelled) stay as history.
 * An open case loses the evaluation; if nothing is left it is cancelled (not deleted) so the
 * history shows why. Then the corrected evaluation goes through the normal rules again
 * (unless a finished case already covered it, so the agent isn't coached twice for one call).
 */
export function reapplyEvaluation(
  ev: EvaluationSubmission,
  ctx: { config: AppConfig; evaluations: EvaluationSubmission[]; cases: CoachingCase[]; newId: () => string; by: string },
): { changed: CoachingCase[]; created?: CoachingCase } {
  const changed: CoachingCase[] = [];
  let cases = ctx.cases.map((c) => {
    if (c.status !== 'open' || !c.evaluationIds.includes(ev.id)) return c;
    const ids = c.evaluationIds.filter((x) => x !== ev.id);
    const rest = ctx.evaluations.filter((e) => ids.includes(e.id));
    const next: CoachingCase = ids.length
      ? { ...c, evaluationIds: ids, attributes: rest.reduce((acc, e) => mergeAttrs(acc, failedAttributes(e, ctx.config)), [] as CoachingCase['attributes']) }
      : { ...c, evaluationIds: ids, status: 'cancelled', cancelledReason: `التقييم اتعدّل بواسطة ${ctx.by}`, doneBy: ctx.by, doneAt: new Date().toISOString() };
    changed.push(next);
    return next;
  });
  const covered = cases.some((c) => c.status === 'done' && c.evaluationIds.includes(ev.id));
  if (covered) return { changed };
  // a cancelled-by-edit case shouldn't count as the agent's open case
  cases = cases.filter((c) => c.status === 'open');
  // a case opened by a correction gets its full time from now — the QA couldn't have coached it earlier
  const res = applyEvaluation({ ...ev, timestamp: new Date().toISOString() }, { ...ctx, cases });
  if (!res) return { changed };
  if (res.kind === 'updated') {
    const i = changed.findIndex((c) => c.id === res.case.id);
    if (i >= 0) changed[i] = res.case;
    else changed.push(res.case);
    return { changed };
  }
  return { changed, created: res.case };
}

// ------------------------------------------------------------------ status, outcome, KPI
export type CaseState = 'open' | 'due_soon' | 'overdue' | 'done_on_time' | 'done_late' | 'cancelled';

export function caseState(c: CoachingCase, now = Date.now()): CaseState {
  if (c.status === 'cancelled') return 'cancelled';
  const due = new Date(c.dueAt).getTime();
  if (c.status === 'done') return new Date(c.doneAt || 0).getTime() <= due ? 'done_on_time' : 'done_late';
  if (now > due) return 'overdue';
  return due - now <= 24 * 3_600_000 ? 'due_soon' : 'open';
}

/** Did the coaching work? Looks at the agent's evaluations after it on the same attributes. */
export function caseOutcome(c: CoachingCase, evaluations: EvaluationSubmission[]): 'improved' | 'repeated' | 'waiting' | null {
  if (c.status !== 'done' || !c.doneAt) return null;
  const after = new Date(c.doneAt).getTime();
  const ids = new Set(c.attributes.map((a) => a.id));
  const later = evaluations
    .filter((e) => e.employee.trim() === c.agent.trim() && new Date(e.timestamp).getTime() > after)
    .flatMap((e) => (e.attributeResults || []).filter((r) => ids.has(r.attribute_id) && r.result !== 'N/A'));
  if (!later.length) return 'waiting';
  return later.some((r) => r.result === 'Fail') ? 'repeated' : 'improved';
}

export interface CoachingKpi {
  /** cases that should be done by now (done + overdue open) */
  required: number;
  done: number;
  onTime: number;
  late: number;
  overdue: number;
  /** open and not due yet — not counted for or against */
  pending: number;
  /** done ÷ required (null when nothing was required) */
  pct: number | null;
  onTimePct: number | null;
}

export function coachingKpi(cases: CoachingCase[], now = Date.now()): CoachingKpi {
  let done = 0, onTime = 0, late = 0, overdue = 0, pending = 0;
  for (const c of cases) {
    const s = caseState(c, now);
    if (s === 'done_on_time') { done++; onTime++; }
    else if (s === 'done_late') { done++; late++; }
    else if (s === 'overdue') overdue++;
    else if (s === 'open' || s === 'due_soon') pending++;
  }
  const required = done + overdue;
  return {
    required, done, onTime, late, overdue, pending,
    pct: required ? (done / required) * 100 : null,
    onTimePct: required ? (onTime / required) * 100 : null,
  };
}

/** Cases this person may see (server filter + client). */
export function scopeCases(cases: CoachingCase[], user: Pick<SessionUser, 'name' | 'personId' | 'perms'>): CoachingCase[] {
  const p = user.perms.coaching;
  const me = user.name.trim();
  if (p === 'all') return cases;
  if (p === 'none') return [];
  return cases.filter(
    (c) =>
      c.assignee.trim() === me ||
      c.agent.trim() === me ||
      (p === 'team' && Boolean(user.personId) && c.teamLeaderId === user.personId),
  );
}

export const TRIGGER_LABEL: Record<CoachingTrigger, string> = {
  critical: 'Critical Error',
  needs_coaching: 'Needs Coaching',
  repeat: 'غلط متكرر',
};
export const METHOD_LABEL: Record<string, string> = {
  meeting: 'مقابلة',
  call: 'مكالمة',
  call_review: 'سمّعه المكالمة',
  other: 'حاجة تانية',
};
