import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, FileSpreadsheet, History, Lock, RefreshCw, Search } from 'lucide-react';
import type { AuditAction, AuditEntry } from '../utils/audit';
import { AUDIT_ACTIONS } from '../utils/audit';
import { fetchAuditLog } from '../services/sheetService';
import { tr, trf } from '../i18n';
import { formatDateShort } from '../utils/format';

/** Admin → "سجل التعديلات": read-only, append-only log kept by the server. */
const TONE: Record<string, string> = {
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  red: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
  blue: 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
  amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  slate: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
};
const actionMeta = (a: AuditAction) => AUDIT_ACTIONS.find((x) => x.id === a) || { id: a, label: a, tone: 'slate' as const };
const time = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : `${formatDateShort(iso.slice(0, 10))} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};
const inputCls =
  'min-h-[40px] px-3 rounded-xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold dark:text-white outline-none focus:border-[#0046FF]';

export const AuditLogPanel: React.FC<{ adminToken: string }> = ({ adminToken }) => {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [action, setAction] = useState<AuditAction | 'all'>('all');
  const [actor, setActor] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(100);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setEntries(await fetchAuditLog(adminToken));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const actors = useMemo(() => [...new Set(entries.map((e) => e.actor))].sort(), [entries]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (action !== 'all' && e.action !== action) return false;
      if (actor !== 'all' && e.actor !== actor) return false;
      const day = e.at.slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (!s) return true;
      const hay = [e.actor, e.summary, ...(e.changes || []).flatMap((c) => [c.area, c.item, c.field, c.before, c.after])].join(' ').toLowerCase();
      return hay.includes(s);
    });
  }, [entries, q, action, actor, from, to]);

  const exportXlsx = async () => {
    const XLSX = await import('xlsx');
    const flat = rows.flatMap((e) => {
      const base = { [tr('الوقت')]: e.at.replace('T', ' ').slice(0, 19), [tr('مين')]: e.actor, [tr('الحركة')]: tr(actionMeta(e.action).label), [tr('الوصف')]: e.summary };
      return e.changes?.length
        ? e.changes.map((c) => ({ ...base, [tr('الجزء')]: c.area, [tr('العنصر')]: c.item, [tr('الخانة')]: c.field, [tr('قبل')]: c.before, [tr('بعد')]: c.after }))
        : [{ ...base, [tr('الجزء')]: '', [tr('العنصر')]: '', [tr('الخانة')]: '', [tr('قبل')]: '', [tr('بعد')]: '' }];
    });
    const ws = XLSX.utils.json_to_sheet(flat);
    ws['!cols'] = [22, 16, 18, 50, 18, 18, 22, 22, 22].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Audit');
    (wb as unknown as { Workbook: unknown }).Workbook = { Views: [{ RTL: document.documentElement.dir === 'rtl' }] };
    XLSX.writeFile(wb, `engosoft-audit-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const toggle = (id: string) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section className="bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 overflow-hidden">
      <div className="p-6 pb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2">
            <History className="w-5 h-5 text-[#0046FF]" />
            {tr('سجل التعديلات')}
          </h2>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            {tr('السيرفر بيسجّل كل حركة لوحده — محدش يقدر يعدّل أو يمسح من السجل ده.')}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={load} className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {tr('تحديث')}
          </button>
          <button type="button" onClick={exportXlsx} disabled={!rows.length} className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-40">
            <FileSpreadsheet className="w-4 h-4" />
            {tr('تصدير Excel')}
          </button>
        </div>
      </div>

      <div className="px-6 pb-4 flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ابحث باسم موظف، بند، قيمة...')} className={`${inputCls} w-64 ps-9`} />
        </label>
        <select value={action} onChange={(e) => setAction(e.target.value as AuditAction | 'all')} className={inputCls} aria-label={tr('نوع الحركة')}>
          <option value="all">{tr('كل الحركات')}</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a.id} value={a.id}>{tr(a.label)}</option>
          ))}
        </select>
        <select value={actor} onChange={(e) => setActor(e.target.value)} className={inputCls} aria-label={tr('مين')}>
          <option value="all">{tr('كل الأشخاص')}</option>
          {actors.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{tr('من')}</span>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} font-num`} aria-label={tr('من')} />
        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{tr('إلى')}</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} font-num`} aria-label={tr('إلى')} />
        <span className="ms-auto text-xs font-bold text-slate-600 dark:text-slate-300">{trf('{0} حركة', [rows.length])}</span>
      </div>

      {error && <p className="mx-6 mb-4 p-3 rounded-xl bg-rose-50 text-rose-700 text-sm font-bold">{error}</p>}

      <div className="border-t border-slate-100 dark:border-slate-800">
        {!loading && !rows.length && <p className="text-center text-sm text-slate-500 py-12">{entries.length ? tr('مفيش حركات مطابقة.') : tr('لسه مفيش حركات متسجلة.')}</p>}
        {rows.slice(0, limit).map((e) => {
          const meta = actionMeta(e.action);
          const hasChanges = Boolean(e.changes?.length);
          const isOpen = open.has(e.id);
          return (
            <div key={e.id} className="border-b border-slate-100 dark:border-slate-800/70">
              <button
                type="button"
                onClick={() => hasChanges && toggle(e.id)}
                className={`w-full px-6 py-3 grid grid-cols-[150px_110px_130px_1fr_20px] items-center gap-3 text-start ${hasChanges ? 'hover:bg-[#EEF0FA]/50 dark:hover:bg-slate-800/40 cursor-pointer' : 'cursor-default'}`}
                aria-expanded={hasChanges ? isOpen : undefined}
              >
                <span className="font-num text-xs font-bold text-slate-600 dark:text-slate-300" dir="ltr">{time(e.at)}</span>
                <span dir="auto" className="text-xs font-extrabold text-[#0F172A] dark:text-white truncate">{e.actor}</span>
                <span className={`justify-self-start inline-flex px-2 py-0.5 rounded-md border text-[11px] font-extrabold whitespace-nowrap ${TONE[meta.tone]}`}>{tr(meta.label)}</span>
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate" title={e.summary}>{e.summary}</span>
                {hasChanges ? <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} /> : <span />}
              </button>
              {isOpen && e.changes && (
                <div className="px-6 pb-4 sheet-expand">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 font-extrabold">
                        <tr>
                          <th className="px-3 py-2 text-start">{tr('الجزء')}</th>
                          <th className="px-3 py-2 text-start">{tr('العنصر')}</th>
                          <th className="px-3 py-2 text-start">{tr('الخانة')}</th>
                          <th className="px-3 py-2 text-start">{tr('قبل')}</th>
                          <th className="px-3 py-2 text-start">{tr('بعد')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {e.changes.map((c, i) => (
                          <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="px-3 py-2 font-bold text-slate-700 dark:text-slate-200">{tr(c.area)}</td>
                            <td className="px-3 py-2 font-bold text-[#0F172A] dark:text-white">{c.item || '—'}</td>
                            <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{tr(c.field)}</td>
                            <td className="px-3 py-2"><span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 font-semibold">{c.before}</span></td>
                            <td className="px-3 py-2"><span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">{c.after}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {rows.length > limit && (
          <div className="p-4 text-center">
            <button type="button" onClick={() => setLimit((l) => l + 100)} className="text-xs font-extrabold text-[#0046FF] hover:underline">
              {trf('عرض أكتر ({0} باقي)', [rows.length - limit])}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
