import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Building2, CheckCircle2, Info, Pause, Play, Plus, Search, Shuffle, Trash2, X } from 'lucide-react';
import type { AgentTarget, AppConfig, Department, EmployeeRole, JobTitle } from '../types';
import { autoAssignQa, isSalesAgent, roleFromTitle, roleOf, titleOf } from '../utils/people';
import { formatDateShort, getTodayDateInput } from '../utils/format';
import { tr, trf } from '../i18n';
import { shortName } from './AgentPerformanceCharts';

/**
 * Admin → "إضافة موظف": the company directory. Role + department decide where each person shows:
 * Sales + Agent → targets + score sheet; Quality → evaluator; Team Leader → Teams.
 * Edits go to the admin draft (saved with "Save Changes").
 */
interface EmployeesPanelProps {
  people: AgentTarget[];
  departments: Department[];
  titles: JobTitle[];
  onChange: (people: AgentTarget[], departments: Department[]) => void;
  onManageTitles?: () => void;
  onPreviewEmployee?: (name: string) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const newId = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const ROLE_STYLE: Record<EmployeeRole, string> = {
  agent: 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/50 dark:text-sky-300 dark:border-blue-800',
  leader: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800',
  quality: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
  manager: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  ceo: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
};
const TitleBadge: React.FC<{ title?: JobTitle; role: EmployeeRole }> = ({ title, role }) => (
  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-extrabold whitespace-nowrap ${ROLE_STYLE[role]}`}>
    {title?.name || '—'}
    {title?.admin && <span title="Admin" aria-label="Admin">🔑</span>}
  </span>
);

export const EmployeesPanel: React.FC<EmployeesPanelProps> = ({ people, departments, titles, onChange, onManageTitles, onPreviewEmployee }) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all'); // JobTitle.id or 'all'
  const [depFilter, setDepFilter] = useState('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ person: AgentTarget; isNew: boolean } | null>(null);
  const [showDeps, setShowDeps] = useState(false);
  const [bulkLeader, setBulkLeader] = useState('');
  const [bulkQa, setBulkQa] = useState('');
  const [bulkDep, setBulkDep] = useState('');

  const cfg = { departments };
  const leaders = people.filter((p) => roleOf(p) === 'leader');
  const qas = people.filter((p) => roleOf(p) === 'quality' && p.active !== false);
  const depName = (id?: string) => departments.find((d) => d.id === id)?.name || '—';
  const leaderName = (id?: string) => leaders.find((l) => l.id === id)?.name || '';
  const hasSalesDept = departments.some((d) => d.isSales);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const order: Record<EmployeeRole, number> = { ceo: 0, manager: 1, leader: 2, quality: 3, agent: 4 };
    return people
      .filter((p) => roleFilter === 'all' || titleOf(p, titles)?.id === roleFilter)
      .filter((p) => depFilter === 'all' || (p.department || '') === depFilter)
      .filter((p) => !q || [p.name, p.email, p.qaOwner, leaderName(p.teamLeaderId)].some((x) => (x || '').toLowerCase().includes(q)))
      .sort((a, b) => (a.active === false ? 1 : 0) - (b.active === false ? 1 : 0) || order[roleOf(a)] - order[roleOf(b)] || a.name.localeCompare(b.name, 'ar'));
  }, [people, roleFilter, depFilter, search, titles]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = (id: string) => people.filter((p) => titleOf(p, titles)?.id === id).length;
  const patchSel = (fn: (p: AgentTarget) => AgentTarget) => onChange(people.map((p) => (selected.has(p.id) ? fn(p) : p)), departments);
  const toggleSel = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const chip = (on: boolean) =>
    `min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
      on ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-[#171E31] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#0046FF]'
    }`;
  const smallSel = 'min-h-[32px] px-2 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800';
  const smallBtn = 'min-h-[32px] px-3 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 disabled:opacity-40';

  const savePerson = (p: AgentTarget, isNew: boolean) => {
    const before = people.find((x) => x.id === p.id);
    let next = isNew ? [p, ...people] : people.map((x) => (x.id === p.id ? p : x));
    // A renamed QA keeps their agents (agents point to the QA by name).
    if (before && roleOf(before) === 'quality' && before.name !== p.name) {
      next = next.map((x) => (x.qaOwner === before.name ? { ...x, qaOwner: p.name } : x));
    }
    // Someone who is no longer a team leader can't lead a team.
    if (before && roleOf(before) === 'leader' && roleOf(p) !== 'leader') {
      next = next.map((x) => (x.teamLeaderId === p.id ? { ...x, teamLeaderId: undefined } : x));
    }
    onChange(next, departments);
    setEditing(null);
  };

  const deletePerson = (p: AgentTarget) => {
    onChange(
      people.filter((x) => x.id !== p.id).map((x) => (x.teamLeaderId === p.id ? { ...x, teamLeaderId: undefined } : x)),
      departments,
    );
    setSelected((prev) => {
      const n = new Set(prev);
      n.delete(p.id);
      return n;
    });
    setEditing(null);
  };

  const emptyPerson = (): AgentTarget => ({
    id: newId('emp'),
    name: '',
    email: '',
    qaOwner: '', // automatic
    monthlyTarget: 0,
    weeklyTargets: [0, 0, 0, 0],
    notes: '',
    role: 'agent',
    department: departments.find((d) => d.isSales)?.id || departments[0]?.id || '',
  });

  return (
    <section className="bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
      <div className="flex flex-wrap items-start justify-between gap-3 p-6 pb-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{tr('الموظفين')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            {tr('التايتل والقسم بيحددوا كل شخص بيظهر فين: اللي بيتقيّم في قسم مبيعات ← تحديد التارجت وشيت التقييم · اللي بيقيّم ← مقيّم · مسؤول فريق ← أداء الفرق · 🔑 = يشوف لوحة الإدارة.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowDeps(true)} className={chip(false)}>
            <Building2 className="w-4 h-4" />
            {trf('الأقسام ({0})', [departments.length])}
          </button>
          <button
            type="button"
            onClick={() => setEditing({ person: emptyPerson(), isNew: true })}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {tr('إضافة موظف')}
          </button>
        </div>
      </div>

      {!hasSalesDept && (
        <div className="mx-6 mb-3 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {tr('مفيش قسم متعلّم إنه «قسم مبيعات» — محدش هيظهر في تحديد التارجت ولا في شيت التقييم. علّم قسم من «الأقسام».')}
        </div>
      )}

      {/* sign-in readiness: no email = can't sign in; agent with no QA = only the Quality Manager sees them */}
      {(() => {
        const live = people.filter((p) => p.active !== false);
        const noEmail = live.filter((p) => !p.email.trim()).length;
        const noQa = live.filter((p) => roleOf(p) === 'agent' && !(p.qaOwner || '').trim()).length;
        if (!noEmail && !noQa) return null;
        return (
          <div className="mx-6 mb-3 flex flex-col gap-1.5 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold">
            {noEmail > 0 && (
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {trf('{0} موظف من غير إيميل — مش هيقدروا يسجّلوا دخول للسيستم.', [noEmail])}
              </span>
            )}
            {noQa > 0 && (
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {trf('{0} Agent هيتعيّن لهم كوالتي تلقائي لما تحفظ.', [noQa])}
              </span>
            )}
          </div>
        );
      })()}

      <QaDistribution people={people} departments={departments} titles={titles} leaders={leaders} onChange={(next) => onChange(next, departments)} />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 px-6 pb-3">
        <label className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('ابحث بالاسم أو الإيميل...')}
            className="min-h-[38px] w-56 ps-9 pe-3 rounded-xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm dark:text-white outline-none focus:border-[#0046FF]"
          />
        </label>
        <select value={depFilter} onChange={(e) => setDepFilter(e.target.value)} className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 text-xs font-bold dark:text-white" aria-label={tr('القسم')}>
          <option value="all">{tr('كل الأقسام')}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <button type="button" className={chip(roleFilter === 'all')} onClick={() => setRoleFilter('all')}>
          {tr('الكل')} <span className="font-num opacity-70">{people.length}</span>
        </button>
        {titles.filter((t) => counts(t.id) > 0).map((t) => (
          <button key={t.id} type="button" className={chip(roleFilter === t.id)} onClick={() => setRoleFilter(t.id)}>
            {t.name} <span className="font-num opacity-70">{counts(t.id)}</span>
          </button>
        ))}
      </div>

      {/* Bulk */}
      {selected.size > 0 && (
        <div className="mx-6 mb-3 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-bold text-blue-700 dark:text-blue-300">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {trf('تم اختيار {0} موظف', [selected.size])}
            <button type="button" className="underline opacity-75" onClick={() => setSelected(new Set())}>{tr('إلغاء الاختيار')}</button>
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {leaders.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <select value={bulkLeader} onChange={(e) => setBulkLeader(e.target.value)} className={smallSel} aria-label={tr('التيم ليدر')}>
                  <option value="">{tr('التيم ليدر...')}</option>
                  {leaders.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <button type="button" disabled={!bulkLeader} className={smallBtn} onClick={() => { patchSel((p) => (roleOf(p) === 'agent' ? { ...p, teamLeaderId: bulkLeader } : p)); setBulkLeader(''); }}>
                  {tr('نقل لتيم')}
                </button>
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <select value={bulkQa} onChange={(e) => setBulkQa(e.target.value)} className={smallSel} aria-label={tr('مسؤول الجودة')}>
                <option value="">{tr('مسؤول الجودة...')}</option>
                <option value="__auto">{tr('تلقائي')}</option>
                {qas.map((q) => <option key={q.id} value={q.name}>{q.name}</option>)}
              </select>
              <button type="button" disabled={!bulkQa} className={smallBtn} onClick={() => { patchSel((p) => (roleOf(p) === 'agent' ? (bulkQa === '__auto' ? { ...p, qaOwner: '', qaAuto: undefined } : { ...p, qaOwner: bulkQa, qaAuto: false }) : p)); setBulkQa(''); }}>
                {tr('تغيير مسؤول الجودة')}
              </button>
            </span>
            <span className="inline-flex items-center gap-1">
              <select value={bulkDep} onChange={(e) => setBulkDep(e.target.value)} className={smallSel} aria-label={tr('القسم')}>
                <option value="">{tr('القسم...')}</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <button type="button" disabled={!bulkDep} className={smallBtn} onClick={() => { patchSel((p) => ({ ...p, department: bulkDep })); setBulkDep(''); }}>
                {tr('نقل لقسم')}
              </button>
            </span>
            <button type="button" className={smallBtn} onClick={() => { patchSel((p) => ({ ...p, active: false, pausedSince: p.pausedSince || getTodayDateInput() })); setSelected(new Set()); }}>
              {tr('إيقاف')}
            </button>
            <button type="button" className={smallBtn} onClick={() => { patchSel((p) => ({ ...p, active: true, pausedSince: undefined, pausedReason: undefined })); setSelected(new Set()); }}>
              {tr('تفعيل')}
            </button>
          </span>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[880px] text-sm">
          <thead>
            <tr className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <th className="ps-6 pe-2 py-2.5 w-8">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && rows.every((r) => selected.has(r.id))}
                  onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                  className="w-4 h-4 accent-[#0046FF]"
                  aria-label={tr('اختيار الكل')}
                />
              </th>
              <th className="px-3 py-2.5 text-start">{tr('الموظف')}</th>
              <th className="px-3 py-2.5 text-start">{tr('التايتل')}</th>
              <th className="px-3 py-2.5 text-start">{tr('القسم')}</th>
              <th className="px-3 py-2.5 text-start">{tr('التيم ليدر')}</th>
              <th className="px-3 py-2.5 text-start">{tr('مسؤول الجودة')}</th>
              <th className="px-3 py-2.5 text-start">{tr('بيظهر في')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-500">{tr('مفيش موظفين مطابقين.')}</td>
              </tr>
            )}
            {rows.map((p) => {
              const role = roleOf(p);
              const sales = isSalesAgent(p, cfg);
              const active = p.active !== false;
              const where =
                !active ? null : sales ? tr('التارجت + شيت التقييم') : role === 'quality' ? tr('مقيّم + أهداف الجودة') : role === 'leader' ? tr('أداء الفرق') : null;
              return (
                <tr
                  key={p.id}
                  onClick={() => setEditing({ person: p, isNew: false })}
                  className={`border-b border-slate-100 dark:border-slate-800/70 hover:bg-[#EEF0FA]/50 dark:hover:bg-slate-800/40 cursor-pointer ${active ? '' : 'opacity-55'}`}
                >
                  <td className="ps-6 pe-2 py-3" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleSel(p.id)} className="w-4 h-4 accent-[#0046FF]" aria-label={p.name} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 shrink-0 rounded-full bg-[#EEF0FA] dark:bg-slate-800 text-[#0046FF] dark:text-blue-300 flex items-center justify-center text-sm font-extrabold">
                        {p.name.trim().charAt(0) || '?'}
                      </span>
                      <div className="min-w-0">
                        <div dir="auto" className="font-bold text-[#0F172A] dark:text-white truncate">{p.name || '—'}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {active ? p.email || <span className="text-amber-600 font-bold">{tr('من غير إيميل')}</span> : `${tr('موقوف')}${p.pausedSince ? ` · ${formatDateShort(p.pausedSince)}` : ''}${p.pausedReason ? ` · ${p.pausedReason}` : ''}`}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3"><TitleBadge title={titleOf(p, titles)} role={role} /></td>
                  <td className="px-3 py-3 text-slate-600 dark:text-slate-300 text-xs font-bold">{depName(p.department)}</td>
                  <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">{role === 'agent' ? leaderName(p.teamLeaderId) || <span className="text-amber-600">{tr('من غير تيم')}</span> : '—'}</td>
                  <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">{role === 'agent' ? (
                    p.qaOwner ? (
                      <span dir="auto">
                        {p.qaOwner}
                        {p.qaAuto && <span className="ms-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500">{tr('تلقائي')}</span>}
                      </span>
                    ) : (
                      <span className="text-slate-500 font-bold">{tr('هيتعيّن تلقائي عند الحفظ')}</span>
                    )
                  ) : '—'}</td>
                  <td className="px-3 py-3 text-[11px] font-bold text-slate-500">{where || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-6 py-3 text-[11px] text-slate-500 dark:text-slate-400">{tr('التعديلات بتتحفظ لما تدوس «حفظ التغييرات» فوق.')}</p>

      {editing && (
        <EmployeeModal
          initial={editing.person}
          isNew={editing.isNew}
          people={people}
          departments={departments}
          titles={titles}
          onManageTitles={onManageTitles}
          onPreview={onPreviewEmployee}
          onClose={() => setEditing(null)}
          onSave={(p) => savePerson(p, editing.isNew)}
          onDelete={() => deletePerson(editing.person)}
          onManageDeps={() => setShowDeps(true)}
        />
      )}
      {showDeps && (
        <DepartmentsModal
          departments={departments}
          people={people}
          onClose={() => setShowDeps(false)}
          onSave={(deps) => {
            onChange(people, deps);
            setShowDeps(false);
          }}
        />
      )}
    </section>
  );
};

