import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, Timer } from 'lucide-react';
import type { CustomFieldType } from '../types';
import { YES_NO, cleanOptions } from '../utils/sheetLayout';
import { tr } from '../i18n';

/** One score-sheet input, drawn according to the field type chosen in Sheet Design. */
export const FieldInput: React.FC<{
  id: string;
  type: CustomFieldType;
  value: string;
  onChange: (v: string) => void;
  options?: string[];
  placeholder?: string;
  /** text typed left-to-right (IDs, durations) */
  ltrText?: boolean;
}> = ({ id, type, value, onChange, options = [], placeholder, ltrText }) => {
  const cls =
    'w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]';
  const opts = type === 'yesno' ? YES_NO : cleanOptions(options);

  if (type === 'list' || type === 'yesno') {
    return (
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cls}>
        <option value="">{tr('اختار...')}</option>
        {value && !opts.includes(value) && <option value={value}>{value}</option>}
        {opts.map((o) => (
          <option key={o} value={o}>
            {tr(o)}
          </option>
        ))}
      </select>
    );
  }
  if (type === 'combo') {
    return <ComboBox id={id} value={value} onChange={onChange} options={opts} placeholder={placeholder || tr('اختار أو اكتب...')} className={cls} />;
  }
  if (type === 'duration') {
    return <DurationPicker id={id} value={value} onChange={onChange} className={cls} />;
  }
  if (type === 'memo') {
    return <textarea id={id} rows={2} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={`${cls} min-h-[46px] resize-y`} />;
  }
  const htmlType = type === 'number' ? 'number' : type === 'date' ? 'date' : type === 'datetime' ? 'datetime-local' : type === 'time' ? 'time' : 'text';
  const ltr = htmlType !== 'text' || ltrText;
  return (
    <input
      id={id}
      type={htmlType}
      inputMode={type === 'number' ? 'decimal' : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      dir={ltr ? 'ltr' : undefined}
      className={`${cls} ${ltr ? 'font-num text-right placeholder:text-right' : ''}`}
    />
  );
};

