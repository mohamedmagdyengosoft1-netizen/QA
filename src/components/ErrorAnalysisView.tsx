import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ListOrdered, ShieldAlert, Users } from 'lucide-react';
import type { AppConfig, AttributeCategory, EvaluationSubmission } from '../types';
import { buildBreakdown, type Signal } from '../utils/agentStats';
import { formatLatinNumber } from '../utils/format';
import { tr, trf } from '../i18n';
import { AgentDetailModal } from './AgentDetailModal';

/**
 * Team-wide error analysis (Analysis Dashboard → "تحليل الأخطاء"):
 * attribute × week failure table with signal + trend, expandable per attribute
 * (which agents fail it, which reasons), and a Pareto of error reasons.
 */

interface ErrorAnalysisViewProps {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  /** A date filter is set in the shared filter bar: use all its dates and hide the local period chips. */
  dateFiltered?: boolean;
}

type CategoryFilter = 'all' | AttributeCategory;
type PeriodFilter = '4' | '8' | 'all';

const MAX_WEEK_COLUMNS = 12;

const SIGNAL_STYLE: Record<Signal, string> = {
  low: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  medium: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  high: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
};
const SIGNAL_COLOR: Record<Signal, string> = { low: '#0EA5E9', medium: '#F59E0B', high: '#EF4444' };
const SIGNAL_LABEL: Record<Signal, string> = { low: 'منخفض', medium: 'متوسط', high: 'عالي' };

const Sparkline: React.FC<{ values: number[]; color: string; rtl: boolean }> = ({ values, color, rtl }) => {
  const w = 96;
  const h = 30;
  if (values.length === 0) return null;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - 8) / (values.length - 1) : 0;
  // follow the table's reading direction: oldest week on the start side
  const pts = values.map((v, i) => [rtl ? w - 4 - i * step : 4 + i * step, h - 4 - (v / max) * (h - 8)] as const);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="inline-block" aria-hidden="true">
      {values.length > 1 && (
        <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeOpacity="0.55" strokeWidth="1.6" />
      )}
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r={2.4} fill="white" stroke={color} strokeWidth="1.4" />
      ))}
    </svg>
  );
};

