import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  HeartHandshake,
  History,
  Repeat2,
  Search,
  TrendingUp,
  UserCog,
  X,
} from 'lucide-react';
import type { AppConfig, CoachingCase, CoachingMethod, EvaluationSubmission, SessionUser } from '../types';
import { caseOutcome, caseState, coachingKpi, METHOD_LABEL, slaHoursOf, TRIGGER_LABEL, type CaseState } from '../utils/coaching';
import { assignCoaching, cancelCoaching, markCoachingDone } from '../services/sheetService';
import { formatLatinNumber } from '../utils/format';
import { tr, trf } from '../i18n';
import { shortName } from './AgentPerformanceCharts';

const card = 'bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800';

const STATE: Record<CaseState, { label: string; cls: string }> = {
  open: { label: 'مفتوحة', cls: 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900' },
  due_soon: { label: 'قرّب ميعادها', cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900' },
  overdue: { label: 'متأخرة', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900' },
  done_on_time: { label: 'اتعملت في الميعاد', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900' },
  done_late: { label: 'اتعملت متأخر', cls: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900' },
  cancelled: { label: 'ملغية', cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
};
const TRIGGER_CLS: Record<string, string> = {
  critical: 'bg-rose-600 text-white',
  needs_coaching: 'bg-amber-500 text-white',
  repeat: 'bg-violet-600 text-white',
};
const OUTCOME: Record<string, { label: string; cls: string }> = {
  improved: { label: 'اتحسّن بعدها', cls: 'text-emerald-700 dark:text-emerald-300' },
  repeated: { label: 'وقع تاني في نفس النقطة', cls: 'text-rose-700 dark:text-rose-300' },
  waiting: { label: 'مستني تقييم جديد عشان نعرف', cls: 'text-slate-500 dark:text-slate-400' },
};

/** "فاضل 1 يوم و 5 ساعات" / "متأخرة 3 ساعات" */
function timeLeft(ms: number): string {
  const late = ms < 0;
  const h = Math.floor(Math.abs(ms) / 3_600_000);
  const d = Math.floor(h / 24);
  const rest = h % 24;
  const txt = d ? (rest ? trf('{0} يوم و {1} ساعة', [d, rest]) : trf('{0} يوم', [d])) : h ? trf('{0} ساعة', [h]) : tr('أقل من ساعة');
  return late ? trf('متأخرة {0}', [txt]) : trf('فاضل {0}', [txt]);
}
const fmtDateTime = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};
const localInput = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

interface Props {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  cases: CoachingCase[];
  user: SessionUser | null;
  onChanged: (c: CoachingCase) => void;
}

export const CoachingView: React.FC<Props> = ({ config, evaluations, cases, user, onChanged }) => {
  const isOwner = !user || user.demo ? true : user.perms.owner;
  const me = user?.name || '';
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const [status, setStatus] = useState<'active' | 'overdue' | 'done' | 'cancelled' | 'all'>('active');
  const [who, setWho] = useState('all');
  const [team, setTeam] = useState('all');
  const [q, setQ] = useState('');
  const [doing, setDoing] = useState<CoachingCase | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const assignees = useMemo(() => [...new Set(cases.map((c) => c.assignee))].sort(), [cases]);
  const leaders = config.teamLeaders || [];
  const people = config.agents.filter((a) => a.active !== false);

  const kpi = coachingKpi(cases.filter((c) => c.status !== 'cancelled'), now);
  const doneCases = cases.filter((c) => c.status === 'done');
  const outcomes = doneCases.map((c) => caseOutcome(c, evaluations));
  const judged = outcomes.filter((o) => o === 'improved' || o === 'repeated').length;
  const improved = outcomes.filter((o) => o === 'improved').length;

  const list = cases
    .filter((c) => {
      const s = caseState(c, now);
      if (status === 'active' && !(s === 'open' || s === 'due_soon' || s === 'overdue')) return false;
      if (status === 'overdue' && s !== 'overdue') return false;
      if (status === 'done' && c.status !== 'done') return false;
      if (status === 'cancelled' && c.status !== 'cancelled') return false;
      if (who !== 'all' && c.assignee !== who) return false;
      if (team !== 'all' && c.teamLeaderId !== team) return false;
      if (q.trim() && !c.agent.toLowerCase().includes(q.trim().toLowerCase())) return false;
      return true;
    })
    .sort((a, b) => (a.status === 'open' && b.status === 'open' ? a.dueAt.localeCompare(b.dueAt) : b.createdAt.localeCompare(a.createdAt)));

  const run = async (fn: () => Promise<CoachingCase>) => {
    setErr('');
    try {
      onChanged(await fn());
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      return false;
    }
  };

  const stat = (label: string, value: string, sub: string, icon: React.ReactNode, tone: string) => (
    <div className={`${card} p-5`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}</span>
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tone}`}>{icon}</span>
      </div>
      <div className="font-num text-3xl font-extrabold text-[#0F172A] dark:text-white mt-2">{value}</div>
      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">{sub}</div>
    </div>
  );
  const chip = (on: boolean) =>
    `min-h-[36px] px-3.5 rounded-xl text-xs font-extrabold border transition-all ${
      on ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0046FF]'
    }`;
  const sel = 'min-h-[36px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0F172A] dark:text-white';

  return (
    <div className="space-y-6 animate-pop-in">
      <header>
        <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2.5">
          <HeartHandshake className="w-7 h-7 text-[#0046FF]" />
          Coaching Tracking
        </h1>
        <p className="mt-2 text-sm font-semibold text-slate-600 dark:text-slate-300 max-w-3xl">
          {trf('أي تقييم Critical Error أو Needs Coaching، أو نفس الغلط {0} مرات في {1} يوم، بيفتح حالة كوتشينج لوحده على الكوالتي اللي قيّم. لازم تتعمل خلال {2} ساعة شغل.', [
            config.systemTargets?.coachingRepeatCount || 3,
            config.systemTargets?.coachingRepeatDays || 30,
            slaHoursOf(config),
          ])}
        </p>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stat(tr('مفتوحة'), formatLatinNumber(kpi.pending + kpi.overdue), trf('منهم {0} قرّب ميعادها', [cases.filter((c) => caseState(c, now) === 'due_soon').length]), <Clock className="w-5 h-5" />, 'bg-blue-50 text-[#0046FF] dark:bg-blue-950/50 dark:text-blue-300')}
        {stat(tr('متأخرة'), formatLatinNumber(kpi.overdue), tr('عدّى ميعادها ولسه ما اتعملتش'), <AlertTriangle className="w-5 h-5" />, 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300')}
        {stat(
          tr('اتعملت في الميعاد'),
          kpi.onTimePct == null ? '—' : `${formatLatinNumber(kpi.onTimePct, 0)}%`,
          trf('{0} في الميعاد · {1} متأخر · من {2} مطلوب', [kpi.onTime, kpi.late, kpi.required]),
          <CheckCircle2 className="w-5 h-5" />,
          'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300',
        )}
        {stat(
          tr('اتحسّن بعد الكوتشينج'),
          judged ? `${formatLatinNumber((improved / judged) * 100, 0)}%` : '—',
          judged ? trf('{0} من {1} عدّوا نفس النقطة بعدها', [improved, judged]) : tr('مستني تقييمات بعد الكوتشينج'),
          <TrendingUp className="w-5 h-5" />,
          'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300',
        )}
      </div>

      <section className={`${card} p-5 md:p-6`}>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {(
            [
              ['active', 'محتاجة كوتشينج'],
              ['overdue', 'متأخرة'],
              ['done', 'اتعملت'],
              ['cancelled', 'ملغية'],
              ['all', 'الكل'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" className={chip(status === id)} onClick={() => setStatus(id)}>
              {tr(label)}
            </button>
          ))}
          <span className="flex-1" />
          <label className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ابحث باسم الموظف')} className={`${sel} ps-9 w-48`} />
          </label>
          <select className={sel} value={who} onChange={(e) => setWho(e.target.value)} aria-label={tr('مسؤول الكوتشينج')}>
            <option value="all">{tr('كل المسؤولين')}</option>
            {assignees.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          {leaders.length > 0 && (
            <select className={sel} value={team} onChange={(e) => setTeam(e.target.value)} aria-label={tr('الفريق')}>
              <option value="all">{tr('كل الفرق')}</option>
              {leaders.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          )}
        </div>

        {err && <div role="alert" className="mb-3 p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900 text-sm font-bold">{err}</div>}

        {list.length === 0 ? (
          <div className="py-14 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
            <HeartHandshake className="w-10 h-10 mx-auto mb-3 opacity-40" />
            {status === 'active' ? tr('مفيش حالات محتاجة كوتشينج دلوقتي 👏') : tr('مفيش حالات هنا.')}
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((c) => {
              const s = caseState(c, now);
              const outcome = caseOutcome(c, evaluations);
              const canDo = c.status === 'open' && (isOwner || c.assignee.trim() === me.trim());
              const evs = evaluations.filter((e) => c.evaluationIds.includes(e.id));
              return (
                <article key={c.id} className={`rounded-2xl border p-4 transition-colors ${s === 'overdue' ? 'border-rose-200 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/10' : 'border-slate-200 dark:border-slate-800'}`}>
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-br from-[#0046FF] to-violet-600 text-white flex items-center justify-center font-extrabold">{c.agent.charAt(0)}</span>
                    <div className="flex-1 min-w-[220px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => setHistory(c.agent)} className="font-extrabold text-[#0F172A] dark:text-white hover:text-[#0046FF] dark:hover:text-blue-300 text-start" dir="auto" title={`${c.agent} — ${tr('تاريخ الكوتشينج للموظف')}`}>
                          {shortName(c.agent)}
                        </button>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${TRIGGER_CLS[c.trigger]}`}>{tr(TRIGGER_LABEL[c.trigger])}</span>
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${STATE[s].cls}`}>{tr(STATE[s].label)}</span>
                        {c.evaluationIds.length > 1 && <span className="text-[11px] font-bold text-slate-500">{trf('{0} تقييمات', [c.evaluationIds.length])}</span>}
                      </div>
                      <div className="mt-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {c.teamLeaderName ? `${tr('التيم ليدر')}: ${c.teamLeaderName} · ` : ''}
                        {tr('اتفتحت')} <span className="font-num" dir="ltr">{fmtDateTime(c.createdAt)}</span>
                        {evs[0] ? ` · ${tr('الدقة')} ${formatLatinNumber(evs[0].accuracy, 0)}%` : ''}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {c.attributes.map((a) => (
                          <span key={a.id} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            {a.name}
                            {a.reasons.length ? <span className="opacity-70"> — {a.reasons.join('، ')}</span> : null}
                          </span>
                        ))}
                      </div>
                      {c.status === 'done' && (
                        <div className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-0.5">
                          <div>
                            <CheckCircle2 className="inline w-3.5 h-3.5 text-emerald-600 me-1" />
                            {trf('{0} · {1} · {2}', [c.doneBy || '', tr(METHOD_LABEL[c.method || 'other']), fmtDateTime(c.doneAt)])}
                            {c.acknowledgedAt && <span className="ms-2 text-emerald-700 dark:text-emerald-300 font-bold">✓ {tr('الموظف اطّلع')}</span>}
                          </div>
                          {c.actionPlan && <div><b>{tr('الاتفاق')}:</b> {c.actionPlan}</div>}
                          {c.notes && <div className="opacity-80">{c.notes}</div>}
                          {outcome && <div className={`font-extrabold ${OUTCOME[outcome].cls}`}>{tr(OUTCOME[outcome].label)}</div>}
                        </div>
                      )}
                      {c.status === 'cancelled' && c.cancelledReason && <div className="mt-2 text-xs font-semibold text-slate-500">{c.cancelledReason}</div>}
                    </div>

                    <div className="flex flex-col items-end gap-2 min-w-[190px]">
                      <AssigneeLine
                        c={c}
                        canMove={isOwner && c.status === 'open'}
                        people={people.map((p) => p.name)}
                        onMove={(name) => run(() => assignCoaching(c.id, name))}
                      />
                      {c.status === 'open' && (
                        <div className={`text-xs font-extrabold font-num ${s === 'overdue' ? 'text-rose-600 dark:text-rose-300' : s === 'due_soon' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'}`}>
                          <Clock className="inline w-3.5 h-3.5 me-1" />
                          {timeLeft(new Date(c.dueAt).getTime() - now)}
                        </div>
                      )}
                      <div className="text-[11px] font-bold text-slate-500" dir="ltr">{tr('الميعاد')}: {fmtDateTime(c.dueAt)}</div>
                      <div className="flex gap-2">
                        {canDo && (
                          <button type="button" onClick={() => setDoing(c)} className="min-h-[36px] px-3.5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            {tr('اتعمل الكوتشينج')}
                          </button>
                        )}
                        {isOwner && c.status === 'open' && (
                          <button
                            type="button"
                            title={tr('إلغاء الحالة')}
                            aria-label={tr('إلغاء الحالة')}
                            onClick={() => {
                              const reason = window.prompt(tr('سبب الإلغاء؟')) ?? '';
                              run(() => cancelCoaching(c.id, reason));
                            }}
                            className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {doing && (
        <DoneDialog
          c={doing}
          onClose={() => setDoing(null)}
          onSave={async (b) => {
            const ok = await run(() => markCoachingDone(doing.id, b));
            if (ok) setDoing(null);
          }}
        />
      )}
      {history && <HistoryDialog agent={history} cases={cases} evaluations={evaluations} onClose={() => setHistory(null)} />}
    </div>
  );
};

const Modal: React.FC<{ title: React.ReactNode; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({ title, onClose, children, wide }) =>
  createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[88vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#121829] border border-slate-200 dark:border-slate-800 shadow-2xl animate-pop-in`} dir="rtl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-[#121829]/95 backdrop-blur">
          <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label={tr('إغلاق')} className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>,
    document.body,
  );

const DoneDialog: React.FC<{
  c: CoachingCase;
  onClose: () => void;
  onSave: (b: { method: CoachingMethod; notes: string; actionPlan: string; doneAt: string }) => void;
}> = ({ c, onClose, onSave }) => {
  const [method, setMethod] = useState<CoachingMethod>('meeting');
  const [when, setWhen] = useState(localInput());
  const [actionPlan, setActionPlan] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const field = 'w-full px-3 py-2.5 rounded-2xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white outline-none focus:ring-2 focus:ring-[#0046FF]';
  return (
    <Modal title={trf('الكوتشينج اتعمل مع {0}', [c.agent])} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {c.attributes.map((a) => (
            <span key={a.id} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">{a.name}</span>
          ))}
        </div>
        <div>
          <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">{tr('اتعمل إزاي')}</span>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(METHOD_LABEL) as CoachingMethod[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`min-h-[42px] rounded-xl border text-sm font-extrabold ${method === m ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}
              >
                {tr(METHOD_LABEL[m])}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">{tr('اتعمل إمتى')}</span>
          <input type="datetime-local" className={`${field} font-num`} dir="ltr" value={when} max={localInput()} onChange={(e) => setWhen(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">{tr('اتفقتوا على إيه (Action Plan)')}</span>
          <textarea className={field} rows={3} value={actionPlan} onChange={(e) => setActionPlan(e.target.value)} placeholder={tr('مثال: يعرّف بنفسه وبالشركة في أول 10 ثواني، وهنراجع 3 مكالمات الأسبوع الجاي')} />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">{tr('ملاحظات')}</span>
          <textarea className={field} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <button
          type="button"
          disabled={busy || !actionPlan.trim()}
          onClick={async () => {
            setBusy(true);
            await onSave({ method, notes, actionPlan, doneAt: new Date(when).toISOString() });
            setBusy(false);
          }}
          className="w-full min-h-[48px] rounded-2xl bg-[#16A34A] hover:bg-emerald-700 text-white font-extrabold disabled:opacity-50"
        >
          {busy ? tr('جاري الحفظ...') : tr('تسجيل إن الكوتشينج اتعمل')}
        </button>
        {!actionPlan.trim() && <p className="text-[11px] font-bold text-slate-500 text-center">{tr('اكتب الاتفاق الأول — ده اللي بيتراجع عليه بعدين.')}</p>}
      </div>
    </Modal>
  );
};

/** Everything that happened with one agent: when they fell, who coached them, did it work. */
export const HistoryDialog: React.FC<{ agent: string; cases: CoachingCase[]; evaluations: EvaluationSubmission[]; onClose: () => void }> = ({ agent, cases, evaluations, onClose }) => {
  const mine = cases.filter((c) => c.agent === agent).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const k = coachingKpi(mine.filter((c) => c.status !== 'cancelled'));
  return (
    <Modal
      wide
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2">
          <History className="w-5 h-5 text-[#0046FF]" />
          {trf('تاريخ الكوتشينج — {0}', [agent])}
        </span>
      }
    >
      <div className="grid grid-cols-3 gap-3 mb-5">
        {[
          [tr('حالات'), mine.length],
          [tr('اتعمل'), k.done],
          [tr('متأخر / لسه'), k.late + k.overdue],
        ].map(([l, v]) => (
          <div key={String(l)} className="rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-center">
            <div className="text-[11px] font-bold text-slate-500">{l}</div>
            <div className="font-num text-2xl font-extrabold text-[#0F172A] dark:text-white">{v}</div>
          </div>
        ))}
      </div>
      {mine.length === 0 ? (
        <p className="text-sm font-bold text-slate-500 text-center py-8">{tr('مفيش كوتشينج للموظف ده.')}</p>
      ) : (
        <ol className="relative border-s-2 border-slate-200 dark:border-slate-800 ms-2 space-y-5">
          {mine.map((c) => {
            const s = caseState(c);
            const o = caseOutcome(c, evaluations);
            return (
              <li key={c.id} className="ms-5">
                <span className={`absolute -start-[9px] mt-1.5 w-4 h-4 rounded-full border-2 border-white dark:border-[#121829] ${s === 'overdue' ? 'bg-rose-500' : c.status === 'done' ? 'bg-emerald-500' : c.status === 'cancelled' ? 'bg-slate-400' : 'bg-[#0046FF]'}`} />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-num text-xs font-extrabold text-slate-500" dir="ltr">{fmtDateTime(c.createdAt)}</span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${TRIGGER_CLS[c.trigger]}`}>{tr(TRIGGER_LABEL[c.trigger])}</span>
                  <span className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${STATE[s].cls}`}>{tr(STATE[s].label)}</span>
                </div>
                <div className="mt-1 text-sm font-bold text-[#0F172A] dark:text-white">{c.attributes.map((a) => a.name).join('، ')}</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {c.status === 'done'
                    ? trf('{0} عمله {1} ({2})', [fmtDateTime(c.doneAt), c.doneBy || c.assignee, tr(METHOD_LABEL[c.method || 'other'])])
                    : c.status === 'cancelled'
                      ? tr('اتلغت')
                      : trf('على {0} · الميعاد {1}', [c.assignee, fmtDateTime(c.dueAt)])}
                </div>
                {c.actionPlan && <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300"><b>{tr('الاتفاق')}:</b> {c.actionPlan}</div>}
                {o && (
                  <div className={`mt-0.5 text-xs font-extrabold ${OUTCOME[o].cls}`}>
                    {o === 'repeated' && <Repeat2 className="inline w-3.5 h-3.5 me-1" />}
                    {tr(OUTCOME[o].label)}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
};

/** "مسؤول الكوتشينج: الاسم" + a small "نقل" button (Quality Manager only) that opens the list */
const AssigneeLine: React.FC<{ c: CoachingCase; canMove: boolean; people: string[]; onMove: (name: string) => void }> = ({ c, canMove, people, onMove }) => {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const options = people.filter((p) => p !== c.assignee);
  return (
    <div className="text-end">
      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{tr('مسؤول الكوتشينج')}</div>
      <div className="flex items-center justify-end gap-2">
        <span className="text-sm font-extrabold text-[#0F172A] dark:text-white inline-flex items-center gap-1.5" dir="auto">
          <UserCog className="w-4 h-4 text-[#0046FF] dark:text-blue-300" />
          {c.assignee}
        </span>
        {canMove && !open && (
          <button type="button" onClick={() => setOpen(true)} className="min-h-[28px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold text-[#0046FF] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-white/5">
            {tr('نقل')}
          </button>
        )}
      </div>
      {c.assignedBy && <div className="text-[10px] font-bold text-slate-400">{trf('اتنقلت بواسطة {0}', [c.assignedBy])}</div>}
      {open && (
        <div className="mt-2 flex items-center justify-end gap-1.5">
          <select
            autoFocus
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label={tr('انقل الكوتشينج لـ')}
            className="min-h-[32px] max-w-[190px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0F172A] dark:text-white"
          >
            <option value="">{tr('انقل لـ...')}</option>
            {options.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={!to}
            onClick={() => {
              onMove(to);
              setOpen(false);
              setTo('');
            }}
            className="min-h-[32px] px-3 rounded-lg bg-[#0046FF] text-white text-xs font-extrabold disabled:opacity-40"
          >
            {tr('نقل')}
          </button>
          <button type="button" onClick={() => setOpen(false)} aria-label={tr('إلغاء')} className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
