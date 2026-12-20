import { migratePeople } from '../utils/people';
import type { AuditEntry } from '../utils/audit';
import type { CoachingCase, CoachingMethod, SessionUser, ShareLink } from '../types';
import { DEFAULT_APP_CONFIG, SHEET_ENDPOINT } from '../config';
import type {
  AppConfig,
  DecisionEvaluateResponse,
  EvaluationSubmission,
  ScoringCriterion,
} from '../types';

import { tr, trf } from '../i18n';
export function isSheetEndpointConfigured(): boolean {
  return (
    Boolean(SHEET_ENDPOINT) &&
    SHEET_ENDPOINT !== 'PASTE_APPS_SCRIPT_URL_HERE' &&
    /^https?:\/\//i.test(SHEET_ENDPOINT)
  );
}

export interface SheetSnapshot {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  source: 'apps_script' | 'local_server';
  /** Coaching Tracking cases this person may see */
  coaching?: CoachingCase[];
}

export async function fetchSheetData(): Promise<SheetSnapshot> {
  if (isSheetEndpointConfigured()) {
    const res = await fetch(SHEET_ENDPOINT, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(trf("فشل تحميل البيانات من Google Sheet ({0})", [res.status]));
    }
    const raw = await res.json();
    if (Array.isArray(raw)) {
      return {
        config: DEFAULT_APP_CONFIG,
        evaluations: raw as EvaluationSubmission[],
        source: 'apps_script',
      };
    }
    return {
      config: raw.config ? mergeWithDefaultConfig(raw.config) : DEFAULT_APP_CONFIG,
      evaluations: Array.isArray(raw.evaluations) ? raw.evaluations : [],
      source: 'apps_script',
    };
  }

  const res = await fetch('/api/sheet', { cache: 'no-store' });
  if (res.status === 401) throw new SignedOutError();
  if (!res.ok) {
    throw new Error(tr("تعذر الاتصال بالسيرفر لجلب البيانات."));
  }
  const data = await res.json();
  return {
    config: data.config ? mergeWithDefaultConfig(data.config) : DEFAULT_APP_CONFIG,
    evaluations: Array.isArray(data.evaluations) ? data.evaluations : [],
    source: 'local_server',
    coaching: Array.isArray(data.coaching) ? data.coaching : [],
  };
}

export function mergeWithDefaultConfig(partial: Partial<AppConfig>): AppConfig {
  return migratePeople(mergeWithDefaultConfigRaw(partial));
}

function mergeWithDefaultConfigRaw(partial: Partial<AppConfig>): AppConfig {
  const hasValidNewCriteria =
    Array.isArray(partial.criteria) &&
    partial.criteria.length > 0 &&
    partial.criteria.every(
      (c) =>
        c &&
        typeof c.name === 'string' &&
        typeof c.passDefinition === 'string' &&
        Array.isArray(c.errorReasons),
    );

  return {
    criteria: hasValidNewCriteria ? partial.criteria! : DEFAULT_APP_CONFIG.criteria,
    courses:
      Array.isArray(partial.courses) && partial.courses.length > 0
        ? partial.courses
        : DEFAULT_APP_CONFIG.courses,
    leadSources:
      Array.isArray(partial.leadSources) && partial.leadSources.length > 0
        ? partial.leadSources
        : DEFAULT_APP_CONFIG.leadSources,
    agents: Array.isArray(partial.agents) ? partial.agents : DEFAULT_APP_CONFIG.agents,
    qaMembers: Array.isArray(partial.qaMembers) ? partial.qaMembers : DEFAULT_APP_CONFIG.qaMembers,
    teamLeaders: Array.isArray(partial.teamLeaders) ? partial.teamLeaders : [],
    departments: Array.isArray(partial.departments) ? partial.departments : undefined,
    jobTitles: Array.isArray(partial.jobTitles) ? partial.jobTitles : undefined,
    sheetLayout: partial.sheetLayout,
    analysisSections: Array.isArray(partial.analysisSections) ? partial.analysisSections : DEFAULT_APP_CONFIG.analysisSections,
    tabs:
      Array.isArray(partial.tabs) && partial.tabs.length > 0
        ? partial.tabs
            .filter((t) => (t.id as string) !== 'nav-playground')
            .map((t) =>
              t.id === 'dashboard' && !partial.systemTargets?.dashboardLockConfigured
                ? { ...t, requiresAdmin: false }
                : t,
            )
            .map((t) => (t.id === 'admin-panel' && t.label === 'لوحة التحكم' ? { ...t, label: 'لوحة الإدارة' } : t))
        : DEFAULT_APP_CONFIG.tabs,
    systemTargets: partial.systemTargets
      ? {
          ...DEFAULT_APP_CONFIG.systemTargets,
          ...partial.systemTargets,
          excellentThreshold:
            typeof partial.systemTargets.excellentThreshold === 'number'
              ? partial.systemTargets.excellentThreshold
              : DEFAULT_APP_CONFIG.systemTargets.excellentThreshold,
          passThreshold:
            typeof partial.systemTargets.passThreshold === 'number'
              ? partial.systemTargets.passThreshold
              : DEFAULT_APP_CONFIG.systemTargets.passThreshold,
          gaugeWarningBand:
            typeof partial.systemTargets.gaugeWarningBand === 'number'
              ? partial.systemTargets.gaugeWarningBand
              : DEFAULT_APP_CONFIG.systemTargets.gaugeWarningBand,
        }
      : DEFAULT_APP_CONFIG.systemTargets,
    voiceSettings: partial.voiceSettings
      ? { ...DEFAULT_APP_CONFIG.voiceSettings, ...partial.voiceSettings }
      : DEFAULT_APP_CONFIG.voiceSettings,
    soundSettings: partial.soundSettings
      ? { ...DEFAULT_APP_CONFIG.soundSettings, ...partial.soundSettings }
      : DEFAULT_APP_CONFIG.soundSettings,
  };
}

