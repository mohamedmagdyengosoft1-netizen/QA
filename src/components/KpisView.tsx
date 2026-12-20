import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ShareLink } from '../types';
import { createShareLink, listShareLinks, revokeShareLink } from '../services/sheetService';
import { CalendarDays, Check, Copy, ExternalLink, FileSpreadsheet, HeartHandshake, Headphones, Info, Link2, Target, Trash2, X } from 'lucide-react';
import type { AppConfig, CoachingCase, EvaluationSubmission } from '../types';
import {
  KPI_IDS,
  KPI_META,
  kpiTone,
  kpiWeights,
  monthScores,
  periodOptions,
  periodScores,
  type KpiId,
  type MonthScore,
  type PeriodScore,
} from '../utils/kpis';
import { formatLatinNumber } from '../utils/format';
import { isoDay } from '../utils/targets';
import { tr, trf } from '../i18n';

const card = 'bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800';
const TONE = {
  green: { text: 'text-emerald-600 dark:text-emerald-300', bar: 'bg-emerald-500', ring: '#10B981', chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' },
  amber: { text: 'text-amber-600 dark:text-amber-300', bar: 'bg-amber-500', ring: '#F59E0B', chip: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' },
  red: { text: 'text-rose-600 dark:text-rose-300', bar: 'bg-rose-500', ring: '#F43F5E', chip: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' },
  slate: { text: 'text-slate-500 dark:text-slate-400', bar: 'bg-slate-300', ring: '#94A3B8', chip: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' },
} as const;
const pct = (v: number | null | undefined, d = 0) => (v == null ? 'N/A' : `${formatLatinNumber(v, d)}%`);
const num = (v: number, d = 1) => formatLatinNumber(Math.round(v * 10 ** d) / 10 ** d, Number.isInteger(v) ? 0 : d);

const Ring: React.FC<{ value: number | null; size?: number }> = ({ value, size = 96 }) => {
  const r = 34;
  const c = 2 * Math.PI * r;
  const t = TONE[kpiTone(value)];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 84 84" className="w-full h-full -rotate-90">
        <circle cx="42" cy="42" r={r} fill="none" strokeWidth="8" className="stroke-slate-100 dark:stroke-slate-800" />
        <circle cx="42" cy="42" r={r} fill="none" strokeWidth="8" strokeLinecap="round" stroke={t.ring} strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, value || 0) / 100)} style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.16,1,.3,1)' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-num text-xl font-extrabold ${t.text}`}>{value == null ? '—' : formatLatinNumber(value, 0)}</span>
        <span className="text-[10px] font-bold text-slate-500">/ 100</span>
      </div>
    </div>
  );
};

const Chip: React.FC<{ v: number | null; big?: boolean }> = ({ v, big }) => (
  <span className={`inline-block text-center rounded-xl font-num font-extrabold ${big ? 'min-w-[76px] px-3 py-2 text-base' : 'min-w-[54px] px-2 py-1 text-xs'} ${TONE[kpiTone(v)].chip}`}>{pct(v)}</span>
);

/** weights after N/A KPIs hand theirs to the others */
function effectiveWeights(p: Record<KpiId, number | null>, w: Record<KpiId, number>) {
  const applicable = KPI_IDS.filter((id) => p[id] != null && w[id] > 0);
  const sum = applicable.reduce((s, id) => s + w[id], 0) || 1;
  return Object.fromEntries(KPI_IDS.map((id) => [id, applicable.includes(id) ? (w[id] * 100) / sum : 0])) as Record<KpiId, number>;
}