/** "MM:SS" picker that looks like the browser time picker: minutes column + seconds column. */
const DurationPicker: React.FC<{ id: string; value: string; onChange: (v: string) => void; className: string }> = ({ id, value, onChange, className }) => {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState(value);
  const ref = React.useRef<HTMLDivElement>(null);
  const minCol = React.useRef<HTMLDivElement>(null);
  const secCol = React.useRef<HTMLDivElement>(null);
  const m = /^(\d{1,3}):(\d{2})$/.exec(value);
  const mm = m ? Number(m[1]) : null;
  const ss = m ? Number(m[2]) : null;
  const pad = (n: number) => String(n).padStart(2, '0');

  React.useEffect(() => setText(value), [value]);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    // bring the selected values into view
    requestAnimationFrame(() => {
      for (const col of [minCol.current, secCol.current]) {
        const el = col?.querySelector<HTMLElement>('[data-on="1"]');
        if (col && el) col.scrollTop = el.offsetTop - col.clientHeight / 2 + el.clientHeight / 2;
      }
    });
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const set = (a: number | null, b: number | null) => onChange(`${pad(a ?? 0)}:${pad(b ?? 0)}`);
  const commitText = () => {
    const t = text.trim();
    if (!t) return onChange('');
    const x = /^(\d{1,3})(?::(\d{1,2}))?$/.exec(t.replace(/\s/g, ''));
    if (x) onChange(`${pad(Number(x[1]))}:${pad(Math.min(59, Number(x[2] || 0)))}`);
    else setText(value);
  };
  const cell = (on: boolean) =>
    `block w-full h-9 rounded-lg font-num text-sm font-bold transition-colors ${on ? 'bg-[#0046FF] text-white' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}`;

  return (
    <div className="relative" ref={ref}>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={commitText}
        onKeyDown={(e) => e.key === 'Enter' && (commitText(), setOpen(false))}
        placeholder="-- : --"
        inputMode="numeric"
        dir="ltr"
        aria-label={tr('مدة المكالمة (دقايق:ثواني)')}
        className={`${className} font-num text-left pe-10`}
      />
      <Timer className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 right-3.5 pointer-events-none" />
      {open && (
        <div className="absolute top-[calc(100%+6px)] left-0 z-40 w-[150px] p-1.5 rounded-xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 shadow-[0_16px_40px_rgba(15,23,42,0.18)]" dir="ltr">
          <div className="grid grid-cols-2 gap-1 text-[10px] font-extrabold text-slate-400 text-center pb-1">
            <span>{tr('دقايق')}</span>
            <span>{tr('ثواني')}</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <div ref={minCol} className="h-[230px] overflow-y-auto space-y-0.5 pe-0.5" role="listbox" aria-label={tr('دقايق')}>
              {Array.from({ length: 121 }, (_, i) => (
                <button key={i} type="button" data-on={mm === i ? '1' : '0'} role="option" aria-selected={mm === i} onMouseDown={(e) => e.preventDefault()} onClick={() => set(i, ss)} className={cell(mm === i)}>
                  {pad(i)}
                </button>
              ))}
            </div>
            <div ref={secCol} className="h-[230px] overflow-y-auto space-y-0.5 pe-0.5" role="listbox" aria-label={tr('ثواني')}>
              {Array.from({ length: 60 }, (_, i) => (
                <button key={i} type="button" data-on={ss === i ? '1' : '0'} role="option" aria-selected={ss === i} onMouseDown={(e) => e.preventDefault()} onClick={() => set(mm, i)} className={cell(ss === i)}>
                  {pad(i)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * List + free text, with a search box. Unlike the browser's <datalist> (which only showed options
 * matching what was already in the box), it always lists every option; typing in the search narrows
 * them, and a value that isn't in the list can still be used.
 */
const ComboBox: React.FC<{ id: string; value: string; onChange: (v: string) => void; options: string[]; placeholder: string; className: string }> = ({
  id,
  value,
  onChange,
  options,
  placeholder,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

  useEffect(() => {
    if (!open) return;
    setQ('');
    setHi(Math.max(0, options.indexOf(value)));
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

  const norm = (x: string) => x.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  const term = norm(q.trim());
  const shown = term ? options.filter((o) => norm(o).includes(term)) : options;
  const custom = q.trim() && !options.some((o) => norm(o) === term) ? q.trim() : '';
  const rows = custom ? [...shown, custom] : shown; // last row = "use what I typed"

  const pick = (o: string) => {
    onChange(o);
    setOpen(false);
    trigger.current?.focus();
  };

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
          if (e.key === 'ArrowDown' || (e.key.length === 1 && !e.ctrlKey && !e.metaKey)) {
            if (!open) setOpen(true);
          }
        }}
        style={rtl ? { paddingLeft: '2.75rem', textAlign: 'right' } : { paddingRight: '2.75rem', textAlign: 'left' }}
        className={`${className} relative`}
      >
        <span dir="auto" className={`block truncate ${value ? '' : 'text-slate-400 font-medium'}`}>{value || placeholder}</span>
        <span className={`absolute inset-y-0 ${rtl ? 'left-0' : 'right-0'} w-11 flex items-center justify-center text-slate-500`}>
          <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div className="combo-list absolute z-30 mt-2 w-full rounded-2xl bg-white dark:bg-slate-900 ring-1 ring-slate-200/80 dark:ring-slate-700 shadow-[0_20px_45px_-12px_rgba(15,23,42,0.28)] overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${rtl ? 'right-3' : 'left-3'}`} />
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
                    setHi((h) => Math.min(rows.length - 1, h + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHi((h) => Math.max(0, h - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (rows[hi]) pick(rows[hi]);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setOpen(false);
                    trigger.current?.focus();
                  } else if (e.key === 'Tab') {
                    setOpen(false);
                  }
                }}
                placeholder={tr('ابحث...')}
                aria-label={tr('ابحث في الاختيارات')}
                aria-controls={`${id}-list`}
                dir="auto"
                className={`w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white outline-none focus:border-[#0046FF] focus:ring-2 focus:ring-[#0046FF]/15 ${rtl ? 'pr-9 pl-3' : 'pl-9 pr-3'}`}
              />
            </div>
          </div>
          <ul id={`${id}-list`} role="listbox" className="combo-scroll max-h-[280px] overflow-y-auto p-1.5">
            {rows.map((o, i) => {
              const isCustom = Boolean(custom) && i === rows.length - 1;
              const selected = !isCustom && o === value;
              return (
                <li key={`${o}-${i}`} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(o);
                    }}
                    onMouseEnter={() => setHi(i)}
                    className={`w-full min-h-[38px] flex items-center gap-2.5 px-3 rounded-xl text-sm text-start transition-colors duration-150 ${
                      selected
                        ? 'bg-[#0046FF]/[0.08] text-[#0046FF] dark:bg-blue-500/15 dark:text-blue-300 font-extrabold'
                        : i === hi
                          ? 'bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-white font-bold'
                          : 'text-slate-700 dark:text-slate-200 font-semibold'
                    } ${isCustom ? 'border-t border-dashed border-slate-200 dark:border-slate-700 mt-1' : ''}`}
                  >
                    <span className={`w-4 h-4 shrink-0 flex items-center justify-center ${selected || isCustom ? '' : 'opacity-0'}`}>
                      {isCustom ? <Plus className="w-4 h-4 text-[#16A34A]" /> : <Check className="w-4 h-4" />}
                    </span>
                    <span dir="auto" className="py-1.5 leading-snug">
                      {isCustom ? (
                        <>
                          {tr('استخدم')} «<b>{o}</b>»
                        </>
                      ) : (
                        o
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
            {!rows.length && <li className="px-3 py-4 text-center text-sm text-slate-500">{tr('مفيش نتايج')}</li>}
          </ul>
        </div>
      )}
    </div>
  );
};
