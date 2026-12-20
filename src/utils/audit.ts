// Audit log: shared types + a human-readable diff of the settings (used by the server,
// and by the demo's in-browser API). Messages are stored in Arabic; the UI translates labels.
import type { AppConfig, EvaluationSubmission } from '../types';

export type AuditAction =
  | 'eval.create'
  | 'coaching.open'
  | 'coaching.done'
  | 'coaching.assign'
  | 'coaching.cancel'
  | 'share.create'
  | 'share.revoke'
  | 'eval.delete'
  | 'eval.edit'
  | 'eval.import'
  | 'eval.acknowledge'
  | 'config.update'
  | 'admin.login'
  | 'admin.login_failed'
  | 'auth.login'
  | 'auth.denied'
  | 'auth.logout';

export interface AuditChange {
  area: string; // e.g. "الموظفين"
  item: string; // e.g. "أحمد سمير"
  field: string; // e.g. "التارجت الشهري"
  before: string;
  after: string;
}

export interface AuditEntry {
  id: string;
  at: string; // ISO
  actor: string;
  action: AuditAction;
  summary: string;
  changes?: AuditChange[];
}

export const AUDIT_ACTIONS: Array<{ id: AuditAction; label: string; tone: 'blue' | 'red' | 'green' | 'amber' | 'slate' }> = [
  { id: 'eval.create', label: 'تقييم جديد', tone: 'green' },
  { id: 'coaching.open', label: 'حالة كوتشينج جديدة', tone: 'amber' },
  { id: 'coaching.done', label: 'كوتشينج اتعمل', tone: 'green' },
  { id: 'coaching.assign', label: 'نقل كوتشينج', tone: 'blue' },
  { id: 'coaching.cancel', label: 'إلغاء كوتشينج', tone: 'red' },
  { id: 'share.create', label: 'لينك KPIs للـ HR', tone: 'blue' },
  { id: 'share.revoke', label: 'إلغاء لينك KPIs', tone: 'red' },
  { id: 'eval.delete', label: 'حذف تقييم', tone: 'red' },
  { id: 'eval.edit', label: 'تعديل تقييم', tone: 'amber' },
  { id: 'eval.import', label: 'استيراد جماعي', tone: 'blue' },
  { id: 'eval.acknowledge', label: 'اطّلاع موظف', tone: 'slate' },
  { id: 'config.update', label: 'تعديل إعدادات', tone: 'amber' },
  { id: 'admin.login', label: 'دخول الإدارة', tone: 'slate' },
  { id: 'admin.login_failed', label: 'محاولة دخول فاشلة', tone: 'red' },
  { id: 'auth.login', label: 'تسجيل دخول', tone: 'blue' },
  { id: 'auth.denied', label: 'دخول مرفوض', tone: 'red' },
  { id: 'auth.logout', label: 'تسجيل خروج', tone: 'slate' },
];