export const ErrorAnalysisView: React.FC<ErrorAnalysisViewProps> = ({ config, evaluations, dateFiltered = false }) => {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [period, setPeriod] = useState<PeriodFilter>('8');
  const [openReason, setOpenReason] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);

  const scoped = useMemo(() => {
    if (period === 'all' || dateFiltered) return evaluations;
    const from = new Date();
    from.setDate(from.getDate() - Number(period) * 7);
    const fromStr = from.toISOString().slice(0, 10);
    return evaluations.filter((e) => (e.callDate || '') >= fromStr);
  }, [evaluations, period, dateFiltered]);

  const data = useMemo(() => buildBreakdown(scoped, config, MAX_WEEK_COLUMNS), [scoped, config]);

  const rows = useMemo(
    () => (category === 'all' ? data.rows : data.rows.filter((r) => r.category === category)),
    [data.rows, category],
  );
  const reasons = useMemo(() => {
    const ids = new Set(rows.map((r) => r.attributeId));
    return data.reasons.filter((r) => ids.has(r.attributeId));
  }, [data.reasons, rows]);
  const totalIssues = rows.reduce((a, r) => a + r.failCount, 0);
  const totalReasons = reasons.reduce((a, r) => a + r.count, 0);
  const maxReason = Math.max(1, ...reasons.map((r) => r.count));
  const top = rows[0];

  const chip = (active: boolean) =>
    `min-h-[36px] px-3.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
      active
        ? 'bg-[#2563EB] text-white border-[#2563EB]'
        : 'bg-white dark:bg-[#171E31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#2563EB]'
    }`;

  return (
    <div className="pb-28 lg:pb-10 space-y-6 animate-pop-in">
      {/* Header */}
      <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0F172A] dark:text-white">{tr('تحليل الأخطاء')}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {tr('أكثر البنود وأسباب الأخطاء اللي الفريق بيقع فيها، أسبوع بأسبوع.')}
            </p>
          </div>
          <div className="text-end">
            <div className="font-num text-3xl font-extrabold text-[#0F172A] dark:text-white">{formatLatinNumber(rows.length)}</div>
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {tr('بنود عليها أخطاء')}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 me-1">{tr('التصنيف')}:</span>
          {(
            [
              ['all', tr('الكل')],
              ['Customer Critical', 'Customer Critical'],
              ['Business Critical', 'Business Critical'],
            ] as Array<[CategoryFilter, string]>
          ).map(([id, label]) => (
            <button key={id} type="button" className={chip(category === id)} onClick={() => setCategory(id)}>
              {label}
            </button>
          ))}
          <span className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-2" aria-hidden="true" />
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 me-1">{tr('الفترة')}:</span>
          {dateFiltered ? (
            <span className="text-xs font-bold text-[#0046FF] dark:text-sky-300">{tr('حسب الفلتر اللي فوق')}</span>
          ) : (
            [
              ['4', tr('آخر 4 أسابيع')],
              ['8', tr('آخر 8 أسابيع')],
              ['all', tr('كل الفترات')],
            ] as Array<[PeriodFilter, string]>
          ).map(([id, label]) => (
            <button key={id} type="button" className={chip(period === id)} onClick={() => setPeriod(id)}>
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: tr('المكالمات في الفترة'), value: formatLatinNumber(scoped.length), tone: 'text-[#0F172A] dark:text-white' },
          { label: tr('بنود عليها أخطاء'), value: formatLatinNumber(rows.length), tone: 'text-[#0F172A] dark:text-white' },
          { label: tr('إجمالي الأخطاء'), value: formatLatinNumber(totalIssues), tone: 'text-[#0F172A] dark:text-white' },
          { label: tr('أكثر بند متكرر'), value: top ? tr(top.name) : '—', tone: 'text-[#DC2626] dark:text-rose-400 text-lg', text: true },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-[#171E31] rounded-2xl p-5 border border-slate-200/70 dark:border-slate-800 shadow-[0_6px_18px_rgba(20,29,64,0.04)]">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className={`mt-2 font-extrabold truncate ${'text' in k ? '' : 'font-num text-2xl'} ${k.tone}`}>{k.value}</div>
          </div>
        ))}
      </section>

      {/* Attribute × week table */}
      <section className="bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        <div className="px-6 pt-5 pb-3 flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-rose-500" />
          <div>
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('تفاصيل الأخطاء الأسبوعية لكل بند')}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{tr('اضغط على أي بند لعرض الموظفين اللي بيقعوا فيه وأسبابه.')}</p>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 pb-10 pt-4 text-center text-sm font-bold text-[#16A34A] dark:text-emerald-400">
            {tr('مفيش أخطاء مسجلة في الفترة دي 👏')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start">
              <thead>
                <tr className="border-y border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6 text-start">{tr('البند')}</th>
                  {data.weeks.map((w) => (
                    <th key={w} className="py-3 px-3 text-center font-num">{w}</th>
                  ))}
                  <th className="py-3 px-3 text-center">{tr('الإجمالي')}</th>
                  <th className="py-3 px-3 text-center">{tr('نسبة الخطأ')}</th>
                  <th className="py-3 px-3 text-center">{tr('الإشارة')}</th>
                  <th className="py-3 px-6 text-center">{tr('الاتجاه')}</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {rows.map((row) => {
                  const open = expanded === row.attributeId;
                  const agents = Object.entries(row.agents).sort((a, b) => b[1] - a[1]);
                  const rowReasons = reasons.filter((r) => r.attributeId === row.attributeId);
                  const strong = row.signal === 'high';
                  return (
                    <React.Fragment key={row.attributeId}>
                      <tr
                        tabIndex={0}
                        onClick={() => setExpanded(open ? null : row.attributeId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpanded(open ? null : row.attributeId);
                          }
                        }}
                        className={`border-b border-slate-100 dark:border-slate-800/70 cursor-pointer hover:bg-[#EEF0FA]/50 dark:hover:bg-slate-800/40 focus:outline-none focus-visible:bg-[#EEF0FA] ${
                          open ? 'bg-[#EEF0FA]/50 dark:bg-slate-800/40' : ''
                        }`}
                      >
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-2">
                            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                            <div>
                              <div className={`font-bold whitespace-nowrap ${strong ? 'text-[#DC2626] dark:text-rose-400' : 'text-[#0F172A] dark:text-white'}`}>
                                {row.autoFail && <span title={tr('أي Fail في البند ده = المكالمة FAIL')}>⛔ </span>}
                                {tr(row.name)}
                              </div>
                              {row.category && <div className="text-[10px] font-latin text-slate-400">{row.category}</div>}
                            </div>
                          </div>
                        </td>
                        {data.weeks.map((w) => (
                          <td key={w} className="py-3.5 px-3 text-center font-num text-slate-700 dark:text-slate-200">
                            {row.perWeek[w] ? row.perWeek[w] : <span className="text-slate-300 dark:text-slate-600">–</span>}
                          </td>
                        ))}
                        <td className={`py-3.5 px-3 text-center font-num font-extrabold ${strong ? 'text-[#DC2626] dark:text-rose-400' : 'text-[#0F172A] dark:text-white'}`}>
                          {row.failCount}
                        </td>
                        <td className="py-3.5 px-3 text-center font-num text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                          {Math.round(row.failRate)}%
                          <span className="block text-[10px] text-slate-400">
                            {row.failCount}/{row.evaluatedCount}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span className={`inline-block px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${SIGNAL_STYLE[row.signal]}`}>
                            {tr(SIGNAL_LABEL[row.signal])}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-center" dir="ltr">
                          <Sparkline values={data.weeks.map((w) => row.perWeek[w] || 0)} color={SIGNAL_COLOR[row.signal]} rtl={document.documentElement.dir !== 'ltr'} />
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/60 dark:bg-slate-900/30">
                          <td colSpan={data.weeks.length + 5} className="px-6 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                              <div>
                                <div className="text-xs font-extrabold text-slate-500 dark:text-slate-400 mb-2">
                                  {tr('الموظفين اللي وقعوا فيه')}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {agents.map(([name, n]) => (
                                    <button
                                      key={name}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedAgent(name);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#2563EB] dark:text-blue-400 hover:border-[#2563EB]"
                                    >
                                      {name}
                                      <span className="font-num text-[#DC2626] dark:text-rose-400">×{n}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <div className="text-xs font-extrabold text-slate-500 dark:text-slate-400 mb-2">{tr('الأسباب')}</div>
                                <ul className="space-y-1.5">
                                  {rowReasons.map((r) => (
                                    <li key={r.reason} className="flex items-center justify-between gap-3 text-xs">
                                      <span className="font-semibold text-slate-700 dark:text-slate-200">{tr(r.reason)}</span>
                                      <span className="font-num font-extrabold text-slate-600 dark:text-slate-300">{r.count}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Pareto of error reasons */}
      {reasons.length > 0 && (
        <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ListOrdered className="w-5 h-5 text-[#2563EB]" />
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('أكثر أسباب الأخطاء (Pareto)')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr('النسبة التراكمية بتوضح الأسباب القليلة اللي عاملة أغلب الأخطاء — ابدأ التدريب بيها.')}
                <br />
                {tr('لكل سبب: عدد الموظفين اللي وقعوا فيه · عدد مرات الخطأ · النسبة التراكمية. دوس على أي سبب تشوف أسامي الموظفين.')}
              </p>
            </div>
          </div>
          <ul className="mt-4 space-y-2">
            {(() => {
              let cumulative = 0;
              return reasons.map((r, i) => {
                cumulative += r.count;
                const cumPct = (cumulative / totalReasons) * 100;
                const agentsCount = Object.keys(r.agents).length;
                const key = `${r.attributeId}-${r.reason}`;
                const isOpen = openReason === key;
                const people = Object.entries(r.agents as Record<string, number>).sort((x, y) => y[1] - x[1]);
                return (
                  <li key={key} className={`rounded-2xl transition-colors ${isOpen ? 'bg-[#F5F7FF] dark:bg-slate-900/60 ring-1 ring-[#2563EB]/25' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}`}>
                    <button type="button" onClick={() => setOpenReason(isOpen ? null : key)} aria-expanded={isOpen} className="w-full text-start px-2.5 py-2">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 flex items-center gap-2">
                        <span className="w-6 h-6 shrink-0 rounded-lg bg-[#EEF0FA] dark:bg-slate-800 text-[11px] font-num font-extrabold text-[#2563EB] flex items-center justify-center">
                          {i + 1}
                        </span>
                        <span className="min-w-0">
                          <span className="font-bold text-[#0F172A] dark:text-white">{tr(r.reason)}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400"> · {tr(r.attributeName)}</span>
                        </span>
                      </span>
                      <span className="shrink-0 flex items-center gap-3 text-xs">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-[#2563EB] dark:text-blue-300 font-bold">
                          <Users className="w-3.5 h-3.5" />
                          {trf('{0} موظف', [formatLatinNumber(agentsCount)])}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-extrabold">
                          {trf('{0} خطأ', [formatLatinNumber(r.count)])}
                        </span>
                        <span className="font-num font-bold text-slate-600 dark:text-slate-300 w-14 text-end" dir="ltr" title={tr('النسبة التراكمية من كل الأخطاء لحد السطر ده')}>{Math.round(cumPct)}%</span>
                        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${cumPct <= (config.systemTargets.paretoVitalPct ?? 80) ? 'bg-gradient-to-r from-[#F97316] to-[#EF4444]' : 'bg-slate-300 dark:bg-slate-600'}`}
                        style={{ width: `${(r.count / maxReason) * 100}%` }}
                      />
                    </div>
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-3 sheet-expand">
                        <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-2">{tr('الموظفين اللي وقعوا في السبب ده:')}</div>
                        <div className="flex flex-wrap gap-2">
                          {people.map(([name, n]) => (
                            <span key={name} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white">
                              <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white text-[11px] font-extrabold flex items-center justify-center">{name.charAt(0)}</span>
                              {name}
                              <span className="px-1.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-extrabold">{trf('{0} مرة', [n])}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              });
            })()}
          </ul>
          <p className="mt-4 text-xs font-bold text-slate-500 dark:text-slate-400">
            {trf('كل الأسباب ({0} سبب)', [formatLatinNumber(reasons.length)])}
          </p>
        </section>
      )}

      {selectedAgent && (
        <AgentDetailModal
          agentName={selectedAgent}
          config={config}
          evaluations={evaluations}
          onClose={() => setSelectedAgent(null)}
        />
      )}
    </div>
  );
};
