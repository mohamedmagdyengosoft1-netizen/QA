import React, { useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ClipboardCheck,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  Timer,
  HeartHandshake,
  Target,
  UserRound,
  CalendarCheck,
  Sliders,
  X,
} from 'lucide-react';
import type { AnalysisSectionConfig, AnalysisSectionId, AppConfig, DashboardSubTab, SessionUser, SidebarTabConfig } from '../types';
import { isSectionLocked, isSectionVisible } from '../config';

import { tr } from '../i18n';
export type ActiveRoute =
  | { view: 'score-sheet' }
  | { view: 'dashboard'; subTab: string }
  | { view: 'admin-login'; redirectTo?: ActiveRoute }
  | { view: 'admin-panel' }
  | { view: 'productivity' }
  | { view: 'plan' }
  | { view: 'coaching' }
  | { view: 'kpis' }
  | { view: 'me'; agent: string };

// Extensible registry of sub-tabs under Analysis Dashboard (add new sub-tabs here later)
export const DASHBOARD_SUBTABS: DashboardSubTab[] = [
  { id: 'overview', label: 'نظرة عامة', visible: true },
  { id: 'agents', label: 'أداء الموظفين', visible: true },
  { id: 'teams', label: 'أداء الفرق', visible: true },
  { id: 'errors', label: 'تحليل الأخطاء', visible: true },
  { id: 'pareto', label: 'Pareto Analysis', visible: true },
  { id: 'comments', label: 'تحليل كومنتات الكوالتي', visible: true },
];

