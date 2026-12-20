import { TEAM_AGENTS, TEAM_QA } from './data/team';
// ============================================================================
// GOOGLE APPS SCRIPT ENDPOINT
// Paste your deployed Google Apps Script Web App URL below to sync
// submissions and admin settings directly with your Google Sheet.
// ============================================================================
export const SHEET_ENDPOINT = "PASTE_APPS_SCRIPT_URL_HERE";

import type {
  AnalysisSectionConfig,
  AnalysisSectionId,
  AppConfig,
  AttributeEvaluationInput,
  CallOutcome,
  CallType,
  FinalCallResult,
  ScoringCriterion,
} from './types';

export const OTHER_ERROR_REASON = 'أخرى (اذكرها في التعليق)';

export const CALL_TYPES: CallType[] = [
  'أول مكالمة',
  'متابعة',
  'إغلاق',
  'إعادة تواصل (Lost)',
];

export const CALL_OUTCOMES: CallOutcome[] = [
  'Interested',
  'Follow-up',
  'Won',
  'Lost',
  'No Answer',
];

export interface CallMetricsSummary {
  passCount: number;
  failCount: number;
  naCount: number;
  notEvaluatedCount: number;
  failWithoutReasonCount: number;
  accuracy: number;
  customerCriticalAccuracy: number;
  businessCriticalAccuracy: number;
  finalResult: FinalCallResult;
  canSave: boolean;
}

export function isAttributeCommentRequired(entry: AttributeEvaluationInput | undefined): boolean {
  return Boolean(
    entry && entry.result === 'Fail' && entry.errorReasons.includes(OTHER_ERROR_REASON),
  );
}

export function isAttributeMissingReason(entry: AttributeEvaluationInput | undefined): boolean {
  if (!entry || entry.result !== 'Fail') return false;
  if (entry.errorReasons.length === 0) return true;
  if (entry.errorReasons.includes(OTHER_ERROR_REASON) && !entry.comment.trim()) return true;
  return false;
}

export function computeCallMetrics(
  criteria: ScoringCriterion[],
  entries: Record<string, AttributeEvaluationInput>,
  excellentThreshold = 90,
  passThreshold = 75,
): CallMetricsSummary {
  let passCount = 0;
  let failCount = 0;
  let naCount = 0;
  let notEvaluatedCount = 0;
  let failWithoutReasonCount = 0;
  let hasAutoFail = false;

  let ccPass = 0;
  let ccFail = 0;
  let bcPass = 0;
  let bcFail = 0;

  for (const attr of criteria) {
    const entry = entries[attr.id];
    const result = entry?.result ?? null;

    if (!result) {
      notEvaluatedCount += 1;
      continue;
    }

    if (result === 'Pass') {
      passCount += 1;
      if (attr.category === 'Customer Critical') ccPass += 1;
      else bcPass += 1;
    } else if (result === 'Fail') {
      failCount += 1;
      if (attr.category === 'Customer Critical') ccFail += 1;
      else bcFail += 1;

      if (attr.autoFail) {
        hasAutoFail = true;
      }
      if (isAttributeMissingReason(entry)) {
        failWithoutReasonCount += 1;
      }
    } else if (result === 'N/A') {
      naCount += 1;
    }
  }

  const totalApplicable = passCount + failCount;
  const accuracy = totalApplicable > 0 ? Math.round((passCount / totalApplicable) * 100) : 0;

  const ccApplicable = ccPass + ccFail;
  const customerCriticalAccuracy =
    ccApplicable > 0 ? Math.round((ccPass / ccApplicable) * 100) : 100;

  const bcApplicable = bcPass + bcFail;
  const businessCriticalAccuracy =
    bcApplicable > 0 ? Math.round((bcPass / bcApplicable) * 100) : 100;

  // Strict priority order for Final Call Result
  let finalResult: FinalCallResult;
  if (notEvaluatedCount > 0 || criteria.length === 0) {
    finalResult = 'لم يكتمل التقييم';
  } else if (failWithoutReasonCount > 0) {
    finalResult = 'ناقص Error Reason';
  } else if (hasAutoFail) {
    finalResult = 'FAIL — Critical Error';
  } else if (accuracy >= excellentThreshold) {
    finalResult = 'PASS — Excellent';
  } else if (accuracy >= passThreshold) {
    finalResult = 'PASS';
  } else {
    finalResult = 'Needs Coaching';
  }

  const canSave =
    finalResult !== 'لم يكتمل التقييم' && finalResult !== 'ناقص Error Reason';

  return {
    passCount,
    failCount,
    naCount,
    notEvaluatedCount,
    failWithoutReasonCount,
    accuracy,
    customerCriticalAccuracy,
    businessCriticalAccuracy,
    finalResult,
    canSave,
  };
}