const str = (v: unknown): string => {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'شغال' : 'مقفول';
  if (Array.isArray(v)) return v.length ? v.map(str).join('، ') : '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

export function evalSummary(e: Pick<EvaluationSubmission, 'employee' | 'callDate' | 'evaluator' | 'accuracy' | 'finalResult' | 'leadNumber'>): string {
  return `${e.employee} · ${e.callDate} · ${e.leadNumber || '—'} · ${Math.round(Number(e.accuracy) || 0)}% (${e.finalResult}) · المقيّم: ${e.evaluator}`;
}

/** Field-by-field differences between two configs, in plain words. */
export function diffConfig(prev: AppConfig | undefined, next: AppConfig): AuditChange[] {
  const out: AuditChange[] = [];
  if (!prev) return out;
  const push = (area: string, item: string, field: string, a: unknown, b: unknown) => {
    const before = str(a);
    const after = str(b);
    if (before !== after) out.push({ area, item, field, before, after });
  };

  // ---- people
  const titleName = (cfg: AppConfig, id?: string) => cfg.jobTitles?.find((t) => t.id === id)?.name || id;
  const depName = (cfg: AppConfig, id?: string) => cfg.departments?.find((d) => d.id === id)?.name || id;
  const personName = (cfg: AppConfig, id?: string) => cfg.agents.find((a) => a.id === id)?.name || id;
  const pa = new Map(prev.agents.map((a) => [a.id, a]));
  const na = new Map(next.agents.map((a) => [a.id, a]));
  for (const [id, a] of na) {
    const b = pa.get(id);
    if (!b) {
      push('الموظفين', a.name, 'موظف جديد', '', `${titleName(next, a.titleId) || ''}${a.department ? ` · ${depName(next, a.department)}` : ''}`);
      continue;
    }
    const who = a.name || b.name;
    push('الموظفين', who, 'الاسم', b.name, a.name);
    push('الموظفين', who, 'الإيميل', b.email, a.email);
    push('الموظفين', who, 'التايتل', titleName(prev, b.titleId), titleName(next, a.titleId));
    push('الموظفين', who, 'القسم', depName(prev, b.department), depName(next, a.department));
    push('الموظفين', who, 'التيم ليدر', personName(prev, b.teamLeaderId), personName(next, a.teamLeaderId));
    push('الموظفين', who, 'الكوالتي المسؤول', b.qaOwner, a.qaOwner);
    push('الموظفين', who, 'التارجت الشهري', b.monthlyTarget, a.monthlyTarget);
    push('الموظفين', who, 'تارجت الأسابيع', (b.weeklyTargets || []).join(' / '), (a.weeklyTargets || []).join(' / '));
    push('الموظفين', who, 'الحالة', b.active === false ? 'موقوف' : 'نشط', a.active === false ? 'موقوف' : 'نشط');
    push('الموظفين', who, 'ملاحظات', b.notes, a.notes);
    const rng = (list?: Array<{ from: string; to: string; note?: string; perDay?: number }>) =>
      (list || []).map((r) => `${r.from}→${r.to}${typeof r.perDay === 'number' ? ` (${r.perDay > 0 ? '+' : ''}${r.perDay}/يوم)` : ''}${r.note ? ` ${r.note}` : ''}`);
    push('الموظفين', who, 'الأجازات', rng(b.leaves), rng(a.leaves));
    push('الموظفين', who, 'تعديل مؤقت على الخطة', rng(b.planAdjustments), rng(a.planAdjustments));
  }
  for (const [id, b] of pa) if (!na.has(id)) push('الموظفين', b.name, 'حذف الموظف', b.name, '');

  // ---- QA targets
  const pq = new Map((prev.qaMembers || []).map((q) => [q.id, q]));
  for (const q of next.qaMembers || []) {
    const b = pq.get(q.id);
    if (b) push('أهداف الجودة', q.name, 'الهدف الشهري', b.monthlyTarget, q.monthlyTarget);
  }

  // ---- titles & permissions
  const PERM: Array<[keyof NonNullable<AppConfig['jobTitles']>[number], string]> = [
    ['admin', 'يشوف لوحة الإدارة'],
    ['evaluates', 'يقيّم مكالمات'],
    ['leadsTeam', 'مسؤول فريق'],
    ['evaluated', 'بيتقيّم على مكالماته'],
  ];
  const pt = new Map((prev.jobTitles || []).map((t) => [t.id, t]));
  const nt = new Map((next.jobTitles || []).map((t) => [t.id, t]));
  for (const [id, t] of nt) {
    const b = pt.get(id);
    if (!b) {
      push('التايتلات والصلاحيات', t.name, 'تايتل جديد', '', PERM.filter(([k]) => t[k]).map(([, l]) => l).join('، ') || 'من غير صلاحيات');
      continue;
    }
    push('التايتلات والصلاحيات', t.name, 'الاسم', b.name, t.name);
    for (const [k, label] of PERM) push('التايتلات والصلاحيات', t.name, label, Boolean(b[k]), Boolean(t[k]));
  }
  for (const [id, b] of pt) if (!nt.has(id)) push('التايتلات والصلاحيات', b.name, 'حذف التايتل', b.name, '');

  // ---- departments
  const pd = new Map((prev.departments || []).map((d) => [d.id, d]));
  const nd = new Map((next.departments || []).map((d) => [d.id, d]));
  for (const [id, d] of nd) {
    const b = pd.get(id);
    if (!b) push('الأقسام', d.name, 'قسم جديد', '', d.isSales ? 'مبيعات' : d.name);
    else {
      push('الأقسام', d.name, 'الاسم', b.name, d.name);
      push('الأقسام', d.name, 'قسم مبيعات', b.isSales, d.isSales);
    }
  }
  for (const [id, b] of pd) if (!nd.has(id)) push('الأقسام', b.name, 'حذف القسم', b.name, '');

  // ---- criteria
  const pc = new Map(prev.criteria.map((c) => [c.id, c]));
  const nc = new Map(next.criteria.map((c) => [c.id, c]));
  for (const [id, c] of nc) {
    const b = pc.get(id);
    if (!b) {
      push('بنود التقييم', c.name, 'بند جديد', '', `${c.category}`);
      continue;
    }
    push('بنود التقييم', c.name, 'الاسم', b.name, c.name);
    push('بنود التقييم', c.name, 'الفئة', b.category, c.category);
    push('بنود التقييم', c.name, 'تعريف الـ Pass', b.passDefinition, c.passDefinition);
    push('بنود التقييم', c.name, 'Auto Fail', b.autoFail, c.autoFail);
    const added = c.errorReasons.filter((r) => !b.errorReasons.includes(r));
    const removed = b.errorReasons.filter((r) => !c.errorReasons.includes(r));
    if (added.length) push('بنود التقييم', c.name, 'أسباب خطأ اتضافت', '', added);
    if (removed.length) push('بنود التقييم', c.name, 'أسباب خطأ اتشالت', removed, '');
  }
  for (const [id, b] of pc) if (!nc.has(id)) push('بنود التقييم', b.name, 'حذف البند', b.name, '');

  // ---- system targets
  const ST: Record<string, string> = {
    qualityTarget: 'تارجت الجودة %',
    excellentThreshold: 'حد الممتاز %',
    passThreshold: 'حد النجاح %',
    csatTarget: 'تارجت CSAT',
    dsatMaxTarget: 'أقصى DSAT',
    timerRedMinute: 'دقيقة تحذير التايمر',
    paretoVitalPct: 'نسبة باريتو %',
    signalMediumPct: 'إشارة الأخطاء — متوسط %',
    signalHighPct: 'إشارة الأخطاء — عالي %',
    autoRefreshEnabled: 'التحديث التلقائي',
    autoRefreshSec: 'فترة التحديث (ثانية)',
    workDays: 'أيام الشغل',
  };
  const ps = prev.systemTargets as unknown as Record<string, unknown>;
  const ns = next.systemTargets as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(ps || {}), ...Object.keys(ns || {})])) {
    if (k === 'dashboardLockConfigured') continue;
    push('إعدادات النظام', '', ST[k] || k, ps?.[k], ns?.[k]);
  }

  // ---- lists
  const listDiff = (area: string, a: string[] = [], b: string[] = []) => {
    const added = b.filter((x) => !a.includes(x));
    const removed = a.filter((x) => !b.includes(x));
    if (added.length) push(area, '', 'اتضاف', '', added);
    if (removed.length) push(area, '', 'اتشال', removed, '');
  };
  listDiff('الكورسات', prev.courses, next.courses);
  listDiff('مصادر الـ Lead', prev.leadSources, next.leadSources);

  // ---- tabs / sections: label + visibility + lock
  const sec = (area: string, a: Array<{ id: string; label?: string; visible?: boolean; requiresAdmin?: boolean }> = [], b: typeof a = []) => {
    const m = new Map(a.map((x) => [x.id, x]));
    for (const x of b) {
      const y = m.get(x.id);
      if (!y) continue;
      const name = x.label || x.id;
      push(area, name, 'الاسم', y.label, x.label);
      push(area, name, 'ظاهرة', y.visible !== false, x.visible !== false);
      push(area, name, 'مقفولة بالباسورد', Boolean(y.requiresAdmin), Boolean(x.requiresAdmin));
    }
  };
  sec('التبويبات', prev.tabs as never, next.tabs as never);
  sec('تابات التحليل', prev.analysisSections as never, next.analysisSections as never);

  // ---- anything else: one generic line per area
  const generic: Array<[keyof AppConfig, string]> = [
    ['sheetLayout', 'تصميم الشيت'],
    ['soundSettings', 'المؤثرات الصوتية'],
    ['voiceSettings', 'إعدادات الصوت'],
  ];
  for (const [k, label] of generic) {
    if (JSON.stringify(prev[k] ?? null) !== JSON.stringify(next[k] ?? null)) out.push({ area: label, item: '', field: 'اتعدّل', before: '', after: '' });
  }
  return out;
}

export function summarizeChanges(changes: AuditChange[]): string {
  if (!changes.length) return 'حفظ من غير تغييرات';
  const areas = [...new Set(changes.map((c) => c.area))];
  return `${changes.length} تعديل في: ${areas.join('، ')}`;
}