// ------------------------------------------------------------------ shared modal shell
const ModalShell: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; width?: string }> = ({
  title,
  onClose,
  children,
  footer,
  width = 'max-w-2xl',
}) =>
  createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full ${width} max-h-[90vh] flex flex-col rounded-3xl bg-[#F7F8FC] dark:bg-[#121829] shadow-[0_30px_80px_rgba(15,23,42,0.35)] animate-pop-in overflow-hidden`}>
        <div className="flex items-center justify-between gap-3 px-6 py-4 bg-white dark:bg-[#171E31] border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-lg font-extrabold text-[#0F172A] dark:text-white">{title}</h3>
          <button type="button" onClick={onClose} className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={tr('إغلاق النافذة')}>
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-5 overflow-y-auto">{children}</div>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-white dark:bg-[#171E31] border-t border-slate-200 dark:border-slate-800">{footer}</div>
      </div>
    </div>,
    document.body,
  );

const inputCls =
  'w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046FF]';
const labelCls = 'block text-[11px] font-extrabold text-slate-500 mb-1.5';

// ------------------------------------------------------------------ employee modal
const EmployeeModal: React.FC<{
  initial: AgentTarget;
  isNew: boolean;
  people: AgentTarget[];
  departments: Department[];
  titles: JobTitle[];
  onManageTitles?: () => void;
  onPreview?: (name: string) => void;
  onClose: () => void;
  onSave: (p: AgentTarget) => void;
  onDelete: () => void;
  onManageDeps: () => void;
}> = ({ initial, isNew, people, departments, titles, onManageTitles, onPreview, onClose, onSave, onDelete, onManageDeps }) => {
  const [p, setP] = useState<AgentTarget>(() => {
    const t = titleOf(initial, titles);
    return { ...initial, titleId: t?.id, role: t ? roleFromTitle(t) : roleOf(initial) };
  });
  const title = titles.find((t) => t.id === p.titleId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const role = roleOf(p);
  const name = p.name.trim();
  const dup = name !== '' && people.some((x) => x.id !== p.id && x.name.trim() === name);
  const emailBad = p.email.trim() !== '' && !EMAIL_RE.test(p.email.trim());
  const canSave = name !== '' && !dup && !emailBad;
  const active = p.active !== false;
  const leaders = people.filter((x) => roleOf(x) === 'leader' && x.id !== p.id);
  const qas = people.filter((x) => roleOf(x) === 'quality' && x.active !== false && x.id !== p.id);
  const sales = isSalesAgent(p, { departments });
  const followers = people.filter((x) => x.teamLeaderId === p.id).length;

  const where = sales
    ? tr('هيظهر في «تحديد تارجت موظف المبيعات» وفي قايمة الموظفين في شيت التقييم.')
    : role === 'agent'
      ? tr('Agent في قسم مش متعلّم إنه مبيعات — مش هيظهر في التارجت ولا شيت التقييم.')
      : role === 'quality'
        ? tr('هيظهر كمقيّم في شيت التقييم، وفي «أهداف الجودة» عشان تحدد هدفه الشهري.')
        : role === 'leader'
          ? tr('هيظهر كتيم ليدر: تختاره للـ Agents، وفريقه بيظهر في «أداء الفرق».')
          : tr('مش بيتقيّم ومالوش تارجت — بيتسجّل في قايمة الموظفين بس.');

  return (
    <ModalShell
      title={isNew ? tr('إضافة موظف') : name || '—'}
      onClose={onClose}
      footer={
        <>
          {!isNew ? (
            confirmDelete ? (
              <span className="inline-flex flex-wrap items-center gap-2 text-xs font-bold text-[#DC2626]">
                {followers ? trf('{0} موظفين هيبقوا من غير تيم. متأكد؟', [followers]) : tr('متأكد؟ الحذف نهائي ومش هيتلغى.')}
                <button type="button" onClick={onDelete} className="min-h-[34px] px-3 rounded-lg bg-[#DC2626] text-white">{tr('احذف')}</button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{tr('تراجع')}</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#DC2626] hover:underline">
                <Trash2 className="w-4 h-4" />
                {tr('حذف الموظف نهائياً')}
              </button>
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            {!isNew && title?.evaluated && onPreview && (
              <button type="button" onClick={() => onPreview(initial.name)} className="min-h-[42px] px-4 rounded-xl border border-[#0046FF]/40 text-[#0046FF] dark:text-blue-300 text-sm font-bold hover:bg-blue-50 dark:hover:bg-blue-950/40">
                👁 {tr('عرض صفحة الموظف')}
              </button>
            )}
            <button type="button" onClick={onClose} className="min-h-[42px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white">{tr('إلغاء')}</button>
            <button
              type="button"
              disabled={!canSave}
              onClick={() =>
                onSave({
                  ...p,
                  name,
                  email: p.email.trim(),
                  // only agents report to a team leader / QA
                  teamLeaderId: role === 'agent' ? p.teamLeaderId : undefined,
                })
              }
              className="min-h-[42px] px-6 rounded-xl bg-[#0046FF] hover:bg-blue-700 text-white text-sm font-extrabold disabled:opacity-40"
            >
              {isNew ? tr('إضافة') : tr('حفظ')}
            </button>
          </div>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block">
          <span className={labelCls}>{tr('اسم الموظف')} *</span>
          <input className={inputCls} value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoFocus={isNew} />
          {dup && <span className="block mt-1 text-[11px] font-bold text-[#DC2626]">{tr('فيه موظف بنفس الاسم.')}</span>}
        </label>
        <label className="block">
          <span className={labelCls}>{tr('البريد الإلكتروني')}</span>
          <input className={`${inputCls} font-latin`} dir="ltr" value={p.email} placeholder="name@engosoft.com" onChange={(e) => setP({ ...p, email: e.target.value })} />
          {emailBad && <span className="block mt-1 text-[11px] font-bold text-[#DC2626]">{tr('الإيميل مش مكتوب صح.')}</span>}
        </label>
      </div>

      <div>
        <span className={labelCls}>{tr('التايتل (Job Title)')}</span>
        <div className="flex flex-wrap gap-2">
          {titles.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setP({ ...p, titleId: t.id, role: roleFromTitle(t) })}
              aria-pressed={p.titleId === t.id}
              className={`min-h-[40px] px-4 rounded-xl text-sm font-extrabold border transition-colors inline-flex items-center gap-1.5 ${
                p.titleId === t.id ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#0046FF]'
              }`}
            >
              {t.name}
              {t.admin && <span aria-hidden="true">🔑</span>}
            </button>
          ))}
        </div>
        {title && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
            {[
              [title.admin, tr('يشوف لوحة الإدارة')],
              [title.evaluates, tr('يقيّم مكالمات')],
              [title.leadsTeam, tr('مسؤول فريق')],
              [title.evaluated, tr('بيتقيّم على مكالماته')],
            ]
              .filter(([on]) => on)
              .map(([, label]) => (
                <span key={String(label)} className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900">✓ {label}</span>
              ))}
            {!title.admin && !title.evaluates && !title.leadsTeam && !title.evaluated && <span className="text-slate-500">{tr('من غير صلاحيات — بيتسجّل في القايمة بس')}</span>}
          </div>
        )}
        {onManageTitles && (
          <button type="button" onClick={onManageTitles} className="mt-1.5 text-[11px] font-bold text-[#0046FF] hover:underline">{tr('+ إضافة / تعديل التايتلات والصلاحيات')}</button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <label className="block">
          <span className={labelCls}>{tr('القسم (Department)')}</span>
          <select className={inputCls} value={p.department || ''} onChange={(e) => setP({ ...p, department: e.target.value })}>
            <option value="">—</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}{d.isSales ? ' ★' : ''}</option>
            ))}
          </select>
          <button type="button" onClick={onManageDeps} className="mt-1 text-[11px] font-bold text-[#0046FF] hover:underline">{tr('+ إضافة / تعديل الأقسام')}</button>
        </label>
        {role === 'agent' && (
          <>
            <label className="block">
              <span className={labelCls}>{tr('التيم ليدر')}</span>
              <select className={inputCls} value={p.teamLeaderId || ''} onChange={(e) => setP({ ...p, teamLeaderId: e.target.value || undefined })}>
                <option value="">{tr('— من غير تيم —')}</option>
                {leaders.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              {leaders.length === 0 && <span className="block mt-1 text-[11px] text-slate-500">{tr('ضيف موظف دوره Team Leader الأول.')}</span>}
            </label>
            <label className="block">
              <span className={labelCls}>{tr('الكوالتي اللي بيسمعه')}</span>
              <select className={inputCls} value={p.qaAuto ? '' : p.qaOwner} onChange={(e) => setP({ ...p, qaOwner: e.target.value, qaAuto: e.target.value ? false : undefined })}>
                <option value="">{p.qaAuto && p.qaOwner ? trf('تلقائي ({0})', [p.qaOwner]) : tr('تلقائي — السيستم يختار')}</option>
                {qas.map((q) => <option key={q.id} value={q.name}>{q.name}</option>)}
              </select>
              {qas.length === 0 ? (
                <span className="block mt-1 text-[11px] text-slate-500">{tr('ضيف موظف دوره Quality الأول.')}</span>
              ) : (
                <span className="block mt-1 text-[11px] text-slate-500">{tr('«تلقائي» = السيستم بيوزّع بالعدل: كل كوالتي ياخد من كل تيم، والتارجت متساوي. اختار اسم لو عايز تثبّته بإيدك.')}</span>
              )}
            </label>
          </>
        )}
      </div>

      <div className={`flex items-start gap-2 px-4 py-3 rounded-xl text-xs font-bold ${sales || role !== 'agent' ? 'bg-blue-50 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-sky-300' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'}`}>
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{where}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <span className={labelCls}>{tr('الحالة')}</span>
          <div className="inline-flex p-1 rounded-xl bg-[#EEF0FA] dark:bg-slate-900">
            <button type="button" onClick={() => setP({ ...p, active: true, pausedSince: undefined, pausedReason: undefined })} className={`min-h-[36px] inline-flex items-center gap-1.5 px-4 rounded-lg text-xs font-extrabold ${active ? 'bg-white dark:bg-[#171E31] text-[#16A34A] shadow-sm' : 'text-slate-500'}`}>
              <Play className="w-3.5 h-3.5" />
              {tr('نشط')}
            </button>
            <button type="button" onClick={() => setP({ ...p, active: false, pausedSince: p.pausedSince || getTodayDateInput() })} className={`min-h-[36px] inline-flex items-center gap-1.5 px-4 rounded-lg text-xs font-extrabold ${!active ? 'bg-white dark:bg-[#171E31] text-slate-700 dark:text-slate-200 shadow-sm' : 'text-slate-500'}`}>
              <Pause className="w-3.5 h-3.5" />
              {tr('موقوف')}
            </button>
          </div>
          {!active && (
            <input className={`${inputCls} mt-2 !min-h-[38px] text-xs`} placeholder={tr('السبب (اختياري): إجازة، ساب الشغل...')} value={p.pausedReason || ''} onChange={(e) => setP({ ...p, pausedReason: e.target.value })} />
          )}
          <p className="mt-1.5 text-[11px] text-slate-500">{tr('الموقوف بيختفي من الشيت والأهداف، وتقييماته القديمة بتفضل.')}</p>
        </div>
        <label className="block">
          <span className={labelCls}>{tr('ملاحظات')}</span>
          <textarea rows={3} value={p.notes} onChange={(e) => setP({ ...p, notes: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046FF]" />
        </label>
      </div>
    </ModalShell>
  );
};

// ------------------------------------------------------------------ departments modal
const DepartmentsModal: React.FC<{
  departments: Department[];
  people: AgentTarget[];
  onClose: () => void;
  onSave: (deps: Department[]) => void;
}> = ({ departments, people, onClose, onSave }) => {
  const [deps, setDeps] = useState<Department[]>(departments.map((d) => ({ ...d })));
  const used = (id: string) => people.filter((p) => p.department === id).length;
  const names = deps.map((d) => d.name.trim());
  const invalid = deps.some((d) => !d.name.trim()) || new Set(names).size !== names.length;

  return (
    <ModalShell
      title={tr('الأقسام')}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <button type="button" onClick={() => setDeps([...deps, { id: newId('dep'), name: '', isSales: false }])} className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold">
            <Plus className="w-4 h-4" />
            {tr('إضافة قسم')}
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="min-h-[42px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white">{tr('إلغاء')}</button>
            <button type="button" disabled={invalid} onClick={() => onSave(deps.map((d) => ({ ...d, name: d.name.trim() })))} className="min-h-[42px] px-6 rounded-xl bg-[#0046FF] hover:bg-blue-700 text-white text-sm font-extrabold disabled:opacity-40">
              {tr('حفظ')}
            </button>
          </div>
        </>
      }
    >
      <p className="text-xs text-slate-500 dark:text-slate-400">{tr('علّم «قسم مبيعات» على القسم اللي الـ Agents بتوعه بيتقيّموا على المكالمات وليهم تارجت.')}</p>
      <div className="space-y-2.5">
        {deps.map((d, i) => {
          const n = used(d.id);
          return (
            <div key={d.id} className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-800">
              <input
                className={`${inputCls} !min-h-[40px] flex-1 min-w-[160px]`}
                value={d.name}
                placeholder={tr('اسم القسم')}
                autoFocus={!d.name}
                onChange={(e) => setDeps(deps.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={d.isSales} onChange={(e) => setDeps(deps.map((x, j) => (j === i ? { ...x, isSales: e.target.checked } : x)))} className="w-4 h-4 accent-[#0046FF]" />
                {tr('قسم مبيعات')}
              </label>
              <span className="text-[11px] text-slate-400 font-num">{trf('{0} موظف', [n])}</span>
              <button
                type="button"
                disabled={n > 0}
                title={n > 0 ? tr('انقل موظفينه لقسم تاني الأول') : tr('حذف القسم')}
                onClick={() => setDeps(deps.filter((_, j) => j !== i))}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#DC2626] hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:hover:bg-transparent"
                aria-label={tr('حذف القسم')}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
      {deps.some((d) => !d.name.trim()) && <p className="text-[11px] font-bold text-[#DC2626]">{tr('كل قسم لازم يبقى ليه اسم.')}</p>}
      {new Set(names).size !== names.length && <p className="text-[11px] font-bold text-[#DC2626]">{tr('فيه قسمين بنفس الاسم.')}</p>}
    </ModalShell>
  );
};

/** How the sales agents are split over the QA team (per team leader + total monthly target), with "redistribute". */
const QaDistribution: React.FC<{
  people: AgentTarget[];
  departments: Department[];
  titles: JobTitle[];
  leaders: AgentTarget[];
  onChange: (next: AgentTarget[]) => void;
}> = ({ people, departments, titles, leaders, onChange }) => {
  const [done, setDone] = useState(false);
  const cfg = { agents: people, departments, jobTitles: titles } as unknown as AppConfig;
  const sales = people.filter((a) => a.active !== false && isSalesAgent(a, cfg));
  const qaNames = people.filter((p) => roleOf(p) === 'quality' && p.active !== false).map((p) => p.name);
  const shown = qaNames.filter((q) => sales.some((a) => a.qaOwner === q));
  if (!sales.length || !qaNames.length) return null;
  const teams = [...leaders.map((l) => ({ id: l.id, name: l.name })), { id: '', name: tr('من غير تيم') }].filter((t) => sales.some((a) => (a.teamLeaderId || '') === t.id));
  const manual = sales.filter((a) => a.qaOwner && !a.qaAuto).length;
  return (
    <div className="mx-6 mb-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFF] dark:bg-slate-900/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">{tr('توزيع الموظفين على الكوالتي')}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed max-w-2xl">
            {tr('أوتوماتيك وثابت: كل كوالتي بياخد من كل تيم، والتارجت الشهري متوزّع بالتساوي. الموظف الجديد بيروح للأقل. لو الكوالتي أجازة، موظفينه بيستنوه. تقدر تثبّت أي موظف على كوالتي بإيدك من «تعديل».')}
            {manual > 0 && ` ${trf('({0} متثبّتين بإيدك ومش بيتحركوا)', [manual])}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = autoAssignQa({ ...cfg, agents: people.map((a) => (a.qaAuto || !a.qaOwner ? { ...a } : a)) } as AppConfig, { rebalance: true });
            onChange(next.config.agents);
            setDone(true);
          }}
          className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0046FF] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
        >
          <Shuffle className="w-3.5 h-3.5" />
          {tr('إعادة التوزيع بالعدل')}
        </button>
      </div>
      {done && <div className="mt-2 text-xs font-bold text-amber-700 dark:text-amber-300">{tr('اتوزّعوا من جديد — اضغط «حفظ التغييرات» فوق عشان يتطبّق.')}</div>}
      {shown.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500 dark:text-slate-400">
                <th className="text-start font-bold py-1.5 pe-3">{tr('الكوالتي')}</th>
                {teams.map((t) => (
                  <th key={t.id || 'none'} className="text-center font-bold py-1.5 px-2 whitespace-nowrap" dir="auto">{shortName(t.name)}</th>
                ))}
                <th className="text-center font-bold py-1.5 px-2">{tr('موظفين')}</th>
                <th className="text-center font-bold py-1.5 px-2">{tr('تارجت الشهر')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((q) => {
                const mine = sales.filter((a) => a.qaOwner === q);
                return (
                  <tr key={q} className="border-t border-slate-200/70 dark:border-slate-800">
                    <td className="py-1.5 pe-3 font-extrabold text-[#0F172A] dark:text-white whitespace-nowrap" dir="auto">{q}</td>
                    {teams.map((t) => (
                      <td key={t.id || 'none'} className="text-center font-num font-bold py-1.5 px-2">{mine.filter((a) => (a.teamLeaderId || '') === t.id).length}</td>
                    ))}
                    <td className="text-center font-num font-extrabold py-1.5 px-2">{mine.length}</td>
                    <td className="text-center font-num font-extrabold py-1.5 px-2 text-[#0046FF] dark:text-sky-300">{mine.reduce((n, a) => n + (Number(a.monthlyTarget) || 0), 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
