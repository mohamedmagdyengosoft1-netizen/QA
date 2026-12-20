import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Gauge,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Mic,
  Plus,
  Save,
  Search,
  Settings,
  Sliders,
  Target,
  Trash2,
  Unlock,
  Upload,
  Users,
  Volume2,
  X,
  UserPlus,
  Pencil,
  BadgeCheck,
  History,
} from 'lucide-react';
import { OTHER_ERROR_REASON, SHEET_ENDPOINT, getAnalysisSections } from '../config';
import type { NavAnimationStyle } from '../config/navThemes';
import {
  bulkImportEvaluations,
  isSheetEndpointConfigured,
  saveAdminConfig,
} from '../services/sheetService';
import type {
  AgentTarget,
  AnalysisSectionConfig,
  AppConfig,
  AttributeCategory,
  EvaluationSubmission,
  GateTheme,
  QATarget,
  ScoringCriterion,
} from '../types';
import { playSoundEffect } from '../utils/audioAndSpeech';
import { formatLatinNumber, parseCsvOrJsonEvaluations } from '../utils/format';
import { LockScreenStudioView } from './gate/LockScreenStudioView';
import { AgentTargetsPanel } from './AgentTargetsPanel';
import { EmployeesPanel } from './EmployeesPanel';
import { CallFieldsCard, CoachingCard, NameInput } from './SheetDesignCards';
import { cleanOptions, sheetLayout } from '../utils/sheetLayout';
import { departments as getDepartments, isSalesAgent, jobTitles, syncDerived } from '../utils/people';
import { TitlesPanel } from './TitlesPanel';
import { AuditLogPanel } from './AuditLogPanel';
import { EvaluationsEditPanel } from './EvaluationsEditPanel';
import { DEFAULT_WORK_DAYS, WEEKDAYS } from '../utils/dailyPlan';
import { workDaysOf } from '../utils/targets';
import { FloatingCapsuleNav, type NavBarItem } from './nav/FloatingCapsuleNav';
import { NavPlaygroundView } from './nav/NavPlaygroundView';
import { RadialGauge } from './RadialGauge';

import { KPI_IDS, KPI_META, kpiWeights } from '../utils/kpis';
import { activeQaNames } from '../utils/people';
import { tr, trf } from '../i18n';
import { EN as EN_DICT } from '../i18n/en';
type AdminTabId =
  | 'employees'
  | 'titles'
  | 'agent-targets'
  | 'scorecard-attributes'
  | 'system-settings'
  | 'tab-management'
  | 'lock-screen'
  | 'nav-playground'
  | 'sound-effect'
  | 'bulk-import'
  | 'edit-evaluations'
  | 'audit';

/** Placeholder for the English input: the built-in translation if there is one. */
const EN_DEFAULT_HINT = (ar: string) => {
  const builtIn = EN_DICT[ar];
  return builtIn ? `English: ${builtIn}` : 'English';
};

const ADMIN_TABS: Array<{ id: AdminTabId; label: string; engLabel: string; icon: React.ReactNode }> = [
  { id: 'employees', label: 'إضافة موظف', engLabel: 'Employees', icon: <UserPlus className="w-4 h-4" /> },
  { id: 'titles', label: 'التايتلات والصلاحيات', engLabel: 'Titles & Permissions', icon: <BadgeCheck className="w-4 h-4" /> },
  { id: 'agent-targets', label: 'تحديد تارجت موظف المبيعات', engLabel: 'Sales Agent Targets', icon: <Users className="w-4 h-4" /> },
  { id: 'scorecard-attributes', label: 'تصميم الشيت', engLabel: 'Sheet Design', icon: <Sliders className="w-4 h-4" /> },
  { id: 'system-settings', label: 'إعدادات النظام', engLabel: 'System Settings', icon: <Settings className="w-4 h-4" /> },
  { id: 'tab-management', label: 'إدارة التبويبات', engLabel: 'Tab Management', icon: <FileSpreadsheet className="w-4 h-4" /> },
  { id: 'lock-screen', label: 'شاشة القفل', engLabel: 'Lock Screen', icon: <Lock className="w-4 h-4" /> },
  { id: 'nav-playground', label: 'ستوديو الحركات', engLabel: 'Style Studio', icon: <Layers className="w-4 h-4" /> },
  { id: 'sound-effect', label: 'المؤثرات الصوتية', engLabel: 'Sound Effect', icon: <Volume2 className="w-4 h-4" /> },
  { id: 'bulk-import', label: 'استيراد جماعي', engLabel: 'Bulk Import', icon: <Upload className="w-4 h-4" /> },
  { id: 'edit-evaluations', label: 'تعديل التقييمات', engLabel: 'Edit Evaluations', icon: <Pencil className="w-4 h-4" /> },
  { id: 'audit', label: 'سجل التعديلات', engLabel: 'Audit Log', icon: <History className="w-4 h-4" /> },
];

const APPS_SCRIPT_TEMPLATE = `function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const evalSheet = ss.getSheetByName("Evaluations") || ss.insertSheet("Evaluations");
  const cfgSheet = ss.getSheetByName("Config") || ss.insertSheet("Config");

  const rows = evalSheet.getDataRange().getValues();
  const evaluations = [];
  if (rows.length > 1) {
    const headers = rows[0];
    for (let i = 1; i < rows.length; i++) {
      const obj = {};
      headers.forEach((h, idx) => obj[h] = rows[i][idx]);
      if (typeof obj.attributeResults === "string" && obj.attributeResults) {
        try { obj.attributeResults = JSON.parse(obj.attributeResults); } catch(e) {}
      }
      if (typeof obj.coaching === "string" && obj.coaching) {
        try { obj.coaching = JSON.parse(obj.coaching); } catch(e) {}
      }
      evaluations.push(obj);
    }
  }
  const cfgVal = cfgSheet.getRange("A1").getValue();
  const config = cfgVal ? JSON.parse(cfgVal) : null;

  return ContentService
    .createTextOutput(JSON.stringify({ evaluations: evaluations.reverse(), config }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const payload = JSON.parse(e.postData.contents);

  if (payload.action === "saveConfig") {
    const cfgSheet = ss.getSheetByName("Config") || ss.insertSheet("Config");
    cfgSheet.getRange("A1").setValue(JSON.stringify(payload.config));
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  const evalSheet = ss.getSheetByName("Evaluations") || ss.insertSheet("Evaluations");
  if (evalSheet.getLastRow() === 0) {
    evalSheet.appendRow([
      "id","evaluator","employee","callDate","leadNumber","course","leadSource",
      "callDuration","callType","outcome","accuracy","customerCriticalAccuracy",
      "businessCriticalAccuracy","finalResult","passCount","failCount","naCount",
      "coaching","attributeResults","timestamp"
    ]);
  }

  const attrSheet = ss.getSheetByName("AttributeResults") || ss.insertSheet("AttributeResults");
  if (attrSheet.getLastRow() === 0) {
    attrSheet.appendRow(["evaluation_id","attribute_id","category","result","error_reason","comment"]);
  }

  const list = payload.action === "bulkImport" ? payload.evaluations : [payload.evaluation || payload];
  list.forEach(ev => {
    evalSheet.appendRow([
      ev.id, ev.evaluator, ev.employee, ev.callDate, ev.leadNumber,
      ev.course, ev.leadSource || "", ev.callDuration || "", ev.callType || "",
      ev.outcome, ev.accuracy, ev.customerCriticalAccuracy, ev.businessCriticalAccuracy,
      ev.finalResult, ev.passCount || 0, ev.failCount || 0, ev.naCount || 0,
      JSON.stringify(ev.coaching || {}), JSON.stringify(ev.attributeResults || []), ev.timestamp
    ]);
    if (Array.isArray(ev.attributeResults)) {
      ev.attributeResults.forEach(ar => {
        attrSheet.appendRow([
          ar.evaluation_id || ev.id,
          ar.attribute_id,
          ar.category,
          ar.result,
          ar.error_reason || "",
          ar.comment || ""
        ]);
      });
    }
  });

  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`;

