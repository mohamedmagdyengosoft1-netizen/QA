// Admin → "تصميم الشيت": visibility / required flags for the score sheet fields.
import type { AppConfig, BuiltinCallField, CustomFieldDef, CustomFieldType, FieldRequirement, LockedCallField, SheetLayout } from '../types';

export const LOCKED_CALL_FIELDS: Array<{ id: LockedCallField; label: string; en: string }> = [
  { id: 'employee', label: 'اسم الموظف', en: 'Employee Name' },
  { id: 'evaluator', label: 'الـ Quality', en: 'Quality' },
  { id: 'callDate', label: 'تاريخ المكالمة', en: 'Call Date' },
];

/**
 * types: input kinds the admin may pick for this field (first = default).
 * callType / outcome keep their fixed lists — the analysis depends on those exact values.
 */
export const BUILTIN_CALL_FIELDS: Array<{ id: BuiltinCallField; label: string; en: string; types: CustomFieldType[] }> = [
  { id: 'leadNumber', label: 'رقم الهاتف', en: 'Phone Number', types: ['text', 'number', 'list', 'combo'] },
  { id: 'customerName', label: 'اسم العميل', en: 'Customer Name', types: ['text', 'combo', 'list'] },
  { id: 'course', label: 'الكورس', en: 'Course', types: ['combo', 'list', 'text'] },
  { id: 'leadSource', label: 'مصدر الـLead', en: 'Lead Source', types: ['combo', 'list', 'text'] },
  { id: 'callDuration', label: 'مدة المكالمة', en: 'Call Duration', types: ['duration', 'time', 'text', 'number', 'list'] },
  { id: 'callType', label: 'نوع المكالمة', en: 'Call Type', types: [] },
  { id: 'outcome', label: 'نتيجة المكالمة', en: 'Call Outcome', types: [] },
];

export const FIELD_TYPES: Array<{ id: CustomFieldType; label: string }> = [
  { id: 'list', label: 'Validation List (اختيار من قايمة بس)' },
  { id: 'combo', label: 'قايمة + كتابة حرة' },
  { id: 'text', label: 'نص قصير' },
  { id: 'memo', label: 'نص طويل (Memo)' },
  { id: 'number', label: 'رقم' },
  { id: 'date', label: 'تاريخ' },
  { id: 'datetime', label: 'تاريخ ووقت' },
  { id: 'time', label: 'وقت (ساعة)' },
  { id: 'duration', label: 'مدة (دقايق : ثواني)' },
  { id: 'yesno', label: 'أيوه / لأ' },
];

export const builtinType = (layout: SheetLayout, id: BuiltinCallField): CustomFieldType => {
  const def = BUILTIN_CALL_FIELDS.find((f) => f.id === id)!;
  const t = layout.callFields[id].type;
  return t && def.types.includes(t) ? t : def.types[0] || 'list';
};

/** Same behaviour as before this setting existed. */
export const DEFAULT_SHEET_LAYOUT: SheetLayout = {
  callFields: {
    leadNumber: { requirement: 'required' },
    customerName: { requirement: 'optional' },
    course: { requirement: 'required' },
    leadSource: { requirement: 'optional' },
    callDuration: { requirement: 'optional' },
    callType: { requirement: 'required' },
    outcome: { requirement: 'required' },
  },
  customFields: [],
  coaching: { visible: true, strengths: 'optional', improvement: 'optional', actionAndFollowUp: 'optional' },
};

const REQ: FieldRequirement[] = ['required', 'optional', 'hidden'];
const req = (v: unknown, d: FieldRequirement): FieldRequirement => (REQ.includes(v as FieldRequirement) ? (v as FieldRequirement) : d);

export function sheetLayout(config: Pick<AppConfig, 'sheetLayout'>): SheetLayout {
  const s = config.sheetLayout;
  const d = DEFAULT_SHEET_LAYOUT;
  if (!s) return d;
  const callFields = { ...d.callFields };
  for (const f of BUILTIN_CALL_FIELDS) {
    const v = s.callFields?.[f.id];
    callFields[f.id] = {
      requirement: req(v?.requirement, d.callFields[f.id].requirement),
      label: typeof v?.label === 'string' && v.label ? v.label : undefined,
      type: v?.type && f.types.includes(v.type) ? v.type : undefined,
      options: Array.isArray(v?.options) ? v!.options.map((o) => String(o)) : undefined,
    };
  }
  const customFields: CustomFieldDef[] = (Array.isArray(s.customFields) ? s.customFields : [])
    .filter((c) => c && typeof c.id === 'string' && typeof c.label === 'string')
    .map((c) => ({
      id: c.id,
      label: c.label,
      type: FIELD_TYPES.some((t) => t.id === c.type) ? c.type : 'text',
      options: Array.isArray(c.options) ? c.options.map((o) => String(o)) : [], // kept raw while editing; trimmed where used
      requirement: req(c.requirement, 'optional'),
    }));
  const c = s.coaching || d.coaching;
  const lockedLabels: Partial<Record<LockedCallField, string>> = {};
  for (const f of LOCKED_CALL_FIELDS) {
    const v = s.lockedLabels?.[f.id];
    if (typeof v === 'string' && v) lockedLabels[f.id] = v;
  }
  return {
    callFields,
    callDateWithTime: Boolean(s.callDateWithTime),
    lockedLabels,
    customFields,
    coaching: {
      visible: c.visible !== false,
      strengths: req(c.strengths, 'optional'),
      improvement: req(c.improvement, 'optional'),
      actionAndFollowUp: req(c.actionAndFollowUp, 'optional'),
    },
  };
}

export const YES_NO = ['أيوه', 'لأ'];

/** Clean option list for display. */
export const cleanOptions = (opts: string[]) => [...new Set(opts.map((o) => o.trim()).filter(Boolean))];
