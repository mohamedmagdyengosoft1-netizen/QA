// What each person should act on today — shown under the bell in the header.
//  • QA:          who to listen to today (daily plan) + coaching assigned to them (overdue / due soon / open)
//  • Team leader: team members who failed in the last 7 days, team coaching that is overdue at the QA,
//                 coaching moved to them, repeated mistakes in the team
//  • Owner:       overdue coaching per person, QAs still behind today's plan
//  • Agent:       new evaluations and coaching agreements waiting for "اطّلعت"
import type { AppConfig, CoachingCase, EvaluationSubmission, SessionUser } from '../types';
import { caseState, COACHING_RESULTS, TRIGGER_LABEL } from './coaching';
import { buildDailyPlan } from './dailyPlan';
import { formatDateShort } from './format';
import { trf, tr } from '../i18n';

export type NotifTone = 'red' | 'amber' | 'blue' | 'green' | 'violet';
export type NotifAction = { type: 'start'; agent: string } | { type: 'coaching' } | { type: 'me' } | { type: 'plan' } | { type: 'kpis' };

export interface Notif {
  id: string;
  group: string;
  tone: NotifTone;
  title: string;
  sub?: string;
  action?: NotifAction;
  /** counts on the red badge */
  urgent: boolean;
}

const hoursText = (ms: number) => {
  const h = Math.max(1, Math.round(Math.abs(ms) / 3_600_000));
  return h >= 24 ? trf('{0} يوم', [Math.floor(h / 24)]) : trf('{0} ساعة', [h]);
};
const first = (n: string) => n.split(/\s+/).slice(0, 2).join(' ');