export function getFinalResultStyle(finalResult: FinalCallResult): {
  text: string;
  bg: string;
  border: string;
  ring: string;
  tone: 'yellow' | 'green' | 'red';
} {
  switch (finalResult) {
    case 'لم يكتمل التقييم':
    case 'ناقص Error Reason':
      return {
        text: 'text-amber-700 dark:text-amber-300',
        bg: 'bg-amber-50 dark:bg-amber-950/50',
        border: 'border-amber-300 dark:border-amber-800',
        ring: '#F59E0B',
        tone: 'yellow',
      };
    case 'PASS — Excellent':
    case 'PASS':
      return {
        text: 'text-[#16A34A] dark:text-emerald-400',
        bg: 'bg-[#E7F6EE] dark:bg-emerald-950/50',
        border: 'border-emerald-200 dark:border-emerald-800',
        ring: '#16A34A',
        tone: 'green',
      };
    case 'FAIL — Critical Error':
    case 'Needs Coaching':
      return {
        text: 'text-[#DC2626] dark:text-rose-400',
        bg: 'bg-[#FDECEC] dark:bg-rose-950/50',
        border: 'border-rose-200 dark:border-rose-800',
        ring: '#DC2626',
        tone: 'red',
      };
  }
}

export function isPassingResult(finalResult: FinalCallResult): boolean {
  return finalResult === 'PASS — Excellent' || finalResult === 'PASS';
}

