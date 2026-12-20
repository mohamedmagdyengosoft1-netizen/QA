import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import {
  EMPTY_FILTERS,
  activeFilterCount,
  filterOptions,
  type AnalysisFilters,
  type FilterOption,
} from '../utils/analysisFilters';
import { NO_TEAM } from '../utils/teams';
import { formatDateShort } from '../utils/format';
import { getLang, tr, trf } from '../i18n';

interface AnalysisFilterBarProps {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  value: AnalysisFilters;
  onChange: (next: AnalysisFilters) => void;
  /** Teams tab has its own period selector, so the date controls are hidden there. */
  hideDates?: boolean;
  /** extra controls at the end of the bar (e.g. Excel export) */
  actions?: React.ReactNode;
}

/** Closes a popover on outside click / Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const triggerCls = (active: boolean, open: boolean) =>
  `min-h-[40px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-all whitespace-nowrap ${
    active
      ? 'bg-[#0046FF] text-white border-[#0046FF] shadow-[0_6px_16px_rgba(0,70,255,0.25)]'
      : `bg-white dark:bg-[#171E31] text-slate-700 dark:text-slate-200 ${open ? 'border-[#0046FF] ring-2 ring-[#0046FF]/15' : 'border-slate-200 dark:border-slate-700 hover:border-[#0046FF]/50'}`
  }`;

const panelCls =
  'absolute top-[calc(100%+8px)] start-0 z-40 rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 shadow-[0_20px_50px_rgba(15,23,42,0.18)] animate-pop-in';

// ------------------------------------------------------------------ multi-select with search
const MultiSelect: React.FC<{
  id: string;
  label: string;
  allLabel: string;
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  searchable?: boolean;
}> = ({ id, label, allLabel, options, selected, onChange, searchable = true }) => {
  const { open, setOpen, ref } = usePopover();
  const [q, setQ] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) {
      setQ('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const shown = options.filter((o) => !q || o.label.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  const single = selected.length === 1 ? options.find((o) => o.value === selected[0])?.label : '';
  const display = selected.length === 0 ? label : single ? `${label}: ${single}` : `${label} · ${selected.length}`;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        id={id}
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={triggerCls(selected.length > 0, open)}
      >
        <span className="max-w-[180px] truncate">{display}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`${panelCls} w-[260px] p-2`} role="listbox" aria-multiselectable="true" aria-label={label}>
          {searchable && (
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={trf('ابحث في {0}...', [label])}
                className="w-full h-10 ps-8 pe-3 rounded-xl border-2 border-[#0046FF]/40 focus:border-[#0046FF] bg-white dark:bg-slate-900 text-sm text-[#0F172A] dark:text-white outline-none"
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => onChange([])}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-bold ${
              selected.length === 0 ? 'bg-[#EEF2FF] dark:bg-blue-950/50 text-[#0046FF] dark:text-sky-300' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {allLabel}
            {selected.length === 0 && <span className="w-2 h-2 rounded-full bg-[#0046FF]" />}
          </button>
          <div className="max-h-[260px] overflow-y-auto mt-1 space-y-0.5">
            {shown.length === 0 && <p className="px-3 py-3 text-xs text-slate-400">{tr('مفيش نتايج.')}</p>}
            {shown.map((o) => {
              const on = selected.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => toggle(o.value)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-start transition-colors ${
                    on ? 'bg-[#EEF2FF] dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                  } ${o.count === 0 && !on ? 'opacity-50' : ''}`}
                >
                  <span
                    className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 ${
                      on ? 'bg-[#0046FF] border-[#0046FF] text-white' : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {on && <Check className="w-3 h-3" />}
                  </span>
                  <span dir="auto" className="flex-1 min-w-0 truncate font-semibold text-slate-700 dark:text-slate-200">{o.label}</span>
                  <span className="font-num text-[11px] text-slate-400">{o.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ date range (custom calendar, "1 Dec 2026" style)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayStr = () => {
  const t = new Date();
  return ymd(t.getFullYear(), t.getMonth(), t.getDate());
};

const DateRange: React.FC<{ from: string; to: string; onChange: (from: string, to: string) => void }> = ({ from, to, onChange }) => {
  const { open, setOpen, ref } = usePopover();
  const base = from || todayStr();
  const [view, setView] = useState({ y: +base.slice(0, 4), m: +base.slice(5, 7) - 1 });
  const [picking, setPicking] = useState<'from' | 'to'>('from');
  const [hover, setHover] = useState('');
  const rtl = getLang() !== 'en';
  const dayNames = rtl ? ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  useEffect(() => {
    if (open) {
      const b = from || todayStr();
      setView({ y: +b.slice(0, 4), m: +b.slice(5, 7) - 1 });
      setPicking('from');
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (d: string) => {
    if (picking === 'from' || (from && d < from)) {
      onChange(d, '');
      setPicking('to');
    } else {
      onChange(from, d);
      setPicking('from');
      setOpen(false);
    }
  };

  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: Array<string | null> = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => ymd(view.y, view.m, i + 1))];
  const shift = (n: number) => setView((v) => ({ y: v.y + Math.floor((v.m + n) / 12), m: (((v.m + n) % 12) + 12) % 12 }));
  const end = to || (picking === 'to' ? hover : '');
  const active = !!(from || to);
  const presets: Array<[string, () => [string, string]]> = [
    [tr('آخر 7 أيام'), () => { const t = new Date(); const f = new Date(t); f.setDate(t.getDate() - 6); return [ymd(f.getFullYear(), f.getMonth(), f.getDate()), todayStr()]; }],
    [tr('آخر 30 يوم'), () => { const t = new Date(); const f = new Date(t); f.setDate(t.getDate() - 29); return [ymd(f.getFullYear(), f.getMonth(), f.getDate()), todayStr()]; }],
    [tr('الشهر ده'), () => { const t = new Date(); return [ymd(t.getFullYear(), t.getMonth(), 1), todayStr()]; }],
  ];

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={triggerCls(active, open)}>
        <CalendarDays className="w-3.5 h-3.5" />
        <span className="text-[10px] opacity-70">{tr('من')}</span>
        <span className="font-num" dir="ltr">{from ? formatDateShort(from) : '—'}</span>
        <span className="text-[10px] opacity-70">{tr('إلى')}</span>
        <span className="font-num" dir="ltr">{to ? formatDateShort(to) : '—'}</span>
      </button>
      {open && (
        <div className={`${panelCls} w-[300px] p-3`}>
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => shift(-1)} className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center" aria-label={tr('الشهر اللي فات')}>
              {rtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <span className="font-num font-extrabold text-sm text-[#0F172A] dark:text-white">{MONTHS[view.m]} {view.y}</span>
            <button type="button" onClick={() => shift(1)} className="w-9 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center" aria-label={tr('الشهر الجاي')}>
              {rtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[11px] font-bold text-[#0046FF] dark:text-sky-300 mb-2 text-center">
            {picking === 'from' ? tr('اختار يوم البداية') : tr('اختار يوم النهاية')}
          </p>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {dayNames.map((d) => (
              <span key={d} className="text-[10px] font-bold text-slate-400 py-1">{d}</span>
            ))}
            {cells.map((d, i) =>
              d === null ? (
                <span key={`e${i}`} />
              ) : (
                <button
                  key={d}
                  type="button"
                  onClick={() => pick(d)}
                  onMouseEnter={() => setHover(d)}
                  className={`h-9 rounded-lg font-num text-xs font-bold transition-colors ${
                    d === from || d === to
                      ? 'bg-[#0046FF] text-white'
                      : from && end && d > from && d < end
                        ? 'bg-[#EEF2FF] dark:bg-blue-950/50 text-[#0046FF] dark:text-sky-300'
                        : d === todayStr()
                          ? 'text-[#0046FF] ring-1 ring-[#0046FF]/40'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {+d.slice(8)}
                </button>
              ),
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            {presets.map(([label, fn]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  const [f, t] = fn();
                  onChange(f, t);
                  setOpen(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#0046FF]"
              >
                {label}
              </button>
            ))}
            {active && (
              <button
                type="button"
                onClick={() => {
                  onChange('', '');
                  setOpen(false);
                }}
                className="ms-auto px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[#DC2626] hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                {tr('مسح التاريخ')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ bar
export const AnalysisFilterBar: React.FC<AnalysisFilterBarProps> = ({ config, evaluations, value, onChange, hideDates = false, actions }) => {
  const opts = useMemo(() => filterOptions(evaluations, config, value), [evaluations, config, value]);
  const set = <K extends keyof AnalysisFilters>(k: K, v: AnalysisFilters[K]) => onChange({ ...value, [k]: v });
  const count = activeFilterCount(value, hideDates);
  const teamOpts = opts.teams.map((o) => (o.value === NO_TEAM ? { ...o, label: tr('من غير تيم') } : { ...o, label: trf('تيم {0}', [o.label]) }));

  return (
    <div className="no-print flex flex-wrap items-center gap-2" role="group" aria-label={tr('فلاتر التحليل')}>
      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-500 dark:text-slate-400 me-1">
        <SlidersHorizontal className="w-4 h-4" />
        {tr('فلاتر')}
      </span>
      {!hideDates && (
        <>
          <MultiSelect id="f-weeks" label={tr('الأسابيع')} allLabel={tr('كل الأسابيع')} options={opts.weeks} selected={value.weeks} onChange={(v) => set('weeks', v)} />
          <MultiSelect id="f-months" label={tr('الشهور')} allLabel={tr('كل الشهور')} options={opts.months} selected={value.months} onChange={(v) => set('months', v)} searchable={false} />
          <DateRange from={value.from} to={value.to} onChange={(from, to) => onChange({ ...value, from, to })} />
        </>
      )}
      {teamOpts.length > 0 && (
        <MultiSelect id="f-teams" label={tr('الفرق')} allLabel={tr('كل الفرق')} options={teamOpts} selected={value.teams} onChange={(v) => set('teams', v)} />
      )}
      <MultiSelect id="f-evaluators" label={tr('المقيّمين')} allLabel={tr('كل المقيّمين')} options={opts.evaluators} selected={value.evaluators} onChange={(v) => set('evaluators', v)} />
      <MultiSelect id="f-agents" label={tr('الموظفين')} allLabel={tr('كل الموظفين')} options={opts.agents} selected={value.agents} onChange={(v) => set('agents', v)} />
      {opts.courses.length > 0 && (
        <MultiSelect id="f-courses" label={tr('الكورسات')} allLabel={tr('كل الكورسات')} options={opts.courses} selected={value.courses} onChange={(v) => set('courses', v)} />
      )}
      {count > 0 && (
        <button
          type="button"
          onClick={() => onChange(hideDates ? { ...EMPTY_FILTERS, weeks: value.weeks, months: value.months, from: value.from, to: value.to } : EMPTY_FILTERS)}
          className="min-h-[40px] px-3 rounded-xl text-xs font-bold text-[#DC2626] hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5"
        >
          <X className="w-3.5 h-3.5" />
          {trf('مسح الفلاتر ({0})', [count])}
        </button>
      )}
      {actions && <div className="ms-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
};
