import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle,
  ClipboardPlus,
  FileDown,
  FileSpreadsheet,
  Moon,
  RefreshCw,
  Search,
  Sun,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getFinalResultStyle, isFailingResult, isPassingResult } from '../config';
import type { AppConfig, EvaluationSubmission } from '../types';
import { formatLatinNumber, formatTimeLatin } from '../utils/format';
import { RadialGauge } from './RadialGauge';
import { AgentPerformanceCharts } from './AgentPerformanceCharts';
import { CommentsAnalysisView } from './CommentsAnalysisView';
import { AgentDetailModal, pctTone } from './AgentDetailModal';
import { ErrorAnalysisView } from './ErrorAnalysisView';
import { TeamsView } from './TeamsView';
import { AnalysisFilterBar } from './AnalysisFilterBar';
import { EMPTY_FILTERS, applyFilters, hasDateFilter, scopeConfig, type AnalysisFilters } from '../utils/analysisFilters';
import { ParetoAnalysisView } from './ParetoAnalysisView';
import { buildAgentSummaries, type AgentSummary } from '../utils/agentStats';
import { salesAgents } from '../utils/people';
import { effectiveTargets, workDaysOf } from '../utils/targets';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';

import { tr } from '../i18n';
type SortKey =
  | 'name'
  | 'totalEvals'
  | 'customerCritical'
  | 'businessCritical'
  | 'avgAccuracy'
  | 'passRate'
  | 'criticalErrors'
  | 'targetProgress';

interface AnalysisDashboardViewProps {
  subTab: string;
  config: AppConfig;
  evaluations: EvaluationSubmission[];
  lastUpdated: Date;
  loading: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onRefresh: () => Promise<void>;
  onGoToScoreSheet: () => void;
}