export function isFailingResult(finalResult: FinalCallResult): boolean {
  return finalResult === 'FAIL — Critical Error' || finalResult === 'Needs Coaching';
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  criteria: [
    {
      id: 'attr_1_opening',
      number: 1,
      section: 'الافتتاحية',
      name: 'الافتتاحية',
      passDefinition:
        'عرّف بنفسه وبـEngosoft، تأكد من اسم العميل، ووضّح سبب المكالمة والكورس المهتم به',
      category: 'Customer Critical',
      autoFail: false,
      errorReasons: [
        'لم يعرّف بنفسه / بالشركة',
        'لم يتأكد من اسم العميل',
        'لم يوضح سبب المكالمة',
        'لم يتأكد من الكورس المهتم به',
        'لم يراجع بيانات الـLead قبل المكالمة',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_2_discovery',
      number: 2,
      section: 'اكتشاف الاحتياج',
      name: 'اكتشاف الاحتياج',
      passDefinition:
        'عرف التخصص والخبرة والمستوى، وهدف العميل، والمواعيد وطريقة الدراسة والميزانية، من غير افتراض',
      category: 'Customer Critical',
      autoFail: false,
      errorReasons: [
        'لم يسأل عن التخصص / الخبرة',
        'لم يسأل عن المستوى في البرنامج',
        'لم يسأل عن الهدف',
        'افترض الهدف دون سؤال',
        'لم يسأل عن المواعيد / أونلاين أو حضوري',
        'لم يستكشف الميزانية',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_3_value_pitch',
      number: 3,
      section: 'عرض الكورس',
      name: 'ترشيح الكورس وعرض القيمة',
      passDefinition:
        'رشّح كورس مناسب وربطه بهدف العميل، وعرض القيمة (الشهادة، التطبيق العملي، الدعم) قبل السعر',
      category: 'Customer Critical',
      autoFail: false,
      errorReasons: [
        'رشّح كورس غير مناسب للاحتياج',
        'لم يربط الكورس باحتياج العميل',
        'عرض كورسات كثيرة بشكل مشتت',
        'ركّز على السعر فقط',
        'لم يذكر الشهادة / الاعتماد',
        'لم يذكر التطبيق العملي / المشاريع',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_4_info_accuracy',
      number: 4,
      section: 'عرض الكورس',
      name: 'دقة المعلومات',
      passDefinition:
        'كل المعلومات عن السعر والشهادة والمواعيد صحيحة، ولم يقدّم وعود غير حقيقية',
      category: 'Customer Critical',
      autoFail: true,
      errorReasons: [
        'معلومة خاطئة عن السعر',
        'معلومة خاطئة عن الشهادة / الاعتماد',
        'معلومة خاطئة عن المواعيد / المدة',
        'وعد بتوظيف مضمون',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_5_objection_handling',
      number: 5,
      section: 'معالجة الاعتراضات',
      name: 'معالجة الاعتراضات',
      passDefinition:
        'استكشف سبب الاعتراض ورد عليه بشكل مقنع (N/A لو مفيش اعتراض)',
      category: 'Business Critical',
      autoFail: false,
      errorReasons: [
        'لم يستكشف سبب الاعتراض',
        'رد غير مقنع',
        'استسلم للاعتراض مباشرة',
        'جادل العميل',
        'لجأ للخصم مباشرة',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_6_closing',
      number: 6,
      section: 'الإغلاق',
      name: 'الإغلاق والخطوة التالية',
      passDefinition:
        'طلب الحجز أو الدفع بوضوح، أو اتفق على خطوة تالية بموعد محدد',
      category: 'Business Critical',
      autoFail: false,
      errorReasons: [
        'لم يطلب الحجز / الدفع',
        'لم يوضح طرق الدفع',
        'طلب الإغلاق بشكل ضعيف أو متردد',
        'لم يحدد موعد متابعة',
        'الخطوة التالية غير واضحة',
        'لم يرسل التفاصيل المتفق عليها',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_7_tone_listening',
      number: 7,
      section: 'الأسلوب',
      name: 'الأسلوب والإنصات',
      passDefinition: 'أسلوب محترم، إنصات جيد، كلام واضح من غير مقاطعة',
      category: 'Customer Critical',
      autoFail: false,
      errorReasons: [
        'قاطع العميل',
        'نبرة غير مناسبة',
        'كلام سريع أو غير واضح',
        'فترات صمت طويلة',
        'ضعف في الإنصات',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_8_pricing_compliance',
      number: 8,
      section: 'الالتزام',
      name: 'الالتزام بسياسات الأسعار والخصومات',
      passDefinition:
        'لم يعطِ خصم أو عرض غير معتمد ولم يضغط على العميل بشكل مبالغ فيه',
      category: 'Customer Critical',
      autoFail: true,
      errorReasons: [
        'أعطى خصم غير معتمد',
        'ضغط مبالغ فيه على العميل',
        'تعامل غير آمن مع بيانات العميل',
        OTHER_ERROR_REASON,
      ],
    },
    {
      id: 'attr_9_odoo',
      number: 9,
      section: 'Odoo',
      name: 'تسجيل المكالمة في Odoo',
      passDefinition:
        'سجّل الملاحظات وحدّث الـStage وجدول Activity للمتابعة',
      category: 'Business Critical',
      autoFail: false,
      errorReasons: [
        'لم يسجل ملاحظات المكالمة',
        'Stage غير صحيح',
        'Lost Reason غير صحيح',
        'لم يجدول Activity للمتابعة',
        OTHER_ERROR_REASON,
      ],
    },
  ],
  courses: [
    'Full Stack Web Development',
    'Data Analysis & BI',
    'AI & Machine Learning',
    'UI/UX Design',
    'Digital Marketing',
    'Cybersecurity',
    'Mobile App Development (Flutter)',
    'Python Programming',
  ],
  leadSources: [
    'Facebook',
    'LinkedIn',
    'TikTok',
    'WhatsApp',
    'YouTube',
    'Google',
    'Phone Call',
    'Website',
    'PMP Landing Page',
  ],
  agents: structuredClone(TEAM_AGENTS),
  qaMembers: structuredClone(TEAM_QA),
  tabs: [
    { id: 'score-sheet', label: 'شيت التقييم', visible: true, order: 1 },
    { id: 'dashboard', label: 'لوحة التحليل', visible: true, order: 2, requiresAdmin: false },
    { id: 'admin-panel', label: 'لوحة الإدارة', visible: true, order: 3, requiresAdmin: true },
  ],
  teamLeaders: [],
  analysisSections: [
    { id: 'overview', visible: true, requiresAdmin: false },
    { id: 'agents', visible: true, requiresAdmin: false },
    { id: 'teams', visible: true, requiresAdmin: false },
    { id: 'errors', visible: true, requiresAdmin: false },
    { id: 'pareto', visible: true, requiresAdmin: false },
    { id: 'comments', visible: true, requiresAdmin: false },
    { id: 'plan', visible: true, requiresAdmin: false },
    { id: 'productivity', visible: true, requiresAdmin: false },
  ],
  systemTargets: {
    qualityTarget: 90,
    csatTarget: 85,
    dsatMaxTarget: 10,
    excellentThreshold: 90,
    passThreshold: 75,
    signalMediumPct: 20,
    signalHighPct: 50,
    timerRedMinute: 7,
    paretoVitalPct: 80,
    autoRefreshEnabled: true,
    autoRefreshSec: 30,
    gateTheme: 'padlock',
    navStyle: 'bubble-hop',
    gaugeWarningBand: 10,
  },
  voiceSettings: {
    enabled: false,
    rate: 1.0,
    announceSubmit: false,
  },
  soundSettings: {
    enabled: true,
    volume: 0.6,
  },
};

/** Analysis sections (sub-tabs + Productivity) merged with defaults, in default order. */
export function getAnalysisSections(config: AppConfig): AnalysisSectionConfig[] {
  const saved = new Map((config.analysisSections || []).map((s) => [s.id, s]));
  return (DEFAULT_APP_CONFIG.analysisSections || []).map((d) => ({ ...d, ...(saved.get(d.id) || {}) }));
}

/** Locked for non-admins? Analysis sub-tabs also inherit the Analysis Dashboard lock. */
export function isSectionLocked(config: AppConfig, id: AnalysisSectionId, isAdmin: boolean): boolean {
  if (isAdmin) return false;
  const sec = getAnalysisSections(config).find((s) => s.id === id);
  const dash = config.tabs.find((t) => t.id === 'dashboard');
  const dashLocked = id !== 'productivity' && id !== 'plan' && Boolean(dash?.requiresAdmin);
  return Boolean(sec?.requiresAdmin) || dashLocked;
}

export function isSectionVisible(config: AppConfig, id: AnalysisSectionId, isAdmin: boolean): boolean {
  if (isAdmin) return true;
  return getAnalysisSections(config).find((s) => s.id === id)?.visible !== false;
}
