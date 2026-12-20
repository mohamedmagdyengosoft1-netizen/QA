import { shortName } from './AgentPerformanceCharts';
import React, { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, AlertTriangle, CalendarCheck, CheckCircle2, ChevronDown, Clock, PlayCircle, Repeat2, Sparkles, TrendingDown, UserPlus, Users } from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import { buildDailyPlan, type PlanItem, type PlanReason, type QaPlan } from '../utils/dailyPlan';
import { tr, trf } from '../i18n';
import { formatDateShort, formatLatinNumber } from '../utils/format';

const REASON: Record<PlanReason, { label: string; cls: string; icon: React.ReactNode }> = {
  behind: { label: 'متأخر عن التارجت', cls: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900', icon: <TrendingDown className="w-3.5 h-3.5" /> },
  never: { label: 'عمره ما اتقيّم', cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900', icon: <UserPlus className="w-3.5 h-3.5" /> },
  stale: { label: 'بقاله فترة ما اتقيّمش', cls: 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900', icon: <Clock className="w-3.5 h-3.5" /> },
  lowAccuracy: { label: 'دقته واطية', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  repeated: { label: 'عنده نقطة متكررة', cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900', icon: <Repeat2 className="w-3.5 h-3.5" /> },
  leave: { label: 'أجازة النهارده', cls: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900', icon: <span aria-hidden="true">🌴</span> },
  adjusted: { label: 'تعديل يدوي', cls: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-950/40 dark:text-fuchsia-300 dark:border-fuchsia-900', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
  noTarget: { label: 'مالوش تارجت', cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700', icon: null },
};

const card = 'bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800';

const Ring: React.FC<{ done: number; total: number }> = ({ done, total }) => {
  const [p, setP] = useState(0);
  const target = total ? Math.min(1, done / total) : done ? 1 : 0;
  useEffect(() => {
    const id = requestAnimationFrame(() => setP(target));
    return () => cancelAnimationFrame(id);
  }, [target]);
  const r = 26;
  const c = 2 * Math.PI * r;
  const full = target >= 1 && total > 0;
  return (
    <div className="relative w-16 h-16 shrink-0">
      <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="7" className="text-slate-100 dark:text-slate-800" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={full ? '#16A34A' : '#0046FF'}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.34,1.56,.64,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center font-num leading-none" dir="ltr">
        <span className="text-base font-extrabold text-[#0F172A] dark:text-white">{done}</span>
        <span className="text-[10px] font-bold text-slate-500">/ {total}</span>
      </div>
    </div>
  );
};

const Row: React.FC<{ it: PlanItem; onStart: () => void; i: number }> = ({ it, onStart, i }) => {
  const finished = it.left === 0 && it.todayQuota > 0;
  return (
    <div
      className={`flex flex-wrap items-center gap-3 px-4 py-3 rounded-2xl border transition-all duration-300 ${finished ? 'bg-emerald-50/60 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900' : 'bg-white dark:bg-slate-900/40 border-slate-200 dark:border-slate-700 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(20,29,64,0.07)]'}`}
      style={{ animation: `popIn .45s ${i * 60}ms both` }}
    >
      <span className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center font-extrabold">{it.agent.charAt(0)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span title={it.agent} className="font-extrabold text-[#0F172A] dark:text-white">{shortName(it.agent)}</span>
          {!it.assigned && <span className="text-[10px] font-bold text-slate-500 border border-dashed border-slate-300 dark:border-slate-600 rounded px-1.5">{tr('اتوزّع تلقائي')}</span>}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          {it.reasons.map((r) => (
            <span key={r} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${REASON[r].cls}`}>
              {REASON[r].icon}
              {tr(REASON[r].label)}
              {r === 'stale' && it.daysSinceLast !== null && <span>· {trf('{0} يوم', [it.daysSinceLast])}</span>}
              {r === 'adjusted' && <span className="font-num" dir="ltr">{it.adjust > 0 ? `+${it.adjust}` : it.adjust}</span>}
            </span>
          ))}
        </div>
      </div>
      <div className="text-center px-2">
        <div className="text-[10px] font-bold text-slate-500">{tr('الشهر')}</div>
        <div className="font-num text-sm font-extrabold text-slate-700 dark:text-slate-200" dir="ltr">
          {it.monthDone}
          {it.monthTarget ? ` / ${it.monthTarget}` : ''}
        </div>
      </div>
      <div className="text-center px-2 min-w-[86px]">
        <div className="text-[10px] font-bold text-slate-500">{tr('النهارده')}</div>
        <div className="flex justify-center gap-1 mt-1" aria-label={trf('{0} من {1}', [it.doneToday, it.todayQuota])}>
          {Array.from({ length: Math.max(it.todayQuota, it.doneToday) }).map((_, k) => (
            <span key={k} className={`w-3 h-3 rounded-full transition-colors duration-500 ${k < it.doneToday ? 'bg-[#16A34A]' : 'bg-slate-200 dark:bg-slate-700'}`} />
          ))}
        </div>
      </div>
      {finished ? (
        <span className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs font-extrabold">
          <CheckCircle2 className="w-4 h-4" />
          {tr('خلصت')}
        </span>
      ) : (
        <button
          type="button"
          onClick={onStart}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#0046FF] hover:bg-blue-700 text-white text-xs font-extrabold shadow-[0_6px_16px_rgba(0,70,255,0.25)] active:scale-95 transition-all"
        >
          <PlayCircle className="w-4 h-4" />
          {trf('ابدأ تقييم ({0} باقي)', [it.left])}
        </button>
      )}
    </div>
  );
};

const QaCard: React.FC<{ p: QaPlan; onStart: (agent: string, qa: string) => void }> = ({ p, onStart }) => {
  const [showRest, setShowRest] = useState(false);
  const today = p.items.filter((i) => i.todayQuota > 0);
  const rest = p.items.filter((i) => i.todayQuota === 0);
  const left = today.reduce((s, i) => s + i.left, 0);
  return (
    <section className={`${card} p-5 md:p-6`}>
      <div className="flex items-center gap-4 mb-4">
        <Ring done={today.reduce((s, i) => s + Math.min(i.doneToday, i.todayQuota), 0)} total={p.quota} />
        <div className="min-w-0 flex-1">
          <h2 dir="auto" className="text-lg font-extrabold text-[#0F172A] dark:text-white truncate">{p.qa}</h2>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5">
            {p.quota === 0
              ? tr('مفيش مكالمات مطلوبة النهارده')
              : left === 0
                ? tr('خلّص خطة النهارده 🎉')
                : trf('فاضل {0} مكالمة على {1} موظف', [left, today.filter((i) => i.left > 0).length])}
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">{trf('قيّم النهارده {0} مكالمة إجمالي', [p.done])}</p>
        </div>
      </div>
      <div className="space-y-2.5">
        {today.map((it, i) => (
          <Row key={it.agent} it={it} i={i} onStart={() => onStart(it.agent, p.qa)} />
        ))}
        {!today.length && <p className="text-sm text-slate-500 text-center py-4">{p.items.length ? tr('كل الموظفين ماشيين في التارجت.') : tr('مفيش موظفين مربوطين بالكوالتي ده.')}</p>}
      </div>
      {rest.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowRest((v) => !v)} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-600 dark:text-slate-300 hover:text-[#0046FF]">
            <ChevronDown className={`w-4 h-4 transition-transform ${showRest ? 'rotate-180' : ''}`} />
            {trf('مش محتاجين النهارده ({0})', [rest.length])}
          </button>
          {showRest && (
            <div className="mt-2 flex flex-wrap gap-2">
              {rest.map((it) => (
                <span key={it.agent} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
                  {it.onLeaveToday && <span title={tr('أجازة النهارده')}>🌴</span>}
                  <bdi title={it.agent}>{shortName(it.agent)}</bdi>
                  <span className="font-num text-slate-500" dir="ltr">{it.monthDone}{it.monthTarget ? `/${it.monthTarget}` : ''}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export const DailyPlanView: React.FC<{
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  title?: string;
  /** when set (logged-in QA), only that QA's plan is shown */
  onlyQa?: string;
  onStart: (agent: string, qa: string) => void;
}> = ({ config, evaluations, title, onlyQa, onStart }) => {
  const plan = useMemo(() => buildDailyPlan(config, evaluations), [config, evaluations]);
  const [pick, setPick] = useState<string>('all');
  const plans = plan.plans.filter((p) => (onlyQa ? p.qa === onlyQa : pick === 'all' || p.qa === pick));
  const quota = plans.reduce((s, p) => s + p.quota, 0);
  const left = plans.reduce((s, p) => s + p.items.reduce((x, i) => x + i.left, 0), 0);
  const need = plans.reduce((s, p) => s + p.items.filter((i) => i.left > 0).length, 0);

  return (
    <div className="space-y-6 animate-pop-in">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2.5">
            <CalendarCheck className="w-7 h-7 text-[#0046FF]" />
            {title || tr('خطة اليوم')}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-extrabold">
            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#0F172A] dark:text-white font-num" dir="ltr">{formatDateShort(plan.date)}</span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-[#0046FF] dark:text-blue-300">{trf('{0} يوم شغل فاضل في الشهر', [plan.workDaysLeft])}</span>
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-600 dark:text-slate-300">{tr('السيستم بيقترح مين تسمعله وكام مكالمة عشان التارجت يتحقق والكل ياخد حقه')}</p>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {[
            [tr('مطلوب النهارده'), quota, <Sparkles key="a" className="w-4 h-4" />],
            [tr('فاضل'), left, <Clock key="b" className="w-4 h-4" />],
            [tr('موظفين'), need, <Users key="c" className="w-4 h-4" />],
          ].map(([label, v, icon], i) => (
            <div key={i} className={`${card} px-4 py-3 min-w-[110px]`}>
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {icon}
                {label}
              </div>
              <div className="font-num text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">{formatLatinNumber(Number(v))}</div>
            </div>
          ))}
        </div>
      </header>

      {!plan.isWorkDay && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-200 text-sm font-bold">
          {tr('النهارده مش يوم شغل حسب الإعدادات — الخطة دي لو حبيت تشتغل.')}
        </div>
      )}

      {!onlyQa && plan.plans.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {['all', ...plan.plans.map((p) => p.qa)].map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setPick(q)}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-extrabold border transition-colors ${pick === q ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-[#171E31] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0046FF]'}`}
            >
              {q === 'all' ? tr('كل الكوالتي') : q}
            </button>
          ))}
        </div>
      )}

      {!plans.length ? (
        <div className={`${card} p-10 text-center text-sm font-bold text-slate-600 dark:text-slate-300`}>{tr('مفيش كوالتي متسجلين. ضيف موظف بتايتل «يقيّم مكالمات» من لوحة الإدارة.')}</div>
      ) : (
        <div className={`grid grid-cols-1 ${plans.length > 1 ? '2xl:grid-cols-2' : ''} gap-6`}>
          {plans.map((p) => (
            <QaCard key={p.qa} p={p} onStart={onStart} />
          ))}
        </div>
      )}

      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
        {tr('العدد = اللي فاضل من تارجت الشهر ÷ أيام الشغل الفاضلة. السيستم بيقترح الموظف وعدد المكالمات — الكوالتي بيختار المكالمة نفسها من السنترال. الموظفين اللي مالهمش كوالتي بيتوزعوا على الكوالتي بالتساوي.')}
      </p>
    </div>
  );
};

/** Compact "خطتك النهارده" list shown on the score sheet's start screen. */
export const MyPlanPanel: React.FC<{
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  qa: string;
  onQaChange: (qa: string) => void;
  onStart: (agent: string) => void;
  /** signed in: the QA is the signed-in person, no picker */
  locked?: boolean;
}> = ({ config, evaluations, qa, onQaChange, onStart, locked }) => {
  const plan = useMemo(() => buildDailyPlan(config, evaluations), [config, evaluations]);
  const mine = plan.plans.find((p) => p.qa === qa);
  const today = (mine?.items || []).filter((i) => i.todayQuota > 0);
  const left = today.reduce((s, i) => s + i.left, 0);
  const done = today.reduce((s, i) => s + Math.min(i.doneToday, i.todayQuota), 0);
  if (!plan.plans.length) return null;
  return (
    <section className={`${card} p-5 md:p-6 text-start`}>
      <div className="flex flex-wrap items-center gap-4 mb-4">
        <Ring done={done} total={mine?.quota || 0} />
        <div className="flex-1 min-w-[200px]">
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-[#0046FF]" />
            {tr('خطتك النهارده')}
          </h2>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5">
            {!mine || mine.quota === 0
              ? tr('مفيش مكالمات مطلوبة منك النهارده')
              : left === 0
                ? tr('خلّصت خطة النهارده 🎉')
                : trf('فاضل {0} مكالمة على {1} موظف — دوس على الاسم يبدأ تقييمه على طول', [left, today.filter((i) => i.left > 0).length])}
          </p>
        </div>
        {!locked && <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={tr('أنا')}>
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{tr('أنا')}:</span>
          {plan.plans.map((p) => (
            <button
              key={p.qa}
              type="button"
              role="radio"
              aria-checked={p.qa === qa}
              onClick={() => onQaChange(p.qa)}
              className={`min-h-[38px] px-4 rounded-xl text-sm font-extrabold border transition-all duration-200 active:scale-95 ${
                p.qa === qa
                  ? 'bg-[#0046FF] text-white border-[#0046FF] shadow-[0_6px_16px_rgba(0,70,255,0.25)]'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0046FF]'
              }`}
            >
              {p.qa}
            </button>
          ))}
        </div>}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
        {today.map((it, i) => {
          const finished = it.left === 0;
          return (
            <button
              key={it.agent}
              type="button"
              disabled={finished}
              onClick={() => onStart(it.agent)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border text-start transition-all duration-300 ${
                finished
                  ? 'bg-emerald-50/60 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900 cursor-default'
                  : 'bg-white dark:bg-slate-900/40 border-slate-200 dark:border-slate-700 hover:border-[#0046FF] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(0,70,255,0.12)]'
              }`}
              style={{ animation: `popIn .45s ${i * 60}ms both` }}
            >
              <span className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center font-extrabold text-sm">{it.agent.charAt(0)}</span>
              <span className="min-w-0 flex-1">
                <span title={it.agent} dir="auto" className="block font-extrabold text-sm text-[#0F172A] dark:text-white truncate">{shortName(it.agent)}</span>
                <span className="block text-[11px] font-bold text-slate-500 truncate">{it.reasons.map((r) => tr(REASON[r].label)).join(' · ') || '—'}</span>
              </span>
              <span className="flex gap-1">
                {Array.from({ length: Math.max(it.todayQuota, it.doneToday) }).map((_, k) => (
                  <span key={k} className={`w-2.5 h-2.5 rounded-full ${k < it.doneToday ? 'bg-[#16A34A]' : 'bg-slate-200 dark:bg-slate-700'}`} />
                ))}
              </span>
              {finished ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <PlayCircle className="w-5 h-5 text-[#0046FF] shrink-0" />}
            </button>
          );
        })}
        {!today.length && <p className="text-sm text-slate-500 py-2">{mine?.items.length ? tr('كل الموظفين بتوعك ماشيين في التارجت.') : tr('مفيش موظفين مربوطين بيك. الـ Quality Manager يربطهم من «إضافة موظف».')}</p>}
      </div>
    </section>
  );
};
