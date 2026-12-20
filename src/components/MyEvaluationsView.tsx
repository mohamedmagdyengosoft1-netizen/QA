import React, { useMemo, useState } from 'react';
import { AlertOctagon, Award, CalendarClock, CheckCircle2, ChevronDown, Eye, MinusCircle, Target, ThumbsUp, Wrench, XCircle } from 'lucide-react';
import type { AppConfig, CoachingCase, EvaluationSubmission } from '../types';
import { HeartHandshake } from 'lucide-react';
import { METHOD_LABEL } from '../utils/coaching';
import { buildGroupedTrend } from '../utils/productivity';
import { TrendChart } from './ProductivityTrend';
import { titleOf, jobTitles } from '../utils/people';
import { effectiveTargets, workDaysOf } from '../utils/targets';
import { tr, trf } from '../i18n';
import { formatDateShort, formatLatinNumber } from '../utils/format';

/**
 * "تقييماتي": what a sales agent sees when they sign in — only their own numbers,
 * evaluations, mistakes and coaching notes. No team averages, no other names (except the QA who evaluated them).
 */
const card = 'bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800';
const callDay = (e: EvaluationSubmission) => (e.callDate || e.timestamp || '').slice(0, 10);
const isPass = (r: string) => r === 'PASS' || r === 'PASS — Excellent';

const resultBadge = (r: string) =>
  r === 'PASS — Excellent'
    ? 'bg-emerald-600 text-white'
    : r === 'PASS'
      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
      : r === 'FAIL — Critical Error'
        ? 'bg-rose-600 text-white'
        : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';

