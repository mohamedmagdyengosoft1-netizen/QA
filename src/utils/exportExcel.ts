// Excel export of the analysis (3 sheets). SheetJS is loaded only when the button is clicked.
import type { AppConfig, EvaluationSubmission } from '../types';
import { buildAgentSummaries } from './agentStats';
import { sheetLayout } from './sheetLayout';
import { getLang, tr } from '../i18n';

const pct = (n: number) => Math.round(n * 10) / 10;
const mmss = (sec?: number) => (typeof sec === 'number' && sec > 0 ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}` : '');

function autoWidth(rows: Array<Record<string, unknown>>) {
  if (!rows.length) return [];
  return Object.keys(rows[0]).map((k) => ({
    wch: Math.min(60, Math.max(k.length + 2, ...rows.slice(0, 300).map((r) => String(r[k] ?? '').length + 2))),
  }));
}

export async function exportAnalysisExcel(evaluations: EvaluationSubmission[], config: AppConfig, label = '') {
  const XLSX = await import('xlsx');
  const criteria = config.criteria || [];
  const layout = sheetLayout(config);
  const custom = layout.customFields || [];
  const critName = (id: string) => criteria.find((c) => c.id === id)?.name || id;

  // ---- 1) evaluations: one row per evaluation
  const evalRows = [...evaluations]
    .sort((a, b) => (b.callDate || '').localeCompare(a.callDate || ''))
    .map((e) => {
      const row: Record<string, unknown> = {
        [tr('تاريخ المكالمة')]: e.callDate,
        [tr('وقت المكالمة')]: e.callTime || '',
        [tr('الموظف')]: e.employee,
        [tr('التيم')]: e.teamLeaderName || '',
        [tr('المقيّم')]: e.evaluator,
        [tr('رقم الهاتف')]: e.leadNumber,
        [tr('اسم العميل')]: e.customerName || '',
        [tr('الكورس')]: e.course,
        [tr('مصدر الـLead')]: e.leadSource,
        [tr('مدة المكالمة')]: e.callDuration,
        [tr('نوع المكالمة')]: e.callType,
        [tr('نتيجة المكالمة')]: e.outcome,
        [tr('النتيجة النهائية')]: e.finalResult,
        [tr('الدقة %')]: pct(Number(e.accuracy) || 0),
        ['Customer Critical %']: pct(Number(e.customerCriticalAccuracy) || 0),
        ['Business Critical %']: pct(Number(e.businessCriticalAccuracy) || 0),
        Pass: e.passCount,
        Fail: e.failCount,
        'N/A': e.naCount,
      };
      for (const c of criteria) {
        const r = (e.attributeResults || []).find((x) => x.attribute_id === c.id);
        row[c.name] = r?.result || '';
        const reasons = r?.error_reasons?.length ? r.error_reasons.join('، ') : r?.error_reason || '';
        if (r?.result === 'Fail' || reasons) row[`${c.name} — ${tr('سبب الخطأ')}`] = reasons;
        else row[`${c.name} — ${tr('سبب الخطأ')}`] = '';
      }
      for (const f of custom) row[f.label] = e.customFields?.[f.id] ?? '';
      row[tr('نقاط القوة')] = e.coaching?.strengths || '';
      row[tr('أهم نقطة للتحسين')] = e.coaching?.improvement || '';
      row[tr('الإجراء المطلوب / موعد المتابعة')] = e.coaching?.actionAndFollowUp || '';
      row[tr('وقت التقييم (د:ث)')] = mmss(e.evaluationDurationSec);
      row[tr('تاريخ الإرسال')] = (e.timestamp || '').replace('T', ' ').slice(0, 16);
      return row;
    });

  // ---- 2) agent summary
  const agentRows = buildAgentSummaries(evaluations, config)
    .filter((s) => s.totalEvals > 0)
    .sort((a, b) => b.totalEvals - a.totalEvals)
    .map((s) => ({
      [tr('الموظف')]: s.name,
      [tr('عدد التقييمات')]: s.totalEvals,
      [tr('متوسط الدقة %')]: pct(s.avgAccuracy),
      ['Customer Critical %']: pct(s.customerCritical),
      ['Business Critical %']: pct(s.businessCritical),
      [tr('نسبة النجاح %')]: pct(s.passRate),
      [tr('أخطاء حرجة')]: s.criticalErrors,
      [tr('تقييمات الشهر')]: s.evalsThisMonth,
      [tr('تارجت الشهر')]: s.monthlyTarget,
    }));

  // ---- 3) errors by criterion + reason
  const errRows: Array<Record<string, unknown>> = [];
  for (const c of criteria) {
    const recs = evaluations.map((e) => (e.attributeResults || []).find((x) => x.attribute_id === c.id)).filter(Boolean);
    const rated = recs.filter((r) => r!.result !== 'N/A').length;
    const fails = recs.filter((r) => r!.result === 'Fail');
    if (!fails.length) continue;
    const reasons = new Map<string, number>();
    for (const r of fails) {
      const list = r!.error_reasons?.length ? r!.error_reasons : r!.error_reason ? [r!.error_reason] : [tr('بدون سبب')];
      for (const x of list) reasons.set(x, (reasons.get(x) || 0) + 1);
    }
    for (const [reason, n] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) {
      errRows.push({
        [tr('البند')]: critName(c.id),
        [tr('الفئة')]: c.category,
        [tr('عدد مرات الـ Fail في البند')]: fails.length,
        [tr('نسبة الـ Fail في البند %')]: rated ? pct((fails.length / rated) * 100) : 0,
        [tr('سبب الخطأ')]: reason,
        [tr('تكرار السبب')]: n,
      });
    }
  }

  const wb = XLSX.utils.book_new();
  const add = (rows: Array<Record<string, unknown>>, name: string) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ [tr('ملاحظة')]: tr('مفيش بيانات في الفترة دي.') }]);
    ws['!cols'] = autoWidth(rows);
    if (rows.length) ws['!autofilter'] = { ref: ws['!ref'] as string };
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  };
  add(evalRows, tr('التقييمات'));
  add(agentRows, tr('ملخص الموظفين'));
  add(errRows, tr('الأخطاء'));
  // right-to-left sheets in Arabic
  (wb as unknown as { Workbook: { Views: Array<{ RTL: boolean }> } }).Workbook = { Views: [{ RTL: getLang() === 'ar' }] };

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `engosoft-qa${label ? `-${label}` : ''}-${stamp}.xlsx`, { compression: true });
}