interface SidebarProps {
  tabs: SidebarTabConfig[];
  /** Analysis sub-tabs + Productivity visibility/lock (Admin → Tab Management) */
  analysisSections?: AnalysisSectionConfig[];
  activeRoute: ActiveRoute;
  isAdmin: boolean;
  adminUsername: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (route: ActiveRoute) => void;
  onLogout: () => void;
  lang?: 'ar' | 'en';
  /** Desktop only: sidebar hidden (toggle lives on the sidebar edge) */
  collapsed?: boolean;
  /** Desktop width in px (user-resizable) */
  width?: number;
  /** While the user drags the edge: no width animation */
  resizing?: boolean;
  /** signed-in person (Zoho); pages are shown by their title's permissions */
  user?: SessionUser | null;
  onSignOut?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  tabs,
  analysisSections,
  activeRoute,
  isAdmin,
  adminUsername,
  user,
  onSignOut,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onLogout,
  lang = 'ar',
  collapsed = false,
  width = 276,
  resizing = false,
}) => {
  const [dashboardExpanded, setDashboardExpanded] = useState(true);
  const sectionCfg = { tabs, analysisSections } as AppConfig;
  const sectionLabel = (id: string, fallback: string) => {
    const custom = (analysisSections || []).find((x) => x.id === id)?.label?.trim();
    return custom ? tr(custom) : tr(fallback);
  };
  // what this person's title allows (public demo / no user: everything, as before)
  const p = user && !user.demo ? user.perms : null;
  const allow = {
    sheet: !p || p.evaluates,
    analysis: !p || p.analytics !== 'none',
    plan: p ? p.plan !== 'none' : isAdmin,
    productivity: !p || p.productivity !== 'none',
    admin: !p || p.admin,
    me: Boolean(p?.evaluated),
    // agents see their coaching on their own page, not this tab
    coaching: !p || (p.coaching !== 'none' && !p.evaluated),
    kpis: !p || p.productivity !== 'none',
  };
  const subTabs = DASHBOARD_SUBTABS.filter((s) =>
    isSectionVisible(sectionCfg, s.id as AnalysisSectionId, isAdmin),
  );

  const orderedTabs = [...tabs]
    .filter((t) => t.visible)
    .sort((a, b) => a.order - b.order);

  const handleSelect = (route: ActiveRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-hidden={collapsed && !mobileOpen ? true : undefined}
        style={{ ['--sbw' as string]: `${width}px` }}
        className={`app-sidebar fixed lg:static inset-y-0 right-0 z-50 w-[276px] shrink-0 bg-[#0046FF] border-l border-white/10 flex flex-col justify-between overflow-hidden [&>*]:w-[276px] lg:[&>*]:w-[var(--sbw)] [&>*]:shrink-0 ${
          resizing ? '' : 'transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]'
        } lg:translate-x-0 ${mobileOpen ? 'translate-x-0 shadow-2xl' : 'translate-x-full lg:translate-x-0'} ${
          collapsed ? 'lg:w-0 lg:border-0 lg:invisible' : 'lg:w-[var(--sbw)]'
        }`}
      >
        <div>
          {/* Brand Identity — official Engosoft logo on the sidebar background */}
          <div className="flex items-center gap-2 px-6 py-5 border-b border-white/15">
            <div className="flex-1 flex justify-center">
              <img
                src="/brand/engosoft-logo-dark.png"
                alt="Engosoft — Where Passion Becomes Success"
                className="block w-[170px] h-auto select-none"
                draggable={false}
              />
            </div>

            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
              aria-label={tr("إغلاق القائمة")}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="p-4 space-y-2" aria-label={tr("التنقل الرئيسي")}>
            {orderedTabs.map((tab) => {
              if (tab.id === 'score-sheet') {
                if (!allow.sheet) return null;
                const isActive = activeRoute.view === 'score-sheet';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelect({ view: 'score-sheet' })}
                    className={`w-full min-h-[48px] flex items-center justify-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all duration-200 whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-[#0046FF] shadow-[0_8px_20px_rgba(0,0,0,0.18)]'
                        : 'text-white/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <ClipboardCheck className="w-5 h-5 shrink-0" />
                    <span className="truncate">{tr(tab.label)}</span>
                  </button>
                );
              }

              if (tab.id === 'dashboard') {
                if (!allow.analysis) return null;
                const isDashboardActive = activeRoute.view === 'dashboard';
                const isDashboardLocked = Boolean(tab.requiresAdmin && !isAdmin);
                return (
                  <div key={tab.id} className="mt-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => setDashboardExpanded((prev) => !prev)}
                      aria-expanded={dashboardExpanded}
                      className={`relative w-full min-h-[48px] flex items-center justify-center gap-3 px-7 py-3 rounded-2xl text-sm font-bold transition-all duration-200 ${
                        isDashboardActive ? 'text-white bg-white/10' : 'text-white/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-3 whitespace-nowrap min-w-0">
                        <BarChart3 className="w-5 h-5 shrink-0" />
                        <span className="truncate">{tr(tab.label)}</span>
                      </span>
                      <span className="absolute end-4 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                        {isDashboardLocked && <Lock className="w-3.5 h-3.5 text-white/60" />}
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            dashboardExpanded ? 'rotate-0' : 'rotate-90'
                          }`}
                        />
                      </span>
                    </button>

                    {dashboardExpanded && (
                      <div className="mt-1 space-y-1 ps-3 border-s-2 border-white/20 ms-6">
                        {subTabs.map((sub) => {
                          const isSubActive =
                            isDashboardActive && activeRoute.subTab === sub.id;
                          const subLocked = isSectionLocked(sectionCfg, sub.id as AnalysisSectionId, isAdmin);
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() =>
                                handleSelect(
                                  !subLocked
                                    ? { view: 'dashboard', subTab: sub.id }
                                    : {
                                        view: 'admin-login',
                                        redirectTo: { view: 'dashboard', subTab: sub.id },
                                      },
                                )
                              }
                              className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 whitespace-nowrap ${
                                isSubActive
                                  ? 'bg-white text-[#0046FF] shadow-[0_6px_16px_rgba(0,0,0,0.16)]'
                                  : 'text-white/80 hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              <span className="truncate">{sectionLabel(sub.id, sub.label)}</span>
                              {subLocked && <Lock className="w-3.5 h-3.5 opacity-60 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              // Admin panel is reached from the top nav only — no separate sidebar entry.
              return null;
            })}

            {/* Daily plan — which agents each QA should evaluate today */}
            {/* Quality Manager's overview of every QA's plan — each QA sees their own plan inside the score sheet */}
            {/* the agent's own page */}
            {allow.me && user && (
              <button
                type="button"
                onClick={() => handleSelect({ view: 'me', agent: user.name })}
                className={`w-full min-h-[48px] flex items-center justify-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all duration-200 whitespace-nowrap ${
                  activeRoute.view === 'me' ? 'bg-white text-[#0046FF] shadow-[0_8px_20px_rgba(0,0,0,0.18)]' : 'text-white/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <UserRound className="w-5 h-5 shrink-0" />
                <span className="truncate">{tr('تقييماتي')}</span>
              </button>
            )}

            {allow.plan && isSectionVisible(sectionCfg, 'plan', isAdmin) && (() => {
              const locked = isSectionLocked(sectionCfg, 'plan', isAdmin);
              const isActive = activeRoute.view === 'plan';
              return (
                <div className="mt-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => handleSelect(locked ? { view: 'admin-login', redirectTo: { view: 'plan' } } : { view: 'plan' })}
                    className={`relative w-full min-h-[48px] flex items-center justify-center gap-3 px-10 py-3 rounded-2xl text-sm font-bold transition-all duration-200 whitespace-nowrap ${
                      isActive ? 'bg-white text-[#0046FF] shadow-[0_8px_20px_rgba(0,0,0,0.18)]' : 'text-white/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <CalendarCheck className="w-5 h-5 shrink-0" />
                    <span className="truncate">{sectionLabel('plan', 'خطة اليوم')}</span>
                    {locked && <Lock className="absolute end-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-70" />}
                  </button>
                </div>
              );
            })()}

            {/* Productivity section — QA evaluation time (same lock as the Analysis Dashboard) */}
            {allow.productivity && isSectionVisible(sectionCfg, 'productivity', isAdmin) && (() => {
              const locked = isSectionLocked(sectionCfg, 'productivity', isAdmin);
              const isActive = activeRoute.view === 'productivity';
              return (
                <div className="mt-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() =>
                      handleSelect(locked ? { view: 'admin-login', redirectTo: { view: 'productivity' } } : { view: 'productivity' })
                    }
                    className={`relative w-full min-h-[48px] flex items-center justify-center gap-3 px-10 py-3 rounded-2xl text-sm font-bold transition-all duration-200 whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-[#0046FF] shadow-[0_8px_20px_rgba(0,0,0,0.18)]'
                        : 'text-white/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Timer className="w-5 h-5 shrink-0" />
                    <span className="truncate">{sectionLabel('productivity', 'الإنتاجية')}</span>
                    {locked && <Lock className="absolute end-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-70" />}
                  </button>
                </div>
              );
            })()}
            {/* Coaching Tracking + KPIs */}
            {(allow.coaching || allow.kpis) && (
              <div className="mt-2 pt-2 border-t border-white/10 space-y-1">
                {(
                  [
                    ['coaching', 'Coaching Tracking', <HeartHandshake key="c" className="w-5 h-5 shrink-0" />, allow.coaching],
                    ['kpis', 'KPIs', <Target key="k" className="w-5 h-5 shrink-0" />, allow.kpis],
                  ] as const
                )
                  .filter((x) => x[3])
                  .map(([id, label, icon]) => {
                    const isActive = activeRoute.view === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSelect({ view: id })}
                        className={`relative w-full min-h-[48px] flex items-center justify-center gap-3 px-10 py-3 rounded-2xl text-sm font-bold transition-all duration-200 whitespace-nowrap ${
                          isActive ? 'bg-white text-[#0046FF] shadow-[0_8px_20px_rgba(0,0,0,0.18)]' : 'text-white/85 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {icon}
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
              </div>
            )}
          </nav>
        </div>

        {/* Bottom: who's signed in + ADMIN LOGIN / admin session */}
        <div className="p-4 border-t border-white/15 space-y-2">
          {user && !user.demo && (
            <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-white/10 text-white">
              <span className="w-9 h-9 shrink-0 rounded-full bg-white text-[#0046FF] flex items-center justify-center text-sm font-extrabold">{user.name.charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold truncate" dir="auto">{user.name}</div>
                <div className="text-[11px] opacity-80 truncate">{user.title || user.email}</div>
              </div>
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onCloseMobile();
                  }}
                  title={tr('تسجيل خروج من الحساب')}
                  aria-label={tr('تسجيل خروج من الحساب')}
                  className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl text-white/85 hover:bg-white/15 hover:text-white"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          {isAdmin ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-2xl bg-white/15 text-white">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">
                    {lang === 'en' ? 'Admin Active' : tr("وضع الإدارة مفعل")}
                  </div>
                  <div className="font-latin text-[11px] opacity-80 truncate">
                    {adminUsername}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onCloseMobile();
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-bold text-[#DC2626] bg-white hover:bg-rose-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{lang === 'en' ? 'Lock Admin Panel' : tr("قفل لوحة الإدارة")}</span>
              </button>
            </div>
          ) : !allow.admin ? null : (
            <button
              type="button"
              onClick={() => handleSelect({ view: 'admin-login' })}
              className={`w-full min-h-[48px] flex items-center justify-center gap-2.5 px-4 py-3 rounded-2xl font-latin text-xs font-extrabold tracking-wide transition-all duration-200 whitespace-nowrap ${
                activeRoute.view === 'admin-login'
                  ? 'bg-white text-[#0046FF]'
                  : 'bg-white/15 text-white hover:bg-white hover:text-[#0046FF]'
              }`}
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>ADMIN LOGIN</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
};