export const MyEvaluationsView: React.FC<{
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  agentName: string;
  /** admin previewing the page — acknowledging is only for the agent themself */
  preview?: boolean;
  onExitPreview?: () => void;
  onAcknowledge?: (id: string) => void;
  /** this agent's coaching (Coaching Tracking) */
  coaching?: CoachingCase[];
  onAcknowledgeCoaching?: (id: string) => void;
}> = ({ config, evaluations, agentName, preview, onExitPreview, onAcknowledge, coaching = [], onAcknowledgeCoaching }) => {
  const myCoaching = coaching.filter((c) => c.agent.trim() === agentName.trim() && c.status !== 'cancelled').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const me = config.agents.find((a) => a.name.trim() === agentName.trim());
  const mine = useMemo(
    () => evaluations.filter((e) => (e.employee || '').trim() === agentName.trim()).sort((a, b) => callDay(b).localeCompare(callDay(a))),
    [evaluations, agentName],
  );
  const [open, setOpen] = useState<string | null>(null);
  const t = config.systemTargets;
  const month = new Date().toISOString().slice(0, 7);
  const monthDone = mine.filter((e) => (e.callDate || '').startsWith(month)).length;
  const target = me ? effectiveTargets(me, workDaysOf(config)).month : 0; // after leave
  const avgAcc = mine.length ? mine.reduce((s, e) => s + (Number(e.accuracy) || 0), 0) / mine.length : 0;
  const pass = mine.filter((e) => isPass(e.finalResult)).length;
  const crit = mine.filter((e) => e.finalResult === 'FAIL — Critical Error').length;
  const unread = mine.filter((e) => !e.acknowledgedAt).length;
  const title = me ? titleOf(me, jobTitles(config))?.name : '';
  const leader = me?.teamLeaderId ? config.agents.find((a) => a.id === me.teamLeaderId)?.name : '';

  const trend = useMemo(() => buildGroupedTrend(mine, [agentName], 'week', () => agentName, callDay), [mine, agentName]);
  const critName = (id: string) => config.criteria.find((c) => c.id === id)?.name || id;

  // what they keep falling in: criteria failed most, with the reasons
  const falls = useMemo(() => {
    const m = new Map<string, { n: number; reasons: Map<string, number> }>();
    for (const e of mine)
      for (const r of e.attributeResults || []) {
        if (r.result !== 'Fail') continue;
        const x = m.get(r.attribute_id) || { n: 0, reasons: new Map() };
        x.n += 1;
        for (const why of r.error_reasons?.length ? r.error_reasons : r.error_reason ? [r.error_reason] : []) x.reasons.set(why, (x.reasons.get(why) || 0) + 1);
        m.set(r.attribute_id, x);
      }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  }, [mine]);

  const kpis: Array<[string, React.ReactNode, React.ReactNode, string, React.ReactNode]> = [
    [tr('متوسط الدقة'), `${formatLatinNumber(avgAcc, 1)}%`, trf('التارجت {0}%', [t.qualityTarget]), 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300', <Award key="a" className="w-5 h-5" />],
    [tr('نسبة النجاح'), `${formatLatinNumber(mine.length ? (pass / mine.length) * 100 : 0, 1)}%`, trf('{0} من {1} مكالمة', [pass, mine.length]), 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300', <CheckCircle2 key="b" className="w-5 h-5" />],
    [tr('أخطاء حرجة'), formatLatinNumber(crit), tr('مكالمات FAIL — Critical Error'), 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300', <AlertOctagon key="c" className="w-5 h-5" />],
    [tr('تقييمات الشهر'), target ? `${monthDone} / ${target}` : String(monthDone), target ? trf('{0}% من التارجت', [Math.round((monthDone / target) * 100)]) : tr('مالوش تارجت'), 'bg-orange-50 text-orange-600 dark:bg-orange-950/50 dark:text-orange-300', <Target key="d" className="w-5 h-5" />],
  ];

  return (
    <div className="space-y-6 animate-pop-in">
      {preview && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#0F172A] text-white text-sm font-bold">
          <span className="inline-flex items-center gap-2">
            <Eye className="w-4 h-4" />
            {trf('إنت شايف الصفحة زي ما «{0}» هيشوفها بعد ما يدخل بإيميله — ومش هيشوف أي حاجة غيرها.', [agentName])}
          </span>
          {onExitPreview && (
            <button type="button" onClick={onExitPreview} className="min-h-[36px] px-4 rounded-xl bg-white text-[#0F172A] text-xs font-extrabold">
              {tr('رجوع للوحة الإدارة')}
            </button>
          )}
        </div>
      )}

      <header className="flex flex-wrap items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center text-2xl font-extrabold">{agentName.charAt(0)}</div>
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white">{trf('أهلاً {0}', [agentName.split(' ')[0]])}</h1>
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mt-1">
            {tr('تقييماتي')}
            {title ? ` · ${title}` : ''}
            {leader ? ` · ${tr('التيم ليدر')}: ${leader}` : ''}
            {unread ? ` · ${trf('{0} تقييم جديد', [unread])}` : ''}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map(([label, value, foot, tint, icon], i) => (
          <div key={i} className={`${card} p-5 flex flex-col gap-2`} style={{ animation: `popIn .5s ${i * 70}ms both` }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}</span>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}>{icon}</div>
            </div>
            <div className="font-num text-3xl font-extrabold text-[#0F172A] dark:text-white" dir="ltr">{value}</div>
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{foot}</div>
          </div>
        ))}
      </section>

      {!mine.length ? (
        <div className={`${card} p-10 text-center text-sm font-bold text-slate-600 dark:text-slate-300`}>{tr('لسه مفيش تقييمات ليك.')}</div>
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
            <section className={`${card} p-6 xl:col-span-3`}>
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('دقتي أسبوع بأسبوع')}</h2>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5 mb-4">{tr('الخط البرتقالي = تارجت الجودة')}</p>
              <TrendChart keys={trend.keys} series={trend.series} metric="accuracy" colorOf={() => '#0046FF'} refLine={{ value: t.qualityTarget, label: `Target ${t.qualityTarget}%` }} ariaLabel={tr('دقتي أسبوع بأسبوع')} />
            </section>
            <section className={`${card} p-6 xl:col-span-2`}>
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('أكتر حاجات بقع فيها')}</h2>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5 mb-4">{tr('البنود اللي جالك فيها Fail أكتر، وليه')}</p>
              {!falls.length && <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 py-6 text-center">{tr('مفيش أخطاء — استمر كده 👏')}</p>}
              <div className="space-y-3">
                {falls.map(([id, x]) => (
                  <div key={id} className="p-3 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm text-[#0F172A] dark:text-white">{critName(id)}</span>
                      <span className="font-num text-xs font-extrabold text-rose-700 dark:text-rose-300">{trf('{0} مرة', [x.n])}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {[...x.reasons.entries()].sort((a, b) => b[1] - a[1]).map(([why, n]) => (
                        <span key={why} className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          {why}
                          {n > 1 ? ` ×${n}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {myCoaching.length > 0 && (
            <section className={`${card} p-6`}>
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white mb-4 flex items-center gap-2">
                <HeartHandshake className="w-5 h-5 text-[#0046FF]" />
                {tr('الكوتشينج بتاعي')}
              </h2>
              <div className="space-y-3">
                {myCoaching.map((c) => (
                  <div key={c.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">{c.attributes.map((a) => a.name).join('، ')}</div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                          c.status === 'done' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {c.status === 'done' ? tr('اتعمل') : trf('مستني جلسة مع {0}', [c.assignee])}
                      </span>
                    </div>
                    {c.status === 'done' && (
                      <div className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300 space-y-1">
                        <div>{trf('{0} · {1} · {2}', [c.doneBy || c.assignee, tr(METHOD_LABEL[c.method || 'other']), formatDateShort((c.doneAt || '').slice(0, 10))])}</div>
                        {c.actionPlan && (
                          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-[#0F172A] dark:text-slate-100">
                            <b>{tr('اتفقنا على')}:</b> {c.actionPlan}
                          </div>
                        )}
                        {c.acknowledgedAt ? (
                          <p className="text-emerald-700 dark:text-emerald-300 font-bold">✓ {trf('اطّلعت يوم {0}', [formatDateShort(c.acknowledgedAt.slice(0, 10))])}</p>
                        ) : (
                          <button
                            type="button"
                            disabled={preview || !onAcknowledgeCoaching}
                            onClick={() => onAcknowledgeCoaching?.(c.id)}
                            className="mt-1 min-h-[38px] px-4 rounded-xl bg-[#0046FF] text-white text-xs font-extrabold disabled:opacity-50"
                          >
                            {tr('اطّلعت على الاتفاق')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className={`${card} p-6`}>
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white mb-4">{tr('كل تقييماتي')}</h2>
            <div className="space-y-3">
              {mine.map((e) => {
                const isOpen = open === e.id;
                const fails = (e.attributeResults || []).filter((r) => r.result === 'Fail').length;
                return (
                  <div key={e.id} className={`rounded-2xl border transition-colors ${isOpen ? 'border-[#0046FF]/40 bg-[#F7F9FF] dark:bg-slate-900/50' : 'border-slate-200 dark:border-slate-700'}`}>
                    <button type="button" onClick={() => setOpen(isOpen ? null : e.id)} className="w-full flex flex-wrap items-center gap-3 px-4 py-3 text-start" aria-expanded={isOpen}>
                      <span className="font-num text-sm font-extrabold text-[#0F172A] dark:text-white min-w-[90px]" dir="ltr">{formatDateShort(callDay(e))}</span>
                      <span className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${resultBadge(e.finalResult)}`}>{e.finalResult}</span>
                      {e.editedAt && <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" title={e.editedAt}>{tr('اتعدّل')}</span>}
                      <span className="font-num text-sm font-extrabold text-slate-700 dark:text-slate-200" dir="ltr">{Math.round(Number(e.accuracy) || 0)}%</span>
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{tr('المقيّم')}: {e.evaluator}</span>
                      {fails > 0 && <span className="text-xs font-bold text-rose-700 dark:text-rose-300">{trf('{0} Fail', [fails])}</span>}
                      <span className="ms-auto inline-flex items-center gap-2">
                        {e.acknowledgedAt ? (
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{tr('اطّلعت')}</span>
                        ) : (
                          <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#0046FF] text-white">{tr('جديد')}</span>
                        )}
                        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </span>
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 sheet-expand space-y-4">
                        <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {[e.customerName && `${tr('العميل')}: ${e.customerName}`, e.leadNumber && `${tr('رقم الهاتف')}: ${e.leadNumber}`, e.course, e.callType, e.outcome].filter(Boolean).join(' · ')}
                        </div>
                        <div className="grid gap-2">
                          {config.criteria.map((c) => {
                            const r = (e.attributeResults || []).find((x) => x.attribute_id === c.id);
                            if (!r) return null;
                            const reasons = r.error_reasons?.length ? r.error_reasons : r.error_reason ? [r.error_reason] : [];
                            return (
                              <div key={c.id} className={`flex flex-wrap items-start gap-2 px-3 py-2 rounded-xl ${r.result === 'Fail' ? 'bg-rose-50 dark:bg-rose-950/25' : 'bg-white dark:bg-slate-900/40'} border border-slate-100 dark:border-slate-800`}>
                                {r.result === 'Pass' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5" /> : r.result === 'Fail' ? <XCircle className="w-4 h-4 text-rose-600 mt-0.5" /> : <MinusCircle className="w-4 h-4 text-slate-400 mt-0.5" />}
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm font-bold text-[#0F172A] dark:text-white">{c.name}</div>
                                  {reasons.length > 0 && <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 mt-0.5">{reasons.join('، ')}</div>}
                                  {r.comment && <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{r.comment}</div>}
                                </div>
                                <span className="text-[11px] font-extrabold text-slate-500">{r.result}</span>
                              </div>
                            );
                          })}
                        </div>
                        {(e.coaching?.strengths || e.coaching?.improvement || e.coaching?.actionAndFollowUp) && (
                          <div className="grid md:grid-cols-3 gap-2">
                            {e.coaching.strengths && (
                              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-100 dark:border-emerald-900/60 p-3">
                                <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1"><ThumbsUp className="w-3.5 h-3.5" />{tr('نقاط القوة')}</div>
                                <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">{e.coaching.strengths}</p>
                              </div>
                            )}
                            {e.coaching.improvement && (
                              <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-100 dark:border-rose-900/60 p-3">
                                <div className="text-[11px] font-extrabold text-rose-700 dark:text-rose-300 flex items-center gap-1"><Wrench className="w-3.5 h-3.5" />{tr('أهم نقطة للتحسين')}</div>
                                <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">{e.coaching.improvement}</p>
                              </div>
                            )}
                            {e.coaching.actionAndFollowUp && (
                              <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-100 dark:border-blue-900/60 p-3">
                                <div className="text-[11px] font-extrabold text-blue-700 dark:text-blue-300 flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" />{tr('الإجراء المطلوب / موعد المتابعة')}</div>
                                <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">{e.coaching.actionAndFollowUp}</p>
                              </div>
                            )}
                          </div>
                        )}
                        {!e.acknowledgedAt && (
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              disabled={preview || !onAcknowledge}
                              onClick={() => onAcknowledge?.(e.id)}
                              className="min-h-[42px] inline-flex items-center gap-2 px-5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {tr('اطّلعت على التقييم')}
                            </button>
                            {preview && <span className="text-xs font-semibold text-slate-500">{tr('الزرار ده بيشتغل للموظف نفسه بس بعد ما يدخل بإيميله.')}</span>}
                          </div>
                        )}
                        {e.acknowledgedAt && <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">{trf('اطّلعت يوم {0}', [formatDateShort(e.acknowledgedAt.slice(0, 10))])}</p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
