import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { aiEnabled, aiProvider, askDecisions, type DecisionQuestion } from './server/ai';
import {
  CALL_OUTCOMES,
  CALL_TYPES,
  DEFAULT_APP_CONFIG,
  OTHER_ERROR_REASON,
} from './src/config.ts';
import { isOwnerEmail, assignedAgents, autoAssignQa, migratePeople } from './src/utils/people.ts';
import * as store_db from './server/db.ts';
import { applyEvaluation, reapplyEvaluation, removeEvaluation, scopeCases, TRIGGER_LABEL } from './src/utils/coaching.ts';
import { kpiWeights, monthScores, periodOptions, periodScores } from './src/utils/kpis.ts';
import { AUTH_MODE, registerAuthRoutes, requireUser, type AuthDeps } from './server/auth.ts';
import { diffConfig, evalSummary, summarizeChanges, type AuditAction, type AuditChange, type AuditEntry } from './src/utils/audit.ts';
import { sheetLayout as normalizeSheetLayout } from './src/utils/sheetLayout.ts';
import type {
  AppConfig,
  AttributeCategory,
  AttributeEvaluationRecord,
  AttributeResultValue,
  CallOutcome,
  CallType,
  DecisionAttributeResult,
  DecisionEvaluateResponse,
  EvaluationSubmission,
  FinalCallResult,
  ScoringCriterion,
  SessionUser,
  CoachingCase,
  ShareLink,
} from './src/types.ts';

// ============================================================================
// ADMIN PANEL PASSCODE — set ADMIN_PASS (6 digits) in the server's .env
// ============================================================================
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
// The lock screen accepts exactly 6 digits, so ADMIN_PASS must be a 6-digit number.
// Second lock on the Admin Panel (on top of the Zoho sign-in). Must be set on the server.
const ADMIN_PASS = process.env.ADMIN_PASS?.trim() || (process.env.NODE_ENV === 'production' ? '' : '123456');
if (!process.env.ADMIN_PASS) {
  console.warn(
    process.env.NODE_ENV === 'production'
      ? '[security] ADMIN_PASS is not set — the Admin Panel stays locked until a 6-digit ADMIN_PASS is added to .env.'
      : '[security] ADMIN_PASS is not set — using the development default 123456.',
  );
}
if (ADMIN_PASS && !/^\d{6}$/.test(ADMIN_PASS)) {
  console.warn('[security] ADMIN_PASS must be exactly 6 digits, otherwise nobody can sign in from the lock screen.');
}

// Wrong-passcode lockout: a 6-digit code has only 1,000,000 combinations,
// so each IP gets MAX_FAILED_ATTEMPTS tries per LOCKOUT_WINDOW_MS.
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

const PORT = Number(process.env.PORT) || 3000;
// Storage: SQLite in DATA_DIR (see server/db.ts). Old JSON files are imported once on start.
store_db.migrateLegacyFiles();

function audit(actor: string, action: AuditAction, summary: string, changes?: AuditChange[]): void {
  try {
    store_db.appendAudit({ id: crypto.randomUUID(), at: new Date().toISOString(), actor: actor || 'غير معروف', action, summary, ...(changes?.length ? { changes } : {}) });
  } catch (err) {
    console.error('audit log write failed', err);
  }
}
const readAudit = store_db.readAudit;

function normalizeConfig(partial?: Partial<AppConfig> | null): AppConfig {
  return migratePeople(normalizeConfigRaw(partial));
}

function normalizeConfigRaw(partial?: Partial<AppConfig> | null): AppConfig {
  if (!partial) return structuredClone(DEFAULT_APP_CONFIG);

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
    criteria: hasValidNewCriteria
      ? partial.criteria!
      : structuredClone(DEFAULT_APP_CONFIG.criteria),
    courses:
      Array.isArray(partial.courses) && partial.courses.length > 0
        ? partial.courses
        : structuredClone(DEFAULT_APP_CONFIG.courses),
    leadSources:
      Array.isArray(partial.leadSources) && partial.leadSources.length > 0
        ? partial.leadSources
        : structuredClone(DEFAULT_APP_CONFIG.leadSources),
    agents: Array.isArray(partial.agents)
      ? partial.agents
      : structuredClone(DEFAULT_APP_CONFIG.agents),
    sheetLayout: partial.sheetLayout ? normalizeSheetLayout(partial) : undefined,
    departments: Array.isArray(partial.departments)
      ? partial.departments
          .filter((d) => d && typeof d.id === 'string' && typeof d.name === 'string' && d.name.trim())
          .map((d) => ({ id: d.id, name: d.name.trim(), isSales: Boolean(d.isSales) }))
      : undefined,
    jobTitles: Array.isArray(partial.jobTitles)
      ? partial.jobTitles
          .filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string' && t.name.trim())
          .map((t) => ({ id: t.id, name: t.name.trim(), admin: Boolean(t.admin), evaluates: Boolean(t.evaluates), leadsTeam: Boolean(t.leadsTeam), evaluated: Boolean(t.evaluated), owner: Boolean(t.owner),
            ...(['all', 'team', 'none'].includes(String(t.analytics)) ? { analytics: t.analytics } : {}),
            ...(['all', 'self', 'none'].includes(String(t.productivity)) ? { productivity: t.productivity } : {}),
            ...(['all', 'self', 'none'].includes(String(t.plan)) ? { plan: t.plan } : {}),
            ...(['all', 'team', 'self', 'none'].includes(String(t.coaching)) ? { coaching: t.coaching } : {}) }))
      : undefined,
    teamLeaders: Array.isArray(partial.teamLeaders)
      ? partial.teamLeaders
          .filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string' && t.name.trim())
          .map((t) => ({ id: t.id, name: t.name.trim(), email: typeof t.email === 'string' ? t.email.trim() : '' }))
      : [],
    qaMembers: Array.isArray(partial.qaMembers)
      ? partial.qaMembers
      : structuredClone(DEFAULT_APP_CONFIG.qaMembers),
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
        : structuredClone(DEFAULT_APP_CONFIG.tabs),
    analysisSections: Array.isArray(partial.analysisSections)
      ? (DEFAULT_APP_CONFIG.analysisSections || []).map((d) => {
          const saved = partial.analysisSections!.find((x) => x && x.id === d.id);
          return saved
            ? { id: d.id, visible: saved.visible !== false, requiresAdmin: Boolean(saved.requiresAdmin), label: typeof saved.label === 'string' && saved.label.trim() ? saved.label : undefined }
            : { ...d };
        })
      : structuredClone(DEFAULT_APP_CONFIG.analysisSections),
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
      : structuredClone(DEFAULT_APP_CONFIG.systemTargets),
    voiceSettings: partial.voiceSettings
      ? { ...DEFAULT_APP_CONFIG.voiceSettings, ...partial.voiceSettings }
      : structuredClone(DEFAULT_APP_CONFIG.voiceSettings),
    soundSettings: partial.soundSettings
      ? { ...DEFAULT_APP_CONFIG.soundSettings, ...partial.soundSettings }
      : structuredClone(DEFAULT_APP_CONFIG.soundSettings),
  };
}

