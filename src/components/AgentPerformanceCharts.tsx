import React, { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, Award, CheckCircle2, Target, TrendingDown, TrendingUp, Users } from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import type { AgentSummary } from '../utils/agentStats';
import { buildGroupedTrend } from '../utils/productivity';
import { tr } from '../i18n';
import { formatLatinNumber } from '../utils/format';

const card =
  'print-card bg-white dark:bg-[#171E31] rounded-3xl p-5 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800';
const callDay = (e: EvaluationSubmission) => (e.callDate || e.timestamp || '').slice(0, 10);
/** "Mohamed Sami Mahmoud Abdel Hamid" → "Mohamed Sami" (full name stays in the tooltip) */
export const shortName = (n: string) => {
  const parts = n.replace(/^(mr|mrs|ms|dr)\.?\s*/i, '').trim().split(/\s+/);
  return parts.slice(0, 2).join(' ');
};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// ------------------------------------------------------------------ tiny weekly sparkline inside a card
const Spark: React.FC<{ values: Array<number | null>; color: string }> = ({ values, color }) => {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  const wrap = React.useRef<HTMLDivElement>(null);
  const [W, setW] = useState(160);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 160));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (pts.length < 2) return <div ref={wrap} className="h-9" />;
  const H = 36;
  const min = Math.min(...pts.map((p) => p[1]));
  const max = Math.max(...pts.map((p) => p[1]));
  const span = max - min || 1;
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * W;
  const y = (v: number) => H - 4 - ((v - min) / span) * (H - 8);
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <div ref={wrap} dir="ltr" className="w-full">
    <svg width={W} height={H} className="overflow-visible block" aria-hidden="true">
      <path d={`${d}L${x(last[0])},${H}L${x(pts[0][0])},${H}Z`} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="spark-draw" pathLength={1} />
      <circle cx={x(last[0])} cy={y(last[1])} r={3} fill={color} />
    </svg>
    </div>
  );
};

const Delta: React.FC<{ now: number | null; prev: number | null; pct?: boolean; lowerIsBetter?: boolean }> = ({ now, prev, pct, lowerIsBetter }) => {
  if (now === null || prev === null) return null;
  const d = now - prev;
  if (Math.abs(d) < 0.05) return <span className="text-[11px] font-bold text-slate-500">{tr('ثابت عن الأسبوع اللي فات')}</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  const Icon = d > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${good ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
      <Icon className="w-3.5 h-3.5" />
      <span dir="ltr" className="font-num">
        {d > 0 ? '+' : ''}
        {formatLatinNumber(Math.round(d * 10) / 10)}
        {pct ? '%' : ''}
      </span>
      <span className="font-bold">{tr('عن الأسبوع اللي فات')}</span>
    </span>
  );
};

const Kpi: React.FC<{
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  tint: string;
  foot?: React.ReactNode;
  spark?: React.ReactNode;
}> = ({ label, value, icon, tint, foot, spark }) => (
  <div className={`${card} flex flex-col gap-2 animate-pop-in`}>
    <div className="flex items-center justify-between">
      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}</span>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}>{icon}</div>
    </div>
    <div className="font-num text-3xl font-extrabold text-[#0F172A] dark:text-white tabular-nums" dir="ltr">
      {value}
    </div>
    <div className="h-9">{spark}</div>
    <div className="min-h-[18px]">{foot}</div>
  </div>
);

