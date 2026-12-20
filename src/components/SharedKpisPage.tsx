import React, { useEffect, useState } from 'react';
import { CalendarDays, Eye, Info, Target } from 'lucide-react';
import { fetchPublicKpis } from '../services/sheetService';
import type { KpiId, MonthScore, PeriodScore } from '../utils/kpis';
import { KpiMap, KpiOverview, MonthCard, Note, PeriodCard } from './KpisView';
import { tr } from '../i18n';

export interface PublicKpis {
  periods: Array<{ id: string; label: string; months: string[] }>;
  periodId: string;
  weights: Record<KpiId, number>;
  expiresAt?: string;
  months: MonthScore[];
  period: PeriodScore[];
}

/** The page behind the "link for HR": KPIs only, read-only, nothing else of the system. */
export const SharedKpisPage: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<PublicKpis | null>(null);
  const [period, setPeriod] = useState<string>('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', Boolean(dark));
    document.documentElement.setAttribute('dir', 'rtl');
    document.title = 'Engosoft · QA KPIs';
  }, []);
  useEffect(() => {
    setLoading(true);
    fetchPublicKpis(token, period || undefined)
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [token, period]);

  const isMonth = data ? data.months.length > 0 || (data.period.length === 0 && (data.periods.find((p) => p.id === data.periodId)?.months.length ?? 1) === 1) : true;
  const rows = data ? (isMonth ? data.months : data.period).filter((x) => x.target > 0 || x.done > 0 || x.coaching.required > 0) : [];
  const inProgress = isMonth && data?.months[0]?.inProgress;

  return (
    <div className="min-h-screen bg-[#EEF0FA] dark:bg-[#0D1220] text-[#0F172A] dark:text-slate-100" dir="rtl">
      <header className="bg-[#0046FF] login-head">
        <div className="max-w-6xl mx-auto px-5 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <img src="/brand/engosoft-logo-dark.png" alt="Engosoft" className="w-[130px] h-auto select-none" draggable={false} />
            <div className="text-white">
              <h1 className="text-lg md:text-xl font-extrabold flex items-center gap-2">
                <Target className="w-5 h-5" />
                {tr('KPIs — فريق الجودة')}
              </h1>
              <p className="text-xs font-semibold text-white/80 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                {tr('عرض للقراءة فقط')}
                {data?.expiresAt ? ` · ${tr('اللينك شغال لحد')} ${new Date(data.expiresAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
              </p>
            </div>
          </div>
          {data && (
            <label className="flex items-center gap-2 text-xs font-bold text-white/90">
              <CalendarDays className="w-4 h-4" />
              <select value={data.periodId} onChange={(e) => setPeriod(e.target.value)} className="min-h-[40px] px-3 rounded-xl bg-white text-[#0F172A] text-sm font-extrabold">
                <optgroup label={tr('شهر')}>
                  {data.periods.filter((p) => p.months.length === 1).map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </optgroup>
                <optgroup label={tr('Appraisal')}>
                  {data.periods.filter((p) => p.months.length > 1).map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </optgroup>
              </select>
            </label>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 md:px-5 py-6 space-y-6">
        {error ? (
          <div className="mt-16 max-w-md mx-auto p-6 rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 text-center text-sm font-bold text-rose-700 dark:text-rose-300">{error}</div>
        ) : !data ? (
          <div className="py-24 flex justify-center">
            <div className="w-10 h-10 rounded-full border-4 border-[#0046FF]/20 border-t-[#0046FF] animate-spin" />
          </div>
        ) : (
          <div className={`space-y-6 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {inProgress && <Note>{tr('الشهر لسه ماخلصش: التوزيع بيتحسب على الأيام اللي خلصت لحد امبارح، والـ Fulfillment هيكمل يطلع لآخر الشهر.')}</Note>}
            <KpiMap w={data.weights} />
            {rows.length > 1 && <KpiOverview rows={rows} w={data.weights} />}
            {rows.length === 0 ? (
              <div className="p-10 rounded-3xl bg-white dark:bg-[#171E31] text-center text-sm font-bold text-slate-500">{tr('مفيش بيانات للفترة دي.')}</div>
            ) : isMonth ? (
              (rows as MonthScore[]).map((m) => <MonthCard key={m.qa} m={m} w={data.weights} />)
            ) : (
              (rows as PeriodScore[]).map((p) => <PeriodCard key={p.qa} p={p} w={data.weights} />)
            )}
            <p className="flex items-start gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {tr('كل KPI أقصاه 100%. لو KPI مالوش بيانات في الفترة بيبقى N/A ووزنه بيتوزّع على الباقي. التارجت = مجموع تارجت الموظفين المتعيّنين لكل كوالتي بعد خصم الأجازات. الكوتشينج لازم يتعمل خلال 72 ساعة شغل من التقييم.')}
            </p>
          </div>
        )}
      </main>
    </div>
  );
};

/** /share/kpis/<token> on the server, #/share/kpis/<token> in the demo */
export function shareTokenFromUrl(): string | null {
  const m = (window.location.pathname + window.location.hash).match(/\/share\/kpis\/([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : null;
}