export async function submitEvaluation(submission: EvaluationSubmission): Promise<void> {
  if (isSheetEndpointConfigured()) {
    // Use text/plain to prevent CORS preflight rejections on Google Apps Script Web Apps
    const res = await fetch(SHEET_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'submitEvaluation',
        ...submission,
        evaluation: submission,
        attributeRecords: submission.attributeResults,
      }),
    });
    if (!res.ok) {
      throw new Error(trf("فشل إرسال التقييم إلى Google Sheet ({0})", [res.status]));
    }
    return;
  }

  const res = await fetch('/api/sheet/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(submission),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err.error && tr(err.error)) || tr("حصل خطأ أثناء حفظ التقييم. بياناتك لسه موجودة، جرّب تاني."));
  }
}

export async function saveAdminConfig(config: AppConfig, adminToken: string): Promise<void> {
  if (isSheetEndpointConfigured()) {
    const res = await fetch(SHEET_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveConfig',
        config,
      }),
    });
    if (!res.ok) {
      throw new Error(trf("فشل حفظ إعدادات الإدارة في Google Sheet ({0})", [res.status]));
    }
    return;
  }

  const res = await fetch('/api/sheet/config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ config }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err.error && tr(err.error)) || tr("فشل حفظ الإعدادات."));
  }
}

export async function bulkImportEvaluations(
  evaluations: EvaluationSubmission[],
  adminToken: string,
): Promise<number> {
  if (isSheetEndpointConfigured()) {
    const res = await fetch(SHEET_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'bulkImport',
        evaluations,
      }),
    });
    if (!res.ok) {
      throw new Error(trf("فشل الاستيراد الجماعي إلى Google Sheet ({0})", [res.status]));
    }
    return evaluations.length;
  }

  const res = await fetch('/api/sheet/bulk', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ evaluations }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err.error && tr(err.error)) || tr("فشل الاستيراد الجماعي."));
  }
  const data = await res.json();
  return Number(data.importedCount || evaluations.length);
}

export async function adminLoginRequest(
  password: string,
  username?: string,
): Promise<{ token: string; username: string }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username || '', password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data.error && tr(data.error)) || tr("فشل تسجيل الدخول."));
  }
  return data;
}