// ------------------------------------------------------------------ main
export const AgentPerformanceCharts: React.FC<{
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  summaries: AgentSummary[];
  onSelectAgent: (name: string) => void;
}> = ({ config, evaluations, summaries, onSelectAgent }) => {
  const t = config.systemTargets;
  const evaluated = useMemo(() => summaries.filter((s) => s.totalEvals > 0).sort((a, b) => b.totalEvals - a.totalEvals), [summaries]);

  // ---- overall weekly series for the card sparklines and "vs last week"
  const weekly = useMemo(() => buildGroupedTrend(evaluations, ['all'], 'week', () => 'all', callDay).series[0]?.points || [], [evaluations]);
  const lastTwo = (pick: (p: (typeof weekly)[number]) => number | null | undefined) => {
    const vals = weekly.map((p) => (p.count ? pick(p) ?? null : null)).filter((v): v is number => v !== null);
    return { now: vals.length ? vals[vals.length - 1] : null, prev: vals.length > 1 ? vals[vals.length - 2] : null };
  };

  const total = evaluations.length;
  const avgAcc = avg(evaluations.map((e) => Number(e.accuracy ?? 0)));
  const pass = evaluations.filter((e) => e.finalResult === 'PASS' || e.finalResult === 'PASS — Excellent').length;
  const crit = evaluations.filter((e) => e.finalResult === 'FAIL — Critical Error').length;
  const tgtSum = summaries.reduce((a, s) => a + (s.monthlyTarget || 0), 0);
  const doneSum = summaries.reduce((a, s) => a + (s.monthlyTarget > 0 ? s.evalsThisMonth : 0), 0);
  const tgtPct = tgtSum ? Math.min(100, (doneSum / tgtSum) * 100) : 0;
  const accTrend = lastTwo((p) => p.accuracy);
  const passTrend = lastTwo((p) => p.passRate);
  const critTrend = lastTwo((p) => p.critical);

  // bars animate in from 0 after mount
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const ranking = [...evaluated].sort((a, b) => b.avgAccuracy - a.avgAccuracy);
  const accColor = (v: number) => (v >= t.excellentThreshold ? '#16A34A' : v >= t.passThreshold ? '#F59E0B' : '#E11D48');

  const RESULTS = [
    { id: 'PASS — Excellent', label: tr('ممتاز'), color: '#15803D' },
    { id: 'PASS', label: 'PASS', color: '#4ADE80' },
    { id: 'Needs Coaching', label: tr('يحتاج تدريب'), color: '#F59E0B' },
    { id: 'FAIL — Critical Error', label: 'Critical', color: '#E11D48' },
  ];
  const dist = evaluated.map((s) => {
    const mine = evaluations.filter((e) => (e.employee || '').trim() === s.name);
    return { name: s.name, total: mine.length, parts: RESULTS.map((r) => mine.filter((e) => e.finalResult === r.id).length) };
  });


  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <Kpi
          label={tr('الموظفين المقيَّمين')}
          value={
            <>
              {formatLatinNumber(evaluated.length)}
              <span className="text-base text-slate-500"> / {formatLatinNumber(summaries.length)}</span>
            </>
          }
          icon={<Users className="w-5 h-5" />}
          tint="bg-blue-50 dark:bg-blue-950/60 text-[#0046FF] dark:text-blue-400"
          foot={<span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{formatLatinNumber(total)} {tr('تقييم في الفترة')}</span>}
        />
        <Kpi
          label={tr('متوسط الدقة')}
          value={`${formatLatinNumber(avgAcc, 1)}%`}
          icon={<Award className="w-5 h-5" />}
          tint="bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-300"
          spark={<Spark values={weekly.map((p) => (p.count ? p.accuracy ?? null : null))} color="#7C3AED" />}
          foot={<Delta now={accTrend.now} prev={accTrend.prev} pct />}
        />
        <Kpi
          label={tr('نسبة النجاح')}
          value={`${formatLatinNumber(total ? (pass / total) * 100 : 0, 1)}%`}
          icon={<CheckCircle2 className="w-5 h-5" />}
          tint="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-300"
          spark={<Spark values={weekly.map((p) => (p.count ? p.passRate ?? null : null))} color="#16A34A" />}
          foot={<Delta now={passTrend.now} prev={passTrend.prev} pct />}
        />
        <Kpi
          label={tr('أخطاء حرجة')}
          value={formatLatinNumber(crit)}
          icon={<AlertOctagon className="w-5 h-5" />}
          tint="bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300"
          spark={<Spark values={weekly.map((p) => (p.count ? p.critical ?? 0 : null))} color="#E11D48" />}
          foot={<Delta now={critTrend.now} prev={critTrend.prev} lowerIsBetter />}
        />
        <Kpi
          label={tr('تارجت الشهر')}
          value={`${formatLatinNumber(tgtPct, 0)}%`}
          icon={<Target className="w-5 h-5" />}
          tint="bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-300"
          foot={
            <div className="space-y-1.5">
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-l from-[#F97316] to-[#FDBA74] transition-[width] duration-1000 ease-out" style={{ width: `${grown ? tgtPct : 0}%` }} />
              </div>
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <span dir="ltr" className="font-num">{formatLatinNumber(doneSum)} / {formatLatinNumber(tgtSum)}</span> {tr('مكالمة متقيّمة الشهر ده')}
              </div>
            </div>
          }
        />
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Accuracy ranking */}
        <section className={`${card} p-6`}>
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('ترتيب الموظفين بالدقة')}</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 mb-5">
            {tr('الخط البرتقالي = تارجت الجودة')} <span dir="ltr" className="font-num font-bold">{t.qualityTarget}%</span> · {tr('اضغط على أي موظف لتفاصيله')}
          </p>
          <div className="space-y-3">
            {ranking.map((s, i) => (
              <button key={s.name} type="button" onClick={() => onSelectAgent(s.name)} title={s.name} className="w-full grid grid-cols-[150px_1fr_56px] items-center gap-3 group text-start">
                <span className="flex items-center gap-1.5 min-w-0 text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-[#0046FF]">
                  <span className="font-num text-slate-500 shrink-0">{i + 1}</span>
                  <bdi className="truncate">{shortName(s.name)}</bdi>
                </span>
                <span className="relative h-7 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-visible" dir="ltr">
                  <span
                    className="absolute inset-y-0 left-0 rounded-xl transition-[width] duration-1000 ease-[cubic-bezier(.34,1.56,.64,1)] group-hover:brightness-110"
                    style={{ width: `${grown ? Math.min(100, s.avgAccuracy) : 0}%`, background: `linear-gradient(90deg, ${accColor(s.avgAccuracy)}99, ${accColor(s.avgAccuracy)})`, transitionDelay: `${i * 70}ms` }}
                  />
                  <span className="absolute -inset-y-1 w-0.5 bg-[#F97316] rounded" style={{ left: `${t.qualityTarget}%` }} />
                </span>
                <span className="font-num text-sm font-extrabold tabular-nums" style={{ color: accColor(s.avgAccuracy) }} dir="ltr">
                  {formatLatinNumber(s.avgAccuracy, 1)}%
                </span>
              </button>
            ))}
            {!ranking.length && <p className="text-sm text-slate-500 text-center py-6">{tr('مفيش بيانات في الفترة دي.')}</p>}
          </div>
        </section>

        {/* Result distribution */}
        <section className={`${card} p-6`}>
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('توزيع نتائج المكالمات')}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 mb-5">
            {RESULTS.map((r) => (
              <span key={r.id} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ background: r.color }} />
                {r.label}
              </span>
            ))}
          </div>
          <div className="space-y-3">
            {dist.map((d, i) => (
              <button key={d.name} type="button" onClick={() => onSelectAgent(d.name)} title={d.name} className="w-full grid grid-cols-[150px_1fr_40px] items-center gap-3 group text-start">
                <bdi className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate group-hover:text-[#0046FF]">{shortName(d.name)}</bdi>
                <span className="flex h-7 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800" dir="ltr">
                  {d.parts.map((n, k) =>
                    n ? (
                      <span
                        key={k}
                        title={`${RESULTS[k].label}: ${n}`}
                        className="h-full flex items-center justify-center text-[11px] font-extrabold text-white font-num transition-[width] duration-700 ease-out"
                        style={{ width: grown ? `${(n / d.total) * 100}%` : '0%', background: RESULTS[k].color, transitionDelay: `${i * 70 + k * 60}ms` }}
                      >
                        {n / d.total >= 0.12 ? n : ''}
                      </span>
                    ) : null,
                  )}
                </span>
                <span className="font-num text-sm font-extrabold text-slate-700 dark:text-slate-200 text-end">{d.total}</span>
              </button>
            ))}
            {!dist.length && <p className="text-sm text-slate-500 text-center py-6">{tr('مفيش بيانات في الفترة دي.')}</p>}
          </div>
        </section>
      </div>
    </div>
  );
};