export const AnalysisDashboardView: React.FC<AnalysisDashboardViewProps> = ({
  subTab,
  config: fullConfig,
  evaluations: allEvaluations,
  lastUpdated,
  loading,
  darkMode,
  onToggleDarkMode,
  onRefresh,
  onGoToScoreSheet,
}) => {
  // Shared filters (Overview / Teams / Error Analysis / Pareto) — kept while switching sub-tabs
  const [filters, setFilters] = useState<AnalysisFilters>(EMPTY_FILTERS);
  const isTeams = subTab === 'teams';
  const isAgents = subTab === 'agents';
  const evaluations = useMemo(
    () => applyFilters(allEvaluations, fullConfig, filters, { skipDates: isTeams }),
    [allEvaluations, fullConfig, filters, isTeams],
  );
  const config = useMemo(() => scopeConfig(fullConfig, filters), [fullConfig, filters]);
  const dateFiltered = hasDateFilter(filters);
  const [exporting, setExporting] = useState(false);
  const exportExcel = async () => {
    setExporting(true);
    try {
      const { exportAnalysisExcel } = await import('../utils/exportExcel');
      await exportAnalysisExcel(evaluations, fullConfig);
    } catch (err) {
      console.error(err);
      alert(tr('حصلت مشكلة في تصدير الملف، جرّب تاني.'));
    } finally {
      setExporting(false);
    }
  };
  const excelBtn = (
    <button
      type="button"
      onClick={exportExcel}
      disabled={exporting}
      className="no-print min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold shadow-[0_8px_20px_rgba(22,163,74,0.28)] active:scale-[0.98] transition-all whitespace-nowrap disabled:opacity-60"
      title={tr('تصدير التقييمات بالفلاتر الحالية')}
    >
      <FileSpreadsheet className={`w-4 h-4 ${exporting ? 'animate-pulse' : ''}`} />
      <span>{exporting ? tr('جاري التصدير...') : tr('تصدير Excel')}</span>
    </button>
  );
  const hasHeader = subTab === 'overview' || subTab === 'agents';
  const teamBar = (
    <AnalysisFilterBar config={fullConfig} evaluations={allEvaluations} value={filters} onChange={setFilters} hideDates={isTeams} actions={hasHeader ? undefined : excelBtn} />
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('totalEvals');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Auto-refresh is a system setting (Admin → System Settings), same for every screen
  const autoRefresh = fullConfig.systemTargets.autoRefreshEnabled !== false;
  const refreshSec = Math.max(15, fullConfig.systemTargets.autoRefreshSec ?? 30);
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      onRefresh().catch(() => {});
    }, refreshSec * 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, refreshSec, onRefresh]);

  // Customer / Business Critical averages + this month's target for the agents in scope
  const extra = useMemo(() => {
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const wd = workDaysOf(fullConfig);
    const agents = salesAgents(config).filter((a) => a.active !== false);
    const names = new Set(agents.map((a) => a.name.trim()));
    const monthTarget = agents.reduce((sum, a) => sum + effectiveTargets(a, wd, now).month, 0);
    const monthDone = allEvaluations.filter((e) => names.has(e.employee.trim()) && (e.callDate || '').startsWith(monthKey)).length;
    return {
      customer: avg(evaluations.map((e) => Number(e.customerCriticalAccuracy ?? e.accuracy ?? 0))),
      business: avg(evaluations.map((e) => Number(e.businessCriticalAccuracy ?? e.accuracy ?? 0))),
      activeAgents: agents.length,
      monthTarget,
      monthDone,
      remaining: Math.max(0, monthTarget - monthDone),
    };
  }, [evaluations, allEvaluations, config, fullConfig]);

  const stats = useMemo(() => {
    const totalCount = evaluations.length;
    if (totalCount === 0) {
      return {
        totalCount: 0,
        activeEmployees: 0,
        avgQuality: 0,
        passRate: 0,
        avgClosing: 0,
        wonRate: 0,
        csatPct: 0,
        dsatPct: 0,
      };
    }

    let sumAccuracy = 0;
    let passCount = 0;
    let closingPassCount = 0;
    let closingApplicableCount = 0;
    let wonCount = 0;
    let csatCount = 0;
    let dsatCount = 0;
    const uniqueEmployees = new Set<string>();

    const closingAttr = config.criteria.find(
      (c) => c.id === 'attr_6_closing' || c.name.includes('الإغلاق'),
    );

    for (const ev of evaluations) {
      if (ev.employee) uniqueEmployees.add(ev.employee);
      const acc = Number(ev.accuracy ?? 0);
      sumAccuracy += acc;

      if (isPassingResult(ev.finalResult)) {
        passCount += 1;
        csatCount += 1;
      }
      if (isFailingResult(ev.finalResult)) {
        dsatCount += 1;
      }
      if (ev.outcome === 'Won') {
        wonCount += 1;
      }

      if (closingAttr && Array.isArray(ev.attributeResults)) {
        const closingRec = ev.attributeResults.find(
          (r) => r.attribute_id === closingAttr.id,
        );
        if (closingRec && closingRec.result !== 'N/A') {
          closingApplicableCount += 1;
          if (closingRec.result === 'Pass') closingPassCount += 1;
        }
      }
    }

    return {
      totalCount,
      activeEmployees: uniqueEmployees.size,
      avgQuality: sumAccuracy / totalCount,
      passRate: (passCount / totalCount) * 100,
      avgClosing:
        closingApplicableCount > 0
          ? (closingPassCount / closingApplicableCount) * 100
          : (wonCount / totalCount) * 100,
      wonRate: (wonCount / totalCount) * 100,
      csatPct: (csatCount / totalCount) * 100,
      dsatPct: (dsatCount / totalCount) * 100,
    };
  }, [evaluations, config.criteria]);

  const allAgentSummaries = useMemo(() => buildAgentSummaries(evaluations, config), [evaluations, config]);

  const agentRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = buildAgentSummaries(evaluations, config).filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.qaOwner.toLowerCase().includes(q) ||
        r.evaluators.some((e) => e.toLowerCase().includes(q)),
    );
    const val = (r: AgentSummary): number | string =>
      sortKey === 'name' ? r.name : sortKey === 'targetProgress' ? r.targetProgress ?? -1 : r[sortKey];
    return rows.sort((x, y) => {
      // agents with no evaluations always go last
      if ((x.totalEvals === 0) !== (y.totalEvals === 0)) return x.totalEvals === 0 ? 1 : -1;
      const a = val(x);
      const b = val(y);
      const cmp = typeof a === 'string' ? a.localeCompare(String(b)) : a - (b as number);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [evaluations, config, searchQuery, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  // Future sub-tabs can branch cleanly here based on `subTab`
  if (subTab === 'teams') {
    return (
      <div className="space-y-4">
        {teamBar}
        <TeamsView config={config} evaluations={evaluations} />
      </div>
    );
  }

  if (subTab === 'comments') {
    return (
      <div className="space-y-4">
        {teamBar}
        <CommentsAnalysisView config={config} evaluations={evaluations} />
      </div>
    );
  }

  if (subTab === 'pareto') {
    return (
      <div className="space-y-4">
        {teamBar}
        <ParetoAnalysisView config={config} evaluations={evaluations} dateFiltered={dateFiltered} />
      </div>
    );
  }

  if (subTab === 'errors') {
    return (
      <div className="space-y-4">
        {teamBar}
        <ErrorAnalysisView config={config} evaluations={evaluations} dateFiltered={dateFiltered} />
      </div>
    );
  }

  if (subTab !== 'overview' && subTab !== 'agents') {
    return (
      <div className="bg-white dark:bg-[#171E31] rounded-3xl p-8 text-center">
        <p className="text-slate-500">{tr("التبويب قيد الإعداد.")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-pop-in">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white">
            {isAgents ? tr("لوحة التحليل — أداء الموظفين") : tr("لوحة التحليل — نظرة عامة")}
          </h1>
          <div className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>{tr("بيانات لحظية")}</span>
            <span aria-hidden="true">·</span>
            <span>{tr("الفترة: التقييمات الحالية")}</span>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="no-print flex flex-wrap items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <span>{tr("آخر تحديث:")}</span>
            <span className="font-num font-bold text-[#0F172A] dark:text-white tabular-nums" dir="ltr">
              {formatTimeLatin(lastUpdated)}
            </span>
          </div>


          <button
            type="button"
            onClick={() => onRefresh()}
            disabled={loading}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            aria-label={tr("تحديث البيانات الآن")}
            title={tr("تحديث الآن")}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-white dark:bg-[#171E31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-amber-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            aria-label={darkMode ? tr("تبديل للوضع النهاري") : tr("تبديل للوضع الليلي")}
            title={darkMode ? tr("الوضع النهاري") : tr("الوضع الليلي")}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#F97316] hover:bg-orange-600 text-white text-xs font-extrabold shadow-[0_8px_20px_rgba(249,115,22,0.28)] active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>{tr("تصدير PDF")}</span>
          </button>
          {excelBtn}
        </div>
      </header>

      {teamBar}

      {/* Empty State */}
      {evaluations.length === 0 ? (
        <div className="bg-white dark:bg-[#171E31] rounded-3xl p-10 md:p-14 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 text-center max-w-2xl mx-auto">
          <div className="w-16 h-16 rounded-3xl bg-[#EEF0FA] dark:bg-slate-800 text-[#2563EB] dark:text-blue-400 flex items-center justify-center mx-auto mb-5">
            <TrendingUp className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-extrabold text-[#0F172A] dark:text-white">
            {tr("لسه مفيش تقييمات مسجلة لحد دلوقتي")}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
            {tr("أول ما فريق الجودة يبعت أول تقييم من شيت التقييم — أو تستورد بيانات سابقة من لوحة الإدارة — المؤشرات والعدادات هتظهر هنا فوراً.")}
          </p>
          <button
            type="button"
            onClick={onGoToScoreSheet}
            className="mt-6 min-h-[48px] inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-bold shadow-[0_8px_20px_rgba(37,99,235,0.28)] transition-all"
          >
            <ClipboardPlus className="w-5 h-5" />
            <span>{tr("الانتقال لشيت التقييم")}</span>
          </button>
        </div>
      ) : (
        <>
          {!isAgents && (<>
          {/* 4 KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="print-card bg-white dark:bg-[#171E31] rounded-3xl p-5 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {tr("متوسط الجودة %")}
                </span>
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
              </div>
              <div className="font-num text-3xl font-extrabold text-[#0F172A] dark:text-white mt-3 tabular-nums" dir="ltr">
                {formatLatinNumber(stats.avgQuality, 1)}%
              </div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                {tr("الهدف المستهدف:")}{' '}
                <span className="font-num font-bold text-[#2563EB] tabular-nums" dir="ltr">
                  {formatLatinNumber(config.systemTargets.qualityTarget)}%
                </span>
              </div>
            </div>

            {([
              ['customer', 'Customer Critical %', 'متوسط دقة البنود اللي تخص العميل', <Users key="c" className="w-5 h-5" />, 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300'],
              ['business', 'Business Critical %', 'متوسط دقة البنود اللي تخص الشركة', <Award key="b" className="w-5 h-5" />, 'bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300'],
            ] as const).map(([key, label, sub, icon, tone]) => {
              const v = extra[key];
              const ok = v >= config.systemTargets.qualityTarget;
              return (
                <div key={key} className="print-card bg-white dark:bg-[#171E31] rounded-3xl p-5 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400"><bdi>{label}</bdi></span>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tone}`}>{icon}</div>
                  </div>
                  <div className={`font-num text-3xl font-extrabold mt-3 tabular-nums ${ok ? 'text-[#16A34A] dark:text-emerald-400' : 'text-[#0F172A] dark:text-white'}`} dir="ltr">
                    {formatLatinNumber(v, 1)}%
                  </div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">{tr(sub)}</div>
                </div>
              );
            })}

            <div className="print-card bg-white dark:bg-[#171E31] rounded-3xl p-5 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{tr("إجمالي التقييمات")}</span>
                <div className="w-9 h-9 rounded-xl bg-[#EEF0FA] dark:bg-slate-800 text-[#0F172A] dark:text-white flex items-center justify-center">
                  <ClipboardPlus className="w-5 h-5" />
                </div>
              </div>
              <div className="font-num text-3xl font-extrabold text-[#0F172A] dark:text-white mt-3 tabular-nums" dir="ltr">
                {formatLatinNumber(stats.totalCount)}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                {([
                  [tr('موظفين نشطين'), extra.activeAgents, 'text-[#2563EB] dark:text-blue-300'],
                  [tr('تارجت الشهر'), extra.monthTarget, 'text-[#0F172A] dark:text-white'],
                  [tr('فاضل عليه'), extra.remaining, extra.remaining ? 'text-[#F97316] dark:text-orange-300' : 'text-[#16A34A] dark:text-emerald-400'],
                ] as const).map(([l, v, c]) => (
                  <div key={l} className="rounded-xl bg-slate-50 dark:bg-slate-900/60 py-1.5">
                    <div className={`font-num text-base font-extrabold tabular-nums ${c}`}>{formatLatinNumber(v)}</div>
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{l}</div>
                  </div>
                ))}
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" title={`${extra.monthDone} / ${extra.monthTarget}`}>
                <div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${extra.monthTarget ? Math.min(100, (extra.monthDone / extra.monthTarget) * 100) : 0}%` }} />
              </div>
            </div>
          </section>

          {/* 3 Large 3D Skeuomorphic Gauge Cards */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <RadialGauge
              title={tr("متوسط الجودة")}
              value={stats.avgQuality}
              target={config.systemTargets.qualityTarget}
              warningBand={config.systemTargets.gaugeWarningBand}
              targetPrefix="T"
              dotColor="#6366F1"
              cardClassName="bg-gradient-to-b from-[#F3FCF8] to-[#E7F6EE] dark:from-[#162426] dark:to-[#121D22]"
            />

            <RadialGauge
              title={tr("مكالمات PASS")}
              subtitle={tr("نسبة المكالمات الحاصلة على PASS أو PASS — Excellent")}
              value={stats.csatPct}
              target={config.systemTargets.csatTarget}
              warningBand={config.systemTargets.gaugeWarningBand}
              targetPrefix="T"
              dotColor="#34D399"
              cardClassName="bg-gradient-to-b from-[#F3FCF8] to-[#E7F6EE] dark:from-[#162426] dark:to-[#121D22]"
            />

            <RadialGauge
              title={tr("مكالمات FAIL / Coaching")}
              subtitle={tr("نسبة المكالمات بـ Critical Error أو Needs Coaching")}
              value={stats.dsatPct}
              target={config.systemTargets.dsatMaxTarget}
              warningBand={config.systemTargets.gaugeWarningBand}
              targetPrefix="T"
              invertZones={true}
              dotColor="#F87171"
              cardClassName="bg-gradient-to-b from-[#FFF5F5] to-[#FDECEC] dark:from-[#291820] dark:to-[#1F141B]"
            />
          </section>

          </>)}

          {/* Agents Performance Table — own sub-tab; click a row for the agent's detail */}
          {isAgents && (
          <AgentPerformanceCharts
            config={config}
            evaluations={evaluations}
            summaries={allAgentSummaries}
            onSelectAgent={setSelectedAgent}
          />
          )}

          {isAgents && (
          <section className="print-card bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white">
                  {tr("أداء الموظفين")}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr("اضغط على أي موظف لعرض عدد مرات تقييمه وتفاصيل الأخطاء اللي وقع فيها")}
                </p>
              </div>

              <div className="no-print relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr("ابحث باسم الموظف أو المقيّم...")}
                  className="w-full min-h-[44px] ps-10 pe-4 py-2 rounded-2xl bg-[#EEF0FA]/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {(
                      [
                        ['name', tr("الموظف"), 'text-start'],
                        ['totalEvals', tr("عدد التقييمات"), 'text-center'],
                        ['customerCritical', 'Customer Critical', 'text-center'],
                        ['businessCritical', 'Business Critical', 'text-center'],
                        ['avgAccuracy', tr("متوسط الدقة"), 'text-center'],
                        ['passRate', tr("نسبة النجاح"), 'text-center'],
                        ['criticalErrors', tr("أخطاء حرجة"), 'text-center'],
                        ['targetProgress', tr("تارجت الشهر"), 'text-start'],
                      ] as Array<[SortKey, string, string]>
                    ).map(([key, label, align]) => (
                      <th key={key} className={`py-3 px-3 ${align} whitespace-nowrap`}>
                        <button
                          type="button"
                          onClick={() => toggleSort(key)}
                          className={`inline-flex items-center gap-1 hover:text-[#0F172A] dark:hover:text-white ${
                            sortKey === key ? 'text-[#2563EB] dark:text-blue-400' : ''
                          }`}
                        >
                          {label}
                          {sortKey === key &&
                            (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                        </button>
                      </th>
                    ))}
                    <th className="py-3 px-2" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                  {agentRows.map((row) => {
                    const none = row.totalEvals === 0;
                    const cell = (v: number) =>
                      none ? (
                        <span className="text-slate-300 dark:text-slate-600">—</span>
                      ) : (
                        <span className={pctTone(v, config)}>{formatLatinNumber(Math.round(v * 10) / 10, 1)}%</span>
                      );
                    const progress = row.targetProgress;
                    return (
                      <tr
                        key={row.name}
                        tabIndex={0}
                        onClick={() => setSelectedAgent(row.name)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedAgent(row.name);
                          }
                        }}
                        className={`cursor-pointer hover:bg-[#EEF0FA]/60 dark:hover:bg-slate-800/50 focus:outline-none focus-visible:bg-[#EEF0FA] dark:focus-visible:bg-slate-800 transition-colors ${
                          none ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-3">
                            <span className="w-9 h-9 shrink-0 rounded-full bg-[#EEF0FA] dark:bg-slate-800 text-[#2563EB] dark:text-blue-300 flex items-center justify-center text-sm font-extrabold">
                              {row.name.trim().charAt(0)}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-[#2563EB] dark:text-blue-400 whitespace-nowrap">{row.name}</div>
                              {row.qaOwner && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {tr("مسؤول الجودة")}: {row.qaOwner}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="inline-flex min-w-[32px] justify-center px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-num text-xs font-extrabold text-slate-700 dark:text-slate-200">
                            {formatLatinNumber(row.totalEvals)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-num font-extrabold" dir="ltr">{cell(row.customerCritical)}</td>
                        <td className="py-3 px-3 text-center font-num font-extrabold" dir="ltr">{cell(row.businessCritical)}</td>
                        <td className="py-3 px-3 text-center font-num font-extrabold" dir="ltr">{cell(row.avgAccuracy)}</td>
                        <td className="py-3 px-3 text-center font-num font-extrabold" dir="ltr">{cell(row.passRate)}</td>
                        <td className="py-3 px-3 text-center font-num font-extrabold">
                          {none ? (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          ) : (
                            <span className={row.criticalErrors > 0 ? 'text-[#DC2626] dark:text-rose-400' : 'text-slate-400'}>
                              {formatLatinNumber(row.criticalErrors)}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 min-w-[170px]">
                          {progress === null ? (
                            <span className="text-xs text-slate-400">{tr("بدون تارجت")}</span>
                          ) : (
                            <div className="flex items-center gap-2.5" dir="ltr">
                              <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${progress >= 100 ? 'bg-[#16A34A]' : 'bg-[#F97316]'}`}
                                  style={{ width: `${Math.min(100, progress)}%` }}
                                />
                              </div>
                              <span className="font-num text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {formatLatinNumber(row.evalsThisMonth)}/{formatLatinNumber(row.monthlyTarget)}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-slate-300 dark:text-slate-600">
                          {document.documentElement.dir === 'ltr' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                        </td>
                      </tr>
                    );
                  })}
                  {agentRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-sm text-slate-500">
                        {tr("مفيش موظفين مطابقين للبحث.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          )}

          {selectedAgent && (
            <AgentDetailModal
              agentName={selectedAgent}
              config={config}
              evaluations={evaluations}
              onClose={() => setSelectedAgent(null)}
            />
          )}
        </>
      )}
    </div>
  );
};
