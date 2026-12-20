import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  LayoutList,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type { AgentTarget, EvaluationSubmission, QATarget, TeamLeader } from '../types';
import {
  agentProgress,
  autoSplit,
  groupByQa,
  monthElapsed,
  monthWeeks,
  type AgentProgress,
  type AgentStatus,
  type WeekState, weekRange } from '../utils/agentTargets';
import { formatDateShort, formatLatinNumber, formatMonthYear, getTodayDateInput } from '../utils/format';
import { tr, trf } from '../i18n';
import { shortName } from './AgentPerformanceCharts';
import { DEFAULT_WORK_DAYS, effectiveTargets } from '../utils/targets';

/**
 * Admin → Agent Targets: monthly/weekly target tracking per agent.
 * Edits go to the admin draft (saved with the panel's "Save Changes" button).
 */

interface AgentTargetsPanelProps {
  agents: AgentTarget[];
  qaMembers: QATarget[];
  teamLeaders: TeamLeader[];
  evaluations: EvaluationSubmission[];
  onChange: (next: AgentTarget[]) => void;
  /** work days (0 = Sun) — leave days are taken out of the targets */
  workDays?: number[];
}

type StatusFilter = 'all' | AgentStatus;
type ViewMode = 'list' | 'grouped';

const STATUS_STYLE: Record<AgentStatus, string> = {
  'on-track': 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  behind: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  done: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  paused: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  'no-target': 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700',
};
const WEEK_STYLE: Record<WeekState, string> = {
  done: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  'in-progress': 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  missed: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  upcoming: 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500',
};
const BAR_COLOR: Record<AgentStatus, string> = {
  'on-track': 'bg-[#16A34A]',
  behind: 'bg-[#DC2626]',
  done: 'bg-[#2563EB]',
  paused: 'bg-slate-300',
  'no-target': 'bg-slate-300',
};

const statusLabel = (p: AgentProgress) =>
  p.status === 'behind'
    ? trf('متأخر {0} تقييمات', [formatLatinNumber(p.deficit)])
    : p.status === 'on-track'
      ? tr('ماشي تمام')
      : p.status === 'done'
        ? tr('مكتمل')
        : p.status === 'paused'
          ? tr('موقوف')
          : tr('بدون تارجت');

const emptyAgent = (qa: string): AgentTarget => ({
  id: `agent-${Date.now()}`,
  name: '',
  email: '',
  qaOwner: qa,
  monthlyTarget: 40,
  weeklyTargets: autoSplit(40),
  notes: '',
  active: true,
});

