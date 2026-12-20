import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Loader2,
  Timer,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X as XIcon,
  Lock as LockIcon,
} from 'lucide-react';
import {
  CALL_OUTCOMES,
  CALL_TYPES,
  OTHER_ERROR_REASON,
  computeCallMetrics,
  getFinalResultStyle,
  isAttributeCommentRequired,
} from '../config';
import { evaluateCallWithDecisionsAI, submitEvaluation, updateEvaluation } from '../services/sheetService';
import type {
  AppConfig,
  AttributeEvaluationInput,
  AttributeEvaluationRecord,
  AttributeResultValue,
  BuiltinCallField,
  CustomFieldType,
  CallOutcome,
  CallType,
  DecisionEvaluateResponse,
  EvaluationSubmission,
} from '../types';
import { playSoundEffect } from '../utils/audioAndSpeech';
import { assignedAgents, isSalesAgent } from '../utils/people';
import type { SessionUser } from '../types';
import { EmployeePicker, type PickerItem } from './EmployeePicker';
import { BUILTIN_CALL_FIELDS, builtinType, sheetLayout } from '../utils/sheetLayout';
import { FieldInput } from './FieldInput';
import { MyPlanPanel } from './DailyPlanView';
import { agentPlanStatus, buildDailyPlan } from '../utils/dailyPlan';
import { formatLatinNumber, getTodayDateInput } from '../utils/format';
import { formatDuration } from '../utils/productivity';
import { translations } from '../utils/translations';
import { ConfettiCanvas } from './ConfettiCanvas';
import { ScoreRing } from './ScoreRing';

import { tr, trf } from '../i18n';
interface ScoreSheetViewProps {
  config: AppConfig;
  lang?: 'ar' | 'en';
  onSubmitted: (submission: EvaluationSubmission) => void;
  /** All saved evaluations — used for the evaluator's average evaluation time. */
  evaluations?: EvaluationSubmission[];
  /** opens a new evaluation with this agent + evaluator (from the daily plan) */
  prefill?: { employee: string; evaluator: string; nonce: number };
  onPrefillConsumed?: () => void;
  /** tells the app an evaluation is open (pauses auto-refresh) */
  onOpenChange?: (open: boolean) => void;
  /** signed-in person: they are the evaluator, and they only see the agents assigned to them */
  user?: SessionUser | null;
  /** the server has an AI provider set (hide the AI box if not) */
  aiEnabled?: boolean;
  /** system owner correcting a saved evaluation (opened from Admin → Edit evaluations) */
  editing?: EvaluationSubmission | null;
  adminToken?: string;
  /** leave edit mode (saved = the corrected evaluation, or nothing if cancelled) */
  onEditDone?: (saved?: EvaluationSubmission) => void;
}

function createEmptyAttributeEntries(
  config: AppConfig,
): Record<string, AttributeEvaluationInput> {
  const init: Record<string, AttributeEvaluationInput> = {};
  for (const attr of config.criteria) {
    init[attr.id] = { result: null, errorReasons: [], comment: '' };
  }
  return init;
}

