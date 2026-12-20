import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  Headphones,
  LayoutGrid,
  Maximize2,
  Minimize2,
  ShieldAlert,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { getFinalResultStyle } from '../config';
import type { AppConfig, EvaluationSubmission } from '../types';
import { buildAgentDetail, type Signal } from '../utils/agentStats';
import { formatDateShort, formatLatinNumber } from '../utils/format';
import { sheetLayout } from '../utils/sheetLayout';
import { tr, trf } from '../i18n';

interface AgentDetailModalProps {
  agentName: string;
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  onClose: () => void;
}

type TabId = 'overview' | 'breakdown' | 'history';

export function pctTone(value: number, config: AppConfig): string {
  const excellent = config.systemTargets.excellentThreshold ?? 90;
  const pass = config.systemTargets.passThreshold ?? 75;
  if (value >= excellent) return 'text-[#16A34A] dark:text-emerald-400';
  if (value >= pass) return 'text-amber-600 dark:text-amber-400';
  return 'text-[#DC2626] dark:text-rose-400';
}

const SIGNAL_STYLE: Record<Signal, string> = {
  low: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  medium: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  high: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
};
const SIGNAL_LABEL: Record<Signal, string> = { low: 'منخفض', medium: 'متوسط', high: 'عالي' };

const pct = (v: number) => `${formatLatinNumber(Math.round(v * 10) / 10, 1)}%`;

