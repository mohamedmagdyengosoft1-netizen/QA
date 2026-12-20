export type AttributeCategory = 'Customer Critical' | 'Business Critical';

export type AttributeResultValue = 'Pass' | 'Fail' | 'N/A';

export type CallType =
  | 'أول مكالمة'
  | 'متابعة'
  | 'إغلاق'
  | 'إعادة تواصل (Lost)';

export type CallOutcome =
  | 'Interested'
  | 'Follow-up'
  | 'Won'
  | 'Lost'
  | 'No Answer';

export type FinalCallResult =
  | 'لم يكتمل التقييم'
  | 'ناقص Error Reason'
  | 'FAIL — Critical Error'
  | 'PASS — Excellent'
  | 'PASS'
  | 'Needs Coaching';

export interface ScoringCriterion {
  id: string;
  number: number;
  section: string;
  name: string;
  passDefinition: string;
  category: AttributeCategory;
  autoFail: boolean;
  errorReasons: string[];
  /** Optional English texts shown when the UI is in English (admin-editable). */
  nameEn?: string;
  sectionEn?: string;
  passDefinitionEn?: string;
  /** Arabic reason → English reason */
  errorReasonsEn?: Record<string, string>;
}

export interface AgentTarget {
  id: string;
  name: string;
  email: string;
  qaOwner: string;
  /** true = the system picked this QA (auto distribution); false/missing = chosen by hand */
  qaAuto?: boolean;
  monthlyTarget: number;
  weeklyTargets: [number, number, number, number];
  notes: string;
  /** false = paused (leave / left): hidden from the score sheet and targets, history kept */
  active?: boolean;
  pausedSince?: string;
  pausedReason?: string;
  /** Team leader this agent reports to (TeamLeader.id = the leader's employee id) */
  teamLeaderId?: string;
  /** Job role. Missing on old data = 'agent'. 'quality' = QA evaluator, 'leader' = team leader. */
  role?: EmployeeRole;
  /** Department.id */
  department?: string;
  /** JobTitle.id — the title decides the permissions; `role` is derived from it */
  titleId?: string;
  /** Leave periods (YYYY-MM-DD, inclusive): those days come out of the targets and the daily plan */
  leaves?: DateRange[];
  /** Temporary +/- calls per day in the daily plan for a period */
  planAdjustments?: PlanAdjustment[];
}

export interface DateRange {
  id: string;
  from: string;
  to: string;
  note?: string;
}

export interface PlanAdjustment extends DateRange {
  perDay: number;
}

/** Admin → "التايتلات والصلاحيات": a job title and what people with it can do. */
export interface JobTitle {
  id: string;
  name: string;
  /** sees the Admin Panel icon (still needs the admin password to open it) */
  admin: boolean;
  /** QA evaluator: shows in the evaluator list + QA targets */
  evaluates: boolean;
  /** team leader: agents can report to them, team shows in Team Performance */
  leadsTeam: boolean;
  /** evaluated on calls: shows in the score sheet + agent targets (when in a Sales department) */
  evaluated: boolean;
  /** the system admin title (Quality Manager by default): always has admin, can't be deleted */
  owner?: boolean;
  /** Analysis Dashboard: every team, only their own team, or hidden */
  analytics?: 'all' | 'team' | 'none';
  /** Coaching Tracking access */
  coaching?: 'all' | 'team' | 'self' | 'none';
  /** Productivity page: every QA, only themselves, or hidden */
  productivity?: 'all' | 'self' | 'none';
  /** Daily plan page: every QA's plan, only their own, or hidden */
  plan?: 'all' | 'self' | 'none';
}

/** What the signed-in person may do (computed on the server from their title). */
export interface UserPerms {
  owner: boolean;
  admin: boolean;
  evaluates: boolean;
  leadsTeam: boolean;
  evaluated: boolean;
  analytics: 'all' | 'team' | 'none';
  productivity: 'all' | 'self' | 'none';
  plan: 'all' | 'self' | 'none';
  /** Coaching Tracking: every case, their team's, only theirs (assigned to them / about them), or hidden */
  coaching: 'all' | 'team' | 'self' | 'none';
}

export type CoachingTrigger = 'critical' | 'needs_coaching' | 'repeat';
export type CoachingStatus = 'open' | 'done' | 'cancelled';
export type CoachingMethod = 'meeting' | 'call' | 'call_review' | 'other';