interface StoreData {
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  attributeRecords: AttributeEvaluationRecord[];
  coaching?: CoachingCase[];
}

function getConfig(): AppConfig {
  const raw = store_db.loadConfigRaw();
  if (!raw) {
    const initial = normalizeConfig(structuredClone(DEFAULT_APP_CONFIG));
    store_db.saveConfig(initial);
    return initial;
  }
  const cfg = normalizeConfig(raw);
  // agents with no QA get one automatically (fixed, fair per team) and it's saved right away
  const auto = autoAssignQa(cfg);
  if (auto.changed) {
    store_db.saveConfig(auto.config);
    audit('System', 'config.update', `توزيع أوتوماتيك: ${auto.changed} موظف اتعيّن لهم كوالتي`);
  }
  return auto.config;
}

function ensureStore(): StoreData {
  const evaluations = store_db.loadEvaluations();
  return {
    config: getConfig(),
    evaluations,
    attributeRecords: evaluations.flatMap((e) => e.attributeResults || []),
    coaching: store_db.loadCoaching(),
  };
}

// In-memory admin sessions (token -> expiresAt ms)
const adminSessions = new Map<string, number>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

/** Admin Panel = the system owner only (OWNER_EMAIL in src/utils/people.ts), checked on every admin request. */
function isOwnerUser(user: SessionUser): boolean {
  return Boolean(user.perms.admin && isOwnerEmail(user.email));
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const user = res.locals.user as SessionUser | undefined;
  if (!user || !isOwnerUser(user)) {
    res.status(403).json({ error: 'مالكش صلاحية على لوحة الإدارة.' });
    return;
  }
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'مطلوب تسجيل دخول الإدارة لتنفيذ العملية دي.' });
    return;
  }
  const expiresAt = adminSessions.get(token);
  if (!expiresAt || Date.now() > expiresAt) {
    if (token) adminSessions.delete(token);
    res.status(401).json({ error: 'انتهت جلسة الإدارة. سجل دخول من جديد.' });
    return;
  }
  next();
}

function sanitizeAttributeRecords(
  evalId: string,
  records: unknown,
): AttributeEvaluationRecord[] {
  if (!Array.isArray(records)) return [];
  const validResults = new Set<AttributeResultValue>(['Pass', 'Fail', 'N/A']);
  const validCats = new Set<AttributeCategory>(['Customer Critical', 'Business Critical']);
  const out: AttributeEvaluationRecord[] = [];

  for (const r of records) {
    if (!r || typeof r !== 'object') continue;
    const item = r as Partial<AttributeEvaluationRecord>;
    if (!item.attribute_id || !validResults.has(item.result as AttributeResultValue)) continue;
    const cat: AttributeCategory = validCats.has(item.category as AttributeCategory)
      ? (item.category as AttributeCategory)
      : 'Customer Critical';
    const parsedReasons =
      item.result === 'Fail'
        ? Array.isArray(item.error_reasons)
          ? item.error_reasons.map((x) => String(x).trim()).filter(Boolean)
          : String(item.error_reason || '')
              .split('|')
              .map((x) => x.trim())
              .filter(Boolean)
        : [];
    out.push({
      evaluation_id: evalId,
      attribute_id: String(item.attribute_id),
      category: cat,
      result: item.result as AttributeResultValue,
      error_reason:
        item.result === 'Fail'
          ? String(item.error_reason || parsedReasons.join(' | ')).trim()
          : '',
      error_reasons: parsedReasons,
      comment: String(item.comment || '').trim(),
    });
  }
  return out;
}

// QA productivity timing sent with an evaluation (seconds, sanitized)
/** Admin-added call fields: plain string values only. */
function customFieldValues(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 50)) {
    if (typeof k === 'string' && k.length <= 80 && v !== undefined && v !== null && String(v).trim()) out[k] = String(v).trim().slice(0, 500);
  }
  return Object.keys(out).length ? out : undefined;
}

/** Team snapshot for an agent, taken at evaluation time (moving the agent later keeps history on the old team). */
function teamSnapshot(config: AppConfig, employee: string): Pick<EvaluationSubmission, 'teamLeaderId' | 'teamLeaderName'> {
  const agent = config.agents.find((a) => a.name.trim() === employee.trim());
  const leader = agent?.teamLeaderId ? (config.teamLeaders || []).find((t) => t.id === agent.teamLeaderId) : undefined;
  return leader ? { teamLeaderId: leader.id, teamLeaderName: leader.name } : {};
}

function timingFields(body: Partial<EvaluationSubmission> | Record<string, unknown>): Partial<EvaluationSubmission> {
  const b = body as Partial<EvaluationSubmission>;
  const sec = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 24 * 3600 ? Math.round(n) : undefined;
  };
  const out: Partial<EvaluationSubmission> = {};
  const started = typeof b.evaluationStartedAt === 'string' ? new Date(b.evaluationStartedAt) : null;
  if (started && !Number.isNaN(started.getTime())) out.evaluationStartedAt = started.toISOString();
  const dur = sec(b.evaluationDurationSec);
  if (dur !== undefined) out.evaluationDurationSec = dur;
  const paused = sec(b.evaluationPausedSec);
  if (paused !== undefined) out.evaluationPausedSec = paused;
  return out;
}