export const AgentDetailModal: React.FC<AgentDetailModalProps> = ({ agentName, config, evaluations, onClose }) => {
  const [tab, setTab] = useState<TabId>('overview');
  const [maximized, setMaximized] = useState(false);
  const detail = useMemo(() => buildAgentDetail(agentName, evaluations, config), [agentName, evaluations, config]);
  const { summary } = detail;

  // Esc to close + lock page scroll while open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: tr('نظرة عامة'), icon: <LayoutGrid className="w-4 h-4" /> },
    { id: 'breakdown', label: tr('تفاصيل الأخطاء'), icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'history', label: tr('سجل التقييمات'), icon: <Headphones className="w-4 h-4" /> },
  ];

  const initial = agentName.trim().charAt(0) || '?';

  const modal = (
    <div className={`no-print fixed inset-0 z-[60] flex items-center justify-center ${maximized ? 'p-2 sm:p-3' : 'p-3 sm:p-6'}`} role="dialog" aria-modal="true" aria-label={agentName}>
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

      <div className={`relative w-full ${maximized ? 'max-w-none h-full max-h-none' : 'max-w-4xl max-h-[88vh]'} flex flex-col transition-all duration-300 rounded-3xl bg-[#F7F8FC] dark:bg-[#121829] shadow-[0_30px_80px_rgba(15,23,42,0.35)] border border-white/70 dark:border-slate-800 overflow-hidden animate-pop-in`}>
        {/* Header */}
        <div className="bg-white dark:bg-[#171E31] px-5 sm:px-7 pt-5 pb-0 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative shrink-0">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center text-lg font-extrabold shadow-[0_8px_20px_rgba(37,99,235,0.35)]">
                  {initial}
                </div>
                <span className="absolute -bottom-0.5 -end-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#171E31]" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 dir="auto" className="text-lg sm:text-xl font-extrabold text-[#0F172A] dark:text-white truncate">{agentName}</h2>
                  {summary.qaOwner && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-extrabold text-slate-500 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                      {tr('مسؤول الجودة')}: {summary.qaOwner}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {trf('عدد التقييمات: {0}', [formatLatinNumber(summary.totalEvals)])}
                  {summary.lastCallDate && (
                    <>
                      {' · '}
                      {tr('آخر تقييم')}{' '}
                      <span className="font-num" dir="ltr">{formatDateShort(summary.lastCallDate)}</span>
                    </>
                  )}
                  {summary.evaluators.length > 0 && (
                    <>
                      {' · '}
                      {tr('قيّمه')}: {summary.evaluators.join('، ')}
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-0.5 p-1 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setMaximized((m) => !m)}
                className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors"
                aria-label={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')}
                title={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')}
              >
                {maximized ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors"
                aria-label={tr('إغلاق النافذة')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex gap-1 mt-4 -mb-px overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
                  tab === t.id
                    ? 'border-[#2563EB] text-[#2563EB] dark:text-blue-400'
                    : 'border-transparent text-slate-500 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7">
          {summary.totalEvals === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              {tr('الموظف ده لسه متقيّمش.')}
            </div>
          ) : tab === 'overview' ? (
            <OverviewTab detail={detail} config={config} onShowBreakdown={() => setTab('breakdown')} />
          ) : tab === 'breakdown' ? (
            <BreakdownTab detail={detail} />
          ) : (
            <HistoryTab detail={detail} config={config} />
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
};

// ------------------------------------------------------------------ tabs

const Card: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode; tone?: string }> = ({
  label,
  value,
  sub,
  icon,
  tone = 'text-[#0F172A] dark:text-white',
}) => (
  <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 p-4">
    <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
      <span className="truncate">{label}</span>
      {icon}
    </div>
    <div className={`mt-2 text-2xl font-extrabold font-num tabular-nums truncate ${tone}`}>{value}</div>
    {sub && <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{sub}</div>}
  </div>
);

type Detail = ReturnType<typeof buildAgentDetail>;

const OverviewTab: React.FC<{ detail: Detail; config: AppConfig; onShowBreakdown: () => void }> = ({ detail, config, onShowBreakdown }) => {
  const s = detail.summary;
  const maxEvals = Math.max(1, ...detail.trend.map((w) => w.evals));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card
          label={tr('عدد مرات التقييم')}
          value={formatLatinNumber(s.totalEvals)}
          icon={<Headphones className="w-4 h-4 text-[#2563EB]" />}
          sub={
            s.monthlyTarget > 0 ? (
              <span>
                {tr('هذا الشهر')}:{' '}
                <span dir="ltr" className="font-num font-bold">
                  {formatLatinNumber(s.evalsThisMonth)} / {formatLatinNumber(s.monthlyTarget)}
                </span>
              </span>
            ) : undefined
          }
        />
        <Card label={tr('متوسط الدقة')} value={pct(s.avgAccuracy)} tone={pctTone(s.avgAccuracy, config)} icon={<TrendingUp className="w-4 h-4 text-violet-500" />} />
        <Card label={tr('نسبة النجاح')} value={pct(s.passRate)} tone={pctTone(s.passRate, config)} icon={<Target className="w-4 h-4 text-emerald-500" />} />
        <Card
          label={tr('أخطاء حرجة')}
          value={formatLatinNumber(s.criticalErrors)}
          tone={s.criticalErrors > 0 ? 'text-[#DC2626] dark:text-rose-400' : 'text-[#16A34A] dark:text-emerald-400'}
          icon={<ShieldAlert className="w-4 h-4 text-rose-500" />}
          sub={tr('مكالمات FAIL — Critical Error')}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[
          { label: 'Customer Critical', v: s.customerCritical },
          { label: 'Business Critical', v: s.businessCritical },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-600 dark:text-slate-300">
              <span className="font-latin">{c.label}</span>
              <span className={`font-num ${pctTone(c.v, config)}`} dir="ltr">{pct(c.v)}</span>
            </div>
            <div className="mt-3 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#22C55E]" style={{ width: `${Math.min(100, c.v)}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 p-4">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A] dark:text-white">
          <BarChart3 className="w-4 h-4 text-[#2563EB]" />
          {tr('الأداء أسبوع بأسبوع')}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{tr('متوسط الدقة وعدد المكالمات المقيّمة في كل أسبوع')}</p>
        <div className="mt-4 flex items-end gap-3 h-40 overflow-x-auto" dir="ltr">
          {detail.trend.map((w) => (
            <div key={w.week} className="flex-1 min-w-[46px] flex flex-col items-center justify-end h-full gap-1.5">
              <span className={`text-[11px] font-num font-extrabold ${pctTone(w.avgAccuracy, config)}`}>{Math.round(w.avgAccuracy)}%</span>
              <div className="w-full max-w-[38px] rounded-t-lg bg-gradient-to-t from-[#2563EB] to-[#60A5FA]" style={{ height: `${Math.max(6, w.avgAccuracy)}%` }} />
              <span className="text-[10px] font-num font-bold text-slate-500">{w.week}</span>
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                {formatLatinNumber(w.evals)} {tr('تقييم')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {detail.reasons.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A] dark:text-white">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              {tr('أكثر الأخطاء تكراراً')}
            </div>
            <button type="button" onClick={onShowBreakdown} className="text-xs font-bold text-[#2563EB] hover:underline">
              {tr('عرض التفاصيل')}
            </button>
          </div>
          <ul className="mt-3 space-y-2">
            {detail.reasons.slice(0, 3).map((r) => (
              <li key={`${r.attributeId}-${r.reason}`} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="font-bold text-[#0F172A] dark:text-white">{tr(r.reason)}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400"> · {tr(r.attributeName)}</span>
                </span>
                <span className="shrink-0 font-num font-extrabold text-[#DC2626] dark:text-rose-400">×{r.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const BreakdownTab: React.FC<{ detail: Detail }> = ({ detail }) => {
  const top = detail.breakdown[0];
  const maxReason = Math.max(1, ...detail.reasons.map((r) => r.count));
  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr('تفاصيل الأخطاء لكل بند')}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{tr('عدد مرات الـFail في كل بند، موزعة على الأسابيع.')}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card label={tr('البنود اللي وقع فيها')} value={formatLatinNumber(detail.breakdown.length)} />
        <Card label={tr('إجمالي الأخطاء')} value={formatLatinNumber(detail.totalIssues)} />
        <Card
          label={tr('أكثر بند متكرر')}
          value={<span className="font-sans text-lg">{top ? tr(top.name) : '—'}</span>}
          tone="text-[#DC2626] dark:text-rose-400"
        />
      </div>

      {detail.breakdown.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 p-8 text-center text-sm font-bold text-[#16A34A] dark:text-emerald-400">
          {tr('مفيش أي Fail مسجل للموظف ده 👏')}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 text-start">{tr('البند')}</th>
                {detail.weeks.map((w) => (
                  <th key={w} className="py-3 px-3 text-center font-num">{w}</th>
                ))}
                <th className="py-3 px-3 text-center">{tr('الإجمالي')}</th>
                <th className="py-3 px-3 text-center">{tr('نسبة الخطأ')}</th>
                <th className="py-3 px-4 text-center">{tr('الإشارة')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
              {detail.breakdown.map((row) => (
                <tr key={row.attributeId}>
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#0F172A] dark:text-white whitespace-nowrap">
                      {row.autoFail && <span title={tr('أي Fail في البند ده = المكالمة FAIL')}>⛔ </span>}
                      {tr(row.name)}
                    </div>
                    {row.category && <div className="text-[10px] font-latin text-slate-400 mt-0.5">{row.category}</div>}
                  </td>
                  {detail.weeks.map((w) => (
                    <td key={w} className="py-3 px-3 text-center font-num text-slate-600 dark:text-slate-300">
                      {row.perWeek[w] ? row.perWeek[w] : <span className="text-slate-300 dark:text-slate-600">–</span>}
                    </td>
                  ))}
                  <td className="py-3 px-3 text-center font-num font-extrabold text-[#0F172A] dark:text-white">{row.failCount}</td>
                  <td className="py-3 px-3 text-center font-num text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                    {Math.round(row.failRate)}%
                    <span className="block text-[10px] text-slate-400">
                      {row.failCount}/{row.evaluatedCount}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`inline-block px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${SIGNAL_STYLE[row.signal]}`}>
                      {tr(SIGNAL_LABEL[row.signal])}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detail.reasons.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 p-4">
          <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">{tr('أسباب الأخطاء (Error Reasons)')}</div>
          <ul className="mt-3 space-y-3">
            {detail.reasons.map((r) => (
              <li key={`${r.attributeId}-${r.reason}`}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-bold text-[#0F172A] dark:text-white">{tr(r.reason)}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400"> · {tr(r.attributeName)}</span>
                  </span>
                  <span className="shrink-0 font-num font-extrabold text-slate-700 dark:text-slate-200">{r.count}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#F97316] to-[#EF4444]" style={{ width: `${(r.count / maxReason) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const HistoryTab: React.FC<{ detail: Detail; config: AppConfig }> = ({ detail, config }) => {
  const criteriaById = new Map(config.criteria.map((c) => [c.id, c]));
  return (
    <div className="space-y-3">
      {detail.evaluations.map((ev) => {
        const style = getFinalResultStyle(ev.finalResult);
        const fails = (ev.attributeResults || []).filter((r) => r.result === 'Fail');
        const coaching = [
          [tr('نقاط القوة'), ev.coaching?.strengths],
          [tr('أهم نقطة للتحسين'), ev.coaching?.improvement],
          [tr('الإجراء المطلوب / موعد المتابعة'), ev.coaching?.actionAndFollowUp],
          ...sheetLayout(config)
            .customFields.filter((cf) => ev.customFields?.[cf.id])
            .map((cf) => [tr(cf.label.trim()), ev.customFields?.[cf.id]]),
        ].filter(([, v]) => v);
        return (
          <div key={ev.id} className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/70 dark:border-slate-800 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-num font-bold text-[#0F172A] dark:text-white" dir="ltr">{formatDateShort(ev.callDate)}</span>
                <span>
                  {tr('رقم الهاتف')}: <span className="font-num font-bold text-slate-700 dark:text-slate-200" dir="ltr">{ev.leadNumber}</span>
                  {ev.customerName && <> · {tr('العميل')}: <span className="font-bold text-slate-700 dark:text-slate-200">{ev.customerName}</span></>}
                </span>
                <span>{ev.course}</span>
                <span>{tr(ev.callType)}</span>
                <span className="font-latin">{ev.outcome}</span>
                <span>
                  {tr('المقيّم')}: {ev.evaluator}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`font-num text-sm font-extrabold ${pctTone(ev.accuracy, config)}`} dir="ltr">{ev.accuracy}%</span>
                <span className={`px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${style.bg} ${style.border} ${style.text}`}>
                  {tr(ev.finalResult)}
                </span>
              </div>
            </div>

            {fails.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {fails.map((f) => {
                  const crit = criteriaById.get(f.attribute_id);
                  const reasons = f.error_reasons && f.error_reasons.length ? f.error_reasons : f.error_reason ? f.error_reason.split('|').map((x) => x.trim()) : [];
                  return (
                    <li key={f.attribute_id} className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/60 px-3 py-2">
                      <div className="text-xs font-extrabold text-[#B91C1C] dark:text-rose-300">
                        {crit?.autoFail ? '⛔ ' : '✕ '}
                        {tr(crit?.name || f.attribute_id)}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {reasons.map((r) => (
                          <span key={r} className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            {tr(r)}
                          </span>
                        ))}
                      </div>
                      {f.comment && <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">💬 {f.comment}</div>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mt-3 text-xs font-bold text-[#16A34A] dark:text-emerald-400">{tr('كل البنود Pass')}</div>
            )}

            {coaching.length > 0 && (
              <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2">
                {coaching.map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 dark:bg-slate-900/60 px-3 py-2">
                    <div className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400">{label}</div>
                    <div className="text-xs text-slate-700 dark:text-slate-200 mt-0.5">{value}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
