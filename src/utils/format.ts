import { CALL_OUTCOMES, CALL_TYPES, DEFAULT_APP_CONFIG } from '../config';
import type {
  AttributeEvaluationRecord,
  CallOutcome,
  CallType,
  EvaluationSubmission,
  FinalCallResult,
} from '../types';

/**
 * Formats numbers strictly with Latin digits (0-9).
 */
export function formatLatinNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatTimeLatin(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function inferFinalResultFromAccuracy(accuracy: number): FinalCallResult {
  if (accuracy >= 90) return 'PASS — Excellent';
  if (accuracy >= 75) return 'PASS';
  return 'Needs Coaching';
}

function buildDefaultAttributeRecords(evalId: string, accuracy: number): AttributeEvaluationRecord[] {
  const isPass = accuracy >= 75;
  return DEFAULT_APP_CONFIG.criteria.map((c) => {
    const defaultReason = isPass || c.number <= 7 ? '' : c.errorReasons[0] || '';
    return {
      evaluation_id: evalId,
      attribute_id: c.id,
      category: c.category,
      result: isPass ? 'Pass' : c.number <= 7 ? 'Pass' : 'Fail',
      error_reason: defaultReason,
      error_reasons: defaultReason ? [defaultReason] : [],
      comment: '',
    };
  });
}

export function parseCsvOrJsonEvaluations(rawText: string): EvaluationSubmission[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.evaluations)
        ? parsed.evaluations
        : [];
    return arr.map((item: Partial<EvaluationSubmission>, idx: number) => {
      const id = item.id || `imp-${Date.now()}-${idx}`;
      const accuracy = Math.max(0, Math.min(100, Math.round(Number(item.accuracy ?? 80))));
      const attributeResults =
        Array.isArray(item.attributeResults) && item.attributeResults.length > 0
          ? item.attributeResults
          : buildDefaultAttributeRecords(id, accuracy);
      const passCount = attributeResults.filter((r) => r.result === 'Pass').length;
      const failCount = attributeResults.filter((r) => r.result === 'Fail').length;
      const naCount = attributeResults.filter((r) => r.result === 'N/A').length;

      return {
        id,
        evaluator: String(item.evaluator || 'غير محدد'),
        employee: String(item.employee || 'موظف'),
        callDate: String(item.callDate || getTodayDateInput()),
        leadNumber: String(item.leadNumber || `${1000 + idx}`),
        course: String(item.course || 'Full Stack Web Development'),
        leadSource: String(item.leadSource || 'Facebook'),
        callDuration: String(item.callDuration || '05:00'),
        callType: (CALL_TYPES.includes(item.callType as CallType)
          ? item.callType
          : 'أول مكالمة') as CallType,
        outcome: (CALL_OUTCOMES.includes(item.outcome as CallOutcome)
          ? item.outcome
          : 'Interested') as CallOutcome,
        accuracy,
        customerCriticalAccuracy: Number(item.customerCriticalAccuracy ?? accuracy),
        businessCriticalAccuracy: Number(item.businessCriticalAccuracy ?? accuracy),
        finalResult: item.finalResult || inferFinalResultFromAccuracy(accuracy),
        passCount: Number(item.passCount ?? passCount),
        failCount: Number(item.failCount ?? failCount),
        naCount: Number(item.naCount ?? naCount),
        coaching: {
          strengths: String(item.coaching?.strengths || ''),
          improvement: String(item.coaching?.improvement || ''),
          actionAndFollowUp: String(item.coaching?.actionAndFollowUp || ''),
        },
        attributeResults,
        timestamp: item.timestamp || new Date().toISOString(),
        ...importTiming(item.evaluationDurationSec, item.evaluationStartedAt),
      };
    });
  }

  // Parse CSV lines:
  // evaluator,employee,callDate,leadNumber,course,leadSource,callDuration,callType,outcome,accuracy,strengths,improvement,actionAndFollowUp,evaluationDuration,evaluationStartedAt
  // (the last two are optional: evaluation time as mm:ss or seconds, and when the evaluation started)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const rows: EvaluationSubmission[] = [];
  const startIdx =
    lines[0].toLowerCase().includes('employee') || lines[0].includes('الموظف') ? 1 : 0;

  for (let i = startIdx; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) continue;
    const id = `csv-${Date.now()}-${i}`;
    const accuracy = Math.max(0, Math.min(100, Number(cols[9] ?? cols[7] ?? 80) || 80));
    const attributeResults = buildDefaultAttributeRecords(id, accuracy);
    const outcomeCandidate = cols[8] as CallOutcome;
    const callTypeCandidate = cols[7] as CallType;

    rows.push({
      id,
      evaluator: cols[0] || 'غير محدد',
      employee: cols[1] || 'موظف',
      callDate: cols[2] || getTodayDateInput(),
      leadNumber: cols[3] || `${1000 + i}`,
      course: cols[4] || 'Full Stack Web Development',
      leadSource: cols[5] || 'Facebook',
      callDuration: cols[6] || '05:00',
      callType: CALL_TYPES.includes(callTypeCandidate) ? callTypeCandidate : 'أول مكالمة',
      outcome: CALL_OUTCOMES.includes(outcomeCandidate) ? outcomeCandidate : 'Interested',
      accuracy,
      customerCriticalAccuracy: accuracy,
      businessCriticalAccuracy: accuracy,
      finalResult: inferFinalResultFromAccuracy(accuracy),
      passCount: attributeResults.filter((r) => r.result === 'Pass').length,
      failCount: attributeResults.filter((r) => r.result === 'Fail').length,
      naCount: attributeResults.filter((r) => r.result === 'N/A').length,
      coaching: {
        strengths: cols[10] || '',
        improvement: cols[11] || '',
        actionAndFollowUp: cols[12] || '',
      },
      attributeResults,
      timestamp: new Date().toISOString(),
      ...importTiming(cols[13], cols[14]),
    });
  }
  return rows;
}

