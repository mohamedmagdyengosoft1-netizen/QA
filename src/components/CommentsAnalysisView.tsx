import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  MessageSquareQuote,
  Maximize2,
  Minimize2,
  Minus,
  Repeat2,
  Search,
  Sparkles,
  ThumbsUp,
  Wrench,
  X,
} from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import { buildCoachingReport, OTHER, type AgentInsight, type CommentEntry, type ThemeCount } from '../utils/coachingInsights';
import { tr, trf } from '../i18n';
import { shortName } from './AgentPerformanceCharts';
import { formatDateShort, formatLatinNumber } from '../utils/format';

const card =
  'print-card bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800';

// ------------------------------------------------------------------ bars (theme frequency)
const ThemeBars: React.FC<{ items: ThemeCount[]; color: string; empty: string; onPick?: (id: string) => void; active?: string | null }> = ({
  items,
  color,
  empty,
  onPick,
  active,
}) => {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const max = Math.max(1, ...items.map((i) => i.count));
  if (!items.length) return <p className="text-sm text-slate-500 text-center py-8">{empty}</p>;
  return (
    <div className="space-y-2.5">
      {items.slice(0, 8).map((t, i) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onPick?.(t.id)}
          className={`w-full grid grid-cols-[150px_1fr_36px] items-center gap-3 text-start group rounded-xl px-1.5 py-0.5 transition-colors ${active === t.id ? 'bg-slate-100 dark:bg-slate-800' : ''}`}
        >
          <span className={`text-sm font-bold truncate ${t.id === OTHER ? 'text-slate-500' : 'text-slate-800 dark:text-slate-100'} group-hover:text-[#0046FF]`}>{tr(t.label)}</span>
          <span className="h-6 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden" dir="ltr">
            <span
              className="block h-full rounded-lg transition-[width] duration-1000 ease-[cubic-bezier(.34,1.56,.64,1)]"
              style={{ width: grown ? `${(t.count / max) * 100}%` : '0%', background: `linear-gradient(90deg, ${color}88, ${color})`, transitionDelay: `${i * 70}ms` }}
            />
          </span>
          <span className="font-num text-sm font-extrabold text-end" style={{ color }}>
            {t.count}
          </span>
        </button>
      ))}
    </div>
  );
};