interface AdminPanelViewProps {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  adminToken: string;
  darkMode: boolean;
  currentNavStyle: NavAnimationStyle;
  onApplyNavStyle: (style: NavAnimationStyle) => void;
  onHighlightHeader: () => void;
  onConfigSaved: (nextConfig: AppConfig) => void;
  onEvaluationsImported: () => Promise<void>;
  onLogout: () => void;
  onPreviewEmployee?: (name: string) => void;
  /** opens a saved evaluation in the score sheet for correcting */
  onEditEvaluation?: (ev: EvaluationSubmission) => void;
  initialTab?: AdminTabId;
}

export type { AdminTabId };
export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  config,
  evaluations,
  adminToken,
  darkMode,
  currentNavStyle,
  onApplyNavStyle,
  onHighlightHeader,
  onConfigSaved,
  onEvaluationsImported,
  onLogout,
  onPreviewEmployee,
  onEditEvaluation,
  initialTab,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab || 'employees');
  const [draft, setDraft] = useState<AppConfig>(() => structuredClone(config));
  const [agentSearch, setAgentSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // New inputs state
  const [newReasonByAttr, setNewReasonByAttr] = useState<Record<string, string>>({});
  const [newCourse, setNewCourse] = useState('');
  const [newLeadSource, setNewLeadSource] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkPreview, setBulkPreview] = useState<EvaluationSubmission[]>([]);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [previewGaugeKey, setPreviewGaugeKey] = useState<'score-sheet' | 'quality' | 'csat' | 'dsat'>('score-sheet');
  const [previewSampleVal, setPreviewSampleVal] = useState<number>(84);

  const evalCountsByAgent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ev of evaluations) {
      map[ev.employee] = (map[ev.employee] || 0) + 1;
    }
    return map;
  }, [evaluations]);

  const evalCountsByQa = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ev of evaluations) {
      map[ev.evaluator] = (map[ev.evaluator] || 0) + 1;
    }
    return map;
  }, [evaluations]);

  const filteredAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase();
    if (!q) return draft.agents;
    return draft.agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.qaOwner.toLowerCase().includes(q),
    );
  }, [draft.agents, agentSearch]);

  const handleSaveChanges = async () => {
    setSaveFeedback(null);
    setSaving(true);
    try {
      const nextConfig: AppConfig = {
        ...draft,
        teamLeaders: (draft.teamLeaders || []).filter((t) => t.name.trim()),
        courses: cleanOptions(draft.courses),
        leadSources: cleanOptions(draft.leadSources),
        systemTargets: {
          ...draft.systemTargets,
          dashboardLockConfigured: true,
        },
      };
      setDraft(nextConfig);
      await saveAdminConfig(nextConfig, adminToken);
      onConfigSaved(nextConfig);
      playSoundEffect('success', nextConfig.soundSettings);
      setSaveFeedback({
        type: 'ok',
        msg: tr("تم حفظ كل التغييرات وتحديث النظام لجميع الأجهزة."),
      });
    } catch (err: unknown) {
      playSoundEffect('warning', draft.soundSettings);
      setSaveFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : tr("فشل حفظ التغييرات."),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancelChanges = () => {
    setDraft(structuredClone(config));
    setSaveFeedback(null);
    playSoundEffect('click', config.soundSettings);
  };

  // Agent handlers
  const handleAddAgent = () => {
    const nextIdx = draft.agents.length + 1;
    const newAgent: AgentTarget = {
      id: `agent-${Date.now()}`,
      name: `موظف جديد ${nextIdx}`,
      email: '',
      qaOwner: '', // automatic on save
      monthlyTarget: 40,
      weeklyTargets: [10, 10, 10, 10],
      notes: '',
    };
    setDraft((prev) => ({ ...prev, agents: [newAgent, ...prev.agents] }));
  };

  const updateAgent = (id: string, patch: Partial<AgentTarget>) => {
    setDraft((prev) => ({
      ...prev,
      agents: prev.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const deleteAgent = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      agents: prev.agents.filter((a) => a.id !== id),
    }));
  };

  // QA targets live on the employee record (role 'quality'); qaMembers is derived from it.
  const updateQa = (id: string, patch: Partial<QATarget>) => {
    setDraft((prev) =>
      syncDerived({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === id && patch.monthlyTarget !== undefined ? { ...a, monthlyTarget: patch.monthlyTarget } : a,
        ),
      }),
    );
  };

  // Attribute handlers
  const handleAddCriterion = () => {
    const nextNum =
      draft.criteria.reduce((maxN, c) => Math.max(maxN, c.number || 0), 0) + 1;
    const newCrit: ScoringCriterion = {
      id: `attr_${Date.now()}`,
      number: nextNum,
      section: 'عام',
      name: 'بند تقييم جديد',
      passDefinition: 'وصف معيار النجاح لهذا البند',
      category: 'Customer Critical',
      autoFail: false,
      errorReasons: ['تقصير في تنفيذ البند', OTHER_ERROR_REASON],
    };
    setDraft((prev) => ({ ...prev, criteria: [...prev.criteria, newCrit] }));
  };

  const updateCriterion = (id: string, patch: Partial<ScoringCriterion>) => {
    setDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const deleteCriterion = (id: string) => {
    if (draft.criteria.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.filter((c) => c.id !== id),
    }));
  };

  const handleAddAttributeReason = (attrId: string) => {
    const raw = (newReasonByAttr[attrId] || '').trim();
    if (!raw) return;
    setDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.map((c) => {
        if (c.id !== attrId || c.errorReasons.includes(raw)) return c;
        const withoutOther = c.errorReasons.filter((r) => r !== OTHER_ERROR_REASON);
        const hasOther = c.errorReasons.includes(OTHER_ERROR_REASON);
        const nextReasons = hasOther
          ? [...withoutOther, raw, OTHER_ERROR_REASON]
          : [...c.errorReasons, raw];
        return { ...c, errorReasons: nextReasons };
      }),
    }));
    setNewReasonByAttr((prev) => ({ ...prev, [attrId]: '' }));
  };

  const handleDeleteAttributeReason = (attrId: string, reason: string) => {
    setDraft((prev) => ({
      ...prev,
      criteria: prev.criteria.map((c) => {
        if (c.id !== attrId || c.errorReasons.length <= 1) return c;
        return { ...c, errorReasons: c.errorReasons.filter((r) => r !== reason) };
      }),
    }));
  };

  // Tab reorder
  const moveTab = (index: number, direction: -1 | 1) => {
    const sorted = [...draft.tabs].sort((a, b) => a.order - b.order);
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const temp = sorted[index];
    sorted[index] = sorted[targetIdx];
    sorted[targetIdx] = temp;
    const reassigned = sorted.map((t, idx) => ({ ...t, order: idx + 1 }));
    setDraft((prev) => ({ ...prev, tabs: reassigned }));
  };

  // Bulk import handlers
  const handleParseBulk = (text: string) => {
    setBulkText(text);
    setBulkError(null);
    if (!text.trim()) {
      setBulkPreview([]);
      return;
    }
    try {
      const parsed = parseCsvOrJsonEvaluations(text);
      if (parsed.length === 0) {
        setBulkError(tr("مقدرتش أطلع صفوف صالحة. تأكد من تنسيق CSV أو JSON."));
      }
      setBulkPreview(parsed);
    } catch {
      setBulkError(tr("تنسيق النص مش صحيح. تأكد من صحة JSON أو CSV."));
      setBulkPreview([]);
    }
  };

  const handleBulkFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleParseBulk(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    if (bulkPreview.length === 0) return;
    setImporting(true);
    setBulkError(null);
    try {
      const count = await bulkImportEvaluations(bulkPreview, adminToken);
      await onEvaluationsImported();
      playSoundEffect('success', draft.soundSettings);
      setSaveFeedback({
        type: 'ok',
        msg: trf("تم استيراد {0} تقييم بنجاح!", [formatLatinNumber(count)]),
      });
      setBulkText('');
      setBulkPreview([]);
    } catch (err: unknown) {
      setBulkError(err instanceof Error ? err.message : tr("فشل الاستيراد."));
    } finally {
      setImporting(false);
    }
  };

  const downloadSampleCsv = () => {
    const csv = [
      'evaluator,employee,callDate,leadNumber,course,leadSource,callDuration,callType,outcome,accuracy,strengths,improvement,actionAndFollowUp,evaluationDuration,evaluationStartedAt',
      'سارة محمود,أحمد سمير,2026-12-15,LD-501,Full Stack Web Development,Facebook,07:20,أول مكالمة,Won,100,ترحيب ممتاز وعرض قيمة قوي قبل السعر,الحفاظ على نفس المستوى,شكر وتشجيع,06:40,2026-12-15T10:05:00',
      'يوسف حسن,كريم عادل,2026-12-15,LD-502,Data Analysis & BI,Instagram,05:45,متابعة,Follow-up,78,أسلوب هادئ ومحترم,الاستكشاف قبل ترشيح الكورس,مراجعة مكالمة نموذجية غداً,08:15,2026-12-15T12:30:00',
      'ندى أشرف,مصطفى نبيل,2026-12-14,LD-503,UI/UX Design,TikTok,04:10,إغلاق,Lost,56,بداية جيدة,طلب الإغلاق وتحديد موعد متابعة واضح,جلسة كوتشينج الخميس 2 ظهراً,05:50,2026-12-14T15:10:00',
    ].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'engosoft-sample-evaluations.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-pop-in">
      {/* Admin Header & Global Actions */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white">
            {tr("لوحة تحكم الإدارة")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr("تحكم كامل في الموظفين، فريق الجودة، بنود التقييم وأسباب الأخطاء، الأهداف، والتبويبات.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSaveChanges}
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-[0_8px_20px_rgba(37,99,235,0.28)] transition-all whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{tr("حفظ التغييرات")}</span>
          </button>

          <button
            type="button"
            onClick={handleCancelChanges}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>{tr("إلغاء")}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#FDECEC] dark:bg-rose-950/50 text-[#DC2626] dark:text-rose-300 text-xs font-extrabold hover:bg-rose-100 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{tr("تسجيل خروج")}</span>
          </button>
        </div>
      </header>

      {saveFeedback && (
        <div
          className={`p-4 rounded-2xl border text-sm font-bold flex items-center gap-2 ${
            saveFeedback.type === 'ok'
              ? 'bg-[#E7F6EE] dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-[#16A34A] dark:text-emerald-300'
              : 'bg-[#FDECEC] dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-[#DC2626] dark:text-rose-300'
          }`}
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{saveFeedback.msg}</span>
        </div>
      )}

      {/* Internal Admin Tabs Bar */}
      <FloatingCapsuleNav<AdminTabId>
        items={ADMIN_TABS.map((tab) => ({ ...tab, label: tr(tab.label) })) as NavBarItem<AdminTabId>[]}
        activeId={activeTab}
        styleMode={currentNavStyle}
        dir="rtl"
        onSelect={(id) => setActiveTab(id)}
        themeKey="nav-playground"
        scrollable
      />

      {/* Employees directory */}
      {activeTab === 'employees' && (
        <EmployeesPanel
          people={draft.agents}
          departments={getDepartments(draft)}
          titles={jobTitles(draft)}
          onManageTitles={() => setActiveTab('titles')}
          onPreviewEmployee={onPreviewEmployee}
          onChange={(people, deps) => setDraft((prev) => syncDerived({ ...prev, agents: people, departments: deps }))}
        />
      )}

      {activeTab === 'edit-evaluations' && (
        <EvaluationsEditPanel config={config} evaluations={evaluations} adminToken={adminToken} onEdit={(ev) => onEditEvaluation?.(ev)} onChanged={onEvaluationsImported} />
      )}
      {activeTab === 'audit' && <AuditLogPanel adminToken={adminToken} />}

      {/* Job titles & permissions */}
      {activeTab === 'titles' && (
        <TitlesPanel
          titles={jobTitles(draft)}
          people={draft.agents}
          onChange={(titles) => setDraft((prev) => syncDerived({ ...prev, jobTitles: titles }))}
        />
      )}

      {/* Sales agent targets (Sales + Agent only) */}
      {activeTab === 'agent-targets' && (
        <AgentTargetsPanel
          agents={draft.agents.filter((a) => isSalesAgent(a, draft))}
          qaMembers={draft.qaMembers}
          teamLeaders={draft.teamLeaders || []}
          evaluations={evaluations}
          workDays={workDaysOf(draft)}
          onChange={(next) =>
            setDraft((prev) => {
              const byId = new Map(next.map((a) => [a.id, a]));
              return syncDerived({ ...prev, agents: prev.agents.map((a) => byId.get(a.id) || a) });
            })
          }
        />
      )}

      {/* TAB 2: QA Targets */}

      {/* TAB 3: Scorecard Attributes & Per-Attribute Error Reasons */}
      {activeTab === 'scorecard-attributes' && (
        <div className="space-y-6">
          <CallFieldsCard
            layout={sheetLayout(draft)}
            onChange={(l) => setDraft((prev) => ({ ...prev, sheetLayout: l }))}
            courses={draft.courses}
            leadSources={draft.leadSources}
            onListsChange={(lists) => setDraft((prev) => ({ ...prev, ...lists }))}
          />

          <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
                  {tr("بنود التقييم وأسباب الأخطاء (Pass / Fail / N/A)")}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr("عدّل اسم البند، القسم، تعريف الـPass، التصنيف، تفعيل الـAuto-Fail ⛔، وقائمة الـError Reasons الخاصة بكل بند.")}
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddCriterion}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{tr("إضافة بند")}</span>
              </button>
            </div>

            <div className="space-y-4">
              {[...draft.criteria]
                .sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
                .map((attr) => (
                  <div
                    key={attr.id}
                    className="p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-3"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div className="md:col-span-1">
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          #
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={attr.number}
                          onChange={(e) =>
                            updateCriterion(attr.id, { number: Number(e.target.value) || 1 })
                          }
                          dir="ltr"
                          className="font-num w-full min-h-[42px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold tabular-nums"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          {tr("القسم (Section)")}
                        </label>
                        <input
                          type="text"
                          value={attr.section}
                          onChange={(e) => updateCriterion(attr.id, { section: e.target.value })}
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0F172A] dark:text-white"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={attr.sectionEn || ''}
                          onChange={(e) => updateCriterion(attr.id, { sectionEn: e.target.value })}
                          placeholder={EN_DEFAULT_HINT(attr.section)}
                          className="mt-1.5 w-full min-h-[34px] px-3 py-1 rounded-lg bg-white/70 dark:bg-slate-800/70 border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-latin text-slate-600 dark:text-slate-300 placeholder:text-slate-400"
                        />
                      </div>

                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          {tr("اسم البند")}
                        </label>
                        <input
                          type="text"
                          value={attr.name}
                          onChange={(e) => updateCriterion(attr.id, { name: e.target.value })}
                          className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={attr.nameEn || ''}
                          onChange={(e) => updateCriterion(attr.id, { nameEn: e.target.value })}
                          placeholder={EN_DEFAULT_HINT(attr.name)}
                          className="mt-1.5 w-full min-h-[34px] px-3 py-1 rounded-lg bg-white/70 dark:bg-slate-800/70 border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-latin text-slate-600 dark:text-slate-300 placeholder:text-slate-400"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          {tr("التصنيف (Category)")}
                        </label>
                        <select
                          value={attr.category}
                          onChange={(e) =>
                            updateCriterion(attr.id, {
                              category: e.target.value as AttributeCategory,
                            })
                          }
                          dir="ltr"
                          className="font-latin w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0F172A] dark:text-white"
                        >
                          <option value="Customer Critical">Customer Critical</option>
                          <option value="Business Critical">Business Critical</option>
                        </select>
                      </div>

                      <div className="md:col-span-2 flex items-end justify-between gap-2 pt-4">
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#DC2626] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={attr.autoFail}
                            onChange={(e) =>
                              updateCriterion(attr.id, { autoFail: e.target.checked })
                            }
                            className="w-4 h-4 accent-[#DC2626]"
                          />
                          <span>⛔ Auto-Fail</span>
                        </label>

                        <button
                          type="button"
                          onClick={() => deleteCriterion(attr.id)}
                          disabled={draft.criteria.length <= 1}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#DC2626] hover:bg-[#FDECEC] disabled:opacity-40"
                          aria-label={trf("حذف {0}", [attr.name])}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        {tr("تعريف الـPass (Pass Definition)")}
                      </label>
                      <input
                        type="text"
                        value={attr.passDefinition}
                        onChange={(e) =>
                          updateCriterion(attr.id, { passDefinition: e.target.value })
                        }
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                      />
                      <input
                          type="text"
                          dir="ltr"
                          value={attr.passDefinitionEn || ''}
                          onChange={(e) => updateCriterion(attr.id, { passDefinitionEn: e.target.value })}
                          placeholder={EN_DEFAULT_HINT(attr.passDefinition)}
                          className="mt-1.5 w-full min-h-[34px] px-3 py-1 rounded-lg bg-white/70 dark:bg-slate-800/70 border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-latin text-slate-600 dark:text-slate-300 placeholder:text-slate-400"
                        />
                    </div>

                    {/* Attribute-Specific Error Reasons */}
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                      <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {tr("أسباب الخطأ الخاصة بهذا البند (")}{formatLatinNumber(attr.errorReasons.length)})
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newReasonByAttr[attr.id] || ''}
                          onChange={(e) =>
                            setNewReasonByAttr((prev) => ({ ...prev, [attr.id]: e.target.value }))
                          }
                          placeholder={tr("أضف سبب خطأ جديد لهذا البند...")}
                          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddAttributeReason(attr.id)}
                          className="min-h-[40px] px-4 rounded-xl bg-[#2563EB] text-white text-xs font-bold hover:bg-blue-700"
                        >
                          {tr("إضافة")}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {attr.errorReasons.map((reason) => (
                          <div
                            key={reason}
                            className="flex items-start justify-between gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-slate-700 dark:text-slate-200">{reason}</span>
                              <input
                                type="text"
                                dir="ltr"
                                value={attr.errorReasonsEn?.[reason] || ''}
                                onChange={(e) =>
                                  updateCriterion(attr.id, {
                                    errorReasonsEn: { ...(attr.errorReasonsEn || {}), [reason]: e.target.value },
                                  })
                                }
                                placeholder={EN_DEFAULT_HINT(reason)}
                                className="mt-1 w-full min-h-[28px] px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-latin text-slate-600 dark:text-slate-300 placeholder:text-slate-400"
                              />
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteAttributeReason(attr.id, reason)}
                              disabled={attr.errorReasons.length <= 1}
                              className="text-[#DC2626] hover:text-rose-700 disabled:opacity-30 shrink-0"
                              aria-label={trf("حذف {0}", [reason])}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </section>

          <CoachingCard layout={sheetLayout(draft)} onChange={(l) => setDraft((prev) => ({ ...prev, sheetLayout: l }))} />
        </div>
      )}

      {/* TAB 4: System Settings */}
      {activeTab === 'system-settings' && (
        <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#2563EB] dark:text-blue-400">
                <Gauge className="w-4 h-4" />
                <span>{tr("تارجت ونطاقات العدادات")}</span>
              </div>
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white mt-0.5">
                {tr("ضبط تارجت العدادات وحدود النتيجة النهائية")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr("عدّل تارجت كل عداد وشاهد حركة علامة الهدف (T: %) والألوان في المعاينة الحية فوراً.")}
              </p>
            </div>

            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={saving}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-2xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-[0_8px_20px_rgba(37,99,235,0.22)] transition-all"
            >
              <Save className="w-4 h-4" />
              <span>{tr("حفظ تارجت العدادات")}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left/Start: 4 Gauge Target Control Cards + Warning Band */}
            <div className="xl:col-span-7 space-y-3.5">
              {/* 1. Score Sheet Gauge */}
              <div
                onClick={() => setPreviewGaugeKey('score-sheet')}
                className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-3 ${
                  previewGaugeKey === 'score-sheet'
                    ? 'bg-blue-50/60 dark:bg-blue-950/20 border-[#2563EB]/50'
                    : 'bg-[#EEF0FA]/55 dark:bg-slate-900/70 border-slate-200/70 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                      {tr("عداد شيت التقييم (ملخص التقييم المباشر)")}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr("يحدد علامة")} <span className="font-num font-bold">T:</span> {tr("في عداد شيت التقييم وحد النجاح والتميز")}
                    </div>
                  </div>
                  <span className="font-num text-xs font-extrabold px-2.5 py-1 rounded-full bg-[#0284C7] text-white" dir="ltr">
                    T: {formatLatinNumber(draft.systemTargets.passThreshold ?? 75)}%
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                      <span>{tr("تارجت النجاح (PASS %)")}</span>
                      <span className="font-num text-[#2563EB] tabular-nums" dir="ltr">
                        {formatLatinNumber(draft.systemTargets.passThreshold ?? 75)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="range"
                        min={10}
                        max={98}
                        value={draft.systemTargets.passThreshold ?? 75}
                        onChange={(e) => {
                          setPreviewGaugeKey('score-sheet');
                          setDraft((prev) => ({
                            ...prev,
                            systemTargets: {
                              ...prev.systemTargets,
                              passThreshold: Number(e.target.value) || 0,
                            },
                          }));
                        }}
                        className="eng-slider flex-1 bg-slate-300 dark:bg-slate-700"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={draft.systemTargets.passThreshold ?? 75}
                        onChange={(e) => {
                          setPreviewGaugeKey('score-sheet');
                          setDraft((prev) => ({
                            ...prev,
                            systemTargets: {
                              ...prev.systemTargets,
                              passThreshold: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                            },
                          }));
                        }}
                        dir="ltr"
                        className="font-num w-16 min-h-[38px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                      <span>{tr("حد التميز (PASS — Excellent %)")}</span>
                      <span className="font-num text-[#16A34A] tabular-nums" dir="ltr">
                        {formatLatinNumber(draft.systemTargets.excellentThreshold ?? 90)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="range"
                        min={20}
                        max={100}
                        value={draft.systemTargets.excellentThreshold ?? 90}
                        onChange={(e) => {
                          setPreviewGaugeKey('score-sheet');
                          setDraft((prev) => ({
                            ...prev,
                            systemTargets: {
                              ...prev.systemTargets,
                              excellentThreshold: Number(e.target.value) || 0,
                            },
                          }));
                        }}
                        className="eng-slider flex-1 bg-slate-300 dark:bg-slate-700"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={draft.systemTargets.excellentThreshold ?? 90}
                        onChange={(e) => {
                          setPreviewGaugeKey('score-sheet');
                          setDraft((prev) => ({
                            ...prev,
                            systemTargets: {
                              ...prev.systemTargets,
                              excellentThreshold: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                            },
                          }));
                        }}
                        dir="ltr"
                        className="font-num w-16 min-h-[38px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Quality Target */}
              <div
                onClick={() => setPreviewGaugeKey('quality')}
                className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                  previewGaugeKey === 'quality'
                    ? 'bg-blue-50/60 dark:bg-blue-950/20 border-[#2563EB]/50'
                    : 'bg-[#EEF0FA]/55 dark:bg-slate-900/70 border-slate-200/70 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                      {tr("عداد متوسط الجودة (لوحة التحليل)")}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr("التارجت المستهدف لمتوسط دقة المكالمات Quality Score")}
                    </div>
                  </div>
                  <span className="font-num text-xs font-extrabold px-2.5 py-1 rounded-full bg-[#0284C7] text-white" dir="ltr">
                    T: {formatLatinNumber(draft.systemTargets.qualityTarget)}%
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={10}
                    max={98}
                    value={draft.systemTargets.qualityTarget}
                    onChange={(e) => {
                      setPreviewGaugeKey('quality');
                      setDraft((prev) => ({
                        ...prev,
                        systemTargets: {
                          ...prev.systemTargets,
                          qualityTarget: Number(e.target.value) || 0,
                        },
                      }));
                    }}
                    className="eng-slider flex-1 bg-slate-300 dark:bg-slate-700"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={draft.systemTargets.qualityTarget}
                    onChange={(e) => {
                      setPreviewGaugeKey('quality');
                      setDraft((prev) => ({
                        ...prev,
                        systemTargets: {
                          ...prev.systemTargets,
                          qualityTarget: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        },
                      }));
                    }}
                    dir="ltr"
                    className="font-num w-18 min-h-[40px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums"
                  />
                </div>
              </div>

              {/* 3. CSAT / PASS Target */}
              <div
                onClick={() => setPreviewGaugeKey('csat')}
                className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                  previewGaugeKey === 'csat'
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-[#16A34A]/50'
                    : 'bg-[#EEF0FA]/55 dark:bg-slate-900/70 border-slate-200/70 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                      {tr("عداد مكالمات PASS (لوحة التحليل)")}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tr("نسبة المكالمات المستهدف نجاحها بدون أخطاء حرجة")}
                    </div>
                  </div>
                  <span className="font-num text-xs font-extrabold px-2.5 py-1 rounded-full bg-[#0284C7] text-white" dir="ltr">
                    T: {formatLatinNumber(draft.systemTargets.csatTarget)}%
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={10}
                    max={98}
                    value={draft.systemTargets.csatTarget}
                    onChange={(e) => {
                      setPreviewGaugeKey('csat');
                      setDraft((prev) => ({
                        ...prev,
                        systemTargets: {
                          ...prev.systemTargets,
                          csatTarget: Number(e.target.value) || 0,
                        },
                      }));
                    }}
                    className="eng-slider flex-1 bg-slate-300 dark:bg-slate-700"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={draft.systemTargets.csatTarget}
                    onChange={(e) => {
                      setPreviewGaugeKey('csat');
                      setDraft((prev) => ({
                        ...prev,
                        systemTargets: {
                          ...prev.systemTargets,
                          csatTarget: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        },
                      }));
                    }}
                    dir="ltr"
                    className="font-num w-18 min-h-[40px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums"
                  />
                </div>
              </div>

              {/* 4. DSAT / FAIL Max Ceiling + Warning Band */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div
                  onClick={() => setPreviewGaugeKey('dsat')}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                    previewGaugeKey === 'dsat'
                      ? 'bg-rose-50/70 dark:bg-rose-950/25 border-[#DC2626]/50'
                      : 'bg-[#EEF0FA]/55 dark:bg-slate-900/70 border-slate-200/70 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                      {tr("الحد الأقصى للـFAIL %")}
                    </span>
                    <span className="font-num text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#0284C7] text-white" dir="ltr">
                      T: {formatLatinNumber(draft.systemTargets.dsatMaxTarget)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={2}
                      max={60}
                      value={draft.systemTargets.dsatMaxTarget}
                      onChange={(e) => {
                        setPreviewGaugeKey('dsat');
                        setDraft((prev) => ({
                          ...prev,
                          systemTargets: {
                            ...prev.systemTargets,
                            dsatMaxTarget: Number(e.target.value) || 0,
                          },
                        }));
                      }}
                      className="eng-slider flex-1 bg-slate-300 dark:bg-slate-700"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={draft.systemTargets.dsatMaxTarget}
                      onChange={(e) => {
                        setPreviewGaugeKey('dsat');
                        setDraft((prev) => ({
                          ...prev,
                          systemTargets: {
                            ...prev.systemTargets,
                            dsatMaxTarget: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          },
                        }));
                      }}
                      dir="ltr"
                      className="font-num w-16 min-h-[38px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#EEF0FA]/55 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#0F172A] dark:text-white">
                      {tr("عرض المنطقة الصفراء")}
                    </span>
                    <span className="font-num text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-white" dir="ltr">
                      ±{formatLatinNumber(draft.systemTargets.gaugeWarningBand ?? 10)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={2}
                      max={25}
                      value={draft.systemTargets.gaugeWarningBand ?? 10}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          systemTargets: {
                            ...prev.systemTargets,
                            gaugeWarningBand: Number(e.target.value) || 10,
                          },
                        }))
                      }
                      className="eng-slider flex-1 bg-slate-300 dark:bg-slate-700"
                    />
                    <input
                      type="number"
                      min={2}
                      max={30}
                      value={draft.systemTargets.gaugeWarningBand ?? 10}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          systemTargets: {
                            ...prev.systemTargets,
                            gaugeWarningBand: Math.max(2, Math.min(30, Number(e.target.value) || 10)),
                          },
                        }))
                      }
                      dir="ltr"
                      className="font-num w-16 min-h-[38px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right/End: Live 3D Gauge Target Preview */}
            <div className="xl:col-span-5 space-y-3">
              <div className="flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-2xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                {(
                  [
                    { id: 'score-sheet', label: tr("شيت التقييم") },
                    { id: 'quality', label: tr("متوسط الجودة") },
                    { id: 'csat', label: tr("مكالمات PASS") },
                    { id: 'dsat', label: tr("مكالمات FAIL") },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreviewGaugeKey(item.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-[11px] font-extrabold transition-all ${
                      previewGaugeKey === item.id
                        ? 'bg-[#2563EB] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <RadialGauge
                title={
                  previewGaugeKey === 'score-sheet'
                    ? tr("معاينة: عداد شيت التقييم")
                    : previewGaugeKey === 'quality'
                      ? tr("معاينة: متوسط الجودة")
                      : previewGaugeKey === 'csat'
                        ? tr("معاينة: مكالمات PASS")
                        : tr("معاينة: مكالمات FAIL / Coaching")
                }
                subtitle={tr("معاينة حية لمكان التارجت ونطاق الألوان")}
                value={previewSampleVal}
                target={
                  previewGaugeKey === 'score-sheet'
                    ? draft.systemTargets.passThreshold ?? 75
                    : previewGaugeKey === 'quality'
                      ? draft.systemTargets.qualityTarget
                      : previewGaugeKey === 'csat'
                        ? draft.systemTargets.csatTarget
                        : draft.systemTargets.dsatMaxTarget
                }
                warningBand={draft.systemTargets.gaugeWarningBand ?? 10}
                invertZones={previewGaugeKey === 'dsat'}
                dotColor={previewGaugeKey === 'dsat' ? '#DC2626' : '#2563EB'}
                cardClassName={
                  previewGaugeKey === 'dsat'
                    ? 'bg-gradient-to-b from-[#FFF5F5] to-[#FDECEC] dark:from-[#291820] dark:to-[#1F141B]'
                    : 'bg-gradient-to-b from-[#F3FCF8] to-[#E7F6EE] dark:from-[#162426] dark:to-[#121D22]'
                }
              />

              <div className="p-3.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-600 dark:text-slate-300">{tr("اختبار حركة الإبرة في المعاينة")}</span>
                  <span className="font-num font-extrabold text-[#2563EB] tabular-nums" dir="ltr">
                    {formatLatinNumber(previewSampleVal)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={previewSampleVal}
                  onChange={(e) => setPreviewSampleVal(Number(e.target.value) || 0)}
                  className="eng-slider w-full bg-slate-300 dark:bg-slate-700"
                />
              </div>
            </div>
          </div>

          {/* Analysis auto-refresh (applies to every screen) */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr("التحديث التلقائي للوحة التحليل")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr("كل الشاشات المفتوحة على لوحة التحليل بتجيب التقييمات الجديدة لوحدها. زرار التحديث اليدوي بيفضل موجود للكل.")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
              <label className="inline-flex items-center gap-2.5 cursor-pointer text-sm font-bold text-[#0F172A] dark:text-white">
                <input
                  type="checkbox"
                  checked={draft.systemTargets.autoRefreshEnabled !== false}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, systemTargets: { ...prev.systemTargets, autoRefreshEnabled: e.target.checked } }))
                  }
                  className="w-5 h-5 accent-[#2563EB]"
                />
                {tr("تشغيل التحديث التلقائي")}
              </label>
              <span className="w-px h-6 bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
              <span className="text-xs font-bold text-slate-500">{tr("كل:")}</span>
              {([15, 30, 60, 300] as const).map((sec) => {
                const on = (draft.systemTargets.autoRefreshSec ?? 30) === sec;
                const disabled = draft.systemTargets.autoRefreshEnabled === false;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={disabled}
                    onClick={() => setDraft((prev) => ({ ...prev, systemTargets: { ...prev.systemTargets, autoRefreshSec: sec } }))}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors disabled:opacity-40 ${
                      on ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {sec < 60 ? trf('{0} ثانية', [sec]) : sec === 60 ? tr('دقيقة') : trf('{0} دقايق', [sec / 60])}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Work days — used by the daily plan */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr("أيام الشغل")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr("«خطة اليوم» بتقسم تارجت الشهر على أيام الشغل الفاضلة.")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
              {WEEKDAYS.map((name, day) => {
                const cur = draft.systemTargets.workDays?.length ? draft.systemTargets.workDays : DEFAULT_WORK_DAYS;
                const on = cur.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setDraft((prev) => {
                        const base = prev.systemTargets.workDays?.length ? prev.systemTargets.workDays : DEFAULT_WORK_DAYS;
                        const next = on ? base.filter((d) => d !== day) : [...base, day].sort();
                        return next.length ? { ...prev, systemTargets: { ...prev.systemTargets, workDays: next } } : prev;
                      })
                    }
                    className={`min-h-[38px] px-4 rounded-xl text-xs font-extrabold border transition-colors ${
                      on ? 'bg-[#0046FF] text-white border-[#0046FF]' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {tr(name)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Analysis & productivity thresholds */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr("حدود التحليل والإنتاجية")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr("بتتحكم في إشارة الأخطاء (منخفض / متوسط / عالي)، ولون تايمر التقييم، وحد «القليل الحيوي» في Pareto.")}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {(
                [
                  {
                    key: 'signalMediumPct',
                    label: tr("إشارة «متوسط» من نسبة خطأ"),
                    unit: '%',
                    min: 1,
                    max: 99,
                    def: 20,
                    hint: tr("أقل من كده = منخفض"),
                  },
                  {
                    key: 'signalHighPct',
                    label: tr("إشارة «عالي» من نسبة خطأ"),
                    unit: '%',
                    min: 2,
                    max: 100,
                    def: 50,
                    hint: tr("لازم تكون أكبر من حد «متوسط»"),
                  },
                  {
                    key: 'timerRedMinute',
                    label: tr("التايمر يحمّر عند الدقيقة"),
                    unit: tr("دقيقة"),
                    min: 1,
                    max: 60,
                    def: 7,
                    hint: tr("الألوان بتتدرج من الأزرق للأحمر لحد الدقيقة دي"),
                  },
                  {
                    key: 'paretoVitalPct',
                    label: tr("حد «القليل الحيوي» في Pareto"),
                    unit: '%',
                    min: 50,
                    max: 95,
                    def: 80,
                    hint: tr("القاعدة المعروفة 80%"),
                  },
                ] as const
              ).map((f) => {
                const value = (draft.systemTargets[f.key] as number | undefined) ?? f.def;
                return (
                  <label
                    key={f.key}
                    className="block p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800"
                  >
                    <span className="block text-xs font-extrabold text-slate-600 dark:text-slate-300">{f.label}</span>
                    <span className="mt-2 flex items-center gap-2">
                      <input
                        type="number"
                        min={f.min}
                        max={f.max}
                        value={value}
                        onChange={(e) => {
                          let v = Math.round(Number(e.target.value) || f.def);
                          v = Math.max(f.min, Math.min(f.max, v));
                          setDraft((prev) => {
                            const st = { ...prev.systemTargets, [f.key]: v };
                            // keep medium < high
                            const med = st.signalMediumPct ?? 20;
                            const high = st.signalHighPct ?? 50;
                            if (f.key === 'signalMediumPct' && v >= high) st.signalHighPct = Math.min(100, v + 1);
                            if (f.key === 'signalHighPct' && v <= med) st.signalMediumPct = Math.max(1, v - 1);
                            return { ...prev, systemTargets: st };
                          });
                        }}
                        dir="ltr"
                        className="font-num w-24 min-h-[42px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold tabular-nums"
                      />
                      <span className="text-xs font-bold text-slate-500">{f.unit}</span>
                    </span>
                    <span className="block mt-1.5 text-[11px] text-slate-400">{f.hint}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Coaching Tracking + KPIs */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">{tr("الكوتشينج والـ KPIs")}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr("أي تقييم Critical Error أو Needs Coaching بيفتح حالة كوتشينج لوحده. هنا بتحدد الميعاد، وقاعدة الغلط المتكرر، ووزن كل جزء في درجة الـ KPI.")}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  { key: 'coachingSlaHours', label: tr("ميعاد الكوتشينج"), unit: tr("ساعة"), min: 1, max: 720, def: 72, hint: tr("من وقت التقييم — بتتحسب على أيام الشغل بس") },
                  { key: 'coachingRepeatCount', label: tr("الغلط المتكرر: عدد المرات"), unit: tr("مرات"), min: 2, max: 20, def: 3, hint: tr("نفس البند يقع العدد ده من المرات…") },
                  { key: 'coachingRepeatDays', label: tr("الغلط المتكرر: خلال"), unit: tr("يوم"), min: 1, max: 365, def: 30, hint: tr("…خلال الأيام دي = حالة كوتشينج حتى لو التقييم عدّى") },
                ] as const
              ).map((f) => {
                const value = (draft.systemTargets[f.key] as number | undefined) ?? f.def;
                return (
                  <label key={f.key} className="block p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                    <span className="block text-xs font-extrabold text-slate-600 dark:text-slate-300">{f.label}</span>
                    <span className="mt-2 flex items-center gap-2">
                      <input
                        type="number"
                        min={f.min}
                        max={f.max}
                        value={value}
                        onChange={(e) => {
                          let v = Math.round(Number(e.target.value));
                          if (!Number.isFinite(v)) v = f.def;
                          v = Math.max(f.min, Math.min(f.max, v));
                          setDraft((prev) => ({ ...prev, systemTargets: { ...prev.systemTargets, [f.key]: v } }));
                        }}
                        dir="ltr"
                        className="font-num w-24 min-h-[42px] text-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold tabular-nums"
                      />
                      <span className="text-xs font-bold text-slate-500">{f.unit}</span>
                    </span>
                    <span className="block mt-1.5 text-[11px] text-slate-400">{f.hint}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] font-semibold text-slate-500">{tr("الميعاد الجديد بيتطبّق على الحالات اللي هتتفتح بعد الحفظ، مش على المفتوحة دلوقتي.")}</p>
            {/* Scorecard weights */}
            {(() => {
              const w = kpiWeights(draft);
              const total = KPI_IDS.reduce((sum, id) => sum + w[id], 0);
              return (
                <div className="p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">{tr("أوزان الـ KPIs (Scorecard الكوالتي)")}</span>
                    <span className={`font-num text-xs font-extrabold px-2.5 py-1 rounded-lg ${total === 100 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'}`}>
                      {trf("المجموع {0}%", [total])}{total === 100 ? ' ✓' : ` — ${tr("لازم يبقى 100%")}`}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    {KPI_IDS.map((id) => (
                      <label key={id} className="block p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                        <span className={`block text-[10px] font-extrabold uppercase ${KPI_META[id].group === 'monitoring' ? 'text-[#0046FF] dark:text-blue-300' : 'text-violet-600 dark:text-violet-300'}`}>
                          {KPI_META[id].group === 'monitoring' ? 'Monitoring' : 'Coaching'}
                        </span>
                        <span className="block text-xs font-extrabold text-[#0F172A] dark:text-white">{KPI_META[id].name}</span>
                        <span className="mt-1.5 flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={w[id]}
                            dir="ltr"
                            onChange={(e) => {
                              const v = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                              setDraft((prev) => ({ ...prev, systemTargets: { ...prev.systemTargets, kpiWeights: { ...kpiWeights(prev), [id]: v } } }));
                            }}
                            className="font-num w-16 min-h-[36px] text-center rounded-lg bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold"
                          />
                          <span className="text-xs font-bold text-slate-500">%</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                  {tr("ربط Google Sheet (Apps Script Endpoint)")}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr("الحالة الحالية:")}{' '}
                  <span className="font-bold text-[#2563EB]">
                    {isSheetEndpointConfigured()
                      ? tr("متصل بـ Google Apps Script")
                      : tr("يعمل على قاعدة التخزين المؤقتة لحين لصق رابط SHEET_ENDPOINT في src/config.ts")}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(APPS_SCRIPT_TEMPLATE);
                  setCopiedScript(true);
                  setTimeout(() => setCopiedScript(false), 2000);
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EEF0FA] dark:bg-slate-800 text-xs font-bold text-[#0F172A] dark:text-white hover:bg-blue-50 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedScript ? tr("تم النسخ!") : tr("نسخ كود Apps Script")}</span>
              </button>
            </div>
            <div className="font-num text-xs bg-slate-900 text-slate-200 p-4 rounded-2xl overflow-x-auto" dir="ltr">
              <div>SHEET_ENDPOINT = &quot;{SHEET_ENDPOINT}&quot;</div>
            </div>
          </div>
        </section>
      )}

      {/* TAB 5: Tab Management */}
      {activeTab === 'tab-management' && (
        <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-4">
          <div>
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
              {tr("إدارة وإعادة ترتيب وصلاحيات تبويبات القائمة")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr("تقدر تخفي أو تظهر التبويبات، تعيد ترتيبها، أو تقفل «لوحة التحليل ونظرة عامة» على الموظف برمز الإدارة، وبعدين تضغط «حفظ التغييرات».")}
            </p>
          </div>

          <div className="space-y-2.5">
            {[...draft.tabs]
              .sort((a, b) => a.order - b.order)
              .map((tab, idx, arr) => (
                <div
                  key={tab.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-num text-xs font-extrabold text-slate-400 w-6">
                      0{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={tab.label}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          tabs: prev.tabs.map((t) =>
                            t.id === tab.id ? { ...t, label: e.target.value } : t,
                          ),
                        }))
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white"
                    />
                    {tab.id === 'dashboard' && (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        {tr("يشمل: نظرة عامة · تحليل الأخطاء · Pareto")}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {tab.id === 'dashboard' && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            systemTargets: {
                              ...prev.systemTargets,
                              dashboardLockConfigured: true,
                            },
                            tabs: prev.tabs.map((t) =>
                              t.id === tab.id ? { ...t, requiresAdmin: !t.requiresAdmin } : t,
                            ),
                          }))
                        }
                        className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors whitespace-nowrap ${
                          tab.requiresAdmin
                            ? 'bg-[#FDECEC] dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-[#DC2626] dark:text-rose-300'
                            : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-[#2563EB] dark:text-blue-300'
                        }`}
                      >
                        {tab.requiresAdmin ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>{tr("مقفول على الموظف (إدارة فقط)")}</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{tr("مفتوح للجميع")}</span>
                          </>
                        )}
                      </button>
                    )}

                    {tab.id === 'admin-panel' && (
                      <span className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70">
                        <Lock className="w-3.5 h-3.5" />
                        <span>{tr("إدارة فقط دائماً")}</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => moveTab(idx, -1)}
                      disabled={idx === 0}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                      aria-label={tr("تحريك لأعلى")}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveTab(idx, 1)}
                      disabled={idx === arr.length - 1}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                      aria-label={tr("تحريك لأسفل")}
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          tabs: prev.tabs.map((t) =>
                            t.id === tab.id ? { ...t, visible: !t.visible } : t,
                          ),
                        }))
                      }
                      className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                        tab.visible
                          ? 'bg-[#E7F6EE] text-[#16A34A]'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {tab.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      <span>{tab.visible ? tr("ظاهر") : tr("مخفي")}</span>
                    </button>
                  </div>
                </div>
              ))}
          </div>

          {/* Analysis sub-tabs + Productivity */}
          <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800">
            <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
              {tr("أقسام لوحة التحليل والإنتاجية")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
              {tr("إظهار أو إخفاء كل قسم عن الموظفين، أو قفله برمز الإدارة. الأدمن بيشوف كل الأقسام دايماً. قفل «لوحة التحليل» فوق بيقفل أقسامها كلها.")}
            </p>
            <div className="space-y-2.5">
              {getAnalysisSections(draft).map((sec) => {
                const label =
                  sec.id === 'overview'
                    ? tr("نظرة عامة")
                    : sec.id === 'agents'
                    ? tr("أداء الموظفين")
                    : sec.id === 'teams'
                      ? tr("أداء الفرق")
                      : sec.id === 'errors'
                      ? tr("تحليل الأخطاء")
                      : sec.id === 'pareto'
                        ? 'Pareto Analysis'
                        : sec.id === 'comments'
                        ? tr("تحليل كومنتات الكوالتي")
                        : sec.id === 'plan'
                        ? tr("خطة اليوم")
                        : tr("الإنتاجية");
                const patch = (p: Partial<AnalysisSectionConfig>) =>
                  setDraft((prev) => ({
                    ...prev,
                    analysisSections: getAnalysisSections(prev).map((x) => (x.id === sec.id ? { ...x, ...p } : x)),
                  }));
                return (
                  <div
                    key={sec.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                      <div className="flex-1 max-w-xs">
                        <NameInput value={sec.label ?? ''} fallback={label} onChange={(v) => patch({ label: v || undefined })} />
                      </div>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-white/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        {sec.id === 'productivity' || sec.id === 'plan' ? tr("قسم مستقل") : tr("داخل لوحة التحليل")}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => patch({ requiresAdmin: !sec.requiresAdmin })}
                        className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors whitespace-nowrap ${
                          sec.requiresAdmin
                            ? 'bg-[#FDECEC] dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-[#DC2626] dark:text-rose-300'
                            : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-[#2563EB] dark:text-blue-300'
                        }`}
                      >
                        {sec.requiresAdmin ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        <span>{sec.requiresAdmin ? tr("مقفول على الموظف (إدارة فقط)") : tr("مفتوح للجميع")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => patch({ visible: !sec.visible })}
                        className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                          sec.visible
                            ? 'bg-[#E7F6EE] text-[#16A34A]'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {sec.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        <span>{sec.visible ? tr("ظاهر") : tr("مخفي")}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* TAB 6: Lock Screen Selector & Live Preview */}
      {activeTab === 'lock-screen' && (
        <LockScreenStudioView
          selectedTheme={(draft.systemTargets.gateTheme as GateTheme) || 'padlock'}
          soundEnabled={draft.soundSettings.enabled}
          appDarkMode={darkMode}
          saving={saving}
          onSelectTheme={(theme) =>
            setDraft((prev) => ({
              ...prev,
              systemTargets: { ...prev.systemTargets, gateTheme: theme },
            }))
          }
          onSaveNow={async (theme) => {
            const nextDraft: AppConfig = {
              ...draft,
              systemTargets: { ...draft.systemTargets, gateTheme: theme },
            };
            setDraft(nextDraft);
            setSaveFeedback(null);
            setSaving(true);
            try {
              await saveAdminConfig(nextDraft, adminToken);
              onConfigSaved(nextDraft);
              playSoundEffect('success', nextDraft.soundSettings);
              setSaveFeedback({
                type: 'ok',
                msg:
                  theme === 'padlock'
                    ? tr("تم اعتماد وحفظ «قفل الأرقام ثلاثي الأبعاد» كشاشة القفل الافتراضية.")
                    : tr("تم اعتماد وحفظ «الكرة الزجاجية السائلة» كشاشة القفل الافتراضية."),
              });
            } catch (err: unknown) {
              playSoundEffect('warning', nextDraft.soundSettings);
              setSaveFeedback({
                type: 'err',
                msg: err instanceof Error ? err.message : tr("فشل حفظ شاشة القفل."),
              });
            } finally {
              setSaving(false);
            }
          }}
        />
      )}

      {/* TAB 7: Style Studio (Nav Playground) */}
      {activeTab === 'nav-playground' && (
        <NavPlaygroundView
          currentHeaderStyle={currentNavStyle}
          isAdminUnlocked={true}
          onApplyStyleToHeader={(next) => {
            onApplyNavStyle(next);
            setDraft((prev) => ({
              ...prev,
              systemTargets: { ...prev.systemTargets, navStyle: next },
            }));
          }}
          onHighlightHeader={onHighlightHeader}
        />
      )}

      {/* TAB 7: Sound Effect */}
      {activeTab === 'sound-effect' && (
        <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-5 max-w-2xl">
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
            {tr("المؤثرات الصوتية (Sound Effect)")}
          </h2>

          <label className="flex items-center justify-between p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 cursor-pointer">
            <div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-white">
                {tr("تشغيل المؤثرات الصوتية")}
              </div>
              <div className="text-xs text-slate-500">
                {tr("صوت نجاح عند إرسال التقييم أو تنبيه عند وجود نقص في الأسباب")}
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.soundSettings.enabled}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  soundSettings: { ...prev.soundSettings, enabled: e.target.checked },
                }))
              }
              className="w-5 h-5 accent-[#2563EB]"
            />
          </label>

          <div className="p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900/70 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>{tr("مستوى الصوت")}</span>
              <span className="font-num tabular-nums" dir="ltr">
                {formatLatinNumber(Math.round(draft.soundSettings.volume * 100))}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.1}
              value={draft.soundSettings.volume}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  soundSettings: { ...prev.soundSettings, volume: Number(e.target.value) },
                }))
              }
              className="eng-slider w-full bg-slate-300"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                playSoundEffect('success', { ...draft.soundSettings, enabled: true })
              }
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#16A34A] text-white text-xs font-bold hover:bg-emerald-700"
            >
              <Volume2 className="w-4 h-4" />
              <span>{tr("تجربة صوت النجاح")}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                playSoundEffect('warning', { ...draft.soundSettings, enabled: true })
              }
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#F97316] text-white text-xs font-bold hover:bg-orange-600"
            >
              <Volume2 className="w-4 h-4" />
              <span>{tr("تجربة صوت التنبيه")}</span>
            </button>
          </div>
        </section>
      )}

      {/* TAB 8: Bulk Import */}
      {activeTab === 'bulk-import' && (
        <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
                {tr("استيراد جماعي للتقييمات (Bulk Import)")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr("ارفع ملف CSV / JSON أو الصق البيانات مباشرة لإضافتها إلى لوحة التحليل.")}
              </p>
            </div>
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#EEF0FA] dark:bg-slate-800 text-xs font-bold text-[#2563EB] dark:text-blue-400 hover:bg-blue-50"
            >
              {tr("تحميل نموذج CSV جاهز")}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50">
              <Upload className="w-4 h-4 text-[#2563EB]" />
              <span>{tr("اختيار ملف CSV / JSON")}</span>
              <input
                type="file"
                accept=".csv,.json,.txt"
                onChange={handleBulkFile}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => handleParseBulk(e.target.value)}
            placeholder="evaluator,employee,callDate,leadNumber,course,leadSource,callDuration,callType,outcome,accuracy,strengths,improvement,actionAndFollowUp,evaluationDuration,evaluationStartedAt"
            dir="ltr"
            className="font-num w-full p-4 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
          />

          {bulkError && (
            <div className="p-3.5 rounded-2xl bg-[#FDECEC] dark:bg-rose-950/50 text-xs font-bold text-[#DC2626]">
              {bulkError}
            </div>
          )}

          {bulkPreview.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#16A34A]">
                  {tr("جاهز للاستيراد:")} {formatLatinNumber(bulkPreview.length)} {tr("تقييم")}
                </span>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={importing}
                  className="min-h-[44px] inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#16A34A] hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-extrabold"
                >
                  {importing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{tr("تأكيد الاستيراد الآن")}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
