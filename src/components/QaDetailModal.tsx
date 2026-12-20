import { shortName } from './AgentPerformanceCharts';
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, Headphones, LayoutGrid, Maximize2, Minimize2, X } from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import { getFinalResultStyle } from '../config';
import { buildBreakdown } from '../utils/agentStats';
import { formatDuration, parseCallDuration, workDate, type QaProductivity } from '../utils/productivity';
import { formatDateShort, formatLatinNumber } from '../utils/format';
import { pctTone } from './AgentDetailModal';
import { tr, trf } from '../i18n';

/** Floating summary of one QA member: what they evaluated, who they listened to, and how long it took. */

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** `names`: show the first two names (full name on hover), never cut from the start */
const Bars: React.FC<{ rows: Array<{ label: string; count: number; sub?: string; color?: string }>; empty?: string; names?: boolean }> = ({ rows, empty, names }) => {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="text-sm text-slate-500">{empty || '—'}</p>;
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 text-xs font-bold">
          <span className="w-36 shrink-0 leading-snug line-clamp-2 break-words text-slate-700 dark:text-slate-200" title={r.label}>
            <bdi>{names ? shortName(r.label) : r.label}</bdi>
          </span>
          <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${(r.count / max) * 100}%`, background: r.color || '#0046FF' }} />
          </div>
          <span className="font-num w-7 text-end text-[#0F172A] dark:text-white">{r.count}</span>
          {r.sub && <span className="font-num w-12 text-end text-slate-400">{r.sub}</span>}
        </div>
      ))}
    </div>
  );
};

const Panel: React.FC<{ title: string; children: React.ReactNode; className?: string }> = ({ title, children, className = '' }) => (
  <div className={`rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 p-5 ${className}`}>
    <h3 className="font-extrabold text-[#0F172A] dark:text-white mb-3">{title}</h3>
    {children}
  </div>
);

const RESULT_COLORS: Record<string, string> = {
  'PASS — Excellent': '#16A34A',
  PASS: '#65A30D',
  'Needs Coaching': '#EA580C',
  'FAIL — Critical Error': '#DC2626',
};

export const QaDetailModal: React.FC<{
  qa: QaProductivity;
  color: string;
  periodLabel: string;
  config: AppConfig;
  onClose: () => void;
}> = ({ qa, color, periodLabel, config, onClose }) => {
  const [tab, setTab] = useState<'overview' | 'history'>('overview');
  const [maximized, setMaximized] = useState(false);
  const evals = qa.evaluations;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const d = useMemo(() => {
    const calls = evals.map((e) => parseCallDuration(e.callDuration)).filter((x): x is number => x !== null && x > 0);
    const count = (key: (e: EvaluationSubmission) => string) => {
      const m = new Map<string, EvaluationSubmission[]>();
      for (const e of evals) {
        const k = key(e);
        if (k) m.set(k, [...(m.get(k) || []), e]);
      }
      return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
    };
    const days = count((e) => workDate(e)).sort(([a], [b]) => a.localeCompare(b));
    return {
      listenedSec: calls.reduce((a, b) => a + b, 0),
      avgCall: avg(calls),
      avgAccuracy: avg(evals.map((e) => Number(e.accuracy ?? 0))),
      agents: count((e) => (e.employee || '').trim()).map(([label, list]) => ({
        label,
        count: list.length,
        sub: `${Math.round(avg(list.map((e) => Number(e.accuracy ?? 0))) || 0)}%`,
      })),
      results: count((e) => e.finalResult).map(([label, list]) => ({ label, count: list.length, color: RESULT_COLORS[label] || '#94A3B8' })),
      courses: count((e) => ((e.course || '').trim() === '-' ? '' : (e.course || '').trim())).slice(0, 6).map(([label, list]) => ({ label, count: list.length })),
      callTypes: count((e) => e.callType || '').map(([label, list]) => ({ label: tr(label), count: list.length, color: '#0D9488' })),
      failed: buildBreakdown(evals, config).rows.slice(0, 6).map((r) => ({ label: tr(r.name), count: r.failCount, color: '#DC2626' })),
      days: days.slice(-21).map(([date, list]) => ({ date, count: list.length })),
      last: evals.reduce((m, e) => (workDate(e) > m ? workDate(e) : m), ''),
    };
  }, [evals, config]);

  const maxDay = Math.max(1, ...d.days.map((x) => x.count));
  const kpis: Array<[string, string, string?]> = [
    [tr('التقييمات'), formatLatinNumber(qa.count)],
    [tr('إجمالي وقت التقييم'), qa.timedCount ? formatDuration(qa.totalSec) : '—'],
    [tr('متوسط وقت التقييم'), formatDuration(qa.avgSec)],
    [tr('وقت المكالمات اللي سمعها'), d.listenedSec ? formatDuration(d.listenedSec) : '—'],
    [tr('متوسط مدة المكالمة'), formatDuration(d.avgCall)],
    [tr('متوسط الدقة اللي اداها'), d.avgAccuracy === null ? '—' : `${Math.round(d.avgAccuracy)}%`],
  ];

  const modal = (
    <div className={`no-print fixed inset-0 z-[60] flex items-center justify-center ${maximized ? 'p-2 sm:p-3' : 'p-3 sm:p-6'}`} role="dialog" aria-modal="true" aria-label={qa.name}>
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative w-full ${maximized ? 'max-w-none h-full max-h-none' : 'max-w-5xl max-h-[88vh]'} flex flex-col transition-all duration-300 rounded-3xl bg-[#F7F8FC] dark:bg-[#121829] shadow-[0_30px_80px_rgba(15,23,42,0.35)] border border-white/70 dark:border-slate-800 overflow-hidden animate-pop-in`}
      >
        <div className="bg-white dark:bg-[#171E31] px-5 sm:px-7 pt-5 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-full text-white flex items-center justify-center text-lg font-extrabold shrink-0" style={{ background: color }}>
              {qa.name.trim().charAt(0) || '?'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 dir="auto" className="text-lg sm:text-xl font-extrabold text-[#0F172A] dark:text-white truncate">{qa.name}</h2>
                <span className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-[10px] font-extrabold text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">Quality</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {periodLabel} · {trf('{0} يوم شغل', [qa.activeDays])}
                {d.last && (
                  <>
                    {' · '}
                    {tr('آخر تقييم')} <span className="font-num" dir="ltr">{formatDateShort(d.last)}</span>
                  </>
                )}
                {qa.monthlyTarget > 0 && ` · ${trf('الشهر ده {0} من {1}', [qa.monthCount, qa.monthlyTarget])}`}
              </p>
            </div>
            <div className="shrink-0 flex items-center gap-0.5 p-1 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
              <button type="button" onClick={() => setMaximized((m) => !m)} className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors" aria-label={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')} title={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')}>
                {maximized ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
              </button>
              <button type="button" onClick={onClose} className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors" aria-label={tr('إغلاق النافذة')}>
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="flex gap-1 mt-4" role="tablist">
            {(
              [
                ['overview', tr('ملخص الشغل'), <LayoutGrid key="i" className="w-4 h-4" />],
                ['history', trf('سجل التقييمات ({0})', [qa.count]), <ClipboardList key="i" className="w-4 h-4" />],
              ] as Array<['overview' | 'history', string, React.ReactNode]>
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold border-b-2 transition-colors ${
                  tab === id ? 'border-[#0046FF] text-[#0046FF] dark:text-sky-300' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto p-5 sm:p-7 space-y-5">
          {tab === 'overview' ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                {kpis.map(([label, value]) => (
                  <div key={label} className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 px-4 py-3.5">
                    <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 leading-tight">{label}</div>
                    <div className="font-num text-xl font-extrabold mt-1 text-[#0F172A] dark:text-white">
                      <span dir="ltr">{value}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Panel title={tr('سمع مين')}>
                  <Bars names rows={d.agents.map((a) => ({ ...a, color }))} empty={tr('مفيش تقييمات في الفترة دي.')} />
                  {d.agents.length > 0 && <p className="text-[11px] text-slate-400 mt-2">{tr('الرقم الأخير = متوسط الدقة اللي اداها للموظف')}</p>}
                </Panel>
                <Panel title={tr('النتايج اللي اداها')}>
                  <Bars rows={d.results} />
                </Panel>
                <Panel title={tr('أكتر البنود اللي علّم عليها Fail')}>
                  <Bars rows={d.failed} empty={tr('ما علّمش على أي بند Fail.')} />
                </Panel>
                <Panel title={tr('الكورسات ونوع المكالمة')}>
                  <Bars rows={d.courses} />
                  {d.callTypes.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                      <Bars rows={d.callTypes} />
                    </div>
                  )}
                </Panel>
              </div>

              {d.days.length > 0 && (
                <Panel title={tr('التقييمات يوم بيوم')}>
                  <div className="flex items-end gap-1.5 h-32" dir="ltr">
                    {d.days.map((x) => (
                      <div key={x.date} className="flex-1 min-w-[18px] h-full flex flex-col items-center justify-end gap-1" title={`${formatDateShort(x.date)}: ${x.count}`}>
                        <span className="font-num text-[10px] font-bold text-slate-500">{x.count}</span>
                        <div className="w-full rounded-t-md transition-all duration-700" style={{ height: `${Math.max(6, (x.count / maxDay) * 80)}%`, background: color, opacity: 0.85 }} />
                        <span className="font-num text-[9px] text-slate-400 whitespace-nowrap">{formatDateShort(x.date, false)}</span>
                      </div>
                    ))}
                  </div>
                </Panel>
              )}
            </>
          ) : (
            <div className="rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="px-4 py-3 text-start">{tr('التاريخ')}</th>
                    <th className="px-3 py-3 text-start">{tr('الموظف')}</th>
                    <th className="px-3 py-3 text-start">Lead</th>
                    <th className="px-3 py-3 text-start">{tr('الكورس')}</th>
                    <th className="px-3 py-3 text-center">{tr('مدة المكالمة')}</th>
                    <th className="px-3 py-3 text-center">{tr('وقت التقييم')}</th>
                    <th className="px-3 py-3 text-center">{tr('الدقة')}</th>
                    <th className="px-4 py-3 text-start">{tr('النتيجة')}</th>
                  </tr>
                </thead>
                <tbody>
                  {evals.map((e) => {
                    const st = getFinalResultStyle(e.finalResult);
                    const started = e.evaluationStartedAt ? new Date(e.evaluationStartedAt) : null;
                    return (
                      <tr key={e.id} className="border-b border-slate-100 dark:border-slate-800/70">
                        <td className="px-4 py-2.5 font-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap" dir="ltr" style={{ textAlign: 'start' }}>
                          {formatDateShort(workDate(e))}
                          {started && ` ${String(started.getHours()).padStart(2, '0')}:${String(started.getMinutes()).padStart(2, '0')}`}
                        </td>
                        <td title={e.employee} className="px-3 py-2.5 font-bold text-[#0F172A] dark:text-white whitespace-nowrap">{shortName(e.employee)}</td>
                        <td className="px-3 py-2.5 font-num text-xs" dir="ltr">{e.leadNumber || '—'}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">{e.course || '—'}</td>
                        <td className="px-3 py-2.5 text-center font-num text-xs">{formatDuration(parseCallDuration(e.callDuration))}</td>
                        <td className="px-3 py-2.5 text-center font-num text-xs font-bold text-[#0046FF] dark:text-sky-300">{formatDuration(e.evaluationDurationSec ?? null)}</td>
                        <td className={`px-3 py-2.5 text-center font-num font-bold ${pctTone(Number(e.accuracy ?? 0), config)}`}>{e.accuracy}%</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-extrabold whitespace-nowrap ${st.bg} ${st.border} ${st.text}`}>{e.finalResult}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {evals.length === 0 && <p className="p-6 text-center text-sm text-slate-500">{tr('مفيش تقييمات في الفترة دي.')}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return createPortal(modal, document.body);
};

export const QaDetailIcon = Headphones;