const Chip: React.FC<{ t: ThemeCount; tone: 'good' | 'bad' | 'warn' }> = ({ t, tone }) => {
  const cls =
    tone === 'good'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
      : tone === 'warn'
        ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900'
        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900';
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold ${cls}`}>
      {tr(t.label)}
      {t.count > 1 && <span className="font-num font-extrabold opacity-80">×{t.count}</span>}
    </span>
  );
};

// fail-rate before vs after the first time the point was raised
const Impact: React.FC<{ a: AgentInsight }> = ({ a }) => {
  const im = a.impact;
  if (!im) return null;
  if (im.before === null || im.after === null || im.afterCalls < 1) {
    return (
      <div className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
        <Minus className="w-4 h-4 text-slate-400" />
        {trf('لسه مفيش مكالمات كفاية بعد الكوتشينج على «{0}» نقيس الأثر', [tr(im.label)])}
      </div>
    );
  }
  const d = im.after - im.before;
  const better = d < -0.5;
  const worse = d > 0.5;
  const Icon = better ? ArrowDown : worse ? ArrowUp : Minus;
  const color = better ? 'text-emerald-600 dark:text-emerald-400' : worse ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300';
  return (
    <div className={`rounded-2xl px-3 py-2.5 border ${better ? 'bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-900' : worse ? 'bg-rose-50/70 border-rose-200 dark:bg-rose-950/30 dark:border-rose-900' : 'bg-slate-50 border-slate-200 dark:bg-slate-800/50 dark:border-slate-700'}`}>
      <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{trf('أثر الكوتشينج على «{0}»', [tr(im.label)])}</div>
      <div className={`flex items-center gap-2 mt-1 text-sm font-extrabold ${color}`}>
        <Icon className="w-4 h-4" />
        <span>{tr('نسبة الـ Fail')}</span>
        <span dir="ltr" className="font-num">
          {Math.round(im.before)}% → {Math.round(im.after)}%
        </span>
      </div>
      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
        {better ? tr('اتحسن بعد الملاحظة') : worse ? tr('زاد بعد الملاحظة — محتاج متابعة أقرب') : tr('مفيش تغيير')} · {trf('{0} مكالمة بعدها', [im.afterCalls])}
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ one comment in the timeline
const Entry: React.FC<{ c: CommentEntry; labelOf: (id: string) => string; showAgent?: boolean }> = ({ c, labelOf, showAgent }) => (
  <div className="relative ps-6 pb-5 last:pb-0 animate-pop-in">
    <span className="absolute start-[7px] top-2 bottom-0 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
    <span className="absolute start-0 top-1 w-[15px] h-[15px] rounded-full bg-white dark:bg-[#171E31] border-[3px] border-[#0046FF]" aria-hidden="true" />
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-slate-600 dark:text-slate-300">
      <span className="font-num" dir="ltr">{formatDateShort(c.date)}</span>
      {showAgent && <span className="text-[#0046FF] dark:text-blue-400">· {c.employee}</span>}
      <span>· {tr('المقيّم')}: {c.evaluator || '—'}</span>
      <span className="font-num" dir="ltr">· {Math.round(c.accuracy)}%</span>
    </div>
    <div className="mt-2 grid gap-2">
      {c.strengths && (
        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-100 dark:border-emerald-900/60 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
            <ThumbsUp className="w-3.5 h-3.5" /> {tr('نقاط القوة')}
            {c.strengthThemes.filter((x) => x !== OTHER).map((id) => (
              <span key={id} className="px-1.5 rounded bg-white/80 dark:bg-emerald-900/40">{tr(labelOf(id))}</span>
            ))}
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">{c.strengths}</p>
        </div>
      )}
      {c.improvement && (
        <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-100 dark:border-rose-900/60 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold text-rose-700 dark:text-rose-300">
            <Wrench className="w-3.5 h-3.5" /> {tr('أهم نقطة للتحسين')}
            {c.improvementThemes.filter((x) => x !== OTHER).map((id) => (
              <span key={id} className="px-1.5 rounded bg-white/80 dark:bg-rose-900/40">{tr(labelOf(id))}</span>
            ))}
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">{c.improvement}</p>
        </div>
      )}
      {c.action && (
        <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-100 dark:border-blue-900/60 px-3 py-2">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-blue-700 dark:text-blue-300">
            <CalendarClock className="w-3.5 h-3.5" /> {tr('الإجراء المطلوب / موعد المتابعة')}
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">{c.action}</p>
        </div>
      )}
    </div>
  </div>
);

// ------------------------------------------------------------------ agent modal: all comments + themes
const AgentCommentsModal: React.FC<{ a: AgentInsight; labelOf: (id: string) => string; onClose: () => void }> = ({ a, labelOf, onClose }) => {
  const [maximized, setMaximized] = useState(false);
  const [theme, setTheme] = useState<string | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const list = theme ? a.entries.filter((c) => c.improvementThemes.includes(theme) || c.strengthThemes.includes(theme)) : a.entries;
  return createPortal(
    <div className={`no-print fixed inset-0 z-[60] flex items-center justify-center ${maximized ? 'p-2 sm:p-3' : 'p-3 sm:p-6'}`} role="dialog" aria-modal="true" aria-label={a.name}>
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className={`relative w-full ${maximized ? 'max-w-none h-full' : 'max-w-4xl max-h-[88vh]'} flex flex-col transition-all duration-300 rounded-3xl bg-[#F7F8FC] dark:bg-[#121829] shadow-[0_30px_80px_rgba(15,23,42,0.35)] border border-white/70 dark:border-slate-800 overflow-hidden animate-pop-in`}>
        <div className="bg-white dark:bg-[#171E31] px-5 sm:px-7 py-5 border-b border-slate-200/80 dark:border-slate-800 flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center text-lg font-extrabold shrink-0">{a.name.charAt(0)}</div>
          <div className="min-w-0 flex-1">
            <h2 dir="auto" className="text-lg sm:text-xl font-extrabold text-[#0F172A] dark:text-white truncate">{a.name}</h2>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">{trf('{0} تعليق من {1} تقييم', [a.comments, a.evals])}</p>
          </div>
          <div className="shrink-0 flex items-center gap-0.5 p-1 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
            <button type="button" onClick={() => setMaximized((m) => !m)} className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors" aria-label={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')} title={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')}>
              {maximized ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
            <button type="button" onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors" aria-label={tr('إغلاق النافذة')}>
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
          <div className="grid md:grid-cols-2 gap-4">
            <div className={card + ' !p-4'}>
              <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 mb-2 flex items-center gap-1.5"><ThumbsUp className="w-4 h-4" />{tr('نقاط القوة')}</div>
              <div className="flex flex-wrap gap-1.5">{a.strengths.length ? a.strengths.map((t) => <button key={t.id} type="button" onClick={() => setTheme(theme === t.id ? null : t.id)} className={theme === t.id ? 'ring-2 ring-emerald-400 rounded-full' : ''}><Chip t={t} tone="good" /></button>) : <span className="text-sm text-slate-500">—</span>}</div>
            </div>
            <div className={card + ' !p-4'}>
              <div className="text-xs font-extrabold text-rose-700 dark:text-rose-300 mb-2 flex items-center gap-1.5"><Wrench className="w-4 h-4" />{tr('نقاط التحسين')}</div>
              <div className="flex flex-wrap gap-1.5">{a.improvements.length ? a.improvements.map((t) => <button key={t.id} type="button" onClick={() => setTheme(theme === t.id ? null : t.id)} className={theme === t.id ? 'ring-2 ring-rose-400 rounded-full' : ''}><Chip t={t} tone={t.count >= 2 && t.id !== OTHER ? 'bad' : 'warn'} /></button>) : <span className="text-sm text-slate-500">—</span>}</div>
            </div>
          </div>
          <Impact a={a} />
          <div className={card}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr('كل التعليقات')}</h3>
              {theme && (
                <button type="button" onClick={() => setTheme(null)} className="text-xs font-bold text-[#0046FF] hover:underline">
                  {trf('مفلتر على «{0}» — إلغاء', [tr(labelOf(theme))])}
                </button>
              )}
            </div>
            {list.map((c) => <Entry key={c.id} c={c} labelOf={labelOf} />)}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

// ------------------------------------------------------------------ main view
export const CommentsAnalysisView: React.FC<{ config: AppConfig; evaluations: EvaluationSubmission[] }> = ({ config, evaluations }) => {
  const report = useMemo(() => buildCoachingReport(evaluations, config), [evaluations, config]);
  const [open, setOpen] = useState<string | null>(null);
  const [theme, setTheme] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const openAgent = report.agents.find((a) => a.name === open);

  const coverage = report.totalEvals ? (report.withComments / report.totalEvals) * 100 : 0;
  const topImp = report.improvements.find((t) => t.id !== OTHER);
  const topStr = report.strengths.find((t) => t.id !== OTHER);
  const repeatedAgents = report.agents.filter((a) => a.repeated.length).length;

  const feed = report.entries.filter((c) => {
    if (theme && !c.improvementThemes.includes(theme) && !c.strengthThemes.includes(theme)) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [c.employee, c.evaluator, c.strengths, c.improvement, c.action].some((x) => x.toLowerCase().includes(s));
  });

  const kpis: Array<[string, React.ReactNode, React.ReactNode, string, React.ReactNode]> = [
    [tr('تقييمات فيها تعليقات'), <span className="font-num" dir="ltr">{formatLatinNumber(report.withComments)}<span className="text-base text-slate-500"> / {formatLatinNumber(report.totalEvals)}</span></span>, <>{tr('نسبة التغطية')} <span className="font-num font-extrabold" dir="ltr">{formatLatinNumber(coverage, 0)}%</span></>, 'bg-blue-50 text-[#0046FF] dark:bg-blue-950/60 dark:text-blue-400', <MessageSquareQuote className="w-5 h-5" />],
    [tr('أكتر نقطة تحسين متكررة'), <span className="text-xl font-extrabold">{topImp ? tr(topImp.label) : '—'}</span>, topImp ? trf('اتذكرت {0} مرة', [topImp.count]) : '', 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300', <Wrench className="w-5 h-5" />],
    [tr('أكتر نقطة قوة'), <span className="text-xl font-extrabold">{topStr ? tr(topStr.label) : '—'}</span>, topStr ? trf('اتذكرت {0} مرة', [topStr.count]) : '', 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300', <ThumbsUp className="w-5 h-5" />],
    [tr('موظفين عندهم نقطة متكررة'), formatLatinNumber(repeatedAgents), tr('نفس الملاحظة اتقالت مرتين أو أكتر'), 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300', <Repeat2 className="w-5 h-5" />],
  ];

  if (!report.withComments) {
    return (
      <div className={`${card} text-center p-12`}>
        <MessageSquareQuote className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('مفيش تعليقات كوتشينج في الفترة دي')}</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{tr('أول ما الكوالتي يكتب نقاط القوة والتحسين في شيت التقييم، التحليل هيظهر هنا.')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-pop-in">
      <header>
        <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white">{tr('تحليل كومنتات الكوالتي')}</h1>
        <p className="mt-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300">{tr('بيجمع نقاط القوة والتحسين اللي الكوالتي كتبها، ويطلع المتكرر لكل موظف وهل الكوتشينج فرق ولا لأ')}</p>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map(([label, value, foot, tint, icon], i) => (
          <div key={i} className={`${card} !p-5 flex flex-col gap-2`} style={{ animation: `popIn .5s ${i * 70}ms both` }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}</span>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}>{icon}</div>
            </div>
            <div className={`${typeof value === 'string' ? 'font-num' : ''} text-3xl font-extrabold text-[#0F172A] dark:text-white`}>{value}</div>
            <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{foot}</div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className={card}>
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2"><Wrench className="w-5 h-5 text-rose-500" />{tr('أكتر نقاط التحسين تكراراً')}</h2>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5 mb-4">{tr('اضغط على أي نقطة تفلتر التعليقات تحت')}</p>
          <ThemeBars items={report.improvements} color="#E11D48" empty={tr('مفيش نقاط تحسين مكتوبة.')} onPick={(id) => setTheme(theme === id ? null : id)} active={theme} />
        </section>
        <section className={card}>
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2"><ThumbsUp className="w-5 h-5 text-emerald-500" />{tr('أكتر نقاط القوة')}</h2>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5 mb-4">{tr('اضغط على أي نقطة تفلتر التعليقات تحت')}</p>
          <ThemeBars items={report.strengths} color="#16A34A" empty={tr('مفيش نقاط قوة مكتوبة.')} onPick={(id) => setTheme(theme === id ? null : id)} active={theme} />
        </section>
      </div>

      <section>
        <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white mb-1 flex items-center gap-2"><Sparkles className="w-5 h-5 text-[#7C3AED]" />{tr('Insights لكل موظف')}</h2>
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-4">{tr('الموظفين اللي عندهم نقطة متكررة فوق · اضغط على الكارت لكل التعليقات')}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {report.agents.map((a, i) => (
            <button
              key={a.name}
              type="button"
              onClick={() => setOpen(a.name)}
              className={`${card} !p-5 text-start flex flex-col gap-3 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(20,29,64,0.10)] transition-all duration-300 ${a.repeated.length ? 'ring-1 ring-rose-200 dark:ring-rose-900' : ''}`}
              style={{ animation: `popIn .5s ${i * 60}ms both` }}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center font-extrabold shrink-0">{a.name.charAt(0)}</div>
                <div className="min-w-0 flex-1">
                  <div dir="auto" title={a.name} className="font-extrabold text-[#0F172A] dark:text-white truncate">{shortName(a.name)}</div>
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{trf('{0} تعليق من {1} تقييم', [a.comments, a.evals])}</div>
                </div>
                {a.repeated.length > 0 && (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900 text-[11px] font-extrabold">
                    <Repeat2 className="w-3.5 h-3.5" /> {tr('متكررة')}
                  </span>
                )}
              </div>
              <div>
                <div className="text-[11px] font-extrabold text-rose-700 dark:text-rose-300 mb-1.5">{tr('نقاط التحسين')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {a.improvements.length ? a.improvements.slice(0, 3).map((t) => <Chip key={t.id} t={t} tone={t.count >= 2 && t.id !== OTHER ? 'bad' : 'warn'} />) : <span className="text-xs text-slate-500">—</span>}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 mb-1.5">{tr('نقاط القوة')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {a.strengths.length ? a.strengths.slice(0, 3).map((t) => <Chip key={t.id} t={t} tone="good" />) : <span className="text-xs text-slate-500">—</span>}
                </div>
              </div>
              <Impact a={a} />
              {a.lastAction && (
                <div className="text-xs text-slate-700 dark:text-slate-200 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                  <span className="font-extrabold text-blue-700 dark:text-blue-300">{tr('آخر إجراء')} · <span className="font-num" dir="ltr">{formatDateShort(a.lastAction.date)}</span>: </span>
                  <span className="font-semibold line-clamp-2">{a.lastAction.text}</span>
                </div>
              )}
            </button>
          ))}
        </div>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('آخر التعليقات')}</h2>
            {theme && (
              <button type="button" onClick={() => setTheme(null)} className="text-xs font-bold text-[#0046FF] hover:underline mt-0.5">
                {trf('مفلتر على «{0}» — إلغاء', [tr(report.labelOf(theme))])}
              </button>
            )}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ابحث في التعليقات...')} className="w-full min-h-[42px] ps-10 pe-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#0046FF]/40" />
          </div>
        </div>
        <div className="max-h-[560px] overflow-y-auto pe-1">
          {feed.slice(0, 40).map((c) => <Entry key={c.id} c={c} labelOf={report.labelOf} showAgent />)}
          {!feed.length && <p className="text-sm text-slate-500 text-center py-8">{tr('مفيش تعليقات مطابقة.')}</p>}
        </div>
      </section>

      {openAgent && <AgentCommentsModal a={openAgent} labelOf={report.labelOf} onClose={() => setOpen(null)} />}
    </div>
  );
};
