import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, CalendarCheck, CheckCircle2, ChevronLeft, Clock, HeartHandshake, Play, Repeat2, X } from 'lucide-react';
import type { Notif, NotifAction, NotifTone } from '../utils/notifications';
import { tr, trf } from '../i18n';

const TONE: Record<NotifTone, { dot: string; icon: string }> = {
  red: { dot: 'bg-rose-500', icon: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300' },
  amber: { dot: 'bg-amber-500', icon: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' },
  blue: { dot: 'bg-[#0046FF]', icon: 'bg-blue-50 text-[#0046FF] dark:bg-blue-950/50 dark:text-blue-300' },
  green: { dot: 'bg-emerald-500', icon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300' },
  violet: { dot: 'bg-violet-500', icon: 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300' },
};

const iconFor = (n: Notif) => {
  if (n.action?.type === 'start') return <Play className="w-4 h-4" />;
  if (n.id.startsWith('rep-')) return <Repeat2 className="w-4 h-4" />;
  if (n.tone === 'red') return <AlertTriangle className="w-4 h-4" />;
  if (n.tone === 'green') return <CheckCircle2 className="w-4 h-4" />;
  if (n.action?.type === 'plan') return <CalendarCheck className="w-4 h-4" />;
  if (n.action?.type === 'coaching') return n.tone === 'amber' ? <Clock className="w-4 h-4" /> : <HeartHandshake className="w-4 h-4" />;
  return <Bell className="w-4 h-4" />;
};

/** Bell in the header: what this person should act on today. Also a short summary once a day. */
export const NotificationBell: React.FC<{ items: Notif[]; userKey: string; userName: string; onAction: (a: NotifAction) => void }> = ({ items, userKey, userName, onAction }) => {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const urgent = items.filter((i) => i.urgent).length;

  // once a day: a small summary under the bell
  useEffect(() => {
    if (!items.length || !userKey) return;
    const key = `engosoft-notif-${userKey}-${new Date().toDateString()}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    setToast(true);
    const id = window.setTimeout(() => setToast(false), 9000);
    return () => window.clearTimeout(id);
  }, [items.length, userKey]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => wrap.current && !wrap.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const groups = items.reduce<Array<{ name: string; rows: Notif[] }>>((acc, n) => {
    const g = acc.find((x) => x.name === n.group);
    if (g) g.rows.push(n);
    else acc.push({ name: n.group, rows: [n] });
    return acc;
  }, []);
  const red = items.filter((i) => i.tone === 'red').length;
  const planLeft = items.filter((i) => i.action?.type === 'start').length;
  const summary = [
    planLeft ? trf('{0} موظف في خطة النهارده', [planLeft]) : '',
    red ? trf('{0} حاجة متأخرة', [red]) : '',
    !planLeft && !red && urgent ? trf('{0} حاجة محتاجة منك', [urgent]) : '',
  ].filter(Boolean).join(' · ');

  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setToast(false);
        }}
        aria-label={trf('الإشعارات ({0})', [urgent])}
        aria-expanded={open}
        title={tr('الإشعارات')}
        className="relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-2xl bg-white/90 dark:bg-[#171E31] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 shadow-xs hover:shadow transition-all"
      >
        <Bell className={`w-4 h-4 ${urgent ? 'origin-top animate-[bell_1.2s_ease-in-out_2]' : ''}`} />
        {urgent > 0 && (
          <span className="absolute -top-1.5 -end-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[11px] font-extrabold font-num flex items-center justify-center ring-2 ring-white dark:ring-[#0D1220]">
            {urgent > 99 ? '99+' : urgent}
          </span>
        )}
      </button>

      {toast && !open && summary && (
        <div role="status" className="absolute top-12 left-0 max-lg:fixed max-lg:top-16 max-lg:left-4 z-50 w-[min(300px,calc(100vw-2rem))] p-3.5 rounded-2xl bg-[#0F172A] text-white shadow-2xl animate-pop-in" dir="rtl">
          <div className="flex items-start gap-2.5">
            <Bell className="w-4 h-4 mt-0.5 shrink-0 text-amber-300" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-extrabold">{trf('صباح الخير {0} 👋', [userName.split(' ')[0]])}</div>
              <div className="text-xs font-semibold text-white/80 mt-0.5">{summary}</div>
              <button type="button" onClick={() => { setOpen(true); setToast(false); }} className="mt-2 text-xs font-extrabold text-amber-300 hover:underline">
                {tr('اعرض التفاصيل')}
              </button>
            </div>
            <button type="button" onClick={() => setToast(false)} aria-label={tr('إغلاق')} className="text-white/60 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="absolute top-12 left-0 max-lg:fixed max-lg:top-16 max-lg:left-4 z-50 w-[min(380px,calc(100vw-2rem))] rounded-3xl bg-white dark:bg-[#121829] border border-slate-200 dark:border-slate-800 shadow-[0_24px_60px_-16px_rgba(15,23,42,0.35)] overflow-hidden animate-pop-in" dir="rtl">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <div className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr('الإشعارات')}</div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{summary || tr('مفيش حاجة محتاجة منك دلوقتي 👏')}</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={tr('إغلاق')} className="w-8 h-8 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto combo-scroll">
            {!items.length && (
              <div className="py-10 text-center text-sm font-bold text-slate-500">
                <CheckCircle2 className="w-9 h-9 mx-auto mb-2 text-emerald-500" />
                {tr('كله تمام — مفيش حاجة النهارده.')}
              </div>
            )}
            {groups.map((g) => (
              <div key={g.name} className="py-2">
                <div className="px-5 py-1.5 text-[11px] font-extrabold text-slate-500 dark:text-slate-400">{g.name}</div>
                {g.rows.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    disabled={!n.action}
                    onClick={() => {
                      if (n.action) onAction(n.action);
                      setOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-5 py-2.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 disabled:cursor-default"
                  >
                    <span className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${TONE[n.tone].icon}`}>{iconFor(n)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-extrabold text-[#0F172A] dark:text-white line-clamp-2" title={n.title}>{n.title}</span>
                      {n.sub && <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">{n.sub}</span>}
                    </span>
                    {n.action && (
                      <span className="shrink-0 text-[11px] font-extrabold text-[#0046FF] dark:text-blue-300 inline-flex items-center">
                        {n.action.type === 'start' ? tr('ابدأ') : tr('افتح')}
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
