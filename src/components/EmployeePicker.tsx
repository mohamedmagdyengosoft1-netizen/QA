import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { tr } from '../i18n';

export interface PickerItem {
  name: string;
  group: string;
  /** short status shown as a chip beside the name, e.g. "فاضل 4" */
  chip?: string;
  tone?: 'green' | 'blue' | 'amber' | 'slate' | 'violet';
}

const TONE: Record<NonNullable<PickerItem['tone']>, string> = {
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  blue: 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
  amber: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  violet: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900',
  slate: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

/** Employee list for the score sheet: name on its own line, status as a small chip, groups as headings, search on top. */
export const EmployeePicker: React.FC<{
  id: string;
  value: string;
  items: PickerItem[];
  onChange: (name: string) => void;
  className: string;
}> = ({ id, value, items, onChange, className }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const norm = (x: string) => x.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const term = norm(q.trim());
  const shown = term ? items.filter((i) => norm(i.name).includes(term)) : items;

  useEffect(() => {
    if (!open) return;
    setQ('');
    setHi(Math.max(0, items.findIndex((i) => i.name === value)));
    const t = window.setTimeout(() => search.current?.focus(), 10);
    const close = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', close);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    list.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [hi]);

  const pick = (name: string) => {
    onChange(name);
    setOpen(false);
    trigger.current?.focus();
  };
  const current = items.find((i) => i.name === value);

  return (
    <div ref={wrap} className="relative">
      <button
        ref={trigger}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || (e.key.length === 1 && !e.ctrlKey && !e.metaKey)) if (!open) setOpen(true);
        }}
        className={`${className} relative text-start`}
        style={{ paddingInlineEnd: '2.75rem' }}
      >
        <span dir="auto" className={`block truncate ${current ? '' : 'text-slate-400 font-medium'}`}>{current ? current.name : tr('اختار الموظف')}</span>
        <span className="absolute inset-y-0 end-0 w-11 flex items-center justify-center text-slate-500">
          <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div className="combo-list absolute z-30 mt-2 w-[min(420px,calc(100vw-2rem))] start-0 rounded-2xl bg-white dark:bg-slate-900 ring-1 ring-slate-200/80 dark:ring-slate-700 shadow-[0_20px_45px_-12px_rgba(15,23,42,0.28)] overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                ref={search}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHi(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHi((h) => Math.min(shown.length - 1, h + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHi((h) => Math.max(0, h - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (shown[hi]) pick(shown[hi].name);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                    trigger.current?.focus();
                  } else if (e.key === 'Tab') setOpen(false);
                }}
                placeholder={tr('ابحث باسم الموظف...')}
                aria-label={tr('ابحث باسم الموظف')}
                aria-controls={`${id}-list`}
                dir="auto"
                className="w-full min-h-[42px] ps-9 pe-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white outline-none focus:border-[#0046FF] focus:ring-2 focus:ring-[#0046FF]/15"
              />
            </div>
          </div>
          <ul ref={list} id={`${id}-list`} role="listbox" className="combo-scroll max-h-[340px] overflow-y-auto p-1.5">
            {shown.map((it, i) => {
              const header = i === 0 || shown[i - 1].group !== it.group;
              const selected = it.name === value;
              return (
                <React.Fragment key={it.name}>
                  {header && it.group && (
                    <li role="presentation" className={`px-3 pt-2.5 pb-1.5 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 ${i ? 'mt-1 border-t border-slate-100 dark:border-slate-800' : ''}`}>
                      {it.group}
                    </li>
                  )}
                  <li role="option" aria-selected={selected} data-i={i}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(it.name);
                      }}
                      onMouseEnter={() => setHi(i)}
                      className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-xl text-start transition-colors duration-150 ${
                        selected
                          ? 'bg-[#0046FF]/[0.08] text-[#0046FF] dark:bg-blue-500/15 dark:text-blue-300'
                          : i === hi
                            ? 'bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-white'
                            : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <span className={`w-4 h-4 shrink-0 flex items-center justify-center ${selected ? '' : 'opacity-0'}`}>
                        <Check className="w-4 h-4" />
                      </span>
                      <span dir="auto" className={`flex-1 min-w-0 truncate text-sm ${selected ? 'font-extrabold' : 'font-bold'}`}>{it.name}</span>
                      {it.chip && (
                        <span className={`shrink-0 px-2 py-0.5 rounded-lg border text-[11px] font-extrabold whitespace-nowrap ${TONE[it.tone || 'slate']}`}>{it.chip}</span>
                      )}
                    </button>
                  </li>
                </React.Fragment>
              );
            })}
            {!shown.length && <li className="px-3 py-4 text-center text-sm text-slate-500">{tr('مفيش نتايج')}</li>}
          </ul>
        </div>
      )}
    </div>
  );
};
