// QA comments analysis: turns the free-text coaching notes (strengths / improvement / action)
// into themes per agent, so a manager can see what keeps coming up and whether coaching worked.
// Runs fully in the browser — no AI, no data leaves the server.
import type { AppConfig, EvaluationSubmission, ScoringCriterion } from '../types';

export type NoteKind = 'strengths' | 'improvement' | 'actionAndFollowUp';

/** Arabic-insensitive normalisation: hamzas, taa marbuta, alef maqsura, diacritics, tatweel. */
export function normalizeAr(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

export interface Theme {
  id: string;
  label: string;
  keywords: string[]; // normalised on use
  /** criterion this theme is about (to check if coaching moved the needle) */
  criterionId?: string;
}

// Built-in vocabulary for the default Engosoft rubric. Each theme is matched to a criterion
// by id or by name, so renamed/added criteria still get their own theme (see buildThemes).
const BASE_THEMES: Array<Theme & { match: RegExp }> = [
  { id: 'opening', label: 'الافتتاحية', match: /opening|افتتاح/, keywords: ['افتتاح', 'الترحيب', 'رحب', 'عرف بنفسه', 'عرف نفسه', 'التعريف', 'بدايه المكالمه', 'سبب المكالمه', 'opening', 'greeting'] },
  { id: 'discovery', label: 'اكتشاف الاحتياج', match: /discovery|احتياج/, keywords: ['احتياج', 'اكتشاف', 'اسئله', 'سوال', 'اساله', 'هدف العميل', 'الهدف', 'ميزانيه', 'الميزانيه', 'المستوي', 'الخبره', 'التخصص', 'discovery', 'needs'] },
  { id: 'value', label: 'عرض الكورس والقيمة', match: /value|pitch|عرض الكورس|القيمه/, keywords: ['عرض الكورس', 'القيمه', 'ترشيح', 'رشح', 'المميزات', 'الشهاده', 'التطبيق العملي', 'مشاريع', 'المنهج', 'value', 'pitch', 'benefits'] },
  { id: 'accuracy', label: 'دقة المعلومات', match: /accuracy|دقه المعلومات/, keywords: ['معلومه غلط', 'معلومات غلط', 'معلومه غير صحيحه', 'دقه', 'وعد', 'وعود', 'مواعيد غلط', 'سعر غلط', 'misinformation'] },
  { id: 'objections', label: 'معالجة الاعتراضات', match: /objection|اعتراض/, keywords: ['اعتراض', 'الاعتراضات', 'غالي', 'السعر عالي', 'هفكر', 'اقناع', 'مقتنع', 'objection'] },
  { id: 'closing', label: 'الإغلاق والخطوة التالية', match: /closing|اغلاق/, keywords: ['اغلاق', 'قفل', 'الحجز', 'حجز', 'الدفع', 'خطوه تاليه', 'الخطوه الجايه', 'urgency', 'closing', 'close'] },
  { id: 'tone', label: 'الأسلوب والإنصات', match: /tone|listening|اسلوب|انصات/, keywords: ['نبره', 'الصوت', 'صوته', 'انصات', 'استماع', 'سمع العميل', 'قاطع', 'مقاطعه', 'هادي', 'ودود', 'محترم', 'اسلوب', 'سرعه الكلام', 'بسرعه', 'tone', 'listening'] },
  { id: 'pricing', label: 'سياسات الأسعار والخصومات', match: /pricing|خصوم|الاسعار/, keywords: ['خصم', 'خصومات', 'تخفيض', 'سياسه الاسعار', 'عرض سعر', 'discount'] },
  { id: 'odoo', label: 'تسجيل Odoo', match: /odoo/, keywords: ['odoo', 'اودو', 'crm', 'تسجيل', 'سجل', 'ستيدج', 'stage', 'activity', 'النوتس'] },
  { id: 'followup', label: 'المتابعة', match: /follow|متابعه/, keywords: ['متابعه', 'تابع', 'follow up', 'followup', 'رجعله', 'يكلمه تاني'] },
];

/** Themes for this config: built-ins linked to the matching criterion + one theme per unmatched criterion. */
export function buildThemes(criteria: ScoringCriterion[]): Theme[] {
  const used = new Set<string>();
  const themes: Theme[] = BASE_THEMES.map(({ match, ...t }) => {
    const c = criteria.find((x) => !used.has(x.id) && (match.test(x.id) || match.test(normalizeAr(x.name))));
    if (c) used.add(c.id);
    return { ...t, criterionId: c?.id };
  });
  for (const c of criteria) {
    if (used.has(c.id)) continue;
    const words = normalizeAr(c.name)
      .split(/[\s/،,()]+/)
      .filter((w) => w.length > 3);
    if (words.length) themes.push({ id: `c:${c.id}`, label: c.name, keywords: words, criterionId: c.id });
  }
  return themes;
}

export function themesIn(text: string, themes: Theme[]): string[] {
  const t = normalizeAr(text);
  if (!t.trim()) return [];
  return themes.filter((th) => th.keywords.some((k) => t.includes(normalizeAr(k)))).map((th) => th.id);
}

export const OTHER = 'other';

export interface CommentEntry {
  id: string;
  date: string;
  employee: string;
  evaluator: string;
  accuracy: number;
  finalResult: string;
  strengths: string;
  improvement: string;
  action: string;
  strengthThemes: string[];
  improvementThemes: string[];
}

export interface ThemeCount {
  id: string;
  label: string;
  count: number;
}

export interface CoachingImpact {
  themeId: string;
  label: string;
  mentions: number;
  firstMention: string;
  /** fail rate on the linked criterion before the first mention / after it (null = no calls) */
  before: number | null;
  after: number | null;
  afterCalls: number;
}

export interface AgentInsight {
  name: string;
  comments: number;
  evals: number;
  strengths: ThemeCount[];
  improvements: ThemeCount[];
  repeated: ThemeCount[]; // improvement themes raised 2+ times
  impact: CoachingImpact | null;
  lastAction: { date: string; text: string; evaluator: string } | null;
  entries: CommentEntry[];
}

export interface CoachingReport {
  themes: Theme[];
  labelOf: (id: string) => string;
  entries: CommentEntry[];
  totalEvals: number;
  withComments: number;
  strengths: ThemeCount[];
  improvements: ThemeCount[];
  agents: AgentInsight[];
}

const has = (s?: string) => Boolean(s && s.trim());
const day = (e: EvaluationSubmission) => (e.callDate || e.timestamp || '').slice(0, 10);

function countThemes(lists: string[][], labelOf: (id: string) => string): ThemeCount[] {
  const m = new Map<string, number>();
  for (const l of lists) for (const id of new Set(l)) m.set(id, (m.get(id) || 0) + 1);
  return [...m.entries()].map(([id, count]) => ({ id, label: labelOf(id), count })).sort((a, b) => b.count - a.count);
}

function failRate(evals: EvaluationSubmission[], criterionId: string): number | null {
  let n = 0;
  let fail = 0;
  for (const e of evals) {
    const r = (e.attributeResults || []).find((x) => x.attribute_id === criterionId);
    if (!r || r.result === 'N/A') continue;
    n += 1;
    if (r.result === 'Fail') fail += 1;
  }
  return n ? (fail / n) * 100 : null;
}

export function buildCoachingReport(evaluations: EvaluationSubmission[], config: AppConfig): CoachingReport {
  const themes = buildThemes(config.criteria || []);
  const labels = new Map(themes.map((t) => [t.id, t.label]));
  const labelOf = (id: string) => (id === OTHER ? 'أخرى' : labels.get(id) || id);
  const tag = (text: string) => {
    if (!has(text)) return [];
    const found = themesIn(text, themes);
    return found.length ? found : [OTHER];
  };

  const entries: CommentEntry[] = evaluations
    .filter((e) => has(e.coaching?.strengths) || has(e.coaching?.improvement) || has(e.coaching?.actionAndFollowUp))
    .map((e) => ({
      id: e.id || `${e.employee}-${e.timestamp}`,
      date: day(e),
      employee: (e.employee || '').trim(),
      evaluator: (e.evaluator || '').trim(),
      accuracy: Number(e.accuracy ?? 0),
      finalResult: e.finalResult,
      strengths: e.coaching?.strengths?.trim() || '',
      improvement: e.coaching?.improvement?.trim() || '',
      action: e.coaching?.actionAndFollowUp?.trim() || '',
      strengthThemes: tag(e.coaching?.strengths || ''),
      improvementThemes: tag(e.coaching?.improvement || ''),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const byAgent = new Map<string, CommentEntry[]>();
  for (const c of entries) byAgent.set(c.employee, [...(byAgent.get(c.employee) || []), c]);

  const agents: AgentInsight[] = [...byAgent.entries()].map(([name, list]) => {
    const agentEvals = evaluations.filter((e) => (e.employee || '').trim() === name);
    const improvements = countThemes(list.map((c) => c.improvementThemes), labelOf);
    const repeated = improvements.filter((t) => t.count >= 2 && t.id !== OTHER);

    // coaching impact: the most-raised improvement theme that's linked to a criterion
    let impact: CoachingImpact | null = null;
    const top = improvements.find((t) => themes.find((th) => th.id === t.id)?.criterionId);
    if (top) {
      const crit = themes.find((th) => th.id === top.id)!.criterionId!;
      const first = list
        .filter((c) => c.improvementThemes.includes(top.id))
        .map((c) => c.date)
        .sort()[0];
      const before = agentEvals.filter((e) => day(e) < first);
      const after = agentEvals.filter((e) => day(e) > first);
      impact = {
        themeId: top.id,
        label: top.label,
        mentions: top.count,
        firstMention: first,
        before: failRate(before, crit),
        after: failRate(after, crit),
        afterCalls: after.length,
      };
    }
    const act = list.find((c) => c.action);
    return {
      name,
      comments: list.length,
      evals: agentEvals.length,
      strengths: countThemes(list.map((c) => c.strengthThemes), labelOf),
      improvements,
      repeated,
      impact,
      lastAction: act ? { date: act.date, text: act.action, evaluator: act.evaluator } : null,
      entries: list,
    };
  });
  agents.sort((a, b) => b.repeated.length - a.repeated.length || b.comments - a.comments);

  return {
    themes,
    labelOf,
    entries,
    totalEvals: evaluations.length,
    withComments: entries.length,
    strengths: countThemes(entries.map((c) => c.strengthThemes), labelOf),
    improvements: countThemes(entries.map((c) => c.improvementThemes), labelOf),
    agents,
  };
}
