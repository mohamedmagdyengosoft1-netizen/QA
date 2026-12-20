import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, Pencil, Search, Trash2, X as XIcon } from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import { tr, trf } from '../i18n';
import { formatLatinNumber } from '../utils/format';
import { shortName } from './AgentPerformanceCharts';
import { deleteEvaluation } from '../services/sheetService';

const RESULT_CLS = (r: string) =>
  /Critical|Coaching|FAIL/i.test(r)
    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900'
    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';

const fmt = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

/** Admin → Edit evaluations: the system owner finds a saved evaluation and corrects or deletes it. */
export const EvaluationsEditPanel: React.FC<{
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  adminToken: string;
  onEdit: (ev: EvaluationSubmission) => void;
  onChanged: () => Promise<void> | void;
}> = ({ config, evaluations, adminToken, onEdit, onChanged }) => {
  const [q, setQ] = useState('');
  const [qa, setQa] = useState('');
  const [month, setMonth] = useState('');
  const [onlyEdited, setOnlyEdited] = useState(false);
  const [limit, setLimit] = useState(50);
  const [history, setHistory] = useState<EvaluationSubmission | null>(null);
  const [toDelete, setToDelete] = useState<EvaluationSubmission | null>(null);

  const attrName = (id: string) => config.criteria.find((c) => c.id === id)?.name || id;
  const qas = useMemo(() => [...new Set(evaluations.map((e) => e.evaluator).filter(Boolean))].sort(), [evaluations]);
  const months = useMemo(() => [...new Set(evaluations.map((e) => (e.timestamp || '').slice(0, 7)).filter(Boolean))].sort().reverse(), [evaluations]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...evaluations]
      .filter((e) => !qa || e.evaluator === qa)
      .filter((e) => !month || (e.timestamp || '').startsWith(month))
      .filter((e) => !onlyEdited || (e.editHistory?.length ?? 0) > 0)
      .filter(
        (e) =>
          !needle ||
          [e.employee, e.leadNumber, e.customerName, e.evaluator].some((v) => String(v || '').toLowerCase().includes(needle)),
      )
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }, [evaluations, q, qa, month, onlyEdited]);

  const field = 'min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171E31] text-sm font-semibold text-[#0F172A] dark:text-white';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('تعديل التقييمات')}</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
          {tr('لو كوالتي سجّل حاجة غلط في تقييم: افتحه من هنا وعدّله. التعديل ليك إنت بس، وبيتطلب سبب. التقييم بيفضل باسم الكوالتي وفي يومه (مش بيتحسب مكالمة جديدة)، النسخة القديمة بتتحفظ، الكوتشينج بيتظبط لوحده، والموظف بيشوف إن تقييمه اتعدّل.')}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ابحث باسم الموظف أو رقم الهاتف أو العميل')} className={`${field} w-full ps-9`} />
        </div>
        <select value={qa} onChange={(e) => setQa(e.target.value)} className={field}>
          <option value="">{tr('كل الكوالتي')}</option>
          {qas.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className={field}>
          <option value="">{tr('كل الشهور')}</option>
          {months.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 dark:text-slate-300 px-2">
          <input type="checkbox" checked={onlyEdited} onChange={(e) => setOnlyEdited(e.target.checked)} className="w-4 h-4 accent-amber-500" />
          {tr('اللي اتعدّل بس')}
        </label>
      </div>

      <div className="text-xs font-bold text-slate-500">{trf('{0} تقييم', [formatLatinNumber(rows.length)])}</div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-[#171E31]">
        {rows.slice(0, limit).map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-[180px] flex-1">
              <div className="flex items-center gap-2">
                <span dir="auto" className="font-extrabold text-sm text-[#0F172A] dark:text-white truncate" title={e.employee}>{shortName(e.employee)}</span>
                {(e.editHistory?.length ?? 0) > 0 && (
                  <button type="button" onClick={() => setHistory(e)} className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 inline-flex items-center gap-1">
                    <History className="w-3 h-3" />
                    {trf('اتعدّل {0}', [e.editHistory!.length])}
                  </button>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {trf('قيّمه {0}', [shortName(e.evaluator)])} · <span className="font-num" dir="ltr">{e.callDate}</span>
                {e.leadNumber ? <> · <span className="font-num" dir="ltr">{e.leadNumber}</span></> : null}
              </div>
            </div>
            <div className="font-num text-lg font-extrabold text-[#0F172A] dark:text-white tabular-nums w-16 text-center" dir="ltr">{formatLatinNumber(e.accuracy)}%</div>
            <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold ${RESULT_CLS(e.finalResult)}`}>{tr(e.finalResult)}</span>
            <div className="flex items-center gap-2 ms-auto">
              <button type="button" onClick={() => onEdit(e)} className="min-h-[38px] px-3.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5">
                <Pencil className="w-3.5 h-3.5" />
                {tr('تعديل')}
              </button>
              <button type="button" onClick={() => setToDelete(e)} className="min-h-[38px] px-3 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/40" aria-label={tr('حذف')}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="p-8 text-center text-sm text-slate-500">{tr('مفيش تقييمات بالفلاتر دي.')}</div>}
      </div>
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + 50)} className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-600 dark:text-slate-300">
          {tr('اعرض أكتر')}
        </button>
      )}

      {history && <HistoryDialog ev={history} attrName={attrName} onClose={() => setHistory(null)} />}
      {toDelete && (
        <DeleteDialog
          ev={toDelete}
          onClose={() => setToDelete(null)}
          onConfirm={async (reason) => {
            await deleteEvaluation(adminToken, toDelete.id, reason);
            setToDelete(null);
            await onChanged();
          }}
        />
      )}
    </div>
  );
};

// rendered on <body>: the admin panel animates (transform), which would trap a fixed overlay inside it
const Shell: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => createPortal(
  <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div role="dialog" aria-modal="true" className="w-full max-w-lg max-h-[85vh] overflow-auto rounded-3xl bg-white dark:bg-[#121829] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4 animate-pop-in">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">{title}</h3>
        <button type="button" onClick={onClose} aria-label={tr('إغلاق')} className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
          <XIcon className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  </div>,
  document.body,
);

const HistoryDialog: React.FC<{ ev: EvaluationSubmission; attrName: (id: string) => string; onClose: () => void }> = ({ ev, attrName, onClose }) => {
  const fails = (f: Array<{ id: string; reasons: string[] }>) =>
    f.length ? f.map((x) => `${attrName(x.id)}${x.reasons.length ? ` (${x.reasons.join('، ')})` : ''}`).join(' · ') : tr('مفيش بنود Fail');
  return (
    <Shell title={trf('تعديلات تقييم {0}', [shortName(ev.employee)])} onClose={onClose}>
      {[...(ev.editHistory || [])].reverse().map((h, i) => (
        <div key={i} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-sm">
          <div className="text-xs font-bold text-slate-500">{trf('{0} · بواسطة {1}', [fmt(h.at), h.by])}</div>
          <div className="font-bold text-[#0F172A] dark:text-white">{trf('السبب: {0}', [h.reason])}</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['قبل', h.before, 'bg-slate-50 dark:bg-slate-900/60'],
                ['بعد', h.after, 'bg-blue-50 dark:bg-blue-950/30'],
              ] as const
            ).map(([label, v, cls]) => (
              <div key={label} className={`rounded-xl p-3 ${cls}`}>
                <div className="text-[11px] font-extrabold text-slate-500">{tr(label)}</div>
                <div className="font-num font-extrabold text-base" dir="ltr">{formatLatinNumber(v.accuracy)}%</div>
                <div className="text-xs font-bold">{tr(v.finalResult)}</div>
                <div dir="auto" className="text-xs mt-1">{shortName(v.employee)}</div>
                <div className="text-[11px] text-slate-500 mt-1 leading-relaxed">{fails(v.failed)}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </Shell>
  );
};

const DeleteDialog: React.FC<{ ev: EvaluationSubmission; onClose: () => void; onConfirm: (reason: string) => Promise<void> }> = ({ ev, onClose, onConfirm }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Shell title={tr('حذف التقييم')} onClose={onClose}>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {trf('هتحذف تقييم {0} ({1}%) اللي قيّمه {2} يوم {3}.', [ev.employee, ev.accuracy, ev.evaluator, `\u2068${ev.callDate}\u2069`])}{' '}
        <b className="text-rose-600">{tr('الحذف نهائي ومش بيرجع')}</b>
        {tr('، وهيتشال من التارجت والـ KPIs، والكوتشينج المفتوح عليه هيتشال. لو الغلط في درجة أو بند، استخدم «تعديل» أحسن.')}
      </p>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder={tr('سبب الحذف *')} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171E31] px-3 py-2 text-sm font-semibold" />
      {err && <div className="text-sm font-bold text-rose-600">{err}</div>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onClose} className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold">{tr('رجوع')}</button>
        <button
          type="button"
          disabled={busy || reason.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              await onConfirm(reason.trim());
            } catch (e) {
              setErr(e instanceof Error ? e.message : tr('حصلت مشكلة، جرّب تاني.'));
              setBusy(false);
            }
          }}
          className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-sm font-bold"
        >
          {tr('حذف نهائي')}
        </button>
      </div>
    </Shell>
  );
};
