import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Maximize2, Minimize2, Minus, Settings2, ShieldAlert, Trophy, Users, X } from 'lucide-react';
import type { AppConfig, EvaluationSubmission } from '../types';
import {
  NO_TEAM,
  buildTeamDetail,
  buildTeamSummaries,
  periodRanges,
  type PeriodKey,
  type Range,
  type TeamSummary,
} from '../utils/teams';
import { formatDateRange, formatLatinNumber } from '../utils/format';
import { salesAgents } from '../utils/people';
import { AgentDetailModal, pctTone } from './AgentDetailModal';
import { tr, trf } from '../i18n';

interface TeamsViewProps {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
}

const pct = (v: number) => `${formatLatinNumber(Math.round(v))}%`;
const teamLabel = (t: { id: string; name: string }) => (t.id === NO_TEAM ? tr('من غير تيم') : trf('تيم {0}', [t.name]));

const DeltaChip: React.FC<{ delta: number | null; suffix?: string }> = ({ delta, suffix }) => {
  if (delta === null) return <span className="text-[11px] text-slate-400">—</span>;
  const d = Math.round(delta);
  const tone =
    d > 0
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
      : d < 0
        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300';
  const Icon = d > 0 ? ArrowUp : d < 0 ? ArrowDown : Minus;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold whitespace-nowrap ${tone}`}
      title={tr('الفرق في متوسط الدقة عن الفترة اللي قبلها')}
    >
      <Icon className="w-3 h-3" />
      <span className="font-num" dir="ltr">{Math.abs(d)}%</span>
      {suffix && <span>{suffix}</span>}
    </span>
  );
};

const Avatar: React.FC<{ name: string; color: string; size?: number }> = ({ name, color, size = 42 }) => (
  <div
    className="rounded-full text-white flex items-center justify-center font-extrabold shrink-0"
    style={{ background: color, width: size, height: size, fontSize: size * 0.4 }}
  >
    {name.trim().charAt(0) || '؟'}
  </div>
);

const Stat: React.FC<{ label: string; value: string; tone?: string }> = ({ label, value, tone }) => (
  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5 min-w-0">
    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 leading-tight whitespace-nowrap">{label}</div>
    <div className={`font-num text-lg font-extrabold mt-0.5 ${tone || 'text-[#0F172A] dark:text-white'}`}>{value}</div>
  </div>
);

type SortKey = 'name' | 'agentsNow' | 'evals' | 'avgAccuracy' | 'passRate' | 'autoFails' | 'delta';

export const TeamsView: React.FC<TeamsViewProps> = ({ config, evaluations }) => {
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [custom, setCustom] = useState<Range>({ from: '', to: '' });
  const [sortKey, setSortKey] = useState<SortKey>('avgAccuracy');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [openTeam, setOpenTeam] = useState<string | null>(null);

  const ranges = useMemo(() => periodRanges(period, custom), [period, custom]);
  const teams = useMemo(
    () => buildTeamSummaries(evaluations, config, ranges.cur, ranges.prev),
    [evaluations, config, ranges],
  );
  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...teams].sort((a, b) => {
      if (sortKey === 'name') return dir * teamLabel(a).localeCompare(teamLabel(b), 'ar');
      const va = (a[sortKey] ?? -Infinity) as number;
      const vb = (b[sortKey] ?? -Infinity) as number;
      return dir * (va - vb);
    });
  }, [teams, sortKey, sortDir]);

  const leaders = config.teamLeaders || [];
  const unassignedAgents = salesAgents(config).filter((a) => a.active !== false && !leaders.some((t) => t.id === a.teamLeaderId));

  const periods: Array<{ id: PeriodKey; label: string }> = [
    { id: 'month', label: tr('الشهر ده') },
    { id: '4w', label: tr('آخر 4 أسابيع') },
    { id: '3m', label: tr('آخر 3 شهور') },
    { id: 'custom', label: tr('من — إلى') },
  ];

  const onSort = (key: SortKey) => {
    if (key === sortKey) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : key === 'autoFails' ? 'asc' : 'desc');
    }
  };

  const th = (key: SortKey, label: string) => (
    <th className="px-4 py-3 text-start">
      <button
        type="button"
        onClick={() => onSort(key)}
        className={`text-[11px] font-extrabold whitespace-nowrap ${sortKey === key ? 'text-[#0046FF] dark:text-sky-300' : 'text-slate-500 dark:text-slate-400'}`}
      >
        {label} {sortKey === key ? (sortDir === 'asc' ? '▲' : '▼') : ''}
      </button>
    </th>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] dark:text-white">{tr('أداء الفرق')}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr('أرقام كل تيم ليدر وفريقه')} ·{' '}
            <span className="font-num" dir="ltr">
              {formatDateRange(ranges.cur.from, ranges.cur.to)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {periods.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border transition-colors ${
                period === p.id
                  ? 'bg-[#0046FF] text-white border-[#0046FF]'
                  : 'bg-white dark:bg-[#171E31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#0046FF]'
              }`}
            >
              {p.label}
            </button>
          ))}
          {period === 'custom' && (
            <div className="flex items-center gap-1.5" dir="ltr">
              <input
                type="date"
                value={custom.from}
                onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))}
                aria-label={tr('من')}
                className="h-[38px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171E31] text-xs font-num dark:text-white"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={custom.to}
                onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
                aria-label={tr('إلى')}
                className="h-[38px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#171E31] text-xs font-num dark:text-white"
              />
            </div>
          )}
        </div>
      </div>

      {leaders.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 p-10 text-center">
          <Users className="w-10 h-10 mx-auto text-slate-300" />
          <p className="mt-3 font-bold text-[#0F172A] dark:text-white">{tr('لسه مفيش تيم ليدرز متسجّلين.')}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr('ضيفهم من لوحة الإدارة ← التيم ليدرز، وحدد لكل موظف التيم بتاعه.')}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sorted.map((t) => (
              <TeamCard key={t.id} team={t} config={config} onOpen={() => setOpenTeam(t.id)} />
            ))}
          </div>

          <div className="rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 shadow-[0_10px_30px_rgba(20,29,64,0.05)] overflow-hidden">
            <div className="px-5 pt-5 pb-2 flex items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr('مقارنة الفرق')}</h2>
              {unassignedAgents.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 px-2.5 py-1 rounded-lg">
                  <Settings2 className="w-3.5 h-3.5" />
                  {trf('{0} موظف من غير تيم', [unassignedAgents.length])}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {th('name', tr('التيم'))}
                    {th('agentsNow', tr('الموظفين'))}
                    {th('evals', tr('التقييمات'))}
                    {th('avgAccuracy', tr('متوسط الدقة'))}
                    {th('passRate', tr('نسبة Pass'))}
                    {th('autoFails', 'Auto-fail')}
                    {th('delta', tr('الاتجاه'))}
                    <th className="px-4 py-3 text-start text-[11px] font-extrabold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {tr('أكتر بند واقع')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setOpenTeam(t.id)}
                      className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: t.color }} />
                          <span className="font-bold text-[#0F172A] dark:text-white whitespace-nowrap">{teamLabel(t)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-num">{t.agentsNow}</td>
                      <td className="px-4 py-3 font-num">{t.evals}</td>
                      <td className={`px-4 py-3 font-num font-bold ${t.evals ? pctTone(t.avgAccuracy, config) : 'text-slate-400'}`}>
                        {t.evals ? pct(t.avgAccuracy) : '—'}
                      </td>
                      <td className="px-4 py-3 font-num">{t.evals ? pct(t.passRate) : '—'}</td>
                      <td className={`px-4 py-3 font-num font-bold ${t.autoFails ? 'text-[#DC2626]' : 'text-slate-400'}`}>{t.autoFails}</td>
                      <td className="px-4 py-3"><DeltaChip delta={t.delta} /></td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-xs">{t.topAttribute ? tr(t.topAttribute) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="m-4 px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-[#1D4ED8] dark:text-sky-300 text-xs font-bold">
              ⓘ {tr('كل تقييم بيتحسب على التيم اللي كان فيه الموظف وقت التقييم — لو موظف اتنقل، أرقام تيمه القديم ما بتتغيرش.')}
            </p>
          </div>
        </>
      )}

      {openTeam && (
        <TeamDetailModal
          teamId={openTeam}
          config={config}
          evaluations={evaluations}
          ranges={ranges}
          onClose={() => setOpenTeam(null)}
        />
      )}
    </div>
  );
};