export async function adminLogoutRequest(token: string): Promise<void> {
  await fetch('/api/admin/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

export async function evaluateCallWithDecisionsAI(params: {
  transcript: string;
  course: string;
  employee: string;
  criteria: ScoringCriterion[];
}): Promise<DecisionEvaluateResponse> {
  const res = await fetch('/api/ai/evaluate-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data.error && tr(data.error)) || tr("تعذر تشغيل التقييم الذكي الآن."));
  }
  return data as DecisionEvaluateResponse;
}

export async function fetchAuditLog(adminToken: string): Promise<AuditEntry[]> {
  const res = await fetch('/api/admin/audit', { headers: { Authorization: `Bearer ${adminToken}` } });
  if (!res.ok) throw new Error('تعذر تحميل سجل التعديلات.');
  const data = (await res.json()) as { entries?: AuditEntry[] };
  return Array.isArray(data.entries) ? data.entries : [];
}

// ---------------------------------------------------------------- sign-in (Zoho)
/** The session ended (or never started): show the sign-in screen. */
export class SignedOutError extends Error {
  constructor() {
    super('signed-out');
  }
}

export type AuthMode = 'zoho' | 'dev' | 'unconfigured' | 'demo';

export async function fetchMe(): Promise<{ user: SessionUser | null; auth: AuthMode; ai: boolean }> {
  const res = await fetch('/api/me', { cache: 'no-store' });
  const data = (await res.json().catch(() => ({}))) as { user?: SessionUser; auth?: AuthMode; ai?: boolean };
  return { user: res.ok && data.user ? data.user : null, auth: data.auth || 'unconfigured', ai: Boolean(data.ai) };
}

export async function devLogin(email: string): Promise<SessionUser> {
  const res = await fetch('/auth/dev-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  const data = (await res.json().catch(() => ({}))) as { user?: SessionUser; error?: string };
  if (!res.ok || !data.user) throw new Error(data.error || tr('تعذر تسجيل الدخول.'));
  return data.user;
}

export async function signOut(): Promise<void> {
  await fetch('/auth/logout', { method: 'POST' }).catch(() => {});
}

export async function acknowledgeEvaluation(id: string): Promise<EvaluationSubmission> {
  const res = await fetch(`/api/sheet/evaluations/${encodeURIComponent(id)}/acknowledge`, { method: 'POST' });
  const data = (await res.json().catch(() => ({}))) as { evaluation?: EvaluationSubmission; error?: string };
  if (!res.ok || !data.evaluation) throw new Error(data.error || tr('تعذر الحفظ، جرّب تاني.'));
  return data.evaluation;
}

// ---------------------------------------------------------------- Coaching Tracking
async function coachingCall(id: string, action: 'done' | 'assign' | 'cancel' | 'acknowledge', body: object = {}): Promise<CoachingCase> {
  const res = await fetch(`/api/coaching/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { case?: CoachingCase; error?: string };
  if (!res.ok || !data.case) throw new Error(data.error || tr('تعذر الحفظ، جرّب تاني.'));
  return data.case;
}
export const markCoachingDone = (id: string, b: { method: CoachingMethod; notes: string; actionPlan: string; doneAt?: string }) => coachingCall(id, 'done', b);
export const assignCoaching = (id: string, assignee: string) => coachingCall(id, 'assign', { assignee });
export const cancelCoaching = (id: string, reason: string) => coachingCall(id, 'cancel', { reason });
export const acknowledgeCoaching = (id: string) => coachingCall(id, 'acknowledge');

// ---------------------------------------------------------------- read-only KPI links for HR
async function j<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || tr('حصلت مشكلة، جرّب تاني.'));
  return data;
}
export const listShareLinks = async () => (await j<{ links: ShareLink[] }>(await fetch('/api/share/kpis', { cache: 'no-store' }))).links;
export const createShareLink = async (days: number) =>
  (await j<{ link: ShareLink }>(await fetch('/api/share/kpis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }) }))).link;
export const revokeShareLink = async (id: string) => {
  await j(await fetch(`/api/share/kpis/${encodeURIComponent(id)}/revoke`, { method: 'POST' }));
};
export const fetchPublicKpis = async (token: string, period?: string) =>
  j<import('../components/SharedKpisPage').PublicKpis>(await fetch(`/api/public/kpis/${encodeURIComponent(token)}${period ? `?period=${encodeURIComponent(period)}` : ''}`, { cache: 'no-store' }));

/** System owner: correct a saved evaluation (needs the admin session token). */
export const updateEvaluation = async (adminToken: string, evaluation: EvaluationSubmission, reason: string) =>
  (await j<{ ok: true; evaluation: EvaluationSubmission }>(
    await fetch(`/api/sheet/evaluations/${encodeURIComponent(evaluation.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ evaluation, reason }),
    }),
  )).evaluation;

/** System owner: delete a saved evaluation (its coaching links go with it). */
export const deleteEvaluation = async (adminToken: string, id: string, reason: string) =>
  j(await fetch(`/api/sheet/evaluations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ reason }),
  }));
