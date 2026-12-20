import React from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ClipboardList, ListChecks, Lock, MessageSquare, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { BuiltinCallField, CustomFieldDef, CustomFieldType, FieldRequirement, LockedCallField, SheetLayout } from '../types';
import { BUILTIN_CALL_FIELDS, FIELD_TYPES, LOCKED_CALL_FIELDS, builtinType } from '../utils/sheetLayout';
import { tr, trf } from '../i18n';

/** Admin → Sheet Design: call-information fields and coaching section settings. */

const REQ_OPTS: Array<[FieldRequirement, string]> = [
  ['required', 'إجباري'],
  ['optional', 'اختياري'],
  ['hidden', 'مخفي'],
];

const ReqToggle: React.FC<{ value: FieldRequirement; onChange: (v: FieldRequirement) => void; label: string }> = ({ value, onChange, label }) => (
  <div className="inline-flex p-1 rounded-xl bg-[#EEF0FA] dark:bg-slate-900 shrink-0" role="radiogroup" aria-label={label}>
    {REQ_OPTS.map(([v, l]) => (
      <button
        key={v}
        type="button"
        role="radio"
        aria-checked={value === v}
        onClick={() => onChange(v)}
        className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-extrabold transition-colors ${
          value === v
            ? v === 'required'
              ? 'bg-[#0046FF] text-white shadow-sm'
              : v === 'optional'
                ? 'bg-white dark:bg-[#171E31] text-[#0F172A] dark:text-white shadow-sm'
                : 'bg-slate-500 text-white shadow-sm'
            : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
        }`}
      >
        {tr(l)}
      </button>
    ))}
  </div>
);

/** Options as chips: × to remove, type + Enter to add (pasting several lines adds them all). */
const ChipsEditor: React.FC<{ options: string[]; onChange: (o: string[]) => void }> = ({ options, onChange }) => {
  const [text, setText] = React.useState('');
  const clean = options.map((o) => o.trim()).filter(Boolean);
  const addMany = (raw: string) => {
    const items = raw.split(/\n|,|،/).map((x) => x.trim()).filter(Boolean);
    if (!items.length) return;
    onChange([...clean, ...items.filter((x) => !clean.includes(x))]);
    setText('');
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
      {clean.map((o) => (
        <span key={o} className="inline-flex items-center gap-1 ps-2.5 pe-1 py-1 rounded-lg bg-[#EEF2FF] dark:bg-blue-950/50 text-[#0046FF] dark:text-sky-300 text-xs font-bold">
          {o}
          <button type="button" onClick={() => onChange(clean.filter((x) => x !== o))} className="w-5 h-5 rounded-md flex items-center justify-center hover:bg-white/80 dark:hover:bg-slate-800" aria-label={trf('حذف {0}', [o])}>
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addMany(text);
          }
        }}
        onPaste={(e) => {
          const t = e.clipboardData.getData('text');
          if (/\n/.test(t)) {
            e.preventDefault();
            addMany(t);
          }
        }}
        onBlur={() => text.trim() && addMany(text)}
        placeholder={tr('+ اختيار جديد، واضغط Enter')}
        className="flex-1 min-w-[150px] h-8 px-2 bg-transparent text-sm text-[#0F172A] dark:text-white outline-none"
        aria-label={tr('إضافة اختيار')}
      />
    </div>
  );
};

const hasOptions = (t: CustomFieldType) => t === 'list' || t === 'combo';

const card = 'bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-4';
const row = 'flex flex-wrap items-center gap-3 px-4 py-3 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800';
const input =
  'min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046FF]';

type Row =
  | { kind: 'locked'; id: LockedCallField; label: string }
  | { kind: 'builtin'; id: BuiltinCallField; label: string; types: CustomFieldType[] }
  | { kind: 'custom'; field: CustomFieldDef; index: number };

export const CallFieldsCard: React.FC<{
  layout: SheetLayout;
  onChange: (l: SheetLayout) => void;
  courses: string[];
  leadSources: string[];
  onListsChange: (lists: { courses?: string[]; leadSources?: string[] }) => void;
}> = ({ layout, onChange, courses, leadSources, onListsChange }) => {
  const [open, setOpen] = React.useState<string | null>(null);
  const setBuiltin = (id: BuiltinCallField, patch: Partial<SheetLayout['callFields'][BuiltinCallField]>) =>
    onChange({ ...layout, callFields: { ...layout.callFields, [id]: { ...layout.callFields[id], ...patch } } });
  const setCustom = (id: string, patch: Partial<CustomFieldDef>) =>
    onChange({ ...layout, customFields: layout.customFields.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  // course / lead source options are the app-wide lists; other fields keep their own
  const optionsOf = (id: BuiltinCallField) => (id === 'course' ? courses : id === 'leadSource' ? leadSources : layout.callFields[id].options || []);
  const setOptions = (id: BuiltinCallField, o: string[]) =>
    id === 'course' ? onListsChange({ courses: o }) : id === 'leadSource' ? onListsChange({ leadSources: o }) : setBuiltin(id, { options: o });
  const move = (i: number, d: number) => {
    const next = [...layout.customFields];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange({ ...layout, customFields: next });
  };
  const add = () => {
    const id = `cf_${Date.now().toString(36)}`;
    onChange({ ...layout, customFields: [...layout.customFields, { id, label: '', type: 'list', options: [], requirement: 'optional' }] });
    setOpen(id);
  };

  const rows: Row[] = [
    ...LOCKED_CALL_FIELDS.map((f) => ({ kind: 'locked' as const, id: f.id, label: f.label })),
    ...BUILTIN_CALL_FIELDS.map((f) => ({ kind: 'builtin' as const, id: f.id, label: f.label, types: f.types })),
    ...layout.customFields.map((field, index) => ({ kind: 'custom' as const, field, index })),
  ];

  const typeSelect = (value: CustomFieldType, allowed: CustomFieldType[] | null, onPick: (t: CustomFieldType) => void, label: string) => (
    <select className={`${input} w-full`} value={value} onChange={(e) => onPick(e.target.value as CustomFieldType)} aria-label={trf('نوع خانة «{0}»', [label])}>
      {FIELD_TYPES.filter((x) => !allowed || allowed.includes(x.id)).map((x) => (
        <option key={x.id} value={x.id}>{tr(x.label)}</option>
      ))}
    </select>
  );
  const fixedType = (text: string) => <span className="block px-1 text-xs font-bold text-slate-500 dark:text-slate-400">{tr(text)}</span>;
  const lockedReq = (
    <span className="inline-flex items-center gap-1.5 px-2.5 min-h-[32px] rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-extrabold text-slate-500">
      <Lock className="w-3.5 h-3.5" />
      {tr('إجباري دايماً')}
    </span>
  );
  const optionsBtn = (key: string, count: number) => (
    <button
      type="button"
      onClick={() => setOpen(open === key ? null : key)}
      aria-expanded={open === key}
      className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 rounded-lg text-[11px] font-extrabold border transition-colors whitespace-nowrap ${
        open === key ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-slate-800 text-[#0046FF] dark:text-sky-300 border-[#0046FF]/25 hover:border-[#0046FF]'
      }`}
    >
      <ListChecks className="w-3.5 h-3.5" />
      {trf('{0} اختيار', [count])}
      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open === key ? 'rotate-180' : ''}`} />
    </button>
  );

  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ClipboardList className="w-5 h-5 text-[#0046FF] mt-0.5" />
          <div>
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('بيانات المكالمة الأساسية')}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{tr('حدد اسم كل خانة ونوعها وهل هي إجبارية. الخانات بتظهر في الشيت بنفس الترتيب ده.')}</p>
          </div>
        </div>
        <button type="button" onClick={add} className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold">
          <Plus className="w-4 h-4" />
          {tr('إضافة خانة جديدة')}
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="hidden md:grid grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_168px_232px] gap-3 px-4 py-2.5 bg-[#F7F8FC] dark:bg-slate-900/60 text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
          <span>{tr('اسم الخانة')}</span>
          <span>{tr('النوع')}</span>
          <span>{tr('مطلوبة؟')}</span>
          <span />
        </div>
        {rows.map((r) => {
          const key = r.kind === 'custom' ? r.field.id : r.id;
          let nameCell: React.ReactNode, typeCell: React.ReactNode, reqCell: React.ReactNode, extra: React.ReactNode = null, editor: React.ReactNode = null;
          let muted = false;

          if (r.kind === 'locked') {
            nameCell = (
              <NameInput
                value={layout.lockedLabels?.[r.id] ?? ''}
                fallback={tr(r.label)}
                onChange={(v) => onChange({ ...layout, lockedLabels: { ...(layout.lockedLabels || {}), [r.id]: v } })}
              />
            );
            typeCell =
              r.id === 'callDate'
                ? (
                    <select className={`${input} w-full`} value={layout.callDateWithTime ? 'datetime' : 'date'} onChange={(e) => onChange({ ...layout, callDateWithTime: e.target.value === 'datetime' })} aria-label={trf('نوع خانة «{0}»', [tr(r.label)])}>
                      <option value="date">{tr('تاريخ')}</option>
                      <option value="datetime">{tr('تاريخ ووقت')}</option>
                    </select>
                  )
                : fixedType(r.id === 'employee' ? 'قايمة من «إضافة موظف» (Agents)' : 'قايمة من «إضافة موظف» (Quality)');
            reqCell = lockedReq;
          } else if (r.kind === 'builtin') {
            const cfg = layout.callFields[r.id];
            const t = builtinType(layout, r.id);
            muted = cfg.requirement === 'hidden';
            nameCell = <NameInput value={cfg.label ?? ''} fallback={tr(r.label)} onChange={(v) => setBuiltin(r.id, { label: v })} />;
            typeCell = r.types.length ? typeSelect(t, r.types, (v) => setBuiltin(r.id, { type: v }), tr(r.label)) : fixedType('قايمة ثابتة (التحليل مبني عليها)');
            reqCell = <ReqToggle value={cfg.requirement} onChange={(v) => setBuiltin(r.id, { requirement: v })} label={tr(r.label)} />;
            if (r.types.length && hasOptions(t)) {
              const opts = optionsOf(r.id);
              extra = optionsBtn(key, opts.map((o) => o.trim()).filter(Boolean).length);
              if (open === key) editor = <ChipsEditor options={opts} onChange={(o) => setOptions(r.id, o)} />;
            }
          } else {
            const c = r.field;
            muted = c.requirement === 'hidden';
            nameCell = (
              <div className="flex items-center gap-2">
                <input
                  className={`${input} w-full`}
                  value={c.label}
                  placeholder={tr('اسم الخانة (مثلاً: الفرع)')}
                  autoFocus={!c.label}
                  onChange={(e) => setCustom(c.id, { label: e.target.value })}
                  aria-label={tr('اسم الخانة الجديدة')}
                />
                <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">{tr('جديدة')}</span>
              </div>
            );
            typeCell = typeSelect(c.type, null, (v) => setCustom(c.id, { type: v }), c.label || tr('الخانة الجديدة'));
            reqCell = <ReqToggle value={c.requirement} onChange={(v) => setCustom(c.id, { requirement: v })} label={c.label || tr('الخانة الجديدة')} />;
            extra = (
              <span className="inline-flex items-center gap-1">
                {hasOptions(c.type) && optionsBtn(key, c.options.map((o) => o.trim()).filter(Boolean).length)}
                <button type="button" onClick={() => move(r.index, -1)} disabled={r.index === 0} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25" aria-label={tr('لفوق')}>
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => move(r.index, 1)} disabled={r.index === layout.customFields.length - 1} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25" aria-label={tr('لتحت')}>
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => onChange({ ...layout, customFields: layout.customFields.filter((x) => x.id !== c.id) })} className="w-8 h-8 rounded-lg flex items-center justify-center text-[#DC2626] hover:bg-rose-50 dark:hover:bg-rose-950/40" aria-label={tr('حذف الخانة')}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </span>
            );
            if (open === key && hasOptions(c.type)) editor = <ChipsEditor options={c.options} onChange={(o) => setCustom(c.id, { options: o })} />;
          }

          return (
            <div key={key} className="border-t border-slate-100 dark:border-slate-800 first:border-t-0 md:first:border-t">
              <div className={`grid grid-cols-1 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_168px_232px] items-center gap-3 px-4 py-3 ${muted ? 'opacity-55' : ''}`}>
                <div className="min-w-0">{nameCell}</div>
                <div className="min-w-0">{typeCell}</div>
                <div>{reqCell}</div>
                <div className="flex justify-end">{extra}</div>
              </div>
              {editor && <div className="px-4 pb-3.5 -mt-1">{editor}</div>}
              {r.kind === 'custom' && !r.field.label.trim() && (
                <p className="px-4 pb-3 -mt-1 text-[11px] font-bold text-[#DC2626]">{tr('اكتب اسم الخانة — الخانة من غير اسم مش هتظهر.')}</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr('لو حذفت خانة، القيم اللي اتسجلت فيها في التقييمات القديمة بتفضل محفوظة.')}</p>
    </section>
  );
};

/** Name box pre-filled with the current name (default name when not renamed). */
export const NameInput: React.FC<{ value: string; fallback: string; onChange: (v: string) => void }> = ({ value, fallback, onChange }) => {
  const [text, setText] = React.useState(value || fallback);
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    if (!focused) setText(value || fallback);
  }, [value, fallback, focused]);
  const renamed = value.trim() !== '' && value.trim() !== fallback;
  return (
    <label className="relative block w-full">
      <Pencil className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3 pointer-events-none" />
      <input
        className={`${input} w-full ${renamed ? 'pe-16' : 'pe-9'}`}
        value={text}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.trim();
          onChange(!v || v === fallback ? '' : e.target.value);
        }}
        onBlur={() => setFocused(false)}
        aria-label={trf('اسم خانة «{0}»', [fallback])}
      />
      {renamed && (
        <button
          type="button"
          onClick={() => onChange('')}
          title={trf('رجّع الاسم الأصلي ({0})', [fallback])}
          aria-label={trf('رجّع الاسم الأصلي ({0})', [fallback])}
          className="absolute top-1/2 -translate-y-1/2 end-8 w-6 h-6 rounded-md flex items-center justify-center text-[#0046FF] hover:bg-blue-50 dark:hover:bg-blue-950/40"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}
    </label>
  );
};

export const CoachingCard: React.FC<{ layout: SheetLayout; onChange: (l: SheetLayout) => void }> = ({ layout, onChange }) => {
  const c = layout.coaching;
  const set = (patch: Partial<SheetLayout['coaching']>) => onChange({ ...layout, coaching: { ...c, ...patch } });
  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <MessageSquare className="w-5 h-5 text-[#0046FF] mt-0.5" />
          <div>
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('قسم الكوتشينج والتطوير (Coaching)')}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{tr('تظهره أو تخفيه، وتحدد كل خانة فيه إجبارية ولا اختيارية.')}</p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2.5 cursor-pointer text-sm font-bold text-[#0F172A] dark:text-white">
          <input type="checkbox" checked={c.visible} onChange={(e) => set({ visible: e.target.checked })} className="w-5 h-5 accent-[#0046FF]" />
          {tr('القسم ظاهر في الشيت')}
        </label>
      </div>
      <div className={`space-y-2 ${c.visible ? '' : 'opacity-40 pointer-events-none'}`}>
        {(
          [
            ['strengths', 'نقاط القوة'],
            ['improvement', 'أهم نقطة للتحسين'],
            ['actionAndFollowUp', 'الإجراء المطلوب / موعد المتابعة'],
          ] as const
        ).map(([k, l]) => (
          <div key={k} className={row}>
            <span className="flex-1 min-w-[160px] text-sm font-bold text-[#0F172A] dark:text-white">{tr(l)}</span>
            <ReqToggle value={c[k]} onChange={(v) => set({ [k]: v })} label={tr(l)} />
          </div>
        ))}
      </div>
    </section>
  );
};