/** A coaching task opened automatically when an agent fails a call (Coaching Tracking). */
export interface CoachingCase {
  id: string;
  agent: string;
  agentId?: string;
  teamLeaderId?: string;
  teamLeaderName?: string;
  trigger: CoachingTrigger;
  /** evaluations that belong to this case (first one opened it) */
  evaluationIds: string[];
  /** failed attributes with their error reasons (merged across the case's evaluations) */
  attributes: Array<{ id: string; name: string; reasons: string[] }>;
  createdAt: string;
  dueAt: string;
  /** who must do the coaching — the evaluating QA by default; the system owner can move it */
  assignee: string;
  assignedBy?: string;
  status: CoachingStatus;
  doneAt?: string;
  doneBy?: string;
  method?: CoachingMethod;
  notes?: string;
  actionPlan?: string;
  cancelledReason?: string;
  /** the agent confirmed the coaching on their own page */
  acknowledgedAt?: string;
}

/** A read-only link to the KPIs page (for HR). */
export interface ShareLink {
  id: string;
  token: string;
  url: string;
  createdAt: string;
  createdBy: string;
  expiresAt?: string;
  revokedAt?: string;
  lastOpenedAt?: string;
  opens?: number;
}

export interface SessionUser {
  email: string;
  name: string;
  /** AgentTarget.id in the directory ('' for the system owner if not in the directory) */
  personId: string;
  title: string;
  perms: UserPerms;
  /** public demo: no sign-in, everything open, the old pickers stay */
  demo?: boolean;
}

export type EmployeeRole = 'ceo' | 'manager' | 'leader' | 'agent' | 'quality';

export interface Department {
  id: string;
  name: string;
  /** Agents of this department are evaluated on calls and get monthly/weekly targets */
  isSales: boolean;
}

export interface TeamLeader {
  id: string;
  name: string;
  email: string;
}

export interface QATarget {
  id: string;
  name: string;
  monthlyTarget: number;
}

export interface SidebarTabConfig {
  id: 'score-sheet' | 'dashboard' | 'admin-panel';
  label: string;
  visible: boolean;
  order: number;
  requiresAdmin?: boolean;
}

export interface DashboardSubTab {
  id: string;
  label: string;
  visible: boolean;
}

export interface VoiceSettings {
  enabled: boolean;
  rate: number;
  announceSubmit: boolean;
}

export interface SoundSettings {
  enabled: boolean;
  volume: number;
}

export type GateTheme = 'padlock' | 'orb';

export interface SystemTargets {
  qualityTarget: number;
  csatTarget: number;
  dsatMaxTarget: number;
  excellentThreshold: number;
  passThreshold: number;
  gateTheme?: GateTheme;
  navStyle?: string;
  dashboardLockConfigured?: boolean;
  gaugeWarningBand?: number;
  /** Error signal thresholds (fail rate %): ≥ medium → "متوسط", ≥ high → "عالي" */
  signalMediumPct?: number;
  signalHighPct?: number;
  /** Minute at which the evaluation timer turns red */
  timerRedMinute?: number;
  /** Pareto "vital few" cumulative share % */
  paretoVitalPct?: number;
  /** Analysis tabs reload data automatically (all screens) */
  autoRefreshEnabled?: boolean;
  /** Seconds between automatic reloads */
  autoRefreshSec?: number;
  /** Work days for the daily plan (0 = Sunday … 6 = Saturday) */
  workDays?: number[];
  /** Coaching: hours (counted on work days) to do the coaching after the call is evaluated */
  coachingSlaHours?: number;
  /** Coaching: same attribute failed this many times… */
  coachingRepeatCount?: number;
  /** …within this many days opens a case even without Critical / Needs Coaching */
  coachingRepeatDays?: number;
  /** KPIs: weight % of Monitoring in the overall score (Coaching gets the rest) — replaced by kpiWeights */
  kpiMonitoringWeight?: number;
  /** QA Scorecard weights (%), should add up to 100 */
  kpiWeights?: Partial<Record<'fulfillment' | 'weekly' | 'daily' | 'coachingDone' | 'coachingOnTime', number>>;
}

export type AnalysisSectionId = 'overview' | 'agents' | 'teams' | 'errors' | 'pareto' | 'comments' | 'productivity' | 'plan';

export interface AnalysisSectionConfig {
  id: AnalysisSectionId;
  visible: boolean;
  requiresAdmin: boolean;
  /** Admin-chosen name shown in the sidebar (empty = default) */
  label?: string;
}

export interface AppConfig {
  criteria: ScoringCriterion[];
  courses: string[];
  leadSources: string[];
  agents: AgentTarget[];
  qaMembers: QATarget[];
  /** Derived from agents with role 'leader' (kept in sync, used by Teams/filters) */
  teamLeaders?: TeamLeader[];
  /** Company departments (admin-managed). One or more is marked as Sales. */
  departments?: Department[];
  jobTitles?: JobTitle[];
  /** Admin → Sheet Design: which call fields / coaching fields show and which are required */
  sheetLayout?: SheetLayout;
  tabs: SidebarTabConfig[];
  /** Analysis sub-tabs + Productivity: visibility and admin-only lock */
  analysisSections?: AnalysisSectionConfig[];
  systemTargets: SystemTargets;
  voiceSettings: VoiceSettings;
  soundSettings: SoundSettings;
}