export const ScoreSheetView: React.FC<ScoreSheetViewProps> = ({ config, lang = 'ar', onSubmitted, evaluations = [], prefill, onPrefillConsumed, onOpenChange, user, aiEnabled = true, editing = null, adminToken = '', onEditDone }) => {
  const editMode = Boolean(editing);
  const signedQa = user && !user.demo ? user.name : '';
  const signedPerms = user && !user.demo ? user.perms : null;
  const t = translations[lang] || translations.ar;
  // Header fields
  const activeAgents = useMemo(() => {
    // correcting: the owner may move the call to any agent (and the original agent stays pickable even if paused)
    if (editing) return config.agents.filter((a) => (a.active !== false && isSalesAgent(a, config)) || a.name.trim() === editing.employee.trim());
    const all = config.agents.filter((a) => a.active !== false && isSalesAgent(a, config));
    return signedPerms ? assignedAgents(all, signedQa, signedPerms) : all;
  }, [config, signedQa, signedPerms, editing]);
  const [employee, setEmployee] = useState<string>(activeAgents[0]?.name || '');
  const [evaluatorPicked, setEvaluator] = useState<string>(config.qaMembers[0]?.name || '');
  const evaluator = editing ? editing.evaluator : signedQa || evaluatorPicked;
  const [editReason, setEditReason] = useState('');
  const [callDate, setCallDate] = useState<string>(getTodayDateInput());
  const [leadNumber, setLeadNumber] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [course, setCourse] = useState<string>(config.courses[0] || '');
  const [leadSource, setLeadSource] = useState<string>(config.leadSources[0] || 'Facebook');
  const [callDuration, setCallDuration] = useState<string>('');
  const [callType, setCallType] = useState<CallType>('أول مكالمة');
  const [outcome, setOutcome] = useState<CallOutcome>('Interested');

  // 9 Attribute evaluations (start unevaluated = null)
  const [entries, setEntries] = useState<Record<string, AttributeEvaluationInput>>(() =>
    createEmptyAttributeEntries(config),
  );

  // Coaching section
  const [strengths, setStrengths] = useState<string>('');
  const [improvement, setImprovement] = useState<string>('');
  const [actionAndFollowUp, setActionAndFollowUp] = useState<string>('');
  // Admin → Sheet Design: which fields show / are required, plus admin-added fields
  const layout = useMemo(() => sheetLayout(config), [config]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [callTime, setCallTime] = useState('');
  const fieldReq = (id: BuiltinCallField) => layout.callFields[id].requirement;
  const fieldShown = (id: BuiltinCallField) => fieldReq(id) !== 'hidden';
  const fieldLabel = (id: BuiltinCallField, ar: string, en: string) => {
    const custom = layout.callFields[id].label?.trim();
    const base = custom ? tr(custom) : lang === 'en' ? en : tr(ar);
    return fieldReq(id) === 'required' ? `${base} *` : base;
  };
  const lockedLabel = (id: 'employee' | 'evaluator' | 'callDate', ar: string, en: string) => {
    const custom = layout.lockedLabels?.[id]?.trim();
    return `${custom ? tr(custom) : lang === 'en' ? en : tr(ar)} *`;
  };
  const coachShown = (k: 'strengths' | 'improvement' | 'actionAndFollowUp') => layout.coaching.visible && layout.coaching[k] !== 'hidden';

  // Gemini Decision 1 quick-analysis
  const [aiTranscript, setAiTranscript] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<DecisionEvaluateResponse | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<EvaluationSubmission | null>(null);

  // The sheet stays closed until the evaluator clicks "Start New Evaluation"
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    onOpenChange?.(isOpen);
    return () => onOpenChange?.(false);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Evaluation timer (QA productivity): runs continuously from "Start New Evaluation"
  // until the evaluation is saved — no pause, so it measures the real handling time.
  const timerStartRef = useRef(0);

  const elapsedMs = () => (timerStartRef.current ? Date.now() - timerStartRef.current : 0);
  const startTimer = () => {
    timerStartRef.current = Date.now();
  };


  const sortedCriteria = useMemo(
    () => [...config.criteria].sort((a, b) => (a.number ?? 0) - (b.number ?? 0)),
    [config.criteria],
  );

  // Sync entries map if admin edits attributes
  useEffect(() => {
    setEntries((prev) => {
      const next: Record<string, AttributeEvaluationInput> = {};
      for (const attr of config.criteria) {
        const existing = prev[attr.id];
        if (existing) {
          const validReasons =
            existing.result === 'Fail'
              ? existing.errorReasons.filter((r) => attr.errorReasons.includes(r))
              : [];
          next[attr.id] = {
            result: existing.result,
            errorReasons: validReasons,
            comment: existing.comment || '',
          };
        } else {
          next[attr.id] = { result: null, errorReasons: [], comment: '' };
        }
      }
      return next;
    });
  }, [config.criteria]);

  // Keep dropdown defaults valid when config updates
  useEffect(() => {
    if (config.qaMembers.length > 0 && !config.qaMembers.some((q) => q.name === evaluator)) {
      setEvaluator(config.qaMembers[0].name);
    }
  }, [config.qaMembers, evaluator]);

  useEffect(() => {
    if (activeAgents.length > 0 && !activeAgents.some((a) => a.name === employee)) {
      setEmployee(activeAgents[0].name);
    }
  }, [activeAgents, employee]);

  // ---- daily plan inside the sheet: "who am I" (remembered on this device until email sign-in exists)
  const plan = useMemo(() => buildDailyPlan(config, evaluations), [config, evaluations]);
  const [myQa, setMyQaState] = useState<string>(() => {
    try {
      return localStorage.getItem('engosoft-my-qa') || '';
    } catch {
      return '';
    }
  });
  const qaNames = config.qaMembers.map((q) => q.name);
  const me = signedQa || (qaNames.includes(myQa) ? myQa : qaNames.includes(evaluator) ? evaluator : qaNames[0] || '');
  const setMyQa = (name: string) => {
    setMyQaState(name);
    try {
      localStorage.setItem('engosoft-my-qa', name);
    } catch {
      /* private mode */
    }
  };
  const statusOf = (agent: string) => agentPlanStatus(plan, agent, evaluator);
  const startFromPlan = (agent: string) => {
    handleStartEvaluation();
    setEmployee(agent);
    setEvaluator(me);
  };

  // Smooth reveal: sections and attribute cards glide in as they scroll into view
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.sheet-reveal:not(.is-in)'));
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          const el = en.target as HTMLElement;
          const sibs = Array.from(el.parentElement?.children || []).filter((c) => c.classList.contains('sheet-reveal'));
          el.style.transitionDelay = `${Math.min(6, Math.max(0, sibs.indexOf(el))) * 60}ms`;
          el.classList.add('is-in');
          window.setTimeout(() => (el.style.transitionDelay = ''), 1200);
          io.unobserve(el);
        }),
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  });

  const metrics = useMemo(
    () =>
      computeCallMetrics(
        sortedCriteria,
        entries,
        config.systemTargets.excellentThreshold ?? 90,
        config.systemTargets.passThreshold ?? 75,
      ),
    [
      sortedCriteria,
      entries,
      config.systemTargets.excellentThreshold,
      config.systemTargets.passThreshold,
    ],
  );

  const finalResultStyle = getFinalResultStyle(metrics.finalResult);

  const handleSelectResult = (attrId: string, result: AttributeResultValue) => {
    setEntries((prev) => {
      const current = prev[attrId] || { result: null, errorReasons: [], comment: '' };
      return {
        ...prev,
        [attrId]: {
          ...current,
          result,
          // Clear selected errorReasons immediately when switching away from Fail
          errorReasons: result === 'Fail' ? current.errorReasons : [],
        },
      };
    });
    setSubmitError(null);
  };

  const handleToggleErrorReason = (attrId: string, reason: string) => {
    setEntries((prev) => {
      const current = prev[attrId] || { result: 'Fail', errorReasons: [], comment: '' };
      const exists = current.errorReasons.includes(reason);
      const nextReasons = exists
        ? current.errorReasons.filter((r) => r !== reason)
        : [...current.errorReasons, reason];
      return {
        ...prev,
        [attrId]: { ...current, errorReasons: nextReasons },
      };
    });
    setSubmitError(null);
  };

  const handleCommentChange = (attrId: string, comment: string) => {
    setEntries((prev) => {
      const current = prev[attrId] || { result: null, errorReasons: [], comment: '' };
      return {
        ...prev,
        [attrId]: { ...current, comment },
      };
    });
    setSubmitError(null);
  };

  const handleResetAll = (preset: 'clear' | 'pass_all') => {
    const next: Record<string, AttributeEvaluationInput> = {};
    for (const attr of config.criteria) {
      next[attr.id] = {
        result: preset === 'pass_all' ? 'Pass' : null,
        errorReasons: [],
        comment: '',
      };
    }
    setEntries(next);
    setSubmitError(null);
    playSoundEffect('click', config.soundSettings);
  };

  const handleAiAnalyze = async () => {
    const sourceText = aiTranscript.trim();
    if (sourceText.length < 10) {
      setAiError(tr("اكتب ملخص المكالمة أو نصها (10 حروف على الأقل) علشان التحليل الذكي يشتغل."));
      return;
    }
    setAiError(null);
    setAiLoading(true);
    try {
      const result = await evaluateCallWithDecisionsAI({
        transcript: sourceText,
        course,
        employee,
        criteria: sortedCriteria,
      });
      setAiResult(result);
      playSoundEffect('click', config.soundSettings);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : tr("حصل خطأ في التحليل الذكي."));
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiResult = () => {
    if (!aiResult) return;
    const nextEntries: Record<string, AttributeEvaluationInput> = { ...entries };
    for (const dec of aiResult.attributeDecisions) {
      const attr = config.criteria.find((c) => c.id === dec.attributeId);
      if (!attr) continue;
      const selectedReasons =
        dec.result === 'Fail' && attr.errorReasons.includes(dec.errorReason)
          ? [dec.errorReason]
          : [];
      nextEntries[attr.id] = {
        result: dec.result,
        errorReasons: selectedReasons,
        comment: nextEntries[attr.id]?.comment || '',
      };
    }
    setEntries(nextEntries);
    setOutcome(aiResult.outcome.value);
    setCallType(aiResult.callType.value);
    playSoundEffect('success', config.soundSettings);
  };

  const handleSubmit = async () => {
    setSubmitError(null);

    if (!employee.trim()) {
      setSubmitError(tr("من فضلك اختار اسم الموظف."));
      return;
    }
    if (!evaluator.trim()) {
      setSubmitError(tr("من فضلك اختار اسم المقيّم."));
      return;
    }
    if (!callDate.trim()) {
      setSubmitError(tr("من فضلك حدد تاريخ المكالمة."));
      return;
    }
    const builtinValues: Record<BuiltinCallField, string> = { leadNumber, customerName, course, leadSource, callDuration, callType, outcome };
    for (const f of BUILTIN_CALL_FIELDS) {
      if (fieldReq(f.id) === 'required' && !String(builtinValues[f.id] || '').trim()) {
        setSubmitError(trf('من فضلك املا خانة «{0}».', [fieldLabel(f.id, f.label, f.en).replace(/ \*$/, '')]));
        playSoundEffect('warning', config.soundSettings);
        return;
      }
    }
    if (layout.callDateWithTime && !callTime) {
      setSubmitError(trf('من فضلك املا خانة «{0}».', [tr('وقت المكالمة')]));
      playSoundEffect('warning', config.soundSettings);
      return;
    }
    const numberFields: Array<[string, string, CustomFieldType]> = [
      ...BUILTIN_CALL_FIELDS.filter((f) => fieldShown(f.id) && f.types.length).map(
        (f) => [fieldLabel(f.id, f.label, f.en).replace(/ \*$/, ''), String(builtinValues[f.id] || ''), builtinType(layout, f.id)] as [string, string, CustomFieldType],
      ),
      ...layout.customFields.filter((c) => c.label.trim() && c.requirement !== 'hidden').map((c) => [tr(c.label), customValues[c.id] || '', c.type] as [string, string, CustomFieldType]),
    ];
    for (const [label, v, t] of numberFields) {
      if (t === 'number' && v.trim() && !Number.isFinite(Number(v))) {
        setSubmitError(trf('خانة «{0}» لازم تبقى رقم.', [label]));
        playSoundEffect('warning', config.soundSettings);
        return;
      }
    }
    for (const cf of layout.customFields.filter((c) => c.label.trim())) {
      if (cf.requirement === 'required' && !(customValues[cf.id] || '').trim()) {
        setSubmitError(trf('من فضلك املا خانة «{0}».', [tr(cf.label)]));
        playSoundEffect('warning', config.soundSettings);
        return;
      }
    }
    const coachingChecks: Array<['strengths' | 'improvement' | 'actionAndFollowUp', string, string]> = [
      ['strengths', strengths, 'نقاط القوة'],
      ['improvement', improvement, 'أهم نقطة للتحسين'],
      ['actionAndFollowUp', actionAndFollowUp, 'الإجراء المطلوب / موعد المتابعة'],
    ];
    for (const [k, v, label] of coachingChecks) {
      if (coachShown(k) && layout.coaching[k] === 'required' && !v.trim()) {
        setSubmitError(trf('من فضلك املا خانة «{0}».', [tr(label)]));
        playSoundEffect('warning', config.soundSettings);
        return;
      }
    }
    if (!metrics.canSave) {
      setSubmitError(
        metrics.finalResult === 'لم يكتمل التقييم'
          ? trf("لا يمكن الحفظ: لسه في {0} بنود لم يتم تقييمها.", [formatLatinNumber(metrics.notEvaluatedCount)])
          : tr("لا يمكن الحفظ: في بنود Fail ناقص لها Error Reason أو تعليق توضيحي عند اختيار \"أخرى\"."),
      );
      playSoundEffect('warning', config.soundSettings);
      return;
    }

    if (editing && editReason.trim().length < 3) {
      setSubmitError(tr('اكتب سبب التعديل.'));
      playSoundEffect('warning', config.soundSettings);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const evaluationId = editing
      ? editing.id
      : typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `eval-${Date.now()}`;

    const attributeResults: AttributeEvaluationRecord[] = sortedCriteria.map((attr) => {
      const entry = entries[attr.id];
      const result: AttributeResultValue = entry?.result || 'N/A';
      const reasons = result === 'Fail' ? entry?.errorReasons || [] : [];
      return {
        evaluation_id: evaluationId,
        attribute_id: attr.id,
        category: attr.category,
        result,
        error_reason: reasons.join(' | '),
        error_reasons: reasons,
        comment: (entry?.comment || '').trim(),
      };
    });

    const submission: EvaluationSubmission = {
      id: evaluationId,
      evaluator: evaluator.trim(),
      employee: employee.trim(),
      callDate,
      leadNumber: fieldShown('leadNumber') ? leadNumber.trim() : '',
      customerName: fieldShown('customerName') ? customerName.trim() : '',
      course: fieldShown('course') ? course.trim() : '',
      leadSource: fieldShown('leadSource') ? leadSource.trim() : '',
      callDuration: fieldShown('callDuration') ? callDuration.trim() : '',
      callType: (fieldShown('callType') ? callType : '') as CallType,
      outcome: (fieldShown('outcome') ? outcome : '') as CallOutcome,
      callTime: layout.callDateWithTime && callTime ? callTime : undefined,
      customFields: Object.fromEntries(
        layout.customFields
          .filter((cf) => cf.requirement !== 'hidden' && (customValues[cf.id] || '').trim())
          .map((cf) => [cf.id, customValues[cf.id].trim()]),
      ),
      accuracy: metrics.accuracy,
      customerCriticalAccuracy: metrics.customerCriticalAccuracy,
      businessCriticalAccuracy: metrics.businessCriticalAccuracy,
      finalResult: metrics.finalResult,
      passCount: metrics.passCount,
      failCount: metrics.failCount,
      naCount: metrics.naCount,
      coaching: {
        strengths: coachShown('strengths') ? strengths.trim() : '',
        improvement: coachShown('improvement') ? improvement.trim() : '',
        actionAndFollowUp: coachShown('actionAndFollowUp') ? actionAndFollowUp.trim() : '',
      },
      attributeResults,
      timestamp: new Date().toISOString(),
      evaluationStartedAt: timerStartRef.current ? new Date(timerStartRef.current).toISOString() : undefined,
      evaluationDurationSec: timerStartRef.current ? Math.round(elapsedMs() / 1000) : undefined,
    };

    setSubmitting(true);
    try {
      if (editing) {
        const saved = await updateEvaluation(adminToken, { ...submission, timestamp: editing.timestamp, evaluationStartedAt: editing.evaluationStartedAt, evaluationDurationSec: editing.evaluationDurationSec }, editReason.trim());
        playSoundEffect('success', config.soundSettings);
        setSubmittedResult(saved);
        onSubmitted(saved);
        return;
      }
      await submitEvaluation(submission);
      playSoundEffect('success', config.soundSettings);
      setSubmittedResult(submission);
      onSubmitted(submission);
    } catch (err: unknown) {
      playSoundEffect('warning', config.soundSettings);
      setSubmitError(
        err instanceof Error
          ? err.message
          : tr("تعذر إرسال التقييم حالياً. بياناتك محفوظة في الفورم، حاول تاني."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewEvaluation = () => {
    setLeadNumber('');
    setCustomerName('');
    setCallDuration('');
    setStrengths('');
    setImprovement('');
    setActionAndFollowUp('');
    setCustomValues({});
    setCallTime('');
    setAiTranscript('');
    setAiResult(null);
    setAiError(null);
    setSubmitError(null);
    setSubmittedResult(null);
    setCallDate(getTodayDateInput());
    handleResetAll('clear');
  };

  const handleStartEvaluation = () => {
    handleNewEvaluation();
    if (me) setEvaluator(me); // the QA on this device, not just the first one in the list
    startTimer();
    setIsOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // correcting a saved evaluation: fill the form with it
  const editingId = editing?.id;
  useEffect(() => {
    if (!editing) return;
    setSubmittedResult(null);
    setSubmitError(null);
    setAiResult(null);
    setAiTranscript('');
    setEditReason('');
    setEmployee(editing.employee);
    setCallDate(editing.callDate);
    setCallTime(editing.callTime || '');
    setLeadNumber(editing.leadNumber || '');
    setCustomerName(editing.customerName || '');
    setCourse(editing.course || '');
    setLeadSource(editing.leadSource || '');
    setCallDuration(editing.callDuration || '');
    setCallType(editing.callType as CallType);
    setOutcome(editing.outcome as CallOutcome);
    setStrengths(editing.coaching?.strengths || '');
    setImprovement(editing.coaching?.improvement || '');
    setActionAndFollowUp(editing.coaching?.actionAndFollowUp || '');
    setCustomValues({ ...(editing.customFields || {}) });
    const next = createEmptyAttributeEntries(config);
    for (const r of editing.attributeResults || []) {
      if (!next[r.attribute_id]) continue;
      next[r.attribute_id] = {
        result: r.result,
        errorReasons: r.result === 'Fail' ? (r.error_reasons?.length ? r.error_reasons : r.error_reason ? r.error_reason.split(' | ') : []) : [],
        comment: r.comment || '',
      };
    }
    setEntries(next);
    timerStartRef.current = 0;
    setIsOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [editingId]); // eslint-disable-line react-hooks/exhaustive-deps

  const prefillNonce = prefill?.nonce;
  useEffect(() => {
    if (!prefill) return;
    handleStartEvaluation();
    setEmployee(prefill.employee);
    setEvaluator(prefill.evaluator);
    onPrefillConsumed?.();
  }, [prefillNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasUnsavedInput =
    Object.values(entries).some(
      (e) => e.result !== null || e.errorReasons.length > 0 || e.comment.trim() !== '',
    ) ||
    [leadNumber, customerName, callDuration, strengths, improvement, actionAndFollowUp, aiTranscript].some(
      (v) => v.trim() !== '',
    );

  const handleCancelEvaluation = () => {
    if (editing) {
      if (!window.confirm(tr('تلغي التعديل؟ التقييم هيفضل زي ما هو.'))) return;
      onEditDone?.();
      return;
    }
    if (hasUnsavedInput && !window.confirm(tr('إلغاء التقييم الحالي؟ كل البيانات اللي اتكتبت هتتمسح.'))) {
      return;
    }
    handleNewEvaluation();
    timerStartRef.current = 0;
    setIsOpen(false);
  };

  // Success screen with physics confetti
  if (submittedResult) {
    const resColors = getFinalResultStyle(submittedResult.finalResult);
    return (
      <div className="animate-pop-in relative max-w-2xl mx-auto py-8">
        <ConfettiCanvas />
        <div className="bg-white dark:bg-[#171E31] rounded-3xl p-8 md:p-10 shadow-[0_14px_40px_rgba(20,29,64,0.08)] border border-slate-200/70 dark:border-slate-800 text-center space-y-6">
          <div className="w-20 h-20 rounded-3xl bg-[#E7F6EE] dark:bg-emerald-950/50 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center mx-auto shadow-sm">
            <CheckCircle2 className="w-11 h-11" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white">
              {editMode ? tr('التقييم اتعدّل') : tr("تم تسجيل التقييم بنجاح!")}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {editMode
                ? tr('النسخة القديمة محفوظة في تاريخ التقييم، والكوتشينج اتظبط على النتيجة الجديدة، والموظف هيشوف إن تقييمه اتعدّل.')
                : tr("تقييم المكالمة وسجلات البنود اتبعتوا واتسجلوا في النظام بنجاح.")}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#EEF0FA] dark:bg-slate-900/70 rounded-2xl p-4 text-right">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr("الموظف")}</div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-white mt-0.5 truncate">
                {submittedResult.employee}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr("رقم الهاتف")}</div>
              <div className="font-num text-sm font-bold text-[#0F172A] dark:text-white mt-0.5 tabular-nums" dir="ltr">
                {submittedResult.leadNumber}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Attribute Accuracy</div>
              <div className="font-num text-sm font-extrabold text-[#2563EB] dark:text-blue-400 mt-0.5 tabular-nums" dir="ltr">
                {formatLatinNumber(submittedResult.accuracy)}%
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{tr("النتيجة النهائية")}</div>
              <div className={`text-sm font-extrabold mt-0.5 ${resColors.text}`}>
                {tr(submittedResult.finalResult)}
              </div>
            </div>
          </div>

          {typeof submittedResult.evaluationDurationSec === 'number' && (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#EEF0FA] dark:bg-slate-900/70 text-sm text-slate-600 dark:text-slate-300">
              <Timer className="w-4 h-4 text-[#2563EB]" />
              {tr("وقت التقييم")}:
              <span className="font-num font-extrabold text-[#0F172A] dark:text-white" dir="ltr">
                {formatDuration(submittedResult.evaluationDurationSec)}
              </span>
            </div>
          )}

          {editMode ? (
            <button
              type="button"
              onClick={() => onEditDone?.(submittedResult)}
              className="min-h-[50px] inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-base shadow-[0_10px_24px_rgba(37,99,235,0.28)] active:scale-[0.98] transition-all"
            >
              <span>{tr('رجوع لتعديل التقييمات')}</span>
            </button>
          ) : (
          <button
            type="button"
            onClick={handleStartEvaluation}
            className="min-h-[50px] inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-base shadow-[0_10px_24px_rgba(37,99,235,0.28)] active:scale-[0.98] transition-all"
          >
            <ClipboardCheck className="w-5 h-5" />
            <span>{tr("تقييم جديد")}</span>
          </button>
          )}
        </div>
      </div>
    );
  }

  // Landing state: only the title and the "Start New Evaluation" button
  if (!isOpen) {
    return (
      <div className="pb-28 lg:pb-10 space-y-6 animate-pop-in">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white">
            {tr("شيت تقييم مكالمات المبيعات")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tr("قيم كل بند بـ Pass أو Fail أو N/A — الدقة والنتيجة النهائية بيتحسبوا لحظياً.")}
          </p>
        </div>

        <section className="bg-white dark:bg-[#171E31] rounded-3xl p-10 md:p-14 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 text-center">
          <div className="w-20 h-20 rounded-3xl bg-[#EEF0FA] dark:bg-slate-900 text-[#2563EB] dark:text-blue-400 flex items-center justify-center mx-auto mb-5">
            <ClipboardCheck className="w-10 h-10" />
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto">
            {tr("اضغط «بدء تقييم جديد» لفتح شيت التقييم وتسجيل بيانات المكالمة.")}
          </p>
          <button
            type="button"
            onClick={handleStartEvaluation}
            className="min-h-[50px] inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-base shadow-[0_10px_24px_rgba(37,99,235,0.28)] active:scale-[0.98] transition-all"
          >
            <Plus className="w-5 h-5" />
            <span>{tr("بدء تقييم جديد")}</span>
          </button>
        </section>

        <MyPlanPanel config={config} evaluations={evaluations} qa={me} onQaChange={setMyQa} onStart={startFromPlan} locked={Boolean(signedQa)} />
      </div>
    );
  }

  // average evaluation time of the selected evaluator (falls back to the whole team)
  const avgEvalSec = (() => {
    const timed = (list: EvaluationSubmission[]) =>
      list.map((e) => e.evaluationDurationSec).filter((x): x is number => typeof x === 'number' && x > 0);
    const mine = timed(evaluations.filter((e) => e.evaluator === evaluator));
    const pool = mine.length ? mine : timed(evaluations);
    return pool.length ? pool.reduce((a, b) => a + b, 0) / pool.length : null;
  })();
  return (
    <div className="pb-28 lg:pb-10 space-y-6 animate-pop-in">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white">
            {lang === 'en' ? 'Sales Call Evaluation Sheet' : tr("شيت تقييم مكالمات المبيعات")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'en'
              ? 'Rate each item as Pass, Fail, or N/A — Accuracy and final result calculate in real-time.'
              : tr("قيم كل بند بـ Pass أو Fail أو N/A — الدقة والنتيجة النهائية بيتحسبوا لحظياً.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={`xl:hidden w-full sm:w-auto ${editMode ? '!hidden' : ''}`}>
            <CaseTimerBar startRef={timerStartRef} avgSec={avgEvalSec} redMinute={config.systemTargets.timerRedMinute ?? 7} />
          </div>
          <button
            type="button"
            onClick={() => handleResetAll('pass_all')}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-[#E7F6EE] dark:bg-emerald-950/50 text-[#16A34A] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            {lang === 'en' ? 'Select All Pass' : tr("تحديد الكل Pass")}
          </button>
          <button
            type="button"
            onClick={() => handleResetAll('clear')}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#171E31] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Reset' : tr("إعادة ضبط")}</span>
          </button>
          <button
            type="button"
            onClick={handleCancelEvaluation}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#171E31] text-[#DC2626] dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <XIcon className="w-3.5 h-3.5" />
            <span>{editMode ? tr('إلغاء التعديل') : tr("إلغاء التقييم")}</span>
          </button>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {/* the plan's note about the chosen employee — full width above the card */}
          {editing && (
            <div role="status" className="sheet-expand px-5 py-4 rounded-2xl border-2 bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200 shadow-[0_8px_20px_-12px_rgba(15,23,42,0.25)] space-y-3">
              <div className="flex items-start gap-3 text-sm font-bold">
                <span className="w-9 h-9 shrink-0 rounded-xl bg-white/70 dark:bg-white/10 flex items-center justify-center text-lg">✎</span>
                <span className="leading-relaxed">
                  {trf('بتعدّل تقييم {0} — قيّمه {1} يوم {2} ({3}%).', [editing.employee, editing.evaluator, `\u2068${editing.callDate}\u2069`, editing.accuracy].map(String))}{' '}
                  <span className="font-semibold opacity-80">{tr('الكوالتي وتاريخ التقييم مش بيتغيروا، والتقييم مش بيتحسب مكالمة جديدة في التارجت.')}</span>
                </span>
              </div>
              <label className="block">
                <span className="text-xs font-extrabold">{tr('سبب التعديل *')}</span>
                <textarea
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder={tr('مثال: الكوالتي اختار Critical Error بالغلط في بند التعريف')}
                  className="mt-1 w-full rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#171E31] px-3 py-2 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </label>
            </div>
          )}
          {!editing && (() => {
            const st = statusOf(employee);
            const box = (tone: string, icon: React.ReactNode, body: React.ReactNode) => (
              <div key={`p-${employee}-${st.kind}`} role="status" className={`sheet-expand flex items-center gap-3 px-5 py-3.5 rounded-2xl border-2 text-sm font-bold shadow-[0_8px_20px_-12px_rgba(15,23,42,0.25)] ${tone}`}>
                <span className="w-9 h-9 shrink-0 rounded-xl bg-white/70 dark:bg-white/10 flex items-center justify-center text-lg">{icon}</span>
                <span className="leading-relaxed">{body}</span>
              </div>
            );
            if (st.kind === 'mine')
              return box('bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-300', '✓', <>{trf('{0} في خطتك النهارده — فاضل {1} مكالمة', [employee, st.left])}</>);
            if (st.kind === 'otherQa')
              return box('bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200', '⚠', <>{trf('الموظف ده تبع {0} — متأكد إنك عايز تقيّمه؟', [st.qa])}</>);
            if (st.kind === 'doneToday')
              return box(
                'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950/30 dark:border-blue-900 dark:text-blue-300',
                'ℹ',
                <>
                  {tr('الموظف ده خلّص المطلوب النهارده.')}
                  {st.next && (
                    <>
                      {' '}
                      {tr('الأولى تسمع')}{' '}
                      <button type="button" onClick={() => setEmployee(st.next!.agent)} className="underline font-extrabold">{st.next.agent}</button>{' '}
                      ({trf('فاضله {0}', [st.next.left])})
                    </>
                  )}
                </>,
              );
            if (st.kind === 'leave')
              return box('bg-teal-50 border-teal-200 text-teal-800 dark:bg-teal-950/30 dark:border-teal-900 dark:text-teal-300', '🌴', tr('الموظف ده أجازة النهارده.'));
            if (st.kind === 'monthDone')
              return box('bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200', 'ℹ', tr('الموظف ده خلّص تارجت الشهر.'));
            return null;
          })()}

          {/* Card 1: Header Fields */}
          <section className="sheet-reveal sheet-tint sheet-call bg-[#FFF8E1] dark:bg-[#211D12] rounded-3xl p-6 md:p-7 shadow-[0_10px_30px_rgba(120,90,10,0.07)] border border-amber-200 dark:border-amber-900/60 border-s-[6px] border-s-amber-400">
            <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white mb-5">
              {lang === 'en' ? 'Basic Call Information' : tr("بيانات المكالمة الأساسية")}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* اسم الموظف */}
              <div>
                <label
                  htmlFor="qa-employee"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {lockedLabel('employee', 'اسم الموظف', 'Employee Name')}
                </label>
                <EmployeePicker
                  id="qa-employee"
                  value={employee}
                  onChange={setEmployee}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  items={(() => {
                    // short status chips (the full sentence stays in the hint under the field)
                    const chipOf = (name: string): Pick<PickerItem, 'chip' | 'tone'> => {
                      const st = statusOf(name);
                      switch (st.kind) {
                        case 'mine':
                          return { chip: trf('فاضل {0}', [st.left]), tone: 'green' };
                        case 'otherQa':
                          return { chip: trf('تبع {0}', [st.qa.split(' ')[0]]), tone: 'amber' };
                        case 'monthDone':
                          return { chip: tr('خلّص الشهر'), tone: 'violet' };
                        case 'doneToday':
                          return { chip: tr('خلّص النهارده'), tone: 'blue' };
                        case 'notToday':
                          return { chip: tr('مش النهارده'), tone: 'slate' };
                        case 'leave':
                          return { chip: tr('أجازة'), tone: 'slate' };
                        default:
                          return {};
                      }
                    };
                    const needed = activeAgents.filter((ag) => statusOf(ag.name).kind === 'mine');
                    const rest = activeAgents.filter((ag) => statusOf(ag.name).kind !== 'mine');
                    return [
                      ...needed.map((ag) => ({ name: ag.name, group: tr('مطلوب منك النهارده'), ...chipOf(ag.name) })),
                      ...rest.map((ag) => ({ name: ag.name, group: needed.length ? tr('باقي الموظفين') : '', ...chipOf(ag.name) })),
                    ];
                  })()}
                />
              </div>

              {/* المقيّم */}
              <div>
                <label
                  htmlFor="qa-evaluator"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {lockedLabel('evaluator', 'الـ Quality', 'Quality')}
                </label>
                {signedQa || editMode ? (
                  <div
                    id="qa-evaluator"
                    title={tr('المقيّم هو الشخص اللي عامل تسجيل دخول')}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2"
                  >
                    <LockIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate" dir="auto">{evaluator}</span>
                  </div>
                ) : (
                <select
                  id="qa-evaluator"
                  value={evaluator}
                  onChange={(e) => {
                    setEvaluator(e.target.value);
                    setMyQa(e.target.value);
                  }}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {config.qaMembers.map((qa) => (
                    <option key={qa.id} value={qa.name}>
                      {qa.name}
                    </option>
                  ))}
                </select>
                )}
                {!signedQa && config.qaMembers.length === 0 && (
                  <div className="mt-2 px-3 py-2 rounded-xl border bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-300 text-xs font-bold">
                    ⚠ {tr('مفيش كوالتي متسجلين — ضيفهم من لوحة الإدارة ← إضافة موظف بتايتل «يقيّم مكالمات».')}
                  </div>
                )}
              </div>

              {/* التاريخ */}
              <div>
                <label
                  htmlFor="qa-date"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {lockedLabel('callDate', 'تاريخ المكالمة', 'Call Date')}
                </label>
                <div className={layout.callDateWithTime ? 'grid grid-cols-1 gap-2' : ''}>
                <input
                    id="qa-date"
                    type="date"
                    value={callDate}
                    onChange={(e) => setCallDate(e.target.value)}
                    dir="ltr"
                    className="font-num w-full min-w-0 min-h-[46px] px-2.5 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                  {layout.callDateWithTime && (
                    <input
                      id="qa-time"
                      type="time"
                      value={callTime}
                      onChange={(e) => setCallTime(e.target.value)}
                      dir="ltr"
                      aria-label={tr('وقت المكالمة')}
                      className="font-num w-full min-w-0 min-h-[46px] px-2 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                    />
                  )}
                </div>
              </div>

              {/* رقم الهاتف */}
{fieldShown('leadNumber') && (
              <div>
                <label
                  htmlFor="qa-lead"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {fieldLabel('leadNumber', 'رقم الهاتف', 'Phone Number')}
                </label>
                <FieldInput
                  id="qa-lead"
                  type={builtinType(layout, 'leadNumber')}
                  value={leadNumber}
                  onChange={setLeadNumber}
                  options={layout.callFields.leadNumber.options}
                  placeholder={lang === 'en' ? 'e.g. 01012345678' : tr("مثال: 01012345678")}
                  ltrText
                />
              </div>
              )}
              {/* اسم العميل */}
{fieldShown('customerName') && (
              <div>
                <label htmlFor="qa-customer" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  {fieldLabel('customerName', 'اسم العميل', 'Customer Name')}
                </label>
                <FieldInput
                  id="qa-customer"
                  type={builtinType(layout, 'customerName')}
                  value={customerName}
                  onChange={setCustomerName}
                  options={layout.callFields.customerName.options}
                  placeholder={tr('اسم العميل')}
                />
              </div>
              )}
              {/* الكورس */}
{fieldShown('course') && (
              <div>
                <label
                  htmlFor="qa-course"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {fieldLabel('course', 'الكورس', 'Course')}
                </label>
                <FieldInput
                  id="qa-course"
                  type={builtinType(layout, 'course')}
                  value={course}
                  onChange={setCourse}
                  options={config.courses}
                  placeholder={lang === 'en' ? 'Select or type course' : tr("اختار أو اكتب اسم الكورس")}
                />
              </div>
              )}
              {/* مصدر الـLead */}
{fieldShown('leadSource') && (
              <div>
                <label
                  htmlFor="qa-lead-source"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {fieldLabel('leadSource', 'مصدر الـLead', 'Lead Source')}
                </label>
                <FieldInput
                  id="qa-lead-source"
                  type={builtinType(layout, 'leadSource')}
                  value={leadSource}
                  onChange={setLeadSource}
                  options={config.leadSources}
                  placeholder={tr("مثال: Facebook")}
                />
              </div>
              )}
              {/* مدة المكالمة */}
{fieldShown('callDuration') && (
              <div>
                <label
                  htmlFor="qa-duration"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {fieldLabel('callDuration', 'مدة المكالمة', 'Call Duration')}
                </label>
                <FieldInput
                  id="qa-duration"
                  type={builtinType(layout, 'callDuration')}
                  value={callDuration}
                  onChange={setCallDuration}
                  options={layout.callFields.callDuration.options}
                  placeholder={lang === 'en' ? 'e.g. 06:30' : tr("مثال: 06:30")}
                  ltrText
                />
              </div>
              )}
              {/* نوع المكالمة */}
{fieldShown('callType') && (
              <div>
                <label
                  htmlFor="qa-call-type"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {fieldLabel('callType', 'نوع المكالمة', 'Call Type')}
                </label>
                <select
                  id="qa-call-type"
                  value={callType}
                  onChange={(e) => setCallType(e.target.value as CallType)}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {fieldReq('callType') === 'optional' && <option value="">—</option>}
                  {CALL_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {tr(ct)}
                    </option>
                  ))}
                </select>
              </div>
              )}
              {/* نتيجة المكالمة */}
{fieldShown('outcome') && (
              <div>
                <label
                  htmlFor="qa-outcome"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {fieldLabel('outcome', 'نتيجة المكالمة', 'Call Outcome')}
                </label>
                <select
                  id="qa-outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as CallOutcome)}
                  dir="ltr"
                  className="font-latin w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {fieldReq('outcome') === 'optional' && <option value="">—</option>}
                  {CALL_OUTCOMES.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              )}

              {/* Admin-added fields (Sheet Design) */}
              {layout.customFields
                .filter((cf) => cf.requirement !== 'hidden' && cf.label.trim())
                .map((cf) => {
                  const id = `qa-cf-${cf.id}`;
                  const label = `${tr(cf.label)}${cf.requirement === 'required' ? ' *' : ''}`;
                  const val = customValues[cf.id] || '';
                  const set = (v: string) => setCustomValues((prev) => ({ ...prev, [cf.id]: v }));
                  return (
                    <div key={cf.id}>
                      <label htmlFor={id} className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                        {label}
                      </label>
                      <FieldInput id={id} type={cf.type} value={val} onChange={set} options={cf.options} />
                    </div>
                  );
                })}
            </div>
          </section>

          {/* Card 2: AI Call Rubric Evaluation — only when the server has an AI configured */}
          {aiEnabled && (
          <section className="sheet-reveal sheet-tint bg-[#F1F5FF] dark:bg-[#151C33] rounded-3xl p-6 md:p-7 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-blue-200 dark:border-blue-900/60 border-s-[6px] border-s-[#2563EB]">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                    {tr("التقييم الذكي السريع للمكالمة")}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr("الصق ملخص المكالمة أو نصها وهنقترحلك Pass / Fail / N/A وأسباب الأخطاء لكل بند.")}
                  </p>
                </div>
              </div>
            </div>

            <textarea
              rows={3}
              value={aiTranscript}
              onChange={(e) => setAiTranscript(e.target.value)}
              placeholder={tr("مثال: الموظف بدأ بتحية وعرف نفسه وبـEngosoft، سأل عن الخبرة والهدف والميزانية، رشح كورس Full Stack وشرح المشاريع والشهادة قبل السعر، ولما العميل اعترض على السعر استكشف السبب ورد بشكل مقنع وطلب الحجز...")}
              className="w-full p-3.5 rounded-2xl bg-[#EEF0FA]/60 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleAiAnalyze}
                disabled={aiLoading}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-all whitespace-nowrap"
              >
                {aiLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{aiLoading ? tr("جاري التحليل...") : tr("تحليل وتصنيف بالذكاء الاصطناعي")}</span>
              </button>

              {aiResult && (
                <button
                  type="button"
                  onClick={handleApplyAiResult}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-all whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{tr("تطبيق التقييم المقترح")}</span>
                </button>
              )}
            </div>

            {aiError && (
              <div className="mt-3 p-3.5 rounded-2xl bg-[#FDECEC] dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-bold text-[#DC2626] dark:text-rose-300">
                {aiError}
              </div>
            )}

            {aiResult && (
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900/70">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {tr("الالتزام بالسكريبت")}
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-sm font-extrabold text-[#0F172A] dark:text-white">
                      {aiResult.checks.scriptCompliance.probability >= 50 ? tr("ملتزم") : tr("غير ملتزم")}
                    </span>
                    <span className="font-num text-xs font-bold text-[#2563EB] tabular-nums" dir="ltr">
                      {formatLatinNumber(aiResult.checks.scriptCompliance.probability)}%
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900/70">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {tr("يحتاج تدريب عاجل")}
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span
                      className={`text-sm font-extrabold ${
                        aiResult.checks.needsCoaching.probability >= 50
                          ? 'text-[#DC2626]'
                          : 'text-[#16A34A]'
                      }`}
                    >
                      {aiResult.checks.needsCoaching.probability >= 50 ? tr("نعم، يحتاج") : tr("لا، ممتاز")}
                    </span>
                    <span className="font-num text-xs font-bold text-slate-500 tabular-nums" dir="ltr">
                      {formatLatinNumber(aiResult.checks.needsCoaching.confidence)}{tr("% ثقة")}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900/70">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {tr("النتيجة المتوقعة")}
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="font-latin text-sm font-extrabold text-[#0F172A] dark:text-white">
                      {aiResult.outcome.value}
                    </span>
                    <span className="font-num text-xs font-bold text-[#0D9488] tabular-nums" dir="ltr">
                      {formatLatinNumber(aiResult.outcome.confidence)}%
                    </span>
                  </div>
                </div>
              </div>
            )}
          </section>
          )}

          {/* Card 3: 9 Scorecard Attributes (Pass / Fail / N/A) */}
          <section className="sheet-reveal sheet-tint bg-[#EDF0F5] dark:bg-[#141A2A] rounded-3xl p-6 md:p-7 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-300/80 dark:border-slate-700 border-s-[6px] border-s-slate-500 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-[#2563EB]" />
                <span>{tr("بنود تقييم المكالمة")}</span>
              </h2>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span className="font-num tabular-nums" dir="ltr">
                  {formatLatinNumber(sortedCriteria.length - metrics.notEvaluatedCount)} /{' '}
                  {formatLatinNumber(sortedCriteria.length)}
                </span>{' '}
                {tr("تم تقييمه")}
                <div className="mt-1.5 h-1.5 w-32 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden" dir="ltr">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0046FF] to-[#16A34A] transition-[width] duration-700 ease-[cubic-bezier(.34,1.56,.64,1)]"
                    style={{ width: `${sortedCriteria.length ? ((sortedCriteria.length - metrics.notEvaluatedCount) / sortedCriteria.length) * 100 : 0}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {sortedCriteria.map((attr) => {
                const entry = entries[attr.id] || {
                  result: null,
                  errorReasons: [],
                  comment: '',
                };
                const isFail = entry.result === 'Fail';
                const commentRequired = isAttributeCommentRequired(entry);
                const missingCommentOnly = commentRequired && !entry.comment.trim();
                const missingAnyTag = isFail && entry.errorReasons.length === 0;

                return (
                  <div
                    key={attr.id}
                    className={`sheet-reveal sheet-crit rounded-2xl p-4 md:p-5 border transition-[background-color,border-color,box-shadow,transform] ${
                      isFail
                        ? 'bg-white dark:bg-[#171E31] border-[#F87171] dark:border-rose-700/80 shadow-[0_6px_22px_rgba(220,38,38,0.06)]'
                        : entry.result === 'Pass'
                          ? 'bg-[#E7F6EE]/40 dark:bg-emerald-950/15 border-emerald-200/80 dark:border-emerald-900/60'
                          : 'bg-white dark:bg-[#171E31] border-slate-200 dark:border-slate-700 shadow-[0_2px_8px_rgba(20,29,64,0.04)]'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      {/* Attribute Info */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-num font-extrabold text-[#2563EB] dark:text-blue-400 tabular-nums">
                            {formatLatinNumber(attr.number ?? 0).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-slate-600 dark:text-slate-300">
                            {tr(attr.section)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-latin">{attr.category}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <h3 className="text-sm md:text-base font-extrabold text-[#0F172A] dark:text-white">
                            {tr(attr.name)}
                          </h3>
                          {attr.autoFail && (
                            <span
                              title={tr("أي Fail في البند ده = المكالمة FAIL")}
                              aria-label={tr("أي Fail في البند ده = المكالمة FAIL")}
                              className="cursor-help select-none text-base leading-none"
                            >
                              ⛔
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {tr(attr.passDefinition)}
                        </p>
                      </div>

                      {/* 3-Option Selector: Pass / Fail / N/A */}
                      <div
                        className="inline-flex items-center gap-1.5 shrink-0 self-start"
                        role="group"
                        aria-label={tr(attr.name)}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectResult(attr.id, 'Pass')}
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl font-latin text-xs font-extrabold border inline-flex items-center gap-1.5 transition-all duration-300 ease-[cubic-bezier(.34,1.56,.64,1)] active:scale-90 whitespace-nowrap ${
                            entry.result === 'Pass'
                              ? 'bg-[#16A34A] border-[#16A34A] text-white shadow-[0_6px_16px_rgba(22,163,74,0.35)] res-pop'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-[#E7F6EE] hover:text-[#16A34A] dark:hover:bg-emerald-950/50'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Pass</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectResult(attr.id, 'Fail')}
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl font-latin text-xs font-extrabold border inline-flex items-center gap-1.5 transition-all duration-300 ease-[cubic-bezier(.34,1.56,.64,1)] active:scale-90 whitespace-nowrap ${
                            entry.result === 'Fail'
                              ? 'bg-[#DC2626] border-[#DC2626] text-white shadow-[0_6px_16px_rgba(220,38,38,0.35)] res-pop'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-[#FDECEC] hover:text-[#DC2626] dark:hover:bg-rose-950/50'
                          }`}
                        >
                          <XIcon className="w-3.5 h-3.5" />
                          <span>Fail</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectResult(attr.id, 'N/A')}
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl font-latin text-xs font-extrabold border inline-flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(.34,1.56,.64,1)] active:scale-90 whitespace-nowrap ${
                            entry.result === 'N/A'
                              ? 'bg-slate-600 border-slate-600 dark:bg-slate-500 dark:border-slate-500 text-white shadow-sm res-pop'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          N/A
                        </button>
                      </div>
                    </div>

                    {/* Dependent Clickable Error Reason Tags (shown when Fail) */}
                    {isFail ? (
                      <div className="sheet-expand mt-4 pt-3.5 border-t border-rose-200/80 dark:border-rose-900/60 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#DC2626] dark:text-rose-400">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>{tr("أسباب الخطأ المحددة (اضغط للاختيار):")}</span>
                          </div>
                          <span
                            className={`font-num text-xs font-bold tabular-nums ${
                              missingAnyTag
                                ? 'text-[#DC2626] dark:text-rose-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {tr("تم اختيار")} {formatLatinNumber(entry.errorReasons.length)}
                          </span>
                        </div>

                        <div
                          className={`flex flex-wrap gap-2 p-2.5 rounded-2xl transition-colors ${
                            missingAnyTag
                              ? 'bg-[#FDECEC]/65 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800'
                              : 'bg-transparent p-0'
                          }`}
                        >
                          {attr.errorReasons.map((reason) => {
                            const selected = entry.errorReasons.includes(reason);
                            return (
                              <button
                                key={reason}
                                type="button"
                                onClick={() => handleToggleErrorReason(attr.id, reason)}
                                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                                  selected
                                    ? 'bg-[#DC2626] border-[#DC2626] text-white shadow-[0_6px_16px_rgba(220,38,38,0.35)] res-pop'
                                    : 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800/80 text-[#DC2626] dark:text-rose-300 hover:bg-[#FDECEC] dark:hover:bg-rose-950/50'
                                }`}
                              >
                                {selected ? (
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>{tr(reason)}</span>
                              </button>
                            );
                          })}
                        </div>

                        {missingAnyTag && (
                          <p className="text-[11px] font-bold text-[#DC2626] dark:text-rose-400">
                            {tr("اضغط على سبب خطأ واحد على الأقل لهذا البند.")}
                          </p>
                        )}

                        <div>
                          <label
                            htmlFor={`attr-comment-${attr.id}`}
                            className={`block text-xs font-bold mb-1.5 ${
                              missingCommentOnly
                                ? 'text-[#DC2626] dark:text-rose-400'
                                : 'text-[#0F172A] dark:text-slate-200'
                            }`}
                          >
                            {tr("تعليق التقييم وملاحظة الكوتشينج للبند (Timestamp):")}{' '}
                            {commentRequired ? tr("* (مطلوب)") : ''}
                          </label>
                          <input
                            id={`attr-comment-${attr.id}`}
                            type="text"
                            value={entry.comment}
                            onChange={(e) => handleCommentChange(attr.id, e.target.value)}
                            placeholder={
                              commentRequired
                                ? tr("اكتب تفاصيل الخطأ هنا (مطلوب)...")
                                : tr("اكتب تفاصيل محددة أو Timestamp أو ملاحظة كوتشينج لهذا البند...")
                            }
                            className={`w-full min-h-[44px] px-4 py-2.5 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 transition-colors ${
                              missingCommentOnly
                                ? 'bg-[#FDECEC] dark:bg-rose-950/60 border-2 border-[#DC2626] text-[#0F172A] dark:text-white placeholder:text-rose-400 focus:ring-[#DC2626]'
                                : 'bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/80 text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:ring-[#DC2626]/40'
                            }`}
                          />
                          {missingCommentOnly && (
                            <p className="mt-1 text-[11px] font-bold text-[#DC2626] dark:text-rose-400">
                              {tr("لازم توضّح السبب في التعليق عند اختيار «")}{tr(OTHER_ERROR_REASON)}&raquo;.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/50 dark:border-slate-700/50">
                        <input
                          id={`attr-comment-${attr.id}`}
                          type="text"
                          value={entry.comment}
                          onChange={(e) => handleCommentChange(attr.id, e.target.value)}
                          placeholder={tr("تعليق / Timestamp (اختياري)...")}
                          aria-label={trf("تعليق {0}", [tr(attr.name)])}
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Card 4: Coaching Section */}
          {(layout.coaching.visible || submitError) && (
          <section className="sheet-reveal sheet-tint bg-[#ECFBF4] dark:bg-[#112019] rounded-3xl p-6 md:p-7 shadow-[0_10px_30px_rgba(10,90,60,0.06)] border border-emerald-200 dark:border-emerald-900/60 border-s-[6px] border-s-emerald-500 space-y-4">
            {layout.coaching.visible && (
              <>
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#2563EB]" />
              <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
                {tr("قسم الكوتشينج والتطوير (Coaching)")}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {coachShown('strengths') && (
              <div>
                <label
                  htmlFor="coach-strengths"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {tr("نقاط القوة")}{layout.coaching.strengths === 'required' ? ' *' : ''}
                </label>
                <textarea
                  id="coach-strengths"
                  rows={2}
                  value={strengths}
                  onChange={(e) => setStrengths(e.target.value)}
                  placeholder={tr("إيه الحاجات اللي الموظف عملها بشكل ممتاز في المكالمة؟")}
                  className="w-full p-3.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
              )}

              {coachShown('improvement') && (
              <div>
                <label
                  htmlFor="coach-improvement"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {tr("أهم نقطة للتحسين")}{layout.coaching.improvement === 'required' ? ' *' : ''}
                </label>
                <textarea
                  id="coach-improvement"
                  rows={2}
                  value={improvement}
                  onChange={(e) => setImprovement(e.target.value)}
                  placeholder={tr("إيه أهم نقطة محتاجة تركيز وتطوير في المكالمات الجاية؟")}
                  className="w-full p-3.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
              )}

              {coachShown('actionAndFollowUp') && (
              <div>
                <label
                  htmlFor="coach-action"
                  className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {tr("الإجراء المطلوب / موعد المتابعة")}{layout.coaching.actionAndFollowUp === 'required' ? ' *' : ''}
                </label>
                <input
                  id="coach-action"
                  type="text"
                  value={actionAndFollowUp}
                  onChange={(e) => setActionAndFollowUp(e.target.value)}
                  placeholder={tr("مثال: جلسة كوتشينج 1-on-1 يوم الخميس الساعة 2 ظهراً")}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
              )}
            </div>
              </>
            )}

            {submitError && (
              <div className="p-4 rounded-2xl bg-[#FDECEC] dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm font-bold text-[#DC2626] dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}
          </section>
          )}
        </div>

        {/* Sticky Live Summary Panel */}
        <aside className="xl:col-span-4 xl:sticky xl:top-4">
          <div className="bg-white dark:bg-[#171E31] rounded-3xl p-5 sm:p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 flex flex-col items-center text-center">
            <div className={`hidden w-full mb-5 ${editMode ? '' : 'xl:block'}`}>
              <CaseTimerBar startRef={timerStartRef} avgSec={avgEvalSec} redMinute={config.systemTargets.timerRedMinute ?? 7} />
            </div>
            <h2 className="text-base font-extrabold text-[#0F172A] dark:text-white mb-3 shrink-0">
              {tr("ملخص التقييم المباشر")}
            </h2>

            <div className="w-full flex flex-col items-center px-0.5">
              <ScoreRing
                accuracy={metrics.accuracy}
                finalResult={metrics.finalResult}
                passThreshold={config.systemTargets.passThreshold ?? 75}
                warningBand={config.systemTargets.gaugeWarningBand ?? 10}
                size={310}
              />

              {/* Breakdown Metrics */}
              <div className="w-full mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <div className="grid grid-cols-3 gap-2 pb-1.5">
                  <div className="rounded-xl p-2.5 bg-[#E7F6EE] dark:bg-emerald-950/40">
                    <div className="font-latin text-[11px] font-bold text-[#16A34A] dark:text-emerald-400">
                      Pass
                    </div>
                    <div className="font-num text-base font-extrabold text-[#16A34A] dark:text-emerald-300 tabular-nums" dir="ltr">
                      {formatLatinNumber(metrics.passCount)}
                    </div>
                  </div>
                  <div className="rounded-xl p-2.5 bg-[#FDECEC] dark:bg-rose-950/40">
                    <div className="font-latin text-[11px] font-bold text-[#DC2626] dark:text-rose-400">
                      Fail
                    </div>
                    <div className="font-num text-base font-extrabold text-[#DC2626] dark:text-rose-300 tabular-nums" dir="ltr">
                      {formatLatinNumber(metrics.failCount)}
                    </div>
                  </div>
                  <div className="rounded-xl p-2.5 bg-slate-100 dark:bg-slate-800">
                    <div className="font-latin text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      N/A
                    </div>
                    <div className="font-num text-base font-extrabold text-slate-700 dark:text-slate-200 tabular-nums" dir="ltr">
                      {formatLatinNumber(metrics.naCount)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>{tr("بنود لم يتم تقييمها")}</span>
                  <span
                    className={`font-num font-extrabold tabular-nums ${
                      metrics.notEvaluatedCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[#16A34A]'
                    }`}
                    dir="ltr"
                  >
                    {formatLatinNumber(metrics.notEvaluatedCount)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>{tr("Fail بدون Error Reason")}</span>
                  <span
                    className={`font-num font-extrabold tabular-nums ${
                      metrics.failWithoutReasonCount > 0
                        ? 'text-[#DC2626] dark:text-rose-400'
                        : 'text-[#16A34A]'
                    }`}
                    dir="ltr"
                  >
                    {formatLatinNumber(metrics.failWithoutReasonCount)}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="font-latin">Attribute Accuracy %</span>
                  <span className="font-num font-extrabold text-[#0F172A] dark:text-white tabular-nums" dir="ltr">
                    {formatLatinNumber(metrics.accuracy)}%
                  </span>
                </div>

                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="font-latin">Customer Critical %</span>
                  <span className="font-num font-extrabold text-[#2563EB] dark:text-blue-400 tabular-nums" dir="ltr">
                    {formatLatinNumber(metrics.customerCriticalAccuracy)}%
                  </span>
                </div>

                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="font-latin">Business Critical %</span>
                  <span className="font-num font-extrabold text-[#2563EB] dark:text-blue-400 tabular-nums" dir="ltr">
                    {formatLatinNumber(metrics.businessCriticalAccuracy)}%
                  </span>
                </div>

                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 pt-1">
                  <span>{tr("النتيجة النهائية")}</span>
                  <span className={`font-extrabold ${finalResultStyle.text}`}>
                    {tr(metrics.finalResult)}
                  </span>
                </div>
              </div>
            </div>

            {/* Footer inside sticky card */}
            <div className="w-full shrink-0 pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              {!metrics.canSave && (
                <div className="w-full p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-start gap-2 text-right">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {metrics.finalResult === 'لم يكتمل التقييم'
                      ? tr("كمّل تقييم كل البنود الأول علشان تقدر تحفظ.")
                      : tr("اختار Error Reason (واكتب التعليق عند \"أخرى\") لكل بند Fail علشان تقدر تحفظ.")}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting || !metrics.canSave}
                className="inline-flex w-full min-h-[50px] items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-base shadow-[0_10px_24px_rgba(37,99,235,0.28)] active:scale-[0.98] transition-all"
              >
                {submitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
                <span>{submitting ? tr("جاري الحفظ...") : tr("حفظ وإرسال التقييم")}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

/**
 * Minute-by-minute colour scale for the case timer: blue at the start, then
 * sky → teal → green → lime → yellow → orange, and red from minute 7 onwards.
 * The average pill uses the same scale, so both are comparable at a glance.
 */
const TIMER_COLORS = ['#0046FF', '#0284C7', '#0D9488', '#16A34A', '#65A30D', '#CA8A04', '#EA580C', '#DC2626'];
/** Colour for a duration: the scale is stretched so the last colour (red) starts at `redMinute`. */
const timerColor = (sec: number, redMinute = 7) => {
  const minute = Math.floor(sec / 60);
  const idx = Math.floor((Math.min(minute, redMinute) / Math.max(1, redMinute)) * (TIMER_COLORS.length - 1));
  return TIMER_COLORS[Math.max(0, Math.min(TIMER_COLORS.length - 1, idx))];
};
const pillBackground = (color: string) => `linear-gradient(135deg, ${color} 0%, ${color}CC 100%)`;

/**
 * Case timer: live evaluation time (with hundredths) + the evaluator's average time.
 * Animates itself with requestAnimationFrame so the rest of the sheet doesn't re-render.
 */
const CaseTimerBar: React.FC<{ startRef: React.MutableRefObject<number>; avgSec: number | null; redMinute?: number }> = ({
  startRef,
  avgSec,
  redMinute = 7,
}) => {
  const mainRef = useRef<HTMLSpanElement | null>(null);
  const centiRef = useRef<HTMLSpanElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let raf = 0;
    let lastMinute = -1;
    const loop = () => {
      const ms = startRef.current ? Date.now() - startRef.current : 0;
      const sec = Math.floor(ms / 1000);
      if (mainRef.current) mainRef.current.textContent = formatDuration(sec);
      if (centiRef.current) centiRef.current.textContent = `.${String(Math.floor((ms % 1000) / 10)).padStart(2, '0')}`;
      const minute = Math.floor(sec / 60);
      if (minute !== lastMinute && pillRef.current) {
        lastMinute = minute;
        const color = timerColor(sec, redMinute);
        pillRef.current.style.background = pillBackground(color);
        pillRef.current.style.boxShadow = `0 10px 22px ${color}55`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [startRef, redMinute]);

  const avgColor = avgSec === null ? '#64748B' : timerColor(avgSec, redMinute);

  return (
    <div className="flex flex-wrap items-center gap-2" dir="ltr">
      <div
        ref={pillRef}
        className="flex-1 min-w-[160px] flex items-center gap-2.5 ps-2 pe-3 py-1.5 rounded-full border border-white/30 transition-[background,box-shadow] duration-1000"
        style={{ background: pillBackground(TIMER_COLORS[0]), boxShadow: `0 10px 22px ${TIMER_COLORS[0]}55` }}
      >
        <span className="relative w-8 h-8 shrink-0 flex items-center justify-center" aria-hidden="true">
          <span className="absolute inset-0 rounded-full border-2 border-white/30" />
          <span className="absolute inset-0 rounded-full border-2 border-transparent border-t-white animate-spin [animation-duration:1.6s]" />
          <span className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] animate-pulse" />
        </span>
        <span className="flex flex-col leading-none text-white">
          <span className="text-[10px] font-bold text-white/85">{tr("وقت التقييم")}</span>
          <span className="mt-1 font-num font-extrabold tabular-nums" role="timer">
            <span ref={mainRef} className="text-lg">00:00</span>
            <span ref={centiRef} className="text-xs text-white/80">.00</span>
          </span>
        </span>
      </div>
      <div
        className="flex-1 min-w-[120px] justify-center flex items-center gap-1.5 px-3 py-2.5 rounded-full border border-white/30 text-white whitespace-nowrap"
        style={{ background: pillBackground(avgColor), boxShadow: `0 10px 22px ${avgColor}55` }}
        title={tr("متوسط وقت التقييم بتاعك (أو متوسط الفريق لو مفيش تقييمات ليك لسه)")}
      >
        <Clock3 className="w-4 h-4 text-white/90" />
        <span className="text-[11px] font-bold text-white/90">{tr("المتوسط")}</span>
        <span className="font-num text-sm font-extrabold tabular-nums">{avgSec === null ? "—" : formatDuration(avgSec)}</span>
      </div>
    </div>
  );
};
