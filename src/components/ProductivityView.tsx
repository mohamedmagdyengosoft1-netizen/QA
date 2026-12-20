import { shortName } from './AgentPerformanceCharts';
import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, Clock3, Maximize2, Gauge, Hourglass, Info, Timer } from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import {
  buildProductivityReport,
  buildTrend,
  formatDuration,
  parseCallDuration,
  workDate,
  type ProductivityPeriod,
  type TrendGrain,
  type TrendMetric,
} from '../utils/productivity';
import { QA_COLORS, QaCards, TrendChart, TrendIcon } from './ProductivityTrend';
import { QaDetailModal } from './QaDetailModal';
import { formatDateShort, formatLatinNumber } from '../utils/format';
import { tr, trf } from '../i18n';

/**
 * Productivity section: how long each QA member spends scoring a call,
 * measured by the timer on the Score Sheet ("Start New Evaluation" → submit).
 */

interface ProductivityViewProps {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
}

const ratioText = (r: number | null) => (r === null ? '—' : `${formatLatinNumber(Math.round(r * 10) / 10, 1)}×`);

export const ProductivityView: React.FC<ProductivityViewProps> = ({ config, evaluations }) => {
  const [period, setPeriod] = useState<ProductivityPeriod>('month');
  const [expanded] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const report = useMemo(() => buildProductivityReport(evaluations, config, period), [evaluations, config, period]);
  const maxDay = Math.max(1, ...report.days.map((d) => d.count));
  const untimed = report.total - report.timedTotal;

  // Per-QA cards + trend chart
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [grain, setGrain] = useState<TrendGrain>('day');
  const [metric, setMetric] = useState<TrendMetric>('count');
  const qaNames = useMemo(() => report.qa.map((q) => q.name), [report.qa]);
  const colorOf = (name: string) => {
    const order = [...config.qaMembers.map((q) => q.name), ...qaNames.filter((n) => !config.qaMembers.some((q) => q.name === n))];
    const i = order.indexOf(name);
    return QA_COLORS[(i < 0 ? 0 : i) % QA_COLORS.length];
  };
  const trend = useMemo(() => buildTrend(evaluations, qaNames, period, grain), [evaluations, qaNames, period, grain]);
  const visibleSeries = trend.series.filter((sr) => !hidden.has(sr.name));
  const toggleQa = (name: string) =>
    setHidden((prev) => {
      const n = new Set(prev);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });

  const chip = (active: boolean) =>
    `min-h-[36px] px-3.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
      active
        ? 'bg-[#2563EB] text-white border-[#2563EB]'
        : 'bg-white dark:bg-[#171E31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#2563EB]'
    }`;

  const kpis = [
    {
      label: tr('عدد التقييمات'),
      value: formatLatinNumber(report.total),
      sub: trf('منها {0} متسجلة بالتايمر', [formatLatinNumber(report.timedTotal)]),
      icon: <CalendarDays className="w-4 h-4 text-[#2563EB]" />,
    },
    {
      label: tr('إجمالي وقت التقييم'),
      value: formatDuration(report.totalSec),
      sub: tr('ساعات:دقايق:ثواني'),
      icon: <Hourglass className="w-4 h-4 text-violet-500" />,
    },
    {
      label: tr('متوسط وقت التقييم'),
      value: formatDuration(report.avgSec),
      sub: tr('للمكالمة الواحدة'),
      icon: <Timer className="w-4 h-4 text-emerald-500" />,
    },
    {
      label: tr('وقت التقييم ÷ مدة المكالمة'),
      value: ratioText(report.ratio),
      sub: trf('متوسط مدة المكالمة {0}', [formatDuration(report.avgCallSec)]),
      icon: <Gauge className="w-4 h-4 text-amber-500" />,
    },
  ];

  return (
    <div className="pb-28 lg:pb-10 space-y-6 animate-pop-in">
      <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0F172A] dark:text-white">
              {tr('الإنتاجية')} <span className="font-latin text-slate-400 text-lg">Productivity</span>
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {tr('الوقت اللي كل مسؤول جودة بيستهلكه علشان يقيّم المكالمة — من «بدء تقييم جديد» لحد الحفظ.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['today', tr('النهارده')],
                ['7d', tr('آخر 7 أيام')],
                ['month', tr('الشهر ده')],
                ['all', tr('كل الفترات')],
              ] as Array<[ProductivityPeriod, string]>
            ).map(([id, label]) => (
              <button key={id} type="button" className={chip(period === id)} onClick={() => setPeriod(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white dark:bg-[#171E31] rounded-2xl p-5 border border-slate-200/70 dark:border-slate-800 shadow-[0_6px_18px_rgba(20,29,64,0.04)]">
            <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <span className="truncate">{k.label}</span>
              {k.icon}
            </div>
            <div className="mt-2 font-num text-2xl font-extrabold text-[#0F172A] dark:text-white" dir="ltr">
              {k.value}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{k.sub}</div>
          </div>
        ))}
      </section>

      {untimed > 0 && (
        <div className="flex items-start gap-2 px-4 py-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          {trf('{0} تقييم في الفترة دي اتسجلوا قبل إضافة التايمر (أو اتستوردوا)، فمش داخلين في حسابات الوقت.', [formatLatinNumber(untimed)])}
        </div>
      )}

      {/* One card per QA */}
      <QaCards qa={report.qa} colorOf={colorOf} hidden={hidden} onToggle={toggleQa} />

      {/* Trend */}
      <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="flex items-start gap-2.5">
            <TrendIcon className="w-5 h-5 text-[#0046FF] mt-0.5" />
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('ترند الإنتاجية')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {period === 'today' ? tr('آخر 7 أيام · اضغط على كارت أي مقيّم علشان تخفيه أو تظهره') : tr('اضغط على كارت أي مقيّم علشان تخفيه أو تظهره')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['count', tr('عدد التقييمات')],
                ['avgSec', tr('متوسط الوقت')],
                ['totalSec', tr('إجمالي الوقت')],
              ] as Array<[TrendMetric, string]>
            ).map(([id, label]) => (
              <button key={id} type="button" className={chip(metric === id)} onClick={() => setMetric(id)}>
                {label}
              </button>
            ))}
            <span className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1" aria-hidden="true" />
            {(
              [
                ['day', tr('بالأيام')],
                ['week', tr('بالأسابيع')],
              ] as Array<[TrendGrain, string]>
            ).map(([id, label]) => (
              <button key={id} type="button" className={chip(grain === id)} onClick={() => setGrain(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-3 mb-2">
          {trend.series.map((sr) => (
            <button
              key={sr.name}
              type="button"
              onClick={() => toggleQa(sr.name)}
              className={`inline-flex items-center gap-1.5 text-xs font-bold ${hidden.has(sr.name) ? 'text-slate-400 line-through' : 'text-slate-700 dark:text-slate-200'}`}
            >
              <span className="w-3 h-3 rounded-full" style={{ background: hidden.has(sr.name) ? '#CBD5E1' : colorOf(sr.name) }} />
              {sr.name}
            </button>
          ))}
        </div>
        <TrendChart keys={trend.keys} series={visibleSeries} metric={metric} colorOf={colorOf} />
      </section>

      {/* QA table */}
      <section className="bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        <div className="px-6 pt-5 pb-3 flex items-center gap-2">
          <Clock3 className="w-5 h-5 text-[#2563EB]" />
          <div>
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('إنتاجية فريق الجودة')}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{tr('اضغط على أي مسؤول جودة لعرض ملخص شغله: سمع مين، والنتايج اللي اداها، ووقت كل تقييم.')}</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start">
            <thead>
              <tr className="border-y border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6 text-start">{tr('مسؤول الجودة')}</th>
                <th className="py-3 px-3 text-center">{tr('التقييمات')}</th>
                <th className="py-3 px-3 text-center">{tr('إجمالي الوقت')}</th>
                <th className="py-3 px-3 text-center">{tr('المتوسط')}</th>
                <th className="py-3 px-3 text-center">{tr('الوسيط')}</th>
                <th className="py-3 px-3 text-center">{tr('الأسرع')}</th>
                <th className="py-3 px-3 text-center">{tr('الأبطأ')}</th>
                <th className="py-3 px-3 text-center">{tr('متوسط مدة المكالمة')}</th>
                <th className="py-3 px-3 text-center">{tr('النسبة')}</th>
                <th className="py-3 px-3 text-center">{tr('تقييمات / يوم')}</th>
                <th className="py-3 px-6 text-start">{tr('تارجت الشهر')}</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {report.qa.map((q) => {
                const open = false; // details open in the floating box now
                const progress = q.monthlyTarget > 0 ? (q.monthCount / q.monthlyTarget) * 100 : null;
                const none = q.count === 0;
                const num = (v: string) => <span className="font-num font-bold text-slate-700 dark:text-slate-200" dir="ltr">{v}</span>;
                return (
                  <React.Fragment key={q.name}>
                    <tr
                      tabIndex={0}
                      onClick={() => !none && setDetail(q.name)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !none) {
                          e.preventDefault();
                          setDetail(q.name);
                        }
                      }}
                      className={`border-b border-slate-100 dark:border-slate-800/70 ${none ? 'opacity-60' : 'cursor-pointer hover:bg-[#EEF0FA]/50 dark:hover:bg-slate-800/40'} ${
                        open ? 'bg-[#EEF0FA]/50 dark:bg-slate-800/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3">
                          <Maximize2 className={`w-3.5 h-3.5 text-slate-400 ${none ? 'invisible' : ''}`} />
                          <span className="w-9 h-9 shrink-0 rounded-full bg-[#EEF0FA] dark:bg-slate-800 text-[#2563EB] dark:text-blue-300 flex items-center justify-center text-sm font-extrabold">
                            {q.name.trim().charAt(0)}
                          </span>
                          <div>
                            <div className="font-bold text-[#0F172A] dark:text-white whitespace-nowrap">{q.name}</div>
                            {q.count > 0 && q.timedCount < q.count && (
                              <div className="text-[10px] text-slate-400">
                                {trf('{0} بالتايمر', [formatLatinNumber(q.timedCount)])}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="inline-flex min-w-[32px] justify-center px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-num text-xs font-extrabold text-slate-700 dark:text-slate-200">
                          {formatLatinNumber(q.count)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center">{num(formatDuration(q.timedCount ? q.totalSec : null))}</td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-num font-extrabold text-[#2563EB] dark:text-blue-400" dir="ltr">{formatDuration(q.avgSec)}</span>
                      </td>
                      <td className="py-3.5 px-3 text-center">{num(formatDuration(q.medianSec))}</td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-num font-bold text-[#16A34A] dark:text-emerald-400" dir="ltr">{formatDuration(q.minSec)}</span>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-num font-bold text-[#DC2626] dark:text-rose-400" dir="ltr">{formatDuration(q.maxSec)}</span>
                      </td>
                      <td className="py-3.5 px-3 text-center">{num(formatDuration(q.avgCallSec))}</td>
                      <td className="py-3.5 px-3 text-center">{num(ratioText(q.ratio))}</td>
                      <td className="py-3.5 px-3 text-center">{num(none ? '—' : formatLatinNumber(Math.round(q.perDay * 10) / 10, 1))}</td>
                      <td className="py-3.5 px-6 min-w-[170px]">
                        {progress === null ? (
                          <span className="text-xs text-slate-400">{tr('بدون تارجت')}</span>
                        ) : (
                          <div className="flex items-center gap-2.5" dir="ltr">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${progress >= 100 ? 'bg-[#16A34A]' : 'bg-[#F97316]'}`}
                                style={{ width: `${Math.min(100, progress)}%` }}
                              />
                            </div>
                            <span className="font-num text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {formatLatinNumber(q.monthCount)}/{formatLatinNumber(q.monthlyTarget)}
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/60 dark:bg-slate-900/30">
                        <td colSpan={11} className="px-6 py-4">
                          <table className="w-full text-start text-xs">
                            <thead>
                              <tr className="text-slate-500 dark:text-slate-400 font-extrabold">
                                <th className="py-2 px-2 text-start">{tr('وقت التقييم')}</th>
                                <th className="py-2 px-2 text-start">{tr('الموظف')}</th>
                                <th className="py-2 px-2 text-start">{tr('رقم الهاتف')}</th>
                                <th className="py-2 px-2 text-center">{tr('مدة المكالمة')}</th>
                                <th className="py-2 px-2 text-center">{tr('مدة التقييم')}</th>
                                <th className="py-2 px-2 text-center">{tr('النسبة')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                              {q.evaluations.slice(0, 20).map((e) => {
                                const call = parseCallDuration(e.callDuration);
                                const dur = e.evaluationDurationSec;
                                const started = e.evaluationStartedAt ? new Date(e.evaluationStartedAt) : null;
                                return (
                                  <tr key={e.id}>
                                    <td className="py-2 px-2 font-num text-slate-600 dark:text-slate-300" dir="ltr">
                                      {formatDateShort(workDate(e))}
                                      {started && ` ${String(started.getHours()).padStart(2, '0')}:${String(started.getMinutes()).padStart(2, '0')}`}
                                    </td>
                                    <td title={e.employee} className="py-2 px-2 font-bold text-[#0F172A] dark:text-white">{shortName(e.employee)}</td>
                                    <td className="py-2 px-2 font-num" dir="ltr">{e.leadNumber}</td>
                                    <td className="py-2 px-2 text-center font-num" dir="ltr">{formatDuration(call)}</td>
                                    <td className="py-2 px-2 text-center font-num font-extrabold text-[#2563EB] dark:text-blue-400" dir="ltr">
                                      {formatDuration(dur)}
                                    </td>

                                    <td className="py-2 px-2 text-center font-num" dir="ltr">
                                      {dur && call ? ratioText(dur / call) : '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {q.evaluations.length > 20 && (
                            <p className="mt-2 text-[11px] text-slate-400">{trf('ظاهر آخر 20 تقييم من {0}', [formatLatinNumber(q.evaluations.length)])}</p>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {detail && (() => {
        const q = report.qa.find((x) => x.name === detail);
        if (!q) return null;
        const periodLabel = { today: tr('النهارده'), '7d': tr('آخر 7 أيام'), month: tr('الشهر ده'), all: tr('كل الفترات') }[period];
        return <QaDetailModal qa={q} color={colorOf(q.name)} periodLabel={periodLabel} config={config} onClose={() => setDetail(null)} />;
      })()}
    </div>
  );
};