export interface AttributeEvaluationInput {
  result: AttributeResultValue | null;
  errorReasons: string[];
  comment: string;
}

export interface AttributeEvaluationRecord {
  evaluation_id: string;
  attribute_id: string;
  category: AttributeCategory;
  result: AttributeResultValue;
  error_reason: string;
  error_reasons?: string[];
  comment: string;
}

export interface CoachingNotes {
  strengths: string;
  improvement: string;
  actionAndFollowUp: string;
}

export interface EvaluationSubmission {
  id: string;
  evaluator: string;
  employee: string;
  callDate: string;
  leadNumber: string;
  /** Customer name (Sheet Design → «اسم العميل») */
  customerName?: string;
  course: string;
  leadSource: string;
  callDuration: string;
  callType: CallType;
  outcome: CallOutcome;
  accuracy: number;
  customerCriticalAccuracy: number;
  businessCriticalAccuracy: number;
  finalResult: FinalCallResult;
  passCount: number;
  failCount: number;
  naCount: number;
  coaching: CoachingNotes;
  attributeResults: AttributeEvaluationRecord[];
  timestamp: string;
  /** When the QA clicked "Start New Evaluation" (ISO). */
  evaluationStartedAt?: string;
  /** Active time the QA spent on this evaluation, in seconds (paused time excluded). */
  evaluationDurationSec?: number;
  /** Time the timer was paused, in seconds. */
  evaluationPausedSec?: number;
  /** Team snapshot at evaluation time — moving the agent later doesn't change this. */
  teamLeaderId?: string;
  teamLeaderName?: string;
  /** Values of admin-added call fields, keyed by CustomFieldDef.id */
  customFields?: Record<string, string>;
  /** HH:MM when Sheet Design asks for the call time */
  callTime?: string;
  /** When the agent confirmed they read this evaluation (their own page) */
  acknowledgedAt?: string;
  /** Last correction by the system owner (the evaluation keeps its original date and QA) */
  editedAt?: string;
  editedBy?: string;
  /** Every correction: why, and what the call looked like before it */
  editHistory?: EvaluationEdit[];
}

/** One correction of a saved evaluation (only the system owner can do this). */
export interface EvaluationEdit {
  at: string;
  by: string;
  reason: string;
  before: {
    employee: string;
    accuracy: number;
    finalResult: string;
    failed: Array<{ id: string; reasons: string[] }>;
  };
  after: {
    employee: string;
    accuracy: number;
    finalResult: string;
    failed: Array<{ id: string; reasons: string[] }>;
  };
}

export type FieldRequirement = 'required' | 'optional' | 'hidden';
export type BuiltinCallField = 'leadNumber' | 'customerName' | 'course' | 'leadSource' | 'callDuration' | 'callType' | 'outcome';
/** list = must pick from options · combo = pick or type · memo = long text */
export type CustomFieldType = 'list' | 'combo' | 'text' | 'memo' | 'number' | 'date' | 'datetime' | 'time' | 'duration' | 'yesno';

export interface CustomFieldDef {
  id: string;
  label: string;
  type: CustomFieldType;
  options: string[]; // for 'list'
  requirement: FieldRequirement;
}

export type LockedCallField = 'employee' | 'evaluator' | 'callDate';

export interface SheetLayout {
  callFields: Record<BuiltinCallField, { requirement: FieldRequirement; label?: string; type?: CustomFieldType; options?: string[] }>;
  /** Call date input: date only, or date + time (time saved in callTime) */
  callDateWithTime?: boolean;
  /** Renamed labels for the always-required fields */
  lockedLabels?: Partial<Record<LockedCallField, string>>;
  customFields: CustomFieldDef[];
  coaching: {
    visible: boolean;
    strengths: FieldRequirement;
    improvement: FieldRequirement;
    actionAndFollowUp: FieldRequirement;
  };
}

export interface DecisionAttributeResult {
  attributeId: string;
  result: AttributeResultValue;
  errorReason: string;
  confidence: number;
}

export interface DecisionEvaluateResponse {
  attributeDecisions: DecisionAttributeResult[];
  outcome: {
    value: CallOutcome;
    confidence: number;
  };
  callType: {
    value: CallType;
    confidence: number;
  };
  checks: {
    scriptCompliance: { probability: number; confidence: number };
    needsCoaching: { probability: number; confidence: number };
    odooLogged: { probability: number; confidence: number };
  };
}