export const AgentTargetsPanel: React.FC<AgentTargetsPanelProps> = ({ agents, qaMembers, teamLeaders, evaluations, onChange, workDays = DEFAULT_WORK_DAYS }) => {
  const [search, setSearch] = useState('');
  const [qaFilter, setQaFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [view, setView] = useState<ViewMode>('list');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ agent: AgentTarget; isNew: boolean } | null>(null);
  const [bulkTarget, setBulkTarget] = useState('');
  const [bulkQa, setBulkQa] = useState('');
  const [bulkTeam, setBulkTeam] = useState('');
  const teamNameOf = (id?: string) => teamLeaders.find((t) => t.id === id)?.name || '';

  const progress = useMemo(() => agents.map((a) => agentProgress(a, evaluations, new Date(), workDays)), [agents, evaluations, workDays]);
  const active = progress.filter((p) => p.active);
  const monthTarget = active.reduce((s, p) => s + p.target, 0);
  const monthDone = active.reduce((s, p) => s + p.monthDone, 0);
  const expected = Math.floor(monthTarget * monthElapsed());
  const behind = active.filter((p) => p.status === 'behind');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const order: Record<AgentStatus, number> = { behind: 0, 'on-track': 1, 'no-target': 2, done: 3, paused: 4 };
    return progress
      .filter((p) => !q || p.agent.name.toLowerCase().includes(q) || (p.agent.qaOwner || '').toLowerCase().includes(q))
      .filter((p) => qaFilter === 'all' || p.agent.qaOwner === qaFilter)
      .filter((p) => statusFilter === 'all' || p.status === statusFilter)
      .sort((a, b) => order[a.status] - order[b.status] || a.agent.name.localeCompare(b.agent.name));
  }, [progress, search, qaFilter, statusFilter]);

  const patchAgents = (ids: Set<string>, patch: (a: AgentTarget) => AgentTarget) =>
    onChange(agents.map((a) => (ids.has(a.id) ? patch(a) : a)));

  const toggleSel = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const chip = (on: boolean) =>
    `min-h-[36px] px-3.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
      on
        ? 'bg-[#2563EB] text-white border-[#2563EB]'
        : 'bg-white dark:bg-[#171E31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#2563EB]'
    }`;

  // ------------------------------------------------------------------ row
  const renderRow = (p: AgentProgress, compact = false) => {
    const pct = p.target ? Math.min(100, (p.monthDone / p.target) * 100) : 0;
    const sel = selected.has(p.agent.id);
    return (
      <div
        key={p.agent.id}
        className={`grid items-center gap-3 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800/70 hover:bg-[#EEF0FA]/50 dark:hover:bg-slate-800/40 cursor-pointer ${
          compact
            ? 'grid-cols-[minmax(160px,2fr)_70px_minmax(140px,2fr)_auto_auto]'
            : 'grid-cols-[24px_minmax(180px,2fr)_70px_minmax(150px,2fr)_auto_auto_28px]'
        } ${p.active ? '' : 'opacity-55'}`}
        onClick={() => setEditing({ agent: p.agent, isNew: false })}
      >
        {!compact && (
          <input
            type="checkbox"
            checked={sel}
            onClick={(e) => e.stopPropagation()}
            onChange={() => toggleSel(p.agent.id)}
            className="w-4 h-4 accent-[#2563EB]"
            aria-label={p.agent.name}
          />
        )}
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 shrink-0 rounded-full bg-[#EEF0FA] dark:bg-slate-800 text-[#2563EB] dark:text-blue-300 flex items-center justify-center text-sm font-extrabold">
            {p.agent.name.trim().charAt(0) || '?'}
          </span>
          <div className="min-w-0">
            <div dir="auto" className="font-bold text-sm text-[#0F172A] dark:text-white truncate" title={p.agent.name}>{p.agent.name || '—'}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {p.active
                ? !compact &&
                  `${teamNameOf(p.agent.teamLeaderId) ? `${trf('تيم {0}', [teamNameOf(p.agent.teamLeaderId)])} · ` : ''}${tr('مسؤول الجودة')}: ${p.agent.qaOwner || '—'}`
                : `${tr('موقوف')}${p.agent.pausedSince ? ` · ${formatDateShort(p.agent.pausedSince)}` : ''}${p.agent.pausedReason ? ` · ${p.agent.pausedReason}` : ''}`}
              {p.active && p.agent.notes && <span className="text-amber-600 dark:text-amber-400"> · {p.agent.notes}</span>}
            </div>
          </div>
        </div>
        <div className="text-center" title={p.leaveDays ? trf('أجازة {0} يوم — التارجت الأصلي {1}', [p.leaveDays, p.baseTarget]) : undefined}>
          <div className="font-num text-sm font-extrabold text-[#0F172A] dark:text-white">{p.active ? p.target : '—'}</div>
          {p.active && p.leaveDays > 0 && (
            <div className="text-[10px] font-bold text-teal-700 dark:text-teal-300 whitespace-nowrap">🌴 <span className="font-num line-through opacity-70">{p.baseTarget}</span></div>
          )}
        </div>
        <div>
          <div className="flex justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1" dir="ltr">
            <span className="font-num">{p.active ? `${p.monthDone} / ${p.target}` : tr('متوقف')}</span>
            {p.active && p.target > 0 && <span className="font-num">{Math.round(pct)}%</span>}
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" dir="ltr">
            <div className={`h-full rounded-full ${BAR_COLOR[p.status]}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="flex gap-1.5">
          {p.weeks.map((w) => (
            <span
              key={w.label}
              title={`${trf('الأسبوع {0}', [w.label.slice(1)])}: ${weekRange(w)}`}
              className={`w-[46px] text-center rounded-lg py-1 text-[10px] font-extrabold leading-tight ${p.active ? WEEK_STYLE[w.state] : WEEK_STYLE.upcoming}`}
            >
              {w.label}
              {!compact && p.active && <span className="block font-num text-[9px] opacity-85">{w.done}/{w.target}</span>}
            </span>
          ))}
        </div>
        <span className={`justify-self-start px-2.5 py-1 rounded-full border text-[11px] font-extrabold whitespace-nowrap ${STATUS_STYLE[p.status]}`}>
          {statusLabel(p)}
        </span>
        {!compact && <span className="text-slate-400 text-lg leading-none text-center">⋯</span>}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#171E31] rounded-2xl p-5 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">{tr('الموظفين النشطين')}</div>
          <div className="mt-1.5 font-num text-2xl font-extrabold text-[#0F172A] dark:text-white">{active.length}</div>
          {progress.length > active.length && (
            <div className="text-[11px] text-slate-500 mt-0.5">{trf('+ {0} موقوف', [progress.length - active.length])}</div>
          )}
        </div>
        <div className="bg-white dark:bg-[#171E31] rounded-2xl p-5 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">{tr('تقييمات الشهر')}</div>
          <div className="mt-1.5 font-num text-2xl font-extrabold text-[#0F172A] dark:text-white" dir="ltr">
            {monthDone} <span className="text-base text-slate-400">/ {monthTarget}</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" dir="ltr">
            <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${monthTarget ? Math.min(100, (monthDone / monthTarget) * 100) : 0}%` }} />
          </div>
        </div>
        <div className="bg-white dark:bg-[#171E31] rounded-2xl p-5 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">{tr('المعدل المفروض لحد النهارده')}</div>
          <div className="mt-1.5 font-num text-2xl font-extrabold text-[#0F172A] dark:text-white">{expected}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">{trf('عدّى {0}% من أيام الشهر', [Math.round(monthElapsed() * 100)])}</div>
        </div>
        <div className="bg-white dark:bg-[#171E31] rounded-2xl p-5 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">{tr('متأخرين عن المعدل')}</div>
          <div className={`mt-1.5 font-num text-2xl font-extrabold ${behind.length ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>{behind.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2" title={behind.map((b) => b.agent.name).join(' · ')}>{behind.map((b) => shortName(b.agent.name)).join(' · ') || tr('كله ماشي تمام')}</div>
        </div>
      </div>

      <section className="bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr('ابحث عن موظف...')}
                className="w-full min-h-[40px] ps-9 pe-3 rounded-xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
            <select
              value={qaFilter}
              onChange={(e) => setQaFilter(e.target.value)}
              className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              <option value="all">{tr('مسؤول الجودة: الكل')}</option>
              {qaMembers.map((q) => (
                <option key={q.id} value={q.name}>
                  {q.name}
                </option>
              ))}
            </select>
            {(
              [
                ['all', tr('الكل')],
                ['on-track', tr('ماشي تمام')],
                ['behind', tr('متأخر')],
                ['done', tr('مكتمل')],
                ['paused', tr('موقوف')],
              ] as Array<[StatusFilter, string]>
            ).map(([id, label]) => (
              <button key={id} type="button" className={chip(statusFilter === id)} onClick={() => setStatusFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={chip(view === 'list')} onClick={() => setView('list')}>
              <LayoutList className="w-3.5 h-3.5" />
              {tr('قايمة')}
            </button>
            <button type="button" className={chip(view === 'grouped')} onClick={() => setView('grouped')}>
              <Users className="w-3.5 h-3.5" />
              {tr('مجمّع حسب المقيّم')}
            </button>
          </div>
        </div>

        {/* Bulk actions */}
        {selected.size > 0 && view === 'list' && (
          <div className="mx-5 mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-bold text-blue-700 dark:text-blue-300">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {trf('تم اختيار {0} موظف', [selected.size])}
              <button type="button" className="underline opacity-75" onClick={() => setSelected(new Set())}>
                {tr('إلغاء الاختيار')}
              </button>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  value={bulkTarget}
                  onChange={(e) => setBulkTarget(e.target.value)}
                  placeholder={tr('الهدف')}
                  className="font-num w-20 min-h-[32px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-center"
                  dir="ltr"
                />
                <button
                  type="button"
                  disabled={bulkTarget === ''}
                  onClick={() => {
                    const t = Math.max(0, Math.round(Number(bulkTarget)));
                    patchAgents(selected, (a) => ({ ...a, monthlyTarget: t, weeklyTargets: autoSplit(t) }));
                    setBulkTarget('');
                  }}
                  className="min-h-[32px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 disabled:opacity-40"
                >
                  {tr('تحديد هدف واحد للكل')}
                </button>
              </span>
            </span>
          </div>
        )}

        {view === 'list' ? (
          <div className="overflow-x-auto">
            <div className="min-w-[900px]">
              <div className="grid grid-cols-[24px_minmax(180px,2fr)_70px_minmax(150px,2fr)_auto_auto_28px] gap-3 px-5 pb-2 text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && rows.every((r) => selected.has(r.agent.id))}
                  onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.agent.id)) : new Set())}
                  className="w-4 h-4 accent-[#2563EB]"
                  aria-label={tr('اختيار الكل')}
                />
                <span>{tr('الموظف')}</span>
                <span className="text-center">{tr('الهدف الشهري')}</span>
                <span>{tr('تقدّم الشهر')}</span>
                <span className="w-[202px] text-center">{tr('الأسابيع')}</span>
                <span>{tr('الحالة')}</span>
                <span />
              </div>
              {rows.map((p) => renderRow(p))}
              {rows.length === 0 && <div className="py-10 text-center text-sm text-slate-500">{tr('مفيش موظفين مطابقين.')}</div>}
            </div>
          </div>
        ) : (
          <div className="p-5 pt-2 space-y-4">
            {groupByQa(rows, qaMembers).map((g) => {
              const over = g.capacity > 0 && g.assigned > g.capacity;
              const pct = g.capacity > 0 ? (g.assigned / g.capacity) * 100 : 0;
              return (
                <div key={g.qa} className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-slate-50 dark:bg-slate-900/50">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-full bg-[#0046FF] text-white flex items-center justify-center font-extrabold">
                        {g.qa.charAt(0)}
                      </span>
                      <div>
                        <div className="font-extrabold text-[#0F172A] dark:text-white">{g.qa}</div>
                        <div className="text-[11px] text-slate-500">{trf('{0} موظفين', [g.agents.length])}</div>
                      </div>
                    </div>
                    <div className="w-full sm:w-80">
                      {g.capacity > 0 ? (
                        <>
                          <div className={`flex justify-between text-[11px] font-extrabold mb-1 ${over ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                            <span>{trf('مجموع أهداف الموظفين {0} · الطاقة الشهرية {1}', [g.assigned, g.capacity])}</span>
                            <span className="font-num">{Math.round(pct)}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden" dir="ltr">
                            <div className={`h-full rounded-full ${over ? 'bg-[#DC2626]' : 'bg-[#16A34A]'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                          <div className={`mt-1 text-[11px] font-bold ${over ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                            {over
                              ? trf('⚠ أكتر من الطاقة بـ {0} تقييم — انقل موظف لمقيّم تاني', [g.assigned - g.capacity])
                              : trf('✓ فيه مساحة لـ {0} تقييم كمان', [g.capacity - g.assigned])}
                          </div>
                        </>
                      ) : (
                        <div className="text-[11px] text-slate-500">{tr('مفيش هدف شهري متحدد في «أهداف الجودة»')}</div>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <div className="min-w-[760px]">
                      {g.agents.map((p) => renderRow(p, true))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100 dark:border-slate-800">
          {tr('التعديلات بتتحفظ لما تدوس «حفظ التغييرات» فوق.')}
        </div>
      </section>

      {editing && (
        <AgentEditModal
          initial={editing.agent}
          isNew={editing.isNew}
          qaMembers={qaMembers}
          teamLeaders={teamLeaders}
          existingNames={agents.filter((a) => a.id !== editing.agent.id).map((a) => a.name.trim())}
          workDays={workDays}
          progress={editing.isNew ? null : progress.find((p) => p.agent.id === editing.agent.id) ?? null}
          onClose={() => setEditing(null)}
          onSave={(a) => {
            onChange(editing.isNew ? [a, ...agents] : agents.map((x) => (x.id === a.id ? a : x)));
            setEditing(null);
          }}
          onDelete={() => {
            onChange(agents.filter((x) => x.id !== editing.agent.id));
            setSelected((prev) => {
              const n = new Set(prev);
              n.delete(editing.agent.id);
              return n;
            });
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};

// ------------------------------------------------------------------ edit / add modal
const AgentEditModal: React.FC<{
  initial: AgentTarget;
  isNew: boolean;
  qaMembers: QATarget[];
  teamLeaders: TeamLeader[];
  existingNames: string[];
  progress: AgentProgress | null;
  workDays: number[];
  onClose: () => void;
  onSave: (a: AgentTarget) => void;
  onDelete: () => void;
}> = ({ initial, isNew, qaMembers, teamLeaders, existingNames, progress, workDays, onClose, onSave, onDelete }) => {
  const [a, setA] = useState<AgentTarget>({ ...initial, weeklyTargets: [...initial.weeklyTargets] as AgentTarget['weeklyTargets'] });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const weeks = monthWeeks();
  const sum = a.weeklyTargets.reduce((s, n) => s + (Number(n) || 0), 0);
  const diff = (a.monthlyTarget || 0) - sum;
  const name = a.name.trim();
  const dup = name !== '' && existingNames.includes(name);
  const emailBad = a.email.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim());
  const rangesBad = [...(a.leaves || []), ...(a.planAdjustments || [])].some((r) => !r.from || !r.to || r.to < r.from);
  const canSave = name !== '' && !dup && !emailBad && !rangesBad;
  const active = a.active !== false;
  const monthName = formatMonthYear();

  const input =
    'w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]';

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#F7F8FC] dark:bg-[#121829] shadow-[0_30px_80px_rgba(15,23,42,0.35)] animate-pop-in">
        <div className="flex items-center justify-between gap-3 px-6 py-5 bg-white dark:bg-[#171E31] border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-full bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center text-lg font-extrabold">
              {name.charAt(0) || '+'}
            </span>
            <div>
              <div className="text-lg font-extrabold text-[#0F172A] dark:text-white">{isNew ? tr('إضافة موظف') : name || '—'}</div>
              {progress && (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {trf('اتقيّم {0} مرة الشهر ده', [progress.monthDone])}
                  {progress.lastEvalDate && ` · ${tr('آخر تقييم')} ${formatDateShort(progress.lastEvalDate)}`}
                </div>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={tr('إغلاق النافذة')}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[
              [tr('مسؤول الجودة'), a.qaOwner || '—'],
              [tr('التيم ليدر'), teamLeaders.find((t) => t.id === a.teamLeaderId)?.name || '—'],
              [tr('البريد الإلكتروني'), a.email || '—'],
            ].map(([k, v]) => (
              <span key={k} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500">{k}:</span>
                <span className="font-bold text-[#0F172A] dark:text-white">{v}</span>
              </span>
            ))}
            <span className="text-[11px] text-slate-500">{tr('البيانات دي بتتعدل من تاب «إضافة موظف».')}</span>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">{tr('الهدف الشهري وتوزيعه على الأسابيع')}</div>
                <div className="text-[11px] text-slate-500">{monthName}</div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={a.monthlyTarget}
                  onChange={(e) => setA({ ...a, monthlyTarget: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                  className="font-num w-24 min-h-[44px] text-center text-lg font-extrabold rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  aria-label={tr('الهدف الشهري')}
                />
                <button
                  type="button"
                  onClick={() => setA({ ...a, weeklyTargets: autoSplit(a.monthlyTarget) })}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold"
                >
                  <Wand2 className="w-4 h-4" />
                  {tr('توزيع تلقائي')}
                </button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {weeks.map((w, i) => (
                <label
                  key={w.label}
                  className={`rounded-xl border p-2 text-center ${diff !== 0 && i === 3 ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30' : 'border-slate-200 dark:border-slate-700'}`}
                >
                  <span className="block text-xs font-extrabold text-[#0F172A] dark:text-white">{trf('الأسبوع {0}', [i + 1])}</span>
                  <span className="block text-[11px] font-bold text-slate-500 font-num" dir="ltr">{weekRange(w)}</span>
                  <input
                    type="number"
                    min={0}
                    value={a.weeklyTargets[i]}
                    onChange={(e) => {
                      const next = [...a.weeklyTargets] as AgentTarget['weeklyTargets'];
                      next[i] = Math.max(0, Math.round(Number(e.target.value) || 0));
                      setA({ ...a, weeklyTargets: next });
                    }}
                    className="font-num w-full bg-transparent text-center text-xl font-extrabold text-[#0F172A] dark:text-white focus:outline-none"
                  />
                </label>
              ))}
            </div>
            {diff !== 0 && (
              <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {diff > 0
                  ? trf('مجموع الأسابيع {0} والهدف الشهري {1} — فاضل {2}. دوس «توزيع تلقائي» أو عدّل الأسابيع.', [sum, a.monthlyTarget, diff])
                  : trf('مجموع الأسابيع {0} أكبر من الهدف الشهري {1} بـ {2}.', [sum, a.monthlyTarget, -diff])}
              </div>
            )}
          </div>

          <LeaveAndAdjustEditor a={a} setA={setA} workDays={workDays} />

          <div>
            <label className="block">
              <span className="block text-[11px] font-extrabold text-slate-500 mb-1.5">{tr('ملاحظات')}</span>
              <textarea
                rows={3}
                value={a.notes}
                onChange={(e) => setA({ ...a, notes: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-white dark:bg-[#171E31] border-t border-slate-200 dark:border-slate-800">
          <span />
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="min-h-[42px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white">
              {tr('إلغاء')}
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={() => onSave({ ...a, name, email: a.email.trim() })}
              className="min-h-[42px] px-6 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-extrabold disabled:opacity-40"
            >
              {isNew ? tr('إضافة') : tr('حفظ')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

// ---------------------------------------------------------------- leave + temporary plan adjustments
const rid = () => `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const LeaveAndAdjustEditor: React.FC<{ a: AgentTarget; setA: (a: AgentTarget) => void; workDays: number[] }> = ({ a, setA, workDays }) => {
  const eff = effectiveTargets(a, workDays);
  const leaves = a.leaves || [];
  const adjs = a.planAdjustments || [];
  const today = getTodayDateInput();
  const dateCls = 'font-num min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white';
  const noteCls = 'flex-1 min-w-[140px] min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-white';
  const bad = (r: { from: string; to: string }) => !r.from || !r.to || r.to < r.from;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-teal-200 dark:border-teal-900 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">🌴 {tr('الأجازات')}</div>
          <button
            type="button"
            onClick={() => setA({ ...a, leaves: [...leaves, { id: rid(), from: today, to: today, note: '' }] })}
            className="min-h-[34px] inline-flex items-center gap-1 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold"
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('إضافة أجازة')}
          </button>
        </div>
        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-1">{tr('أيام الأجازة بتتشال من تارجت الأسبوع والشهر، ومش بيظهر في خطة اليوم.')}</p>
        <div className="mt-3 space-y-2">
          {leaves.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-2">
              <input type="date" value={l.from} onChange={(e) => setA({ ...a, leaves: leaves.map((x) => (x.id === l.id ? { ...x, from: e.target.value } : x)) })} className={dateCls} aria-label={tr('من')} />
              <span className="text-xs font-bold text-slate-500">{tr('إلى')}</span>
              <input type="date" value={l.to} min={l.from} onChange={(e) => setA({ ...a, leaves: leaves.map((x) => (x.id === l.id ? { ...x, to: e.target.value } : x)) })} className={dateCls} aria-label={tr('إلى')} />
              <input value={l.note || ''} placeholder={tr('السبب (اختياري) — Annual، مرضي…')} onChange={(e) => setA({ ...a, leaves: leaves.map((x) => (x.id === l.id ? { ...x, note: e.target.value } : x)) })} className={noteCls} />
              <button type="button" onClick={() => setA({ ...a, leaves: leaves.filter((x) => x.id !== l.id) })} className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-[#DC2626]" aria-label={tr('حذف')}>
                <Trash2 className="w-4 h-4" />
              </button>
              {bad(l) && <span className="w-full text-[11px] font-bold text-[#DC2626]">{tr('التاريخ «إلى» لازم يكون بعد «من».')}</span>}
            </div>
          ))}
          {!leaves.length && <p className="text-xs text-slate-500">{tr('مفيش أجازات.')}</p>}
        </div>
        {eff.leaveDays > 0 && (
          <div className="mt-3 p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/30 text-xs font-bold text-teal-800 dark:text-teal-200 space-y-1">
            <div>
              {trf('الشهر ده: {0} يوم أجازة — التارجت بقى', [eff.leaveDays])} <span className="font-num">{eff.month}</span> {tr('بدل')} <span className="font-num">{eff.baseMonth}</span>
            </div>
            {eff.weeklySet && (
              <div className="font-num" dir="ltr">
                {eff.weeks.map((w, i) => `W${i + 1}: ${w}${w !== eff.baseWeeks[i] ? ` (${eff.baseWeeks[i]})` : ''}`).join('  ·  ')}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#171E31] border border-fuchsia-200 dark:border-fuchsia-900 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">{tr('تعديل مؤقت على خطة اليوم')}</div>
          <button
            type="button"
            onClick={() => setA({ ...a, planAdjustments: [...adjs, { id: rid(), from: today, to: today, perDay: 1, note: '' }] })}
            className="min-h-[34px] inline-flex items-center gap-1 px-3 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-700 text-white text-xs font-extrabold"
          >
            <Plus className="w-3.5 h-3.5" />
            {tr('إضافة تعديل')}
          </button>
        </div>
        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-1">{tr('زوّد أو قلّل عدد المكالمات المطلوبة في اليوم للموظف ده في فترة معيّنة — من غير ما التارجت يتغيّر.')}</p>
        <div className="mt-3 space-y-2">
          {adjs.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center gap-2">
              <input type="date" value={d.from} onChange={(e) => setA({ ...a, planAdjustments: adjs.map((x) => (x.id === d.id ? { ...x, from: e.target.value } : x)) })} className={dateCls} aria-label={tr('من')} />
              <span className="text-xs font-bold text-slate-500">{tr('إلى')}</span>
              <input type="date" value={d.to} min={d.from} onChange={(e) => setA({ ...a, planAdjustments: adjs.map((x) => (x.id === d.id ? { ...x, to: e.target.value } : x)) })} className={dateCls} aria-label={tr('إلى')} />
              <span className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden" dir="ltr">
                <button type="button" onClick={() => setA({ ...a, planAdjustments: adjs.map((x) => (x.id === d.id ? { ...x, perDay: x.perDay - 1 } : x)) })} className="w-9 h-10 font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">−</button>
                <span className={`w-12 text-center font-num font-extrabold ${d.perDay > 0 ? 'text-emerald-600' : d.perDay < 0 ? 'text-rose-600' : 'text-slate-500'}`}>{d.perDay > 0 ? `+${d.perDay}` : d.perDay}</span>
                <button type="button" onClick={() => setA({ ...a, planAdjustments: adjs.map((x) => (x.id === d.id ? { ...x, perDay: x.perDay + 1 } : x)) })} className="w-9 h-10 font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">+</button>
              </span>
              <span className="text-xs font-bold text-slate-500">{tr('مكالمة في اليوم')}</span>
              <input value={d.note || ''} placeholder={tr('السبب (اختياري)')} onChange={(e) => setA({ ...a, planAdjustments: adjs.map((x) => (x.id === d.id ? { ...x, note: e.target.value } : x)) })} className={noteCls} />
              <button type="button" onClick={() => setA({ ...a, planAdjustments: adjs.filter((x) => x.id !== d.id) })} className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-[#DC2626]" aria-label={tr('حذف')}>
                <Trash2 className="w-4 h-4" />
              </button>
              {bad(d) && <span className="w-full text-[11px] font-bold text-[#DC2626]">{tr('التاريخ «إلى» لازم يكون بعد «من».')}</span>}
            </div>
          ))}
          {!adjs.length && <p className="text-xs text-slate-500">{tr('مفيش تعديلات.')}</p>}
        </div>
      </div>
    </div>
  );
};