const TeamCard: React.FC<{ team: TeamSummary; config: AppConfig; onOpen: () => void }> = ({ team, config, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="text-start rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 shadow-[0_10px_30px_rgba(20,29,64,0.05)] p-5 hover:border-[#0046FF]/50 hover:-translate-y-0.5 transition-all"
  >
    <div className="flex items-center gap-3">
      <Avatar name={team.id === NO_TEAM ? '؟' : team.name} color={team.color} />
      <div className="min-w-0 flex-1">
        <h3 className="font-extrabold text-[#0F172A] dark:text-white truncate">{teamLabel(team)}</h3>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {trf('{0} موظفين · {1} تقييم', [team.agentsNow, team.evals])}
        </p>
      </div>
      <DeltaChip delta={team.delta} />
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
      <Stat label={tr('الدقة')} value={team.evals ? pct(team.avgAccuracy) : '—'} tone={team.evals ? pctTone(team.avgAccuracy, config) : undefined} />
      <Stat label={tr('نسبة Pass')} value={team.evals ? pct(team.passRate) : '—'} />
      <Stat label="Auto-fail" value={String(team.autoFails)} tone={team.autoFails ? 'text-[#DC2626]' : undefined} />
      <Stat label={tr('التقييمات')} value={String(team.evals)} />
    </div>
    <div className="h-2 mt-4 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${team.evals ? team.avgAccuracy : 0}%`, background: team.color }} />
    </div>
  </button>
);

const TeamDetailModal: React.FC<{
  teamId: string;
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  ranges: { cur: Range; prev: Range };
  onClose: () => void;
}> = ({ teamId, config, evaluations, ranges, onClose }) => {
  const [agent, setAgent] = useState<string | null>(null);
  const [maximized, setMaximized] = useState(false);
  const detail = useMemo(
    () => buildTeamDetail(teamId, evaluations, config, ranges.cur, ranges.prev),
    [teamId, evaluations, config, ranges],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !agent) onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose, agent]);

  if (!detail) return null;
  const { summary } = detail;
  const maxErr = Math.max(1, ...detail.topErrors.map((e) => e.count));

  const modal = (
    <div className={`no-print fixed inset-0 z-[60] flex items-center justify-center ${maximized ? 'p-2 sm:p-3' : 'p-3 sm:p-6'}`} role="dialog" aria-modal="true" aria-label={teamLabel(summary)}>
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className={`relative w-full ${maximized ? 'max-w-none h-full max-h-none' : 'max-w-5xl max-h-[88vh]'} flex flex-col transition-all duration-300 rounded-3xl bg-[#F7F8FC] dark:bg-[#121829] shadow-[0_30px_80px_rgba(15,23,42,0.35)] border border-white/70 dark:border-slate-800 overflow-hidden animate-pop-in`}>
        <div className="bg-white dark:bg-[#171E31] px-5 sm:px-7 py-5 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3.5">
          <Avatar name={summary.id === NO_TEAM ? '؟' : summary.name} color={summary.color} size={48} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] dark:text-white truncate">{teamLabel(summary)}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {trf('{0} موظفين · {1} تقييم', [summary.agentsNow, summary.evals])} ·{' '}
              <span className="font-num" dir="ltr">{formatDateRange(ranges.cur.from, ranges.cur.to)}</span>
            </p>
          </div>
          <DeltaChip delta={summary.delta} suffix={tr('عن الفترة اللي قبلها')} />
          <div className="shrink-0 flex items-center gap-0.5 p-1 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors"
              aria-label={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')}
              title={maximized ? tr('تصغير النافذة') : tr('تكبير النافذة')}
            >
              {maximized ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-white transition-colors"
              aria-label={tr('إغلاق النافذة')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 sm:p-7 space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label={tr('متوسط الدقة')} value={summary.evals ? pct(summary.avgAccuracy) : '—'} tone={summary.evals ? pctTone(summary.avgAccuracy, config) : undefined}
              sub={trf('متوسط الشركة {0}', [pct(detail.companyAvg)])} />
            <Kpi label={tr('نسبة Pass')} value={summary.evals ? pct(summary.passRate) : '—'} />
            <Kpi label="Auto-fail" value={String(summary.autoFails)} tone={summary.autoFails ? 'text-[#DC2626]' : undefined} icon={<ShieldAlert className="w-4 h-4" />} />
            <Kpi label={tr('ترتيبه بين الفرق')} value={detail.rank ? `${detail.rank} / ${detail.rankedCount}` : '—'} icon={<Trophy className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4">
            <div className="rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 overflow-hidden">
              <h3 className="px-5 pt-4 pb-2 font-extrabold text-[#0F172A] dark:text-white">{tr('الموظفين')}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-2.5 text-start">{tr('الموظف')}</th>
                      <th className="px-3 py-2.5 text-start">{tr('التقييمات')}</th>
                      <th className="px-3 py-2.5 text-start">{tr('الدقة')}</th>
                      <th className="px-3 py-2.5 text-start">Pass</th>
                      <th className="px-3 py-2.5 text-start">Auto-fail</th>
                      <th className="px-3 py-2.5 text-start">{tr('الاتجاه')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.agents.map((a) => (
                      <tr
                        key={a.name}
                        onClick={() => a.evals && setAgent(a.name)}
                        className={`border-b border-slate-100 dark:border-slate-800/70 ${a.evals ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40' : 'opacity-60'}`}
                      >
                        <td className="px-4 py-2.5 font-bold text-[#0F172A] dark:text-white whitespace-nowrap">{a.name}</td>
                        <td className="px-3 py-2.5 font-num">{a.evals}</td>
                        <td className={`px-3 py-2.5 font-num font-bold ${a.evals ? pctTone(a.avgAccuracy, config) : 'text-slate-400'}`}>{a.evals ? pct(a.avgAccuracy) : '—'}</td>
                        <td className="px-3 py-2.5 font-num">{a.evals ? pct(a.passRate) : '—'}</td>
                        <td className={`px-3 py-2.5 font-num ${a.autoFails ? 'text-[#DC2626] font-bold' : 'text-slate-400'}`}>{a.autoFails}</td>
                        <td className="px-3 py-2.5"><DeltaChip delta={a.delta} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 p-5">
                <h3 className="font-extrabold text-[#0F172A] dark:text-white mb-3">{tr('أكتر البنود اللي الفريق بيوقع فيها')}</h3>
                {detail.topErrors.length === 0 ? (
                  <p className="text-sm text-slate-500">{tr('مفيش أخطاء في الفترة دي.')}</p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.topErrors.map((e) => (
                      <div key={e.name} className="flex items-center gap-3 text-xs font-bold">
                        <span className="w-36 shrink-0 truncate text-slate-700 dark:text-slate-200" title={tr(e.name)}>{tr(e.name)}</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${(e.count / maxErr) * 100}%`, background: summary.color }} />
                        </div>
                        <span className="font-num w-6 text-end text-[#0F172A] dark:text-white">{e.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 p-5">
                <h3 className="font-extrabold text-[#0F172A] dark:text-white">{tr('متوسط الدقة أسبوع بأسبوع')}</h3>
                {detail.weekly.length === 0 ? (
                  <p className="text-sm text-slate-500 mt-3">—</p>
                ) : (
                  <div className="flex items-end gap-2 h-28 mt-4" dir="ltr">
                    {detail.weekly.map((w) => (
                      <div key={w.week} className="flex-1 flex flex-col items-center gap-1 min-w-0 h-full justify-end" title={trf('{0} تقييم', [w.evals])}>
                        <span className="font-num text-[10px] font-bold text-slate-600 dark:text-slate-300">{pct(w.avgAccuracy)}</span>
                        <div className="w-full rounded-t-lg" style={{ height: `${Math.max(6, w.avgAccuracy) * 0.7}%`, background: summary.color, opacity: 0.85 }} />
                        <span className="font-num text-[10px] text-slate-400">{w.week}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {agent && <AgentDetailModal agentName={agent} config={config} evaluations={evaluations} onClose={() => setAgent(null)} />}
    </div>
  );
  return createPortal(modal, document.body);
};

const Kpi: React.FC<{ label: string; value: string; sub?: string; tone?: string; icon?: React.ReactNode }> = ({ label, value, sub, tone, icon }) => (
  <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 px-4 py-3.5">
    <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
      <span>{label}</span>
      {icon && <span className="text-slate-400">{icon}</span>}
    </div>
    <div className={`font-num text-2xl font-extrabold mt-1 ${tone || 'text-[#0F172A] dark:text-white'}`}><span dir="ltr">{value}</span></div>
    {sub && <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{sub}</div>}
  </div>
);

/** Team pills shown above Overview / Error Analysis / Pareto. Hidden until team leaders exist. */
export const TeamFilterBar: React.FC<{ config: AppConfig; value: string; onChange: (id: string) => void }> = ({ config, value, onChange }) => {
  const leaders = config.teamLeaders || [];
  if (leaders.length === 0) return null;
  const pill = (id: string, label: string, color?: string) => (
    <button
      key={id || 'all'}
      type="button"
      onClick={() => onChange(id)}
      className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold border inline-flex items-center gap-2 transition-colors ${
        value === id
          ? 'bg-[#0046FF] text-white border-[#0046FF]'
          : 'bg-white dark:bg-[#171E31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#0046FF]'
      }`}
    >
      {color && <span className="w-2 h-2 rounded-full" style={{ background: value === id ? '#fff' : color }} />}
      {label}
    </button>
  );
  return (
    <div className="no-print flex flex-wrap items-center gap-2" role="group" aria-label={tr('فلتر التيم')}>
      <Users className="w-4 h-4 text-slate-400" />
      {pill('', tr('كل الفرق'))}
      {leaders.map((t, i) => pill(t.id, trf('تيم {0}', [t.name]), ['#0046FF', '#0D9488', '#7C3AED', '#DB2777', '#EA580C', '#0284C7', '#65A30D', '#CA8A04'][i % 8]))}
    </div>
  );
};