export const KpisView: React.FC<{ config: AppConfig; evaluations: EvaluationSubmission[]; cases: CoachingCase[]; onlyQa?: string; canShare?: boolean }> = ({ config, evaluations, cases, onlyQa, canShare }) => {
  const [sharing, setSharing] = useState(false);
  const periods = useMemo(() => periodOptions(), []);
  const [periodId, setPeriodId] = useState(periods[0].id);
  const period = periods.find((p) => p.id === periodId) || periods[0];
  const isMonth = period.months.length === 1;
  const w = kpiWeights(config);
  const totalW = KPI_IDS.reduce((s, id) => s + w[id], 0);

  const monthRows = useMemo(() => (isMonth ? monthScores(config, evaluations, cases, period.months[0]) : []), [isMonth, config, evaluations, cases, period]);
  const periodRows = useMemo(() => (isMonth ? [] : periodScores(config, evaluations, cases, period.months)), [isMonth, config, evaluations, cases, period]);

  const relevant = (x: { qa: string; target: number; done: number; coaching: { required: number } }) =>
    onlyQa ? x.qa === onlyQa : x.target > 0 || x.done > 0 || x.coaching.required > 0;
  const mRows = monthRows.filter(relevant);
  const pRows = periodRows.filter(relevant);
  const rows: Array<{ qa: string; pct: Record<KpiId, number | null>; score: number | null }> = isMonth ? mRows : pRows;
  const inProgress = isMonth && mRows[0]?.inProgress;

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const summary = rows.map((r) => {
      const row: Record<string, unknown> = { QA: r.qa, Period: period.label };
      KPI_IDS.forEach((id) => (row[`${KPI_META[id].name} (${w[id]}%)`] = r.pct[id] == null ? 'N/A' : Math.round(r.pct[id]! * 10) / 10));
      row['Score / 100'] = r.score == null ? '' : Math.round(r.score * 10) / 10;
      return row;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Scorecard');
    const monthly = (isMonth ? mRows : pRows.flatMap((p) => p.months)).map((m) => {
      const row: Record<string, unknown> = { QA: m.qa, Month: m.month, Target: Math.round(m.target), Evaluated: m.done };
      KPI_IDS.forEach((id) => (row[KPI_META[id].name] = m.pct[id] == null ? 'N/A' : Math.round(m.pct[id]! * 10) / 10));
      row['Coaching required'] = m.coaching.required;
      row['Coaching done'] = m.coaching.done;
      row['On time'] = m.coaching.onTime;
      row['Late'] = m.coaching.late;
      row['Overdue'] = m.coaching.overdue;
      row['Score / 100'] = m.score == null ? '' : Math.round(m.score * 10) / 10;
      return row;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(monthly), 'Monthly');
    XLSX.writeFile(wb, `QA-Scorecard-${period.id}.xlsx`);
  };

  return (
    <div className="space-y-6 animate-pop-in">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2.5">
            <Target className="w-7 h-7 text-[#0046FF]" />
            {tr('KPIs — Scorecard الكوالتي')}
          </h1>
          <p className="mt-2 text-sm font-semibold text-slate-600 dark:text-slate-300 max-w-3xl">
            {tr('الأداء الشهري اللي الـ Variable بيتحسب عليه — بيتحسب لوحده من التقييمات والتارجت والكوتشينج. كل KPI بنسبته ووزنه، والدرجة من 100.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
            <CalendarDays className="w-4 h-4" />
            <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-extrabold text-[#0F172A] dark:text-white">
              <optgroup label={tr('شهر')}>
                {periods.filter((p) => p.months.length === 1).map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </optgroup>
              <optgroup label={tr('Appraisal')}>
                {periods.filter((p) => p.months.length > 1).map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </optgroup>
            </select>
          </label>
          {canShare && (
            <button type="button" onClick={() => setSharing(true)} className="min-h-[42px] px-4 rounded-xl bg-[#0046FF] hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-2">
              <Link2 className="w-4 h-4" />
              {tr('لينك للـ HR')}
            </button>
          )}
          <button type="button" onClick={exportExcel} disabled={!rows.length} className="min-h-[42px] px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-2 disabled:opacity-50">
            <FileSpreadsheet className="w-4 h-4" />
            {tr('تصدير Excel')}
          </button>
        </div>
      </header>

      {(inProgress || !isMonth || totalW !== 100) && (
        <div className="flex flex-col gap-1.5">
          {inProgress && <Note>{tr('الشهر لسه ماخلصش: التوزيع بيتحسب على الأيام اللي خلصت لحد امبارح، والـ Fulfillment هيكمل يطلع لآخر الشهر.')}</Note>}
          {!isMonth && <Note>{trf('{0}: الـ Fulfillment والكوتشينج من إجمالي الفترة، وتوزيع الأسابيع والأيام = متوسط الشهور اللي السيستم كان شغال فيها ({1} شهر). الدرجة من الأوزان الحالية.', [period.label, pRows[0]?.months.length ?? 0])}</Note>}
          {totalW !== 100 && <Note warn>{trf('مجموع الأوزان {0}% مش 100% — عدّلها من لوحة الإدارة ← إعدادات النظام.', [totalW])}</Note>}
        </div>
      )}

      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      <KpiMap w={w} />

      {/* everyone at a glance */}
      {!onlyQa && rows.length > 1 && <KpiOverview rows={rows} w={w} />}

      {rows.length === 0 ? (
        <div className={`${card} p-10 text-center text-sm font-bold text-slate-500`}>{tr('مفيش بيانات للفترة دي.')}</div>
      ) : isMonth ? (
        mRows.map((m) => <MonthCard key={m.qa} m={m} w={w} />)
      ) : (
        pRows.map((p) => <PeriodCard key={p.qa} p={p} w={w} />)
      )}

      <p className="flex items-start gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        {tr('كل KPI أقصاه 100%. لو KPI مالوش بيانات في الفترة (مثلاً مفيش كوتشينج مطلوب) بيبقى N/A ووزنه بيتوزّع على الباقي. التقييم بيتحسب في اليوم اللي الكوالتي عمله فيه. التارجت = مجموع تارجت الموظفين المتعيّنين له بعد خصم الأجازات.')}
      </p>
    </div>
  );
};

export const Note: React.FC<{ children: React.ReactNode; warn?: boolean }> = ({ children, warn }) => (
  <div className={`p-3 rounded-2xl border text-xs font-bold ${warn ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200' : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-200'}`}>
    {children}
  </div>
);

/** The scorecard table: KPI · weight · actual · % · points */
const Scorecard: React.FC<{ pct: Record<KpiId, number | null>; w: Record<KpiId, number>; actual: Record<KpiId, string> }> = ({ pct: p, w, actual }) => {
  const eff = effectiveWeights(p, w);
  const groups: Array<['monitoring' | 'coaching', string, React.ReactNode]> = [
    ['monitoring', 'Quality Monitoring', <Headphones key="m" className="w-4 h-4" />],
    ['coaching', 'Coaching', <HeartHandshake key="c" className="w-4 h-4" />],
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-xs font-extrabold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
            <th className="py-2 pe-3 text-start">KPI</th>
            <th className="py-2 px-2 text-center">{tr('الوزن')}</th>
            <th className="py-2 px-2 text-start">{tr('الفعلي')}</th>
            <th className="py-2 px-2 text-start w-[30%]">{tr('النسبة')}</th>
            <th className="py-2 ps-2 text-center">{tr('النقاط')}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map(([g, label, icon]) => {
            const ids = KPI_IDS.filter((id) => KPI_META[id].group === g);
            const sub = ids.reduce((s, id) => s + (p[id] == null ? 0 : (eff[id] * Math.min(100, p[id]!)) / 100), 0);
            const subW = ids.reduce((s, id) => s + eff[id], 0);
            return (
              <React.Fragment key={g}>
                <tr>
                  <td colSpan={5} className="pt-4 pb-1.5">
                    <div className={`px-4 py-2.5 rounded-xl border text-sm font-extrabold ${g === 'monitoring' ? 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900' : 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900'}`}>
                    <span className="inline-flex items-center gap-1.5">
                      {icon}
                      {label}
                      <span className="font-num opacity-80 font-bold">· {num(sub)} / {num(subW)}</span>
                    </span>
                    </div>
                  </td>
                </tr>
                {ids.map((id) => {
                  const v = p[id];
                  const t = TONE[kpiTone(v)];
                  return (
                    <tr key={id} className="border-t border-slate-50 dark:border-slate-800/60">
                      <td className={`py-2.5 pe-3 ps-3 border-s-4 ${g === 'monitoring' ? 'border-s-blue-400 dark:border-s-blue-700' : 'border-s-violet-400 dark:border-s-violet-700'}`}>
                        <div className="text-base font-extrabold text-[#0F172A] dark:text-white">{KPI_META[id].name}</div>
                        <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">{tr(KPI_META[id].ar)}</div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-num text-xs font-bold text-slate-600 dark:text-slate-300" title={eff[id] !== w[id] ? tr('الوزن بعد توزيع الـ N/A') : undefined}>
                        {w[id]}%{v != null && Math.abs(eff[id] - w[id]) > 0.05 ? <div className="text-[10px] opacity-70">→ {num(eff[id])}%</div> : null}
                      </td>
                      <td className="py-3 px-2 text-sm font-bold text-slate-600 dark:text-slate-300">{actual[id]}</td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className={`h-full rounded-full ${t.bar} transition-[width] duration-700`} style={{ width: `${Math.min(100, v || 0)}%` }} />
                          </div>
                          <span className={`font-num text-base font-extrabold w-14 text-end ${t.text}`}>{pct(v)}</span>
                        </div>
                      </td>
                      <td className="py-3 ps-2 text-center font-num text-lg font-extrabold text-[#0F172A] dark:text-white">{v == null ? '—' : num((eff[id] * Math.min(100, v)) / 100)}</td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const QaHeader: React.FC<{ qa: string; score: number | null; sub: string }> = ({ qa, score, sub }) => (
  <div className="flex items-center gap-4 mb-2">
    <Ring value={score} />
    <div className="min-w-0">
      <h2 className="text-2xl font-extrabold text-[#0F172A] dark:text-white truncate" dir="auto">{qa}</h2>
      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  </div>
);

export const MonthCard: React.FC<{ m: MonthScore; w: Record<KpiId, number> }> = ({ m, w }) => {
  const c = m.coaching;
  const actual: Record<KpiId, string> = {
    fulfillment: m.target ? trf('{0} من {1} مكالمة', [m.done, Math.round(m.target)]) : tr('مالوش تارجت'),
    weekly: trf('{0} أسبوع اتحسب', [m.weeks.filter((x) => x.pct != null).length]),
    daily: trf('{0} من {1} يوم وصل للمطلوب', [m.days.filter((d) => d.pct >= 100).length, m.days.filter((d) => d.day < isoDay(new Date())).length]),
    coachingDone: c.required ? trf('{0} من {1} مطلوب', [c.done, c.required]) : tr('مفيش كوتشينج مطلوب'),
    coachingOnTime: c.required ? trf('{0} في الميعاد · {1} متأخر · {2} عدّى ميعاده', [c.onTime, c.late, c.overdue]) : '—',
  };
  const today = isoDay(new Date());
  return (
    <section id={`kpi-${encodeURIComponent(m.qa)}`} className={`${card} p-5 md:p-6 scroll-mt-6`}>
      <QaHeader qa={m.qa} score={m.score} sub={`${m.agents ? trf('{0} موظف متعيّن له', [m.agents]) : tr('مالوش موظفين متعيّنين')}${c.pending ? ` · ${trf('{0} كوتشينج لسه في وقته', [c.pending])}` : ''}`} />
      <Scorecard pct={m.pct} w={w} actual={actual} />

      {m.target > 0 && (
        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-6">
          <DailyChart days={m.days} today={today} />
          <WeeklyChart weeks={m.weeks} />
        </div>
      )}
    </section>
  );
};

export const PeriodCard: React.FC<{ p: PeriodScore; w: Record<KpiId, number> }> = ({ p, w }) => {
  const c = p.coaching;
  const actual: Record<KpiId, string> = {
    fulfillment: trf('{0} من {1} مكالمة', [p.done, Math.round(p.target)]),
    weekly: tr('متوسط الشهور'),
    daily: tr('متوسط الشهور'),
    coachingDone: c.required ? trf('{0} من {1} مطلوب', [c.done, c.required]) : tr('مفيش كوتشينج مطلوب'),
    coachingOnTime: c.required ? trf('{0} في الميعاد · {1} متأخر · {2} عدّى ميعاده', [c.onTime, c.late, c.overdue]) : '—',
  };
  return (
    <section id={`kpi-${encodeURIComponent(p.qa)}`} className={`${card} p-5 md:p-6 scroll-mt-6`}>
      <QaHeader qa={p.qa} score={p.score} sub={trf('{0} شهر', [p.months.length])} />
      <Scorecard pct={p.pct} w={w} actual={actual} />
      <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
        <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-2">{tr('شهر بشهر')}</div>
        <table className="w-full min-w-[640px] text-xs">
          <thead>
            <tr className="text-[10px] font-extrabold text-slate-500">
              <th className="py-1.5 text-start">{tr('الشهر')}</th>
              {KPI_IDS.map((id) => (
                <th key={id} className="py-1.5 px-1 text-center whitespace-nowrap">{KPI_META[id].name}</th>
              ))}
              <th className="py-1.5 text-center">{tr('الدرجة')}</th>
            </tr>
          </thead>
          <tbody>
            {p.months.map((m) => (
              <tr key={m.month} className="border-t border-slate-50 dark:border-slate-800/60">
                <td className="py-2 font-num font-bold text-slate-700 dark:text-slate-200">{new Date(`${m.month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</td>
                {KPI_IDS.map((id) => (
                  <td key={id} className="py-2 px-1 text-center"><Chip v={m.pct[id]} /></td>
                ))}
                <td className={`py-2 text-center font-num font-extrabold ${TONE[kpiTone(m.score)].text}`}>{m.score == null ? '—' : formatLatinNumber(m.score, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const AR_DAYS = ['أحد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];

/** Calls evaluated each work day vs. what's needed per day — a plain bar chart anyone can read. */
const DailyChart: React.FC<{ days: MonthScore['days']; today: string }> = ({ days, today }) => {
  const past = days.filter((d) => d.day < today);
  const need = days[0]?.required || 0;
  const met = past.filter((d) => d.done >= need - 1e-9).length;
  const max = Math.max(need * 1.25, ...days.map((d) => d.done), 1);
  const H = 150;
  const needY = H - (need / max) * H;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
        <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-white">{tr('كام مكالمة اتسمعت كل يوم؟')}</h3>
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
          {trf('وصل للمطلوب في {0} من {1} يوم شغل', [met, past.length])}
        </span>
      </div>
      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-3">
        {trf('المطلوب في اليوم ≈ {0} مكالمة (التارجت الشهري ÷ أيام الشغل). العمود الأخضر = وصل، الأحمر = أقل.', [num(need)])}
      </p>
      <div className="overflow-x-auto">
        <div className="relative min-w-[560px]" style={{ height: H + 46 }}>
          {/* required line */}
          <div className="absolute inset-x-0 border-t-2 border-dashed border-[#0046FF]/70 dark:border-blue-300/70 z-10" style={{ top: needY }}>
            <span className="absolute -top-5 end-0 px-1.5 py-0.5 rounded-md bg-[#0046FF] text-white text-[10px] font-extrabold font-num">
              {tr('المطلوب')} {num(need)}
            </span>
          </div>
          <div className="absolute inset-0 flex items-end gap-1.5" style={{ height: H }}>
            {days.map((d) => {
              const future = d.day >= today;
              const ok = d.done >= need - 1e-9;
              const h = future ? 0 : Math.max(2, (d.done / max) * H);
              return (
                <div key={d.day} className="flex-1 min-w-[18px] h-full flex flex-col items-center justify-end" title={`${d.day}: ${d.done} / ${num(need)}`}>
                  {!future && <span className={`font-num text-[11px] font-extrabold mb-0.5 ${ok ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}`}>{d.done}</span>}
                  <div
                    className={`w-full max-w-[26px] rounded-t-md transition-[height] duration-700 ${future ? 'border border-dashed border-slate-300 dark:border-slate-700 bg-transparent' : ok ? 'bg-emerald-500' : 'bg-rose-400 dark:bg-rose-500/80'}`}
                    style={{ height: future ? 10 : h }}
                  />
                </div>
              );
            })}
          </div>
          <div className="absolute inset-x-0 flex gap-1.5" style={{ top: H + 6 }}>
            {days.map((d) => {
              const dt = new Date(`${d.day}T00:00:00`);
              return (
                <div key={d.day} className={`flex-1 min-w-[18px] text-center leading-tight ${d.day === today ? 'text-[#0046FF] dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'}`}>
                  <div className="text-[9px] font-bold">{tr(AR_DAYS[dt.getDay()])}</div>
                  <div className="font-num text-[11px] font-extrabold">{dt.getDate()}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const WeeklyChart: React.FC<{ weeks: MonthScore['weeks'] }> = ({ weeks }) => {
  const ranges = ['1–7', '8–14', '15–21', '22–31'];
  return (
    <div>
      <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-white mb-3">{tr('كل أسبوع سمع قد إيه من تارجت الأسبوع؟')}</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {weeks.map((wk, i) => {
          const t = TONE[kpiTone(wk.pct)];
          return (
            <div key={wk.label} className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-extrabold text-[#0F172A] dark:text-white">{trf('الأسبوع {0}', [i + 1])}</span>
                <span className="font-num text-[10px] font-bold text-slate-500">{ranges[i]}</span>
              </div>
              <div className={`font-num text-2xl font-extrabold mt-1 ${t.text}`}>{wk.pct == null ? '—' : `${formatLatinNumber(wk.pct, 0)}%`}</div>
              <div className="h-2 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden mt-1">
                <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${Math.min(100, wk.pct || 0)}%` }} />
              </div>
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-1.5">
                {wk.pct == null ? tr('لسه ما بدأش') : trf('{0} من {1} مكالمة', [wk.done, num(wk.target)])}
                {wk.partial && wk.pct != null ? <span className="text-slate-400"> · {tr('لحد امبارح')}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- the KPI map + team table (shared with the HR page)
const GROUP = {
  monitoring: { name: 'Quality Monitoring', icon: Headphones, head: 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900', cell: 'bg-blue-50/40 dark:bg-blue-950/15', line: 'bg-blue-300 dark:bg-blue-800', leaf: 'border-blue-200 dark:border-blue-900' },
  coaching: { name: 'Coaching', icon: HeartHandshake, head: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900', cell: 'bg-violet-50/40 dark:bg-violet-950/15', line: 'bg-violet-300 dark:bg-violet-800', leaf: 'border-violet-200 dark:border-violet-900' },
} as const;

/** How the score is built: Score → Monitoring (3) + Coaching (2), with the weights. */
export const KpiMap: React.FC<{ w: Record<KpiId, number> }> = ({ w }) => {
  const total = KPI_IDS.reduce((s, id) => s + w[id], 0);
  const STYLE = {
    monitoring: { band: 'from-[#0046FF] to-[#3B82F6]', soft: 'bg-blue-50/70 dark:bg-blue-950/25', border: 'border-blue-200 dark:border-blue-900/70', num: 'bg-[#0046FF] text-white', weight: 'text-[#0046FF] dark:text-blue-300 bg-white dark:bg-blue-950/60 border-blue-200 dark:border-blue-800' },
    coaching: { band: 'from-violet-600 to-fuchsia-500', soft: 'bg-violet-50/70 dark:bg-violet-950/25', border: 'border-violet-200 dark:border-violet-900/70', num: 'bg-violet-600 text-white', weight: 'text-violet-700 dark:text-violet-300 bg-white dark:bg-violet-950/60 border-violet-200 dark:border-violet-800' },
  } as const;
  let n = 0;
  return (
    <section className={`${card} p-6 md:p-8`}>
      <div className="flex flex-col items-center">
        <div className="inline-flex items-center gap-3 px-6 py-3 rounded-2xl bg-gradient-to-l from-[#0F172A] to-[#334155] dark:from-white dark:to-slate-200 text-white dark:text-[#0F172A] shadow-lg">
          <Target className="w-5 h-5" />
          <span className="text-lg font-extrabold">{tr('الدرجة النهائية')}</span>
          <span className="font-num text-2xl font-extrabold">{total}</span>
        </div>
        {/* connector: root → two equal branches (centres at 25% / 75%) */}
        <div className="hidden md:block relative w-full h-8">
          <div className="absolute start-1/2 top-0 w-0.5 h-4 -translate-x-1/2 bg-slate-300 dark:bg-slate-700" />
          <div className="absolute top-4 h-0.5 bg-slate-300 dark:bg-slate-700" style={{ insetInlineStart: '25%', insetInlineEnd: '25%' }} />
          <div className="absolute top-4 w-0.5 h-4 bg-slate-300 dark:bg-slate-700" style={{ insetInlineStart: '25%' }} />
          <div className="absolute top-4 w-0.5 h-4 bg-slate-300 dark:bg-slate-700" style={{ insetInlineEnd: '25%' }} />
        </div>
        <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-5 mt-4 md:mt-0">
          {(['monitoring', 'coaching'] as const).map((g) => {
            const G = GROUP[g];
            const S = STYLE[g];
            const ids = KPI_IDS.filter((id) => KPI_META[id].group === g);
            const Icon = G.icon;
            return (
              <div key={g} className={`rounded-3xl border-2 overflow-hidden ${S.border} ${S.soft}`}>
                <div className={`px-5 py-4 bg-gradient-to-l ${S.band} text-white flex items-center justify-between`}>
                  <span className="inline-flex items-center gap-2.5 text-lg font-extrabold">
                    <Icon className="w-5 h-5" />
                    {G.name}
                  </span>
                  <span className="font-num text-2xl font-extrabold">{ids.reduce((s, id) => s + w[id], 0)}%</span>
                </div>
                <ul className="p-3 space-y-2">
                  {ids.map((id) => {
                    n += 1;
                    return (
                      <li key={id} className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                        <span className={`w-8 h-8 shrink-0 rounded-xl flex items-center justify-center font-num text-sm font-extrabold ${S.num}`}>{n}</span>
                        <div className="flex-1 min-w-0">
                          <div className="text-base font-extrabold text-[#0F172A] dark:text-white">{KPI_META[id].name}</div>
                          <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">{tr(KPI_META[id].ar)}</div>
                        </div>
                        <span className={`shrink-0 min-w-[64px] text-center px-3 py-1.5 rounded-xl border font-num text-lg font-extrabold ${S.weight}`}>{w[id]}%</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export const KpiOverview: React.FC<{ rows: Array<{ qa: string; pct: Record<KpiId, number | null>; score: number | null }>; w: Record<KpiId, number>; link?: boolean }> = ({ rows, w, link = true }) => (
  <section className={`${card} overflow-x-auto`}>
    <div className="px-6 pt-5 pb-3 flex items-center gap-2">
      <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('مقارنة الفريق')}</h2>
      <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">· {tr('مترتبين من الأعلى للأقل')}</span>
    </div>
    <table className="w-full min-w-[960px] border-separate border-spacing-0">
      <thead>
        <tr>
          <th rowSpan={2} className="ps-6 pe-3 py-3 text-start text-sm font-extrabold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60">{tr('الكوالتي')}</th>
          {(['monitoring', 'coaching'] as const).map((g) => {
            const G = GROUP[g];
            const Icon = G.icon;
            const ids = KPI_IDS.filter((id) => KPI_META[id].group === g);
            return (
              <th key={g} colSpan={ids.length} className={`px-3 py-3 text-center border-b-2 border-s-[6px] border-s-white dark:border-s-[#171E31] ${G.head}`}>
                <span className="inline-flex items-center gap-2 text-base font-extrabold">
                  <Icon className="w-4 h-4" />
                  {G.name}
                  <span className="font-num">{ids.reduce((s, id) => s + w[id], 0)}%</span>
                </span>
              </th>
            );
          })}
          <th rowSpan={2} className="pe-6 ps-3 py-3 text-center text-sm font-extrabold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60">{tr('الدرجة')}</th>
        </tr>
        <tr>
          {KPI_IDS.map((id, i) => {
            const G = GROUP[KPI_META[id].group];
            const firstOfGroup = i === 0 || KPI_META[KPI_IDS[i - 1]].group !== KPI_META[id].group;
            return (
              <th key={id} className={`px-3 py-3 text-center ${G.cell} ${firstOfGroup ? 'border-s-[6px] border-s-white dark:border-s-[#171E31]' : ''}`}>
                <div className="text-sm font-extrabold text-[#0F172A] dark:text-white whitespace-nowrap">{KPI_META[id].name}</div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">{tr('الوزن')} <span className="font-num" dir="ltr">{w[id]}%</span></div>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {[...rows].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).map((r) => {
          const t = TONE[kpiTone(r.score)];
          return (
            <tr key={r.qa}>
              <td className="ps-6 pe-3 py-4 border-t border-slate-100 dark:border-slate-800" dir="auto">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 shrink-0 rounded-full bg-gradient-to-br from-[#0046FF] to-violet-600 text-white flex items-center justify-center font-extrabold">{r.qa.charAt(0)}</span>
                  {link ? (
                    <a href={`#kpi-${encodeURIComponent(r.qa)}`} className="text-base font-extrabold text-[#0F172A] dark:text-white hover:text-[#0046FF]">{r.qa}</a>
                  ) : (
                    <span className="text-base font-extrabold text-[#0F172A] dark:text-white">{r.qa}</span>
                  )}
                </div>
              </td>
              {KPI_IDS.map((id, i) => {
                const G = GROUP[KPI_META[id].group];
                const firstOfGroup = i === 0 || KPI_META[KPI_IDS[i - 1]].group !== KPI_META[id].group;
                return (
                  <td key={id} className={`px-3 py-4 text-center border-t border-slate-100 dark:border-slate-800 ${G.cell} ${firstOfGroup ? 'border-s-[6px] border-s-white dark:border-s-[#171E31]' : ''}`}>
                    <Chip v={r.pct[id]} big />
                  </td>
                );
              })}
              <td className="pe-6 ps-3 py-4 border-t border-slate-100 dark:border-slate-800">
                <div className={`font-num text-2xl font-extrabold text-center ${t.text}`}>{r.score == null ? '—' : formatLatinNumber(r.score, 1)}</div>
                <div className="mt-1.5 h-2 w-24 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${Math.min(100, r.score || 0)}%` }} />
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </section>
);

// ---------------------------------------------------------------- "link for HR"
const ShareDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState('');
  const load = () => listShareLinks().then(setLinks).catch((e) => setErr(String(e.message || e)));
  useEffect(() => {
    load();
  }, []);
  const copy = async (l: ShareLink) => {
    try {
      await navigator.clipboard.writeText(l.url);
    } catch {
      window.prompt(tr('انسخ اللينك:'), l.url);
    }
    setCopied(l.id);
    window.setTimeout(() => setCopied(''), 2000);
  };
  const now = Date.now();
  const active = links.filter((l) => !l.revokedAt && !(l.expiresAt && Date.parse(l.expiresAt) < now));
  const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" dir="rtl">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#121829] border border-slate-200 dark:border-slate-800 shadow-2xl animate-pop-in">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white inline-flex items-center gap-2">
            <Link2 className="w-5 h-5 text-[#0046FF]" />
            {tr('لينك الـ KPIs للـ HR')}
          </h2>
          <button type="button" onClick={onClose} aria-label={tr('إغلاق')} className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-5">
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
            {tr('اللي يفتح اللينك بيشوف صفحة الـ KPIs بس (Scorecard كل كوالتي والفترات والـ Appraisal) للقراءة — من غير تسجيل دخول، ومن غير أي حاجة تانية في السيستم: لا أسامي الـ Agents ولا التقييمات ولا الإعدادات. أي حد معاه اللينك هيقدر يفتحه، فابعته للـ HR بس، وتقدر تلغيه في أي وقت.')}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">{tr('اللينك يفضل شغال')}</span>
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="min-h-[44px] px-3 rounded-xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white">
                <option value={7}>{tr('أسبوع')}</option>
                <option value={30}>{tr('شهر')}</option>
                <option value={90}>{tr('3 شهور')}</option>
                <option value={365}>{tr('سنة')}</option>
                <option value={0}>{tr('لحد ما ألغيه')}</option>
              </select>
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErr('');
                try {
                  const l = await createShareLink(days);
                  await load();
                  await copy(l);
                } catch (e) {
                  setErr(e instanceof Error ? e.message : String(e));
                } finally {
                  setBusy(false);
                }
              }}
              className="min-h-[44px] px-5 rounded-xl bg-[#0046FF] hover:bg-blue-700 text-white text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Link2 className="w-4 h-4" />
              {tr('اعمل لينك وانسخه')}
            </button>
          </div>
          {err && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900 text-sm font-bold">{err}</div>}

          <div>
            <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-2">{tr('اللينكات الشغالة')}</div>
            {active.length === 0 ? (
              <p className="text-sm font-bold text-slate-500 py-3">{tr('مفيش لينكات شغالة.')}</p>
            ) : (
              <div className="space-y-2">
                {active.map((l) => (
                  <div key={l.id} className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
                    <div className="font-latin text-xs font-bold text-slate-700 dark:text-slate-200 break-all" dir="ltr">{l.url}</div>
                    <div className="mt-1 text-[11px] font-bold text-slate-500">
                      {tr('اتعمل')} {fmt(l.createdAt)} · {l.expiresAt ? `${tr('شغال لحد')} ${fmt(l.expiresAt)}` : tr('لحد ما يتلغى')} · {l.opens ? `${tr('اتفتح')} ${l.opens} ${tr('مرة')}${l.lastOpenedAt ? ` (${tr('آخرها')} ${fmt(l.lastOpenedAt)})` : ''}` : tr('لسه ما اتفتحش')}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => copy(l)} className="min-h-[34px] px-3 rounded-lg bg-[#0046FF] text-white text-xs font-extrabold inline-flex items-center gap-1.5">
                        {copied === l.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied === l.id ? tr('اتنسخ') : tr('نسخ اللينك')}
                      </button>
                      <a href={l.url} target="_blank" rel="noreferrer" className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <ExternalLink className="w-3.5 h-3.5" />
                        {tr('شوف زي الـ HR')}
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await revokeShareLink(l.id).catch((e) => setErr(String(e.message || e)));
                          load();
                        }}
                        className="min-h-[34px] px-3 rounded-lg text-xs font-extrabold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {tr('إلغاء اللينك')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