/**
 * Optional evaluation timing for imported rows (QA productivity).
 * Duration accepts seconds ("420") or mm:ss / h:mm:ss ("07:00").
 */
function importTiming(duration: unknown, startedAt: unknown): Partial<EvaluationSubmission> {
  const out: Partial<EvaluationSubmission> = {};
  const raw = String(duration ?? '').trim();
  if (raw) {
    let sec: number | null = null;
    if (/^\d+(\.\d+)?$/.test(raw)) sec = Math.round(Number(raw));
    else {
      const parts = raw.split(':').map(Number);
      if (parts.every((n) => Number.isFinite(n))) {
        if (parts.length === 2) sec = parts[0] * 60 + parts[1];
        if (parts.length === 3) sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
    }
    if (sec !== null && sec > 0 && sec <= 24 * 3600) out.evaluationDurationSec = sec;
  }
  const st = String(startedAt ?? '').trim();
  if (st) {
    const d = new Date(st);
    if (!Number.isNaN(d.getTime())) out.evaluationStartedAt = d.toISOString();
  }
  return out;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-01" → "1 Dec 2026" (withYear=false → "1 Dec"). Unparseable input is returned as-is. */
export function formatDateShort(value: string | undefined | null, withYear = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  if (!m) return String(value || '');
  const label = `${Number(m[3])} ${MONTHS_SHORT[Number(m[2]) - 1] || m[2]}`;
  return withYear ? `${label} ${m[1]}` : label;
}

/** Range label; the year is shown once when both ends share it: "1 Dec → 17 Dec 2026". */
export function formatDateRange(from: string, to: string): string {
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${formatDateShort(from, !sameYear)} → ${formatDateShort(to)}`;
}

/** "Dec 2026" for a Date (current month header). */
export function formatMonthYear(d: Date = new Date()): string {
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}