// ---------------------------------------------------------------- what each person may receive
function scopeFor(store: StoreData, user: SessionUser): StoreData {
  const p = user.perms;
  const me = user.name.trim();
  let evaluations = store.evaluations;
  if (!(p.admin || p.analytics === 'all')) {
    const teamIds = new Set([user.personId].filter(Boolean));
    const teamNames = new Set(store.config.agents.filter((a) => a.teamLeaderId && teamIds.has(a.teamLeaderId)).map((a) => a.name.trim()));
    evaluations = evaluations.filter(
      (e) =>
        (p.analytics === 'team' && p.leadsTeam && (teamIds.has(e.teamLeaderId || '') || (!e.teamLeaderId && teamNames.has(e.employee.trim())))) ||
        ((p.evaluates || p.productivity !== 'none') && e.evaluator.trim() === me) ||
        (p.evaluated && e.employee.trim() === me),
    );
  }
  // nobody but admins gets other people's emails; agents only see themselves in the directory
  const seesPeople = p.admin || p.analytics !== 'none' || p.evaluates;
  const agents = store.config.agents
    .filter((a) => seesPeople || a.id === user.personId)
    .map((a) => (p.admin || a.id === user.personId ? a : { ...a, email: '' }));
  return {
    config: { ...store.config, agents },
    evaluations,
    attributeRecords: evaluations.flatMap((e) => e.attributeResults || []),
    coaching: scopeCases(store.coaching || [], user),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1); // behind the company's reverse proxy (HTTPS)
  app.use(express.json({ limit: '4mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  // --------------------------------------------------------------------------
  // Sign-in with Zoho: everything under /api needs a signed-in person from the directory
  // --------------------------------------------------------------------------
  const authDeps: AuthDeps = { getConfig, aiEnabled, audit: (actor, action, summary) => audit(actor, action, summary) };
  app.get('/healthz', (_req: Request, res: Response) => res.json({ ok: true }));

  // ---- read-only KPIs for HR (no sign-in; the secret link is the key). Only scorecard numbers are returned:
  //      no agents, no evaluations, no emails.
  const shareHits = new Map<string, number[]>();
  app.get('/api/public/kpis/:token', (req: Request, res: Response) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const ip = req.ip || 'x';
    const now = Date.now();
    const hits = (shareHits.get(ip) || []).filter((t) => now - t < 60_000);
    hits.push(now);
    shareHits.set(ip, hits);
    if (hits.length > 60) return void res.status(429).json({ error: 'طلبات كتير، استنى دقيقة.' });
    const token = String(req.params.token || '');
    const link = /^[A-Za-z0-9_-]{20,}$/.test(token) ? store_db.shareLinkByToken(token) : null;
    if (!link || link.revokedAt || (link.expiresAt && Date.parse(link.expiresAt) < now)) {
      return void res.status(404).json({ error: 'اللينك ده مش شغال (انتهى أو اتلغى). اطلب لينك جديد من الـ Quality Manager.' });
    }
    store_db.saveShareLink({ ...link, lastOpenedAt: new Date().toISOString(), opens: (link.opens || 0) + 1 });
    const config = getConfig();
    const periods = periodOptions();
    const period = periods.find((p) => p.id === String(req.query.period || '')) || periods[0];
    const evaluations = store_db.loadEvaluations();
    const cases = store_db.loadCoaching();
    // only people with something to show (no rows for QAs with no target, no evaluations and no coaching)
    const shown = <T extends { target: number; done: number; coaching: { required: number } }>(x: T) => x.target > 0 || x.done > 0 || x.coaching.required > 0;
    res.json({
      periods: periods.map(({ id, label, months }) => ({ id, label, months })),
      periodId: period.id,
      weights: kpiWeights(config),
      expiresAt: link.expiresAt,
      months: period.months.length === 1 ? monthScores(config, evaluations, cases, period.months[0]).filter(shown) : [],
      period: period.months.length > 1 ? periodScores(config, evaluations, cases, period.months).filter(shown) : [],
    });
  });
  registerAuthRoutes(app, authDeps);
  app.use('/api', requireUser(authDeps));
  const userOf = (res: Response) => res.locals.user as SessionUser;
  store_db.scheduleBackups();
  console.log(`[auth] sign-in mode: ${AUTH_MODE}`);
  console.log(`[ai] provider: ${aiProvider()}`);

  // --------------------------------------------------------------------------
  // Admin Authentication (in-memory Bearer session)
  // --------------------------------------------------------------------------
  const failedLogins = new Map<string, { count: number; resetAt: number }>();
  const lockedMinutesLeft = (ip: string): number => {
    const rec = failedLogins.get(ip);
    if (!rec) return 0;
    if (Date.now() > rec.resetAt) {
      failedLogins.delete(ip);
      return 0;
    }
    return rec.count >= MAX_FAILED_ATTEMPTS ? Math.ceil((rec.resetAt - Date.now()) / 60_000) : 0;
  };
  const recordFailure = (ip: string) => {
    const now = Date.now();
    const rec = failedLogins.get(ip);
    if (!rec || now > rec.resetAt) {
      failedLogins.set(ip, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
    } else {
      rec.count += 1;
    }
  };

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const ip = req.ip || 'local';
    if (!isOwnerUser(userOf(res))) {
      res.status(403).json({ error: 'مالكش صلاحية على لوحة الإدارة.' });
      return;
    }
    if (!ADMIN_PASS) {
      res.status(503).json({ error: 'باسورد الإدارة مش متحدد على السيرفر (ADMIN_PASS).' });
      return;
    }
    const minutes = lockedMinutesLeft(ip);
    if (minutes > 0) {
      res.status(429).json({
        error: `محاولات خاطئة كتير. الدخول مقفول لمدة ${minutes} دقيقة.`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!/^\d{6}$/.test(password)) {
      res.status(400).json({ error: 'الرمز لازم يكون 6 أرقام.' });
      return;
    }

    if (!safeEqualStrings(password, ADMIN_PASS)) {
      recordFailure(ip);
      audit(userOf(res).name, 'admin.login_failed', `باسورد غلط من ${ip}`);
      res.status(401).json({ error: 'كلمة مرور الإدارة غير صحيحة.' });
      return;
    }

    failedLogins.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + SESSION_TTL_MS);
    audit(userOf(res).name, 'admin.login', `دخول لوحة الإدارة من ${ip}`);
    res.json({ token, username: userOf(res).name });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      adminSessions.delete(token);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/verify', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    const expiresAt = token ? adminSessions.get(token) : undefined;
    if (!token || !expiresAt || Date.now() > expiresAt) {
      res.status(401).json({ authenticated: false });
      return;
    }
    if (!isOwnerUser(userOf(res))) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: userOf(res).name });
  });

  // --------------------------------------------------------------------------
  // Fallback Sheet Store Endpoints (used when SHEET_ENDPOINT is not pasted yet)
  // --------------------------------------------------------------------------
  // Each person gets only the evaluations their title allows (the browser never receives the rest).
  app.get('/api/sheet', (_req: Request, res: Response) => {
    res.json(scopeFor(ensureStore(), userOf(res)));
  });

  // The agent confirms they read an evaluation (their own page)
  app.post('/api/sheet/evaluations/:id/acknowledge', (req: Request, res: Response) => {
    const user = userOf(res);
    const ev = store_db.loadEvaluations().find((e) => e.id === req.params.id);
    if (!ev || ev.employee.trim() !== user.name.trim()) {
      res.status(404).json({ error: 'التقييم مش موجود.' });
      return;
    }
    if (!ev.acknowledgedAt) {
      ev.acknowledgedAt = new Date().toISOString();
      store_db.saveEvaluation(ev);
      audit(user.name, 'eval.acknowledge', evalSummary(ev));
    }
    res.json({ ok: true, evaluation: ev });
  });

  app.post('/api/sheet/submit', (req: Request, res: Response) => {
    const body = req.body as Partial<EvaluationSubmission>;
    const user = userOf(res);
    if (!user.perms.evaluates) {
      res.status(403).json({ error: 'مالكش صلاحية تقيّم مكالمات.' });
      return;
    }
    if (body && typeof body === 'object') {
      // the evaluator is always the signed-in person, whatever the browser sent
      (body as { evaluator?: string }).evaluator = user.name;
      const allowed = assignedAgents(getConfig().agents, user.name, user.perms).map((a) => a.name.trim());
      if (typeof body.employee === 'string' && !allowed.includes(body.employee.trim())) {
        res.status(403).json({ error: 'الموظف ده مش متعيّن ليك.' });
        return;
      }
    }
    if (
      !body ||
      typeof body.evaluator !== 'string' ||
      typeof body.employee !== 'string' ||
      typeof body.callDate !== 'string' ||
      typeof body.leadNumber !== 'string' ||
      typeof body.course !== 'string' ||
      typeof body.outcome !== 'string' ||
      typeof body.accuracy !== 'number' ||
      typeof body.finalResult !== 'string' ||
      !Array.isArray(body.attributeResults)
    ) {
      res.status(400).json({ error: 'بيانات التقييم ناقصة أو غير صالحة.' });
      return;
    }

    if (
      body.finalResult === 'لم يكتمل التقييم' ||
      body.finalResult === 'ناقص Error Reason'
    ) {
      res.status(400).json({
        error: 'لا يمكن حفظ التقييم قبل استكمال جميع البنود وأسباب الأخطاء المطلوبة.',
      });
      return;
    }

    const evalId =
      typeof body.id === 'string' && body.id.trim() ? body.id.trim() : crypto.randomUUID();
    const attributeResults = sanitizeAttributeRecords(evalId, body.attributeResults);
    if (attributeResults.length === 0) {
      res.status(400).json({ error: 'يجب تقييم بند واحد على الأقل.' });
      return;
    }

    const store = ensureStore();
    const submission: EvaluationSubmission = {
      id: evalId,
      evaluator: body.evaluator.trim(),
      employee: body.employee.trim(),
      callDate: body.callDate.trim(),
      leadNumber: body.leadNumber.trim(),
      customerName: typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 200) : '',
      course: body.course.trim(),
      leadSource: typeof body.leadSource === 'string' ? body.leadSource.trim() : '',
      callDuration: typeof body.callDuration === 'string' ? body.callDuration.trim() : '',
      // '' = left empty (field optional/hidden in Sheet Design)
      callType: (!body.callType ? '' : CALL_TYPES.includes(body.callType as CallType) ? body.callType : 'أول مكالمة') as CallType,
      outcome: (!body.outcome ? '' : CALL_OUTCOMES.includes(body.outcome as CallOutcome) ? body.outcome : 'Interested') as CallOutcome,
      accuracy: Math.max(0, Math.min(100, Math.round(body.accuracy))),
      customerCriticalAccuracy: Math.max(
        0,
        Math.min(100, Math.round(Number(body.customerCriticalAccuracy ?? body.accuracy))),
      ),
      businessCriticalAccuracy: Math.max(
        0,
        Math.min(100, Math.round(Number(body.businessCriticalAccuracy ?? body.accuracy))),
      ),
      finalResult: body.finalResult as FinalCallResult,
      passCount: Number(body.passCount ?? 0),
      failCount: Number(body.failCount ?? 0),
      naCount: Number(body.naCount ?? 0),
      coaching: {
        strengths: String(body.coaching?.strengths || '').trim(),
        improvement: String(body.coaching?.improvement || '').trim(),
        actionAndFollowUp: String(body.coaching?.actionAndFollowUp || '').trim(),
      },
      attributeResults,
      timestamp: typeof body.timestamp === 'string' ? body.timestamp : new Date().toISOString(),
      ...timingFields(body),
      ...teamSnapshot(store.config, body.employee),
      customFields: customFieldValues((body as { customFields?: unknown }).customFields),
      callTime: /^\d{2}:\d{2}$/.test(String((body as { callTime?: unknown }).callTime || '')) ? String((body as { callTime?: string }).callTime) : undefined,
    };

    store_db.saveEvaluation(submission);
    audit(submission.evaluator, 'eval.create', evalSummary(submission));
    // Coaching Tracking: a failed call opens a case for the QA who evaluated it (or joins the agent's open case)
    const config = getConfig();
    const opened = applyEvaluation(submission, {
      config,
      evaluations: store_db.loadEvaluations(),
      cases: store_db.loadCoaching(),
      newId: () => crypto.randomUUID(),
    });
    if (opened) {
      store_db.saveCase(opened.case);
      if (opened.kind === 'created')
        audit(submission.evaluator, 'coaching.open', `${opened.case.agent} · ${TRIGGER_LABEL[opened.case.trigger]} · على ${opened.case.assignee}`);
    }
    res.status(201).json({ ok: true, evaluation: submission, coaching: opened?.case });
  });

  app.post('/api/sheet/config', requireAdmin, (req: Request, res: Response) => {
    const nextConfig = req.body?.config as AppConfig | undefined;
    if (!nextConfig || !Array.isArray(nextConfig.criteria) || !Array.isArray(nextConfig.agents)) {
      res.status(400).json({ error: 'بيانات الإعدادات غير صالحة.' });
      return;
    }
    const store = ensureStore();
    const prevConfig = store.config;
    // fill in automatic QA assignments (or redo all of them when the owner asks to redistribute)
    store.config = autoAssignQa(normalizeConfig(nextConfig), { rebalance: req.body?.rebalanceQa === true }).config;
    const changes = diffConfig(prevConfig, store.config);
    // Older evaluations with no team yet get stamped with the agent's team as of now,
    // so moving the agent later doesn't move their history (team-at-evaluation-time rule).
    const stamped: EvaluationSubmission[] = [];
    for (const ev of store.evaluations) {
      if (!ev.teamLeaderId) {
        Object.assign(ev, teamSnapshot(store.config, ev.employee || ''));
        if (ev.teamLeaderId) stamped.push(ev);
      }
    }
    store_db.saveConfig(store.config);
    if (stamped.length) store_db.saveEvaluations(stamped);
    if (changes.length) audit(userOf(res).name, 'config.update', summarizeChanges(changes), changes);
    res.json({ ok: true, config: store.config, evaluations: store.evaluations });
  });

  app.post('/api/sheet/bulk', requireAdmin, (req: Request, res: Response) => {
    const incoming = req.body?.evaluations;
    if (!Array.isArray(incoming) || incoming.length === 0) {
      res.status(400).json({ error: 'مفيش تقييمات صالحة للاستيراد.' });
      return;
    }
    const store = ensureStore();
    const valid: EvaluationSubmission[] = [];
    const newAttrRecords: AttributeEvaluationRecord[] = [];

    for (const item of incoming) {
      if (item && typeof item.employee === 'string') {
        const evalId =
          typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID();
        const attrRecords = sanitizeAttributeRecords(evalId, item.attributeResults);
        // no made-up numbers: a row without accuracy is skipped (reported back as skipped)
        if (item.accuracy === undefined || item.accuracy === null || item.accuracy === '' || !Number.isFinite(Number(item.accuracy))) continue;
        const accuracy = Math.max(0, Math.min(100, Math.round(Number(item.accuracy))));

        valid.push({
          id: evalId,
          evaluator: String(item.evaluator || 'غير محدد'),
          employee: String(item.employee),
          callDate: String(item.callDate || new Date().toISOString().slice(0, 10)),
          leadNumber: String(item.leadNumber || '-'),
          course: String(item.course || '-'),
          leadSource: String(item.leadSource || ''),
          callDuration: String(item.callDuration || ''),
          callType: (CALL_TYPES.includes(item.callType as CallType)
            ? item.callType
            : 'أول مكالمة') as CallType,
          outcome: (CALL_OUTCOMES.includes(item.outcome as CallOutcome)
            ? item.outcome
            : 'Interested') as CallOutcome,
          accuracy,
          customerCriticalAccuracy: Number(item.customerCriticalAccuracy ?? accuracy),
          businessCriticalAccuracy: Number(item.businessCriticalAccuracy ?? accuracy),
          finalResult: (item.finalResult || (accuracy >= 90 ? 'PASS — Excellent' : accuracy >= 75 ? 'PASS' : 'Needs Coaching')) as FinalCallResult,
          passCount: Number(item.passCount ?? 0),
          failCount: Number(item.failCount ?? 0),
          naCount: Number(item.naCount ?? 0),
          coaching: {
            strengths: String(item.coaching?.strengths || ''),
            improvement: String(item.coaching?.improvement || ''),
            actionAndFollowUp: String(item.coaching?.actionAndFollowUp || ''),
          },
          attributeResults: attrRecords,
          timestamp: String(item.timestamp || new Date().toISOString()),
          ...timingFields(item),
          ...teamSnapshot(store.config, String(item.employee)),
        });
        newAttrRecords.push(...attrRecords);
      }
    }

    if (valid.length === 0) {
      res.status(400).json({ error: 'الملف مفيهوش صفوف مطابقة للتنسيق المطلوب.' });
      return;
    }

    store_db.saveEvaluations(valid);
    audit(userOf(res).name, 'eval.import', `استيراد ${valid.length} تقييم`);
    res.json({ ok: true, importedCount: valid.length, skipped: incoming.length - valid.length });
  });

  // the system owner corrects a saved evaluation; it keeps its id, QA and date (KPIs don't move)
  app.put('/api/sheet/evaluations/:id', requireAdmin, (req: Request, res: Response) => {
    const old = store_db.loadEvaluations().find((e) => e.id === req.params.id);
    if (!old) {
      res.status(404).json({ error: 'التقييم مش موجود.' });
      return;
    }
    const body = (req.body?.evaluation || {}) as Partial<EvaluationSubmission>;
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (reason.length < 3) {
      res.status(400).json({ error: 'اكتب سبب التعديل.' });
      return;
    }
    const config = getConfig();
    if (
      typeof body.employee !== 'string' ||
      !config.agents.some((a) => a.name.trim() === body.employee!.trim()) ||
      typeof body.callDate !== 'string' ||
      typeof body.accuracy !== 'number' ||
      typeof body.finalResult !== 'string' ||
      !Array.isArray(body.attributeResults) ||
      body.finalResult === 'لم يكتمل التقييم' ||
      body.finalResult === 'ناقص Error Reason'
    ) {
      res.status(400).json({ error: 'بيانات التقييم ناقصة أو غير صالحة.' });
      return;
    }
    const attributeResults = sanitizeAttributeRecords(old.id, body.attributeResults);
    if (attributeResults.length === 0) {
      res.status(400).json({ error: 'يجب تقييم بند واحد على الأقل.' });
      return;
    }
    const pct = (v: unknown, d: number) => Math.max(0, Math.min(100, Math.round(Number(v ?? d))));
    const by = userOf(res).name;
    const now = new Date().toISOString();
    const failedOf = (e: EvaluationSubmission) =>
      (e.attributeResults || []).filter((r) => r.result === 'Fail').map((r) => ({ id: r.attribute_id, reasons: r.error_reasons || [] }));
    const employee = body.employee.trim();
    const next: EvaluationSubmission = {
      ...old,
      employee,
      callDate: body.callDate.trim(),
      callTime: /^\d{2}:\d{2}$/.test(String(body.callTime || '')) ? String(body.callTime) : old.callTime,
      leadNumber: String(body.leadNumber ?? old.leadNumber).trim(),
      customerName: String(body.customerName ?? old.customerName ?? '').trim().slice(0, 200),
      course: String(body.course ?? old.course).trim(),
      leadSource: String(body.leadSource ?? old.leadSource ?? '').trim(),
      callDuration: String(body.callDuration ?? old.callDuration ?? '').trim(),
      callType: (!body.callType ? '' : CALL_TYPES.includes(body.callType as CallType) ? body.callType : old.callType) as CallType,
      outcome: (!body.outcome ? '' : CALL_OUTCOMES.includes(body.outcome as CallOutcome) ? body.outcome : old.outcome) as CallOutcome,
      accuracy: pct(body.accuracy, 0),
      customerCriticalAccuracy: pct(body.customerCriticalAccuracy, body.accuracy),
      businessCriticalAccuracy: pct(body.businessCriticalAccuracy, body.accuracy),
      finalResult: body.finalResult as FinalCallResult,
      passCount: Number(body.passCount ?? 0),
      failCount: Number(body.failCount ?? 0),
      naCount: Number(body.naCount ?? 0),
      coaching: {
        strengths: String(body.coaching?.strengths || '').trim(),
        improvement: String(body.coaching?.improvement || '').trim(),
        actionAndFollowUp: String(body.coaching?.actionAndFollowUp || '').trim(),
      },
      attributeResults,
      customFields: customFieldValues((body as { customFields?: unknown }).customFields),
      // a different agent → that agent's team at the time; same agent → keep the original snapshot
      ...(employee !== old.employee.trim() ? teamSnapshot(config, employee) : {}),
      // the agent has to look at it again
      acknowledgedAt: undefined,
      editedAt: now,
      editedBy: by,
    };
    next.editHistory = [
      ...(old.editHistory || []),
      {
        at: now,
        by,
        reason,
        before: { employee: old.employee, accuracy: old.accuracy, finalResult: old.finalResult, failed: failedOf(old) },
        after: { employee: next.employee, accuracy: next.accuracy, finalResult: next.finalResult, failed: failedOf(next) },
      },
    ];
    store_db.saveEvaluation(next);
    audit(by, 'eval.edit', `${evalSummary(old)} ← ${next.accuracy}% (${next.finalResult}) · السبب: ${reason}`);

    const { changed, created } = reapplyEvaluation(next, {
      config,
      evaluations: store_db.loadEvaluations(),
      cases: store_db.loadCoaching(),
      newId: () => crypto.randomUUID(),
      by,
    });
    changed.forEach(store_db.saveCase);
    if (created) {
      store_db.saveCase(created);
      audit(by, 'coaching.open', `${created.agent} · ${TRIGGER_LABEL[created.trigger]} · على ${created.assignee}`);
    }
    changed.filter((c) => c.status === 'cancelled' && (c.cancelledReason || '').startsWith('التقييم اتعدّل'))
      .forEach((c) => audit(by, 'coaching.cancel', `${caseLabel(c)} · التقييم اتعدّل`));
    res.json({ ok: true, evaluation: next });
  });

  app.delete('/api/sheet/evaluations/:id', requireAdmin, (req: Request, res: Response) => {
    const removed = store_db.loadEvaluations().find((e) => e.id === req.params.id);
    if (!removed || !store_db.deleteEvaluation(req.params.id)) {
      res.status(404).json({ error: 'التقييم مش موجود.' });
      return;
    }
    const why = String(req.body?.reason || '').trim().slice(0, 500);
    audit(userOf(res).name, 'eval.delete', `${evalSummary(removed)}${why ? ` · السبب: ${why}` : ''}`);
    const { changed, removed: goneCases } = removeEvaluation(store_db.loadCoaching(), req.params.id);
    changed.forEach(store_db.saveCase);
    goneCases.forEach(store_db.deleteCase);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- Coaching Tracking
  const findCase = (id: string) => store_db.loadCoaching().find((c) => c.id === id);
  const caseLabel = (c: CoachingCase) => `${c.agent} · ${TRIGGER_LABEL[c.trigger]}`;

  // the person it's assigned to (or the system owner) records that the coaching happened
  app.post('/api/coaching/:id/done', (req: Request, res: Response) => {
    const user = userOf(res);
    const c = findCase(req.params.id);
    if (!c) return void res.status(404).json({ error: 'الحالة مش موجودة.' });
    if (c.assignee.trim() !== user.name.trim() && !isOwnerUser(user)) return void res.status(403).json({ error: 'الحالة دي مش متعيّنة ليك.' });
    if (c.status !== 'open') return void res.status(400).json({ error: 'الحالة دي مقفولة بالفعل.' });
    const b = req.body || {};
    const methods = ['meeting', 'call', 'call_review', 'other'];
    const doneAt = typeof b.doneAt === 'string' && !Number.isNaN(Date.parse(b.doneAt)) && Date.parse(b.doneAt) <= Date.now() + 60_000 ? new Date(b.doneAt).toISOString() : new Date().toISOString();
    const next: CoachingCase = {
      ...c,
      status: 'done',
      doneAt,
      doneBy: user.name,
      method: methods.includes(b.method) ? b.method : 'meeting',
      notes: String(b.notes || '').trim().slice(0, 2000),
      actionPlan: String(b.actionPlan || '').trim().slice(0, 2000),
    };
    store_db.saveCase(next);
    audit(user.name, 'coaching.done', `${caseLabel(next)} · ${new Date(doneAt) <= new Date(c.dueAt) ? 'في الميعاد' : 'متأخر'}`);
    res.json({ ok: true, case: next });
  });

  // only the system owner moves a case to someone else (team leader, another QA…)
  app.post('/api/coaching/:id/assign', (req: Request, res: Response) => {
    const user = userOf(res);
    if (!isOwnerUser(user)) return void res.status(403).json({ error: 'نقل الكوتشينج للـ Quality Manager بس.' });
    const c = findCase(req.params.id);
    if (!c) return void res.status(404).json({ error: 'الحالة مش موجودة.' });
    const to = String(req.body?.assignee || '').trim();
    const person = getConfig().agents.find((a) => a.name.trim() === to && a.active !== false);
    if (!person) return void res.status(400).json({ error: 'اختار شخص من «إضافة موظف».' });
    const next: CoachingCase = { ...c, assignee: person.name, assignedBy: user.name };
    store_db.saveCase(next);
    audit(user.name, 'coaching.assign', `${caseLabel(c)} · من ${c.assignee} إلى ${person.name}`);
    res.json({ ok: true, case: next });
  });

  app.post('/api/coaching/:id/cancel', (req: Request, res: Response) => {
    const user = userOf(res);
    if (!isOwnerUser(user)) return void res.status(403).json({ error: 'إلغاء الكوتشينج للـ Quality Manager بس.' });
    const c = findCase(req.params.id);
    if (!c || c.status !== 'open') return void res.status(404).json({ error: 'الحالة مش موجودة أو مقفولة.' });
    const next: CoachingCase = { ...c, status: 'cancelled', cancelledReason: String(req.body?.reason || '').trim().slice(0, 500) };
    store_db.saveCase(next);
    audit(user.name, 'coaching.cancel', `${caseLabel(c)}${next.cancelledReason ? ` · ${next.cancelledReason}` : ''}`);
    res.json({ ok: true, case: next });
  });

  // the agent confirms the coaching on their own page
  app.post('/api/coaching/:id/acknowledge', (req: Request, res: Response) => {
    const user = userOf(res);
    const c = findCase(req.params.id);
    if (!c || c.agent.trim() !== user.name.trim()) return void res.status(403).json({ error: 'الحالة دي مش بتاعتك.' });
    const next: CoachingCase = { ...c, acknowledgedAt: c.acknowledgedAt || new Date().toISOString() };
    store_db.saveCase(next);
    res.json({ ok: true, case: next });
  });

  // ---- owner manages the HR links
  const linkUrl = (req: Request, token: string) => {
    const base = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    return `${base}/share/kpis/${token}`;
  };
  app.get('/api/share/kpis', (req: Request, res: Response) => {
    if (!isOwnerUser(userOf(res))) return void res.status(403).json({ error: 'للـ Quality Manager بس.' });
    res.json({ links: store_db.listShareLinks().map((l) => ({ ...l, url: linkUrl(req, l.token) })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  });
  app.post('/api/share/kpis', (req: Request, res: Response) => {
    const user = userOf(res);
    if (!isOwnerUser(user)) return void res.status(403).json({ error: 'للـ Quality Manager بس.' });
    const days = Number(req.body?.days);
    const token = crypto.randomBytes(24).toString('base64url');
    const link: ShareLink = {
      id: crypto.randomUUID(),
      token,
      url: '',
      createdAt: new Date().toISOString(),
      createdBy: user.name,
      ...(days > 0 ? { expiresAt: new Date(Date.now() + days * 86_400_000).toISOString() } : {}),
    };
    store_db.saveShareLink(link);
    audit(user.name, 'share.create', days > 0 ? `لينك KPIs للـ HR · ${days} يوم` : 'لينك KPIs للـ HR · من غير مدة');
    res.status(201).json({ link: { ...link, url: linkUrl(req, token) } });
  });
  app.post('/api/share/kpis/:id/revoke', (req: Request, res: Response) => {
    const user = userOf(res);
    if (!isOwnerUser(user)) return void res.status(403).json({ error: 'للـ Quality Manager بس.' });
    const link = store_db.listShareLinks().find((l) => l.id === req.params.id);
    if (!link) return void res.status(404).json({ error: 'اللينك مش موجود.' });
    store_db.saveShareLink({ ...link, revokedAt: new Date().toISOString() });
    audit(user.name, 'share.revoke', 'إلغاء لينك KPIs للـ HR');
    res.json({ ok: true });
  });

  app.get('/api/admin/audit', requireAdmin, (_req: Request, res: Response) => {
    res.json({ entries: readAudit() });
  });

  // --------------------------------------------------------------------------
  // Gemini Decision 1 API: Calibrated Pass/Fail/N/A & Error Reason Evaluation
  // --------------------------------------------------------------------------
  app.post('/api/ai/evaluate-call', async (req: Request, res: Response) => {
    if (!userOf(res).perms.evaluates) {
      res.status(403).json({ error: 'مالكش صلاحية تقيّم مكالمات.' });
      return;
    }
    if (!aiEnabled()) {
      res.status(503).json({ error: 'التقييم الذكي مش متفعّل على السيرفر (AI_PROVIDER في ملف .env).' });
      return;
    }

    const transcriptOrNotes =
      typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
    const course = typeof req.body?.course === 'string' ? req.body.course.trim() : '';
    const employee = typeof req.body?.employee === 'string' ? req.body.employee.trim() : '';
    const criteria: ScoringCriterion[] = Array.isArray(req.body?.criteria)
      ? req.body.criteria
      : [];

    if (transcriptOrNotes.length < 10) {
      res.status(400).json({
        error: 'اكتب ملخص أو ملاحظات المكالمة (على الأقل 10 حروف) علشان الذكاء الاصطناعي يقيّمها بدقة.',
      });
      return;
    }

    if (criteria.length === 0) {
      res.status(400).json({ error: 'لازم يكون فيه معايير تقييم فعالة.' });
      return;
    }

    try {
      const questions: Record<string, DecisionQuestion> = {};
      const attrMetaMap: Record<
        string,
        {
          attrId: string;
          resKey: string;
          errKey: string;
          reasonByChoiceKey: Record<string, string>;
        }
      > = {};

      criteria.forEach((attr, idx) => {
        const resKey = `attr_${idx}_res`;
        const errKey = `attr_${idx}_err`;

        questions[resKey] = {
          type: 'choice',
          instructions: `Evaluate attribute #${attr.number ?? idx + 1} "${attr.name}" (${attr.category}${
            attr.autoFail ? ', AUTO-FAIL critical compliance' : ''
          }). Pass definition: ${attr.passDefinition}. Select pass if met, fail if violated/missed, or na only if truly not applicable (e.g. no objection occurred for objection handling).`,
          criteria: {
            fail: `The agent failed or missed key requirements of "${attr.name}".`,
            na: `Not applicable in this call (e.g. no customer objection occurred, or call ended at no-answer before this step).`,
            pass: `The agent satisfied the pass definition: ${attr.passDefinition}`,
          },
        };

        const reasons =
          Array.isArray(attr.errorReasons) && attr.errorReasons.length > 0
            ? attr.errorReasons
            : [OTHER_ERROR_REASON];
        const errCriteria: Record<string, string> = {};
        const reasonByChoiceKey: Record<string, string> = {};
        reasons.forEach((r, rIdx) => {
          const cKey = `r_${String(rIdx).padStart(2, '0')}`;
          reasonByChoiceKey[cKey] = r;
          errCriteria[cKey] = `Specific error reason for "${attr.name}": ${r}`;
        });

        // Ensure at least 2 options for Decisions API choice question
        if (Object.keys(errCriteria).length === 1) {
          errCriteria['r_99'] = `Other unspecified gap on "${attr.name}".`;
          reasonByChoiceKey['r_99'] = OTHER_ERROR_REASON;
        }

        questions[errKey] = {
          type: 'choice',
          instructions: `If "${attr.name}" failed or had a gap, which specific error reason applies most closely?`,
          criteria: errCriteria,
        };

        attrMetaMap[attr.id] = {
          attrId: attr.id,
          resKey,
          errKey,
          reasonByChoiceKey,
        };
      });

      const outcomeMap: Record<string, CallOutcome> = {
        follow_up: 'Follow-up',
        interested: 'Interested',
        lost: 'Lost',
        no_answer: 'No Answer',
        won: 'Won',
      };

      questions.outcome_cat = {
        type: 'choice',
        instructions: 'Based on the sales call notes/transcript, what is the final call outcome?',
        criteria: {
          follow_up: 'A follow-up / callback is scheduled for a specific time.',
          interested: 'Customer expressed interest and wants details or is considering.',
          lost: 'Customer rejected, declined, or is not interested.',
          no_answer: 'Customer did not answer or line was unreachable.',
          won: 'Customer agreed to enroll, book, or pay.',
        },
      };

      const callTypeMap: Record<string, CallType> = {
        closing_call: 'إغلاق',
        first_call: 'أول مكالمة',
        follow_up_call: 'متابعة',
        lost_winback: 'إعادة تواصل (Lost)',
      };

      questions.call_type_cat = {
        type: 'choice',
        instructions: 'What type of sales call is described?',
        criteria: {
          closing_call: 'Closing / booking / payment call.',
          first_call: 'First contact / initial qualification call with a new lead.',
          follow_up_call: 'Follow-up call with an ongoing prospect.',
          lost_winback: 'Re-engagement call with a previously lost lead.',
        },
      };

      questions.script_compliance = {
        type: 'noul',
        instructions: 'Did the sales agent follow the Engosoft sales script and maintain a professional, friendly tone?',
        criteria: {
          true_description: 'Professional tone, structured opening/discovery/value pitch, respectful handling.',
          false_description: 'Rude tone, skipped key steps, or pushed aggressively.',
        },
      };

      questions.needs_coaching = {
        type: 'noul',
        instructions: 'Does this call indicate the sales agent needs urgent QA coaching?',
        criteria: {
          true_description: 'Clear skill gap in discovery, value pitch, objection handling, closing, or compliance.',
          false_description: 'Agent performed solidly without urgent coaching needed.',
        },
      };

      questions.odoo_logged = {
        type: 'noul',
        instructions: 'Do the notes confirm lead notes, Stage, and follow-up Activity were properly logged in Odoo?',
        criteria: {
          true_description: 'Odoo logging (notes, Stage, Activity) is mentioned as completed.',
          false_description: 'Notes indicate Odoo logging was missed, wrong Stage, or incomplete.',
        },
      };

      const callContext = {
        organization: 'Engosoft Sales QA',
        employee: employee || 'غير محدد',
        course: course || 'غير محدد',
        notes_or_transcript: transcriptOrNotes,
      };

      const answers = await askDecisions(callContext, questions);
      if (!answers) {
        res.status(400).json({ error: 'تعذر تحليل النص بسبب سياسات الأمان أو عدم كفاية المحتوى.' });
        return;
      }
      const result = { answers };

      const attributeDecisions: DecisionAttributeResult[] = criteria.map((attr) => {
        const meta = attrMetaMap[attr.id];
        const resAns = result.answers?.[meta.resKey];
        const errAns = result.answers?.[meta.errKey];

        let mappedResult: AttributeResultValue = 'Pass';
        let confidence = 0;

        if (resAns?.type === 'choice') {
          confidence = Math.round(resAns.confidence * 100);
          if (resAns.choice === 'fail') mappedResult = 'Fail';
          else if (resAns.choice === 'na') mappedResult = 'N/A';
          else mappedResult = 'Pass';
        }

        let mappedErrorReason = '';
        if (mappedResult === 'Fail') {
          mappedErrorReason =
            errAns?.type === 'choice' && meta.reasonByChoiceKey[errAns.choice]
              ? meta.reasonByChoiceKey[errAns.choice]
              : attr.errorReasons[0] || OTHER_ERROR_REASON;
        }

        return {
          attributeId: attr.id,
          result: mappedResult,
          errorReason: mappedErrorReason,
          confidence,
        };
      });

      const outcomeAns = result.answers.outcome_cat;
      const outcomeValue: CallOutcome =
        outcomeAns?.type === 'choice' && outcomeMap[outcomeAns.choice]
          ? outcomeMap[outcomeAns.choice]
          : 'Interested';
      const outcomeConfidence =
        outcomeAns?.type === 'choice' ? Math.round(outcomeAns.confidence * 100) : 0;

      const callTypeAns = result.answers.call_type_cat;
      const callTypeValue: CallType =
        callTypeAns?.type === 'choice' && callTypeMap[callTypeAns.choice]
          ? callTypeMap[callTypeAns.choice]
          : 'أول مكالمة';
      const callTypeConfidence =
        callTypeAns?.type === 'choice' ? Math.round(callTypeAns.confidence * 100) : 0;

      const scriptAns = result.answers.script_compliance;
      const coachAns = result.answers.needs_coaching;
      const odooAns = result.answers.odoo_logged;

      const responsePayload: DecisionEvaluateResponse = {
        attributeDecisions,
        outcome: {
          value: outcomeValue,
          confidence: outcomeConfidence,
        },
        callType: {
          value: callTypeValue,
          confidence: callTypeConfidence,
        },
        checks: {
          scriptCompliance: {
            probability: scriptAns?.type === 'noul' ? Math.round(scriptAns.noul * 100) : 0,
            confidence: scriptAns?.type === 'noul' ? Math.round(scriptAns.confidence * 100) : 0,
          },
          needsCoaching: {
            probability: coachAns?.type === 'noul' ? Math.round(coachAns.noul * 100) : 0,
            confidence: coachAns?.type === 'noul' ? Math.round(coachAns.confidence * 100) : 0,
          },
          odooLogged: {
            probability: odooAns?.type === 'noul' ? Math.round(odooAns.noul * 100) : 0,
            confidence: odooAns?.type === 'noul' ? Math.round(odooAns.confidence * 100) : 0,
          },
        },
      };

      res.json(responsePayload);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بمحرك التقييم الذكي.';
      console.error('[Decisions API Error]', err);
      res.status(500).json({
        error: `فشل التحليل الذكي: ${message}`,
      });
    }
  });

  // --------------------------------------------------------------------------
  // Vite Middleware (dev) / Static Assets (production)
  // --------------------------------------------------------------------------
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    // single-page app: any non-API path (e.g. /share/kpis/<token>) serves index.html
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite'); // dev only
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Engosoft Sales QA Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