function coachingItems(cases: CoachingCase[], group: string, now: number, withAssignee = false): Notif[] {
  const out: Notif[] = [];
  for (const c of cases) {
    if (c.status !== 'open') continue;
    const st = caseState(c, now);
    const left = new Date(c.dueAt).getTime() - now;
    const who = withAssignee ? ` · ${trf('عند {0}', [first(c.assignee)])}` : '';
    if (st === 'overdue')
      out.push({ id: `co-${c.id}`, group, tone: 'red', urgent: true, title: trf('كوتشينج {0} متأخر {1}', [first(c.agent), hoursText(left)]), sub: `${tr(TRIGGER_LABEL[c.trigger])}${who}`, action: { type: 'coaching' } });
    else if (st === 'due_soon')
      out.push({ id: `co-${c.id}`, group, tone: 'amber', urgent: true, title: trf('كوتشينج {0} — فاضل {1}', [first(c.agent), hoursText(left)]), sub: `${tr(TRIGGER_LABEL[c.trigger])}${who}`, action: { type: 'coaching' } });
    else
      out.push({ id: `co-${c.id}`, group, tone: 'blue', urgent: false, title: trf('كوتشينج {0} — فاضل {1}', [first(c.agent), hoursText(left)]), sub: `${tr(TRIGGER_LABEL[c.trigger])}${who}`, action: { type: 'coaching' } });
  }
  const rank = { red: 0, amber: 1, violet: 2, blue: 3, green: 4 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

export function buildNotifications(config: AppConfig, evaluations: EvaluationSubmission[], cases: CoachingCase[], user: SessionUser | null, now = new Date()): Notif[] {
  if (!user || user.demo) return [];
  const p = user.perms;
  const me = user.name.trim();
  const t = now.getTime();
  const out: Notif[] = [];

  // ---- QA: today's plan
  if (p.evaluates) {
    const plan = buildDailyPlan(config, evaluations, now);
    const mine = plan.plans.find((x) => x.qa.trim() === me);
    if (plan.isWorkDay && mine) {
      const todo = mine.items.filter((i) => i.left > 0);
      const g = trf('خطة النهارده — فاضل {0} مكالمة', [todo.reduce((s, i) => s + i.left, 0)]);
      todo.slice(0, 8).forEach((i) =>
        out.push({ id: `plan-${i.agent}`, group: g, tone: 'blue', urgent: true, title: first(i.agent), sub: trf('فاضل {0} مكالمة النهارده', [i.left]), action: { type: 'start', agent: i.agent } }),
      );
      if (todo.length > 8) out.push({ id: 'plan-more', group: g, tone: 'blue', urgent: false, title: trf('و{0} موظف كمان', [todo.length - 8]), action: { type: 'plan' } });
      if (!todo.length && mine.items.length)
        out.push({ id: 'plan-done', group: g, tone: 'green', urgent: false, title: tr('خلّصت خطة النهارده 👏'), action: { type: 'plan' } });
    }
  }

  // ---- coaching assigned to me (QA, or a team leader the case was moved to)
  out.push(...coachingItems(cases.filter((c) => c.assignee.trim() === me), tr('الكوتشينج اللي عليك'), t));

  // ---- team leader: their team
  if (p.leadsTeam && user.personId) {
    const team = config.agents.filter((a) => a.teamLeaderId === user.personId).map((a) => a.name.trim());
    const g = tr('فريقك');
    const week = t - 7 * 86_400_000;
    evaluations
      .filter((e) => team.includes(e.employee.trim()) && COACHING_RESULTS.has(e.finalResult) && new Date(e.timestamp).getTime() >= week)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 6)
      .forEach((e) =>
        out.push({
          id: `tf-${e.id}`,
          group: g,
          tone: e.finalResult.startsWith('FAIL') ? 'red' : 'amber',
          urgent: true,
          title: trf('{0} وقع {1}', [first(e.employee), e.finalResult.startsWith('FAIL') ? 'Critical Error' : 'Needs Coaching']),
          sub: `${formatDateShort((e.callDate || e.timestamp).slice(0, 10))} · ${Math.round(e.accuracy)}% · ${trf('قيّمه {0}', [first(e.evaluator)])}`,
          action: { type: 'coaching' },
        }),
      );
    const teamCases = cases.filter((c) => team.includes(c.agent.trim()) && c.assignee.trim() !== me);
    coachingItems(teamCases, g, t, true)
      .filter((n) => n.tone === 'red')
      .forEach((n) => out.push({ ...n, sub: `${n.sub} — ${tr('تابع معاه')}` }));
    teamCases
      .filter((c) => c.status === 'open' && c.trigger === 'repeat')
      .forEach((c) =>
        out.push({ id: `rep-${c.id}`, group: g, tone: 'violet', urgent: false, title: trf('{0} بيكرر نفس الغلط', [first(c.agent)]), sub: c.attributes.map((a) => a.name).join('، '), action: { type: 'coaching' } }),
      );
  }

  // ---- owner: the whole team at a glance
  if (p.owner) {
    const g = tr('الفريق كله');
    const late = new Map<string, number>();
    cases.filter((c) => c.status === 'open' && caseState(c, t) === 'overdue').forEach((c) => late.set(c.assignee, (late.get(c.assignee) || 0) + 1));
    [...late.entries()].forEach(([who, n]) =>
      out.push({ id: `own-late-${who}`, group: g, tone: 'red', urgent: true, title: trf('{0} عنده {1} كوتشينج متأخر', [first(who), n]), action: { type: 'coaching' } }),
    );
    const plan = buildDailyPlan(config, evaluations, now);
    if (plan.isWorkDay)
      plan.plans
        .filter((x) => x.qa.trim() !== me)
        .forEach((x) => {
          const left = x.items.reduce((s, i) => s + i.left, 0);
          if (left > 0)
            out.push({ id: `own-plan-${x.qa}`, group: g, tone: 'blue', urgent: false, title: trf('{0} فاضله {1} مكالمة من خطة النهارده', [first(x.qa), left]), sub: trf('سمع {0} من {1}', [x.done, x.quota]), action: { type: 'plan' } });
        });
  }

  // ---- agent: things waiting for "اطّلعت"
  if (p.evaluated) {
    const g = tr('ليك');
    const month = t - 30 * 86_400_000;
    evaluations
      .filter((e) => e.employee.trim() === me && !e.acknowledgedAt && new Date(e.timestamp).getTime() >= month)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 5)
      .forEach((e) =>
        out.push({ id: `my-${e.id}`, group: g, tone: 'blue', urgent: true, title: trf(e.editedAt ? 'تقييمك اتعدّل — {0}%' : 'تقييم جديد — {0}%', [Math.round(e.accuracy)]), sub: `${formatDateShort((e.callDate || e.timestamp).slice(0, 10))} · ${e.finalResult}`, action: { type: 'me' } }),
      );
    cases
      .filter((c) => c.agent.trim() === me && c.status === 'done' && !c.acknowledgedAt)
      .forEach((c) =>
        out.push({ id: `myc-${c.id}`, group: g, tone: 'amber', urgent: true, title: tr('اتفاق كوتشينج مستنيك تطّلع عليه'), sub: c.actionPlan || c.attributes.map((a) => a.name).join('، '), action: { type: 'me' } }),
      );
  }
  return out;
}
