import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  Menu,
  Moon,
  ChevronLeft,
  ChevronRight,
  Sliders,
  Sun,
} from 'lucide-react';
import { DEFAULT_APP_CONFIG, getAnalysisSections, isSectionLocked, isSectionVisible } from './config';
import {
  getTabCssVariables,
  type NavAnimationStyle,
  type NavTabKey,
} from './config/navThemes';
import {
  adminLogoutRequest,
  fetchSheetData,
} from './services/sheetService';
import type { AnalysisSectionId, AppConfig, CoachingCase, EvaluationSubmission, SessionUser } from './types';
import { CoachingView } from './components/CoachingView';
import { NotificationBell } from './components/NotificationBell';
import { buildNotifications, type NotifAction } from './utils/notifications';
import { KpisView } from './components/KpisView';
import { LoginScreen } from './components/LoginScreen';
import { acknowledgeCoaching, acknowledgeEvaluation, fetchMe, signOut, SignedOutError, type AuthMode } from './services/sheetService';
import { AdminLoginView } from './components/AdminLoginView';
import { AdminPanelView, type AdminTabId } from './components/AdminPanelView';
import { AnalysisDashboardView } from './components/AnalysisDashboardView';
import { FloatingCapsuleNav, type NavBarItem } from './components/nav/FloatingCapsuleNav';
import { ScoreSheetView } from './components/ScoreSheetView';
import { ProductivityView } from './components/ProductivityView';
import { DailyPlanView } from './components/DailyPlanView';
import { MyEvaluationsView } from './components/MyEvaluationsView';
import { Sidebar, type ActiveRoute } from './components/Sidebar';

import { getLang, setLang as applyLang, setRuntimeTranslations, tr } from './i18n';
export default function App() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [evaluations, setEvaluations] = useState<EvaluationSubmission[]>([]);
  // one bell only: header on desktop, top bar on phones (keeps the once-a-day toast single)
  const [isDesktop, setIsDesktop] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // Admin → Edit evaluations: the evaluation being corrected in the score sheet
  const [editingEval, setEditingEval] = useState<EvaluationSubmission | null>(null);
  const [adminReturnTab, setAdminReturnTab] = useState<AdminTabId | undefined>(undefined);
  const [coaching, setCoaching] = useState<CoachingCase[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());

  // Session stays in memory only
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string>('');

  const [activeRoute, setActiveRoute] = useState<ActiveRoute>({ view: 'score-sheet' });
  // signed-in person (Zoho). 'checking' until /api/me answers.
  const [me, setMe] = useState<SessionUser | null>(null);
  const [authPhase, setAuthPhase] = useState<'checking' | 'in' | 'out'>('checking');
  const [authMode, setAuthMode] = useState<AuthMode>('zoho');
  const [aiOn, setAiOn] = useState(false);
  const perms = me && !me.demo ? me.perms : null;
  const allow = useMemo(
    () => ({
      sheet: !perms || perms.evaluates,
      analysis: !perms || perms.analytics !== 'none',
      plan: !perms || perms.plan !== 'none',
      productivity: !perms || perms.productivity !== 'none',
      admin: !perms || perms.admin,
      me: Boolean(perms?.evaluated),
      coaching: !perms || (perms.coaching !== 'none' && !perms.evaluated),
      kpis: !perms || perms.productivity !== 'none',
    }),
    [perms],
  );
  // "ابدأ تقييم" from the daily plan opens the sheet with the agent + QA already picked
  const [sheetPrefill, setSheetPrefill] = useState<{ employee: string; evaluator: string; nonce: number } | undefined>(undefined);
  // notifications (bell): recomputed with the data and every minute (deadlines move)
  const [minuteTick, setMinuteTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setMinuteTick((x) => x + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Desktop sidebar hide/show — remembered per browser
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('engosoft-sidebar-collapsed') === '1';
    } catch {
      return false;
    }
  });
  // Desktop sidebar width — drag its inner edge to resize (double-click resets)
  const SIDEBAR_MIN = 220;
  const SIDEBAR_MAX = 420;
  const SIDEBAR_DEFAULT = 276;
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('engosoft-sidebar-width'));
      return v >= SIDEBAR_MIN && v <= SIDEBAR_MAX ? v : SIDEBAR_DEFAULT;
    } catch {
      return SIDEBAR_DEFAULT;
    }
  });
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const saveSidebarWidth = (w: number) => {
    try {
      localStorage.setItem('engosoft-sidebar-width', String(w));
    } catch {
      /* storage unavailable */
    }
  };
  const startSidebarResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setSidebarResizing(true);
    const rtlNow = document.documentElement.dir !== 'ltr';
    let last = sidebarWidth;
    const move = (ev: PointerEvent) => {
      const raw = rtlNow ? window.innerWidth - ev.clientX : ev.clientX;
      last = Math.round(Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, raw)));
      setSidebarWidth(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setSidebarResizing(false);
      saveSidebarWidth(last);
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const nudgeSidebar = (delta: number) =>
    setSidebarWidth((w) => {
      const next = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, w + delta));
      saveSidebarWidth(next);
      return next;
    });

  const toggleSidebar = () =>
    setSidebarCollapsed((prev) => {
      try {
        localStorage.setItem('engosoft-sidebar-collapsed', prev ? '0' : '1');
      } catch {
        /* storage unavailable */
      }
      return !prev;
    });
  const [navStyle, setNavStyle] = useState<NavAnimationStyle>('bubble-hop');
  const [headerHighlight, setHeaderHighlight] = useState(false);
  const desktopHeaderRef = useRef<HTMLDivElement | null>(null);

  const [lang, setLang] = useState<'ar' | 'en'>(getLang());
  const dir = lang === 'en' ? 'ltr' : 'rtl';

  const handleToggleLang = () => {
    const next = lang === 'ar' ? 'en' : 'ar';
    applyLang(next); // update tr() before the re-render
    setLang(next);
  };

  // Keep <html lang/dir> in sync (also applies the saved language on first load)
  useEffect(() => {
    applyLang(lang);
  }, [lang]);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [manualThemeSet, setManualThemeSet] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia || manualThemeSet) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setDarkMode(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [manualThemeSet]);

  const handleToggleDarkMode = () => {
    setManualThemeSet(true);
    setDarkMode((prev) => !prev);
  };

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setLoadError(null);
    try {
      const snapshot = await fetchSheetData();
      setConfig(snapshot.config);
      if (snapshot.config.systemTargets?.navStyle) {
        setNavStyle(snapshot.config.systemTargets.navStyle as NavAnimationStyle);
      }
      setEvaluations(snapshot.evaluations);
      setCoaching(snapshot.coaching || []);
      setLastUpdated(new Date());
    } catch (err: unknown) {
      if (err instanceof SignedOutError) {
        setMe(null);
        setAuthPhase('out');
        return;
      }
      setLoadError(
        err instanceof Error ? err.message : tr("تعذر تحميل البيانات من السيرفر."),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMe()
      .then(({ user, auth, ai }) => {
        setAuthMode(auth);
        setAiOn(ai);
        if (user) {
          setMe(user);
          setAuthPhase('in');
          loadData();
        } else {
          setAuthPhase('out');
        }
      })
      .catch(() => setAuthPhase('out'));
  }, [loadData]);

  // land on the first page this person may open (an agent → their own page)
  useEffect(() => {
    if (authPhase !== 'in' || !me) return;
    const v = activeRoute.view;
    const ok =
      (v === 'score-sheet' && (allow.sheet || (Boolean(editingEval) && Boolean(adminToken)))) ||
      (v === 'dashboard' && allow.analysis) ||
      (v === 'plan' && allow.plan) ||
      (v === 'productivity' && allow.productivity) ||
      (v === 'coaching' && allow.coaching) ||
      (v === 'kpis' && allow.kpis) ||
      ((v === 'admin-panel' || v === 'admin-login') && allow.admin) ||
      (v === 'me' && (allow.me || (allow.admin && Boolean(adminToken))));
    if (ok) return;
    if (allow.me) setActiveRoute({ view: 'me', agent: me.name });
    else if (allow.sheet) setActiveRoute({ view: 'score-sheet' });
    else if (allow.analysis) setActiveRoute({ view: 'dashboard', subTab: 'overview' });
    else if (allow.plan) setActiveRoute({ view: 'plan' });
    else if (allow.productivity) setActiveRoute({ view: 'productivity' });
    else if (allow.admin) setActiveRoute({ view: 'admin-login' });
  }, [authPhase, me, activeRoute.view, allow, adminToken, editingEval]);

  const notifications = useMemo(
    () => buildNotifications(config, evaluations, coaching, me),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config, evaluations, coaching, me, minuteTick],
  );
  const handleNotifAction = (a: NotifAction) => {
    if (a.type === 'start' && me) {
      setSheetPrefill({ employee: a.agent, evaluator: me.name, nonce: Date.now() });
      setActiveRoute({ view: 'score-sheet' });
    } else if (a.type === 'coaching') setActiveRoute({ view: 'coaching' });
    else if (a.type === 'me' && me) setActiveRoute({ view: 'me', agent: me.name });
    else if (a.type === 'plan') setActiveRoute({ view: 'plan' });
    else if (a.type === 'kpis') setActiveRoute({ view: 'kpis' });
  };

  const handleSignOut = async () => {
    if (adminToken) adminLogoutRequest(adminToken);
    setAdminToken(null);
    await signOut();
    setMe(null);
    setAuthPhase('out');
    setActiveRoute({ view: 'score-sheet' });
  };

  // Score sheet: pick up admin changes and colleagues' evaluations on its own (same interval as the
  // analysis), but never while an evaluation is open, so its criteria can't change mid-evaluation.
  const [sheetBusy, setSheetBusy] = useState(false);
  useEffect(() => {
    if (activeRoute.view !== 'score-sheet' || sheetBusy) return;
    if (config.systemTargets.autoRefreshEnabled === false) return;
    const sec = Math.max(15, config.systemTargets.autoRefreshSec ?? 30);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData({ silent: true }).catch(() => {});
    }, sec * 1000);
    return () => window.clearInterval(t);
  }, [activeRoute.view, sheetBusy, config.systemTargets.autoRefreshEnabled, config.systemTargets.autoRefreshSec, loadData]);

  // Admin-entered English texts for attributes → used by tr() in English mode
  useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of config.criteria) {
      if (c.nameEn?.trim()) map[c.name] = c.nameEn.trim();
      if (c.sectionEn?.trim()) map[c.section] = c.sectionEn.trim();
      if (c.passDefinitionEn?.trim()) map[c.passDefinition] = c.passDefinitionEn.trim();
      for (const [ar, en] of Object.entries(c.errorReasonsEn || {})) {
        if (en?.trim()) map[ar] = en.trim();
      }
    }
    setRuntimeTranslations(map);
  }, [config.criteria]);

  const dashboardTab = useMemo(
    () => config.tabs.find((t) => t.id === 'dashboard'),
    [config.tabs],
  );
  const isDashboardLocked = Boolean(dashboardTab?.requiresAdmin && !adminToken);

  const handleNavigate = (route: ActiveRoute) => {
    if (editingEval) setEditingEval(null);
    if (route.view === 'admin-panel' && !adminToken) {
      setActiveRoute({ view: 'admin-login', redirectTo: route });
      return;
    }
    const locked =
      route.view === 'productivity' || route.view === 'plan'
        ? isSectionLocked(config, route.view, Boolean(adminToken))
        : route.view === 'dashboard'
          ? isSectionLocked(config, route.subTab as AnalysisSectionId, Boolean(adminToken))
          : false;
    if (locked) {
      setActiveRoute({ view: 'admin-login', redirectTo: route });
      return;
    }
    setActiveRoute(route);
  };

  const handleSelectNavTab = (tabId: NavTabKey) => {
    if (tabId === 'score-sheet') {
      handleNavigate({ view: 'score-sheet' });
    } else if (tabId === 'dashboard') {
      const firstVisible =
        (['overview', 'agents', 'teams', 'errors', 'pareto', 'comments'] as const).find((id) => isSectionVisible(config, id, Boolean(adminToken))) ||
        'overview';
      handleNavigate({ view: 'dashboard', subTab: firstVisible });
    } else if (tabId === 'admin-panel') {
      handleNavigate({ view: 'admin-panel' });
    }
  };

  const handleLoginSuccess = (token: string, username: string) => {
    setAdminToken(token);
    setAdminUsername(username);
    if (activeRoute.view === 'admin-login' && activeRoute.redirectTo) {
      setActiveRoute(activeRoute.redirectTo);
    } else {
      setActiveRoute({ view: 'admin-panel' });
    }
  };

  const handleLogout = () => {
    if (adminToken) {
      adminLogoutRequest(adminToken);
    }
    setAdminToken(null);
    setAdminUsername('');
    setActiveRoute({ view: 'score-sheet' });
  };

  const handleEvaluationSubmitted = (submission: EvaluationSubmission) => {
    setEvaluations((prev) => [submission, ...prev.filter((e) => e.id !== submission.id)]);
    setLastUpdated(new Date());
    loadData({ silent: true }).catch(() => {}); // a failed call may have opened a coaching case
  };

  const handleHighlightHeader = () => {
    desktopHeaderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHeaderHighlight(true);
    window.setTimeout(() => setHeaderHighlight(false), 1200);
  };

  const currentNavTabId: NavTabKey =
    activeRoute.view === 'dashboard' || activeRoute.view === 'productivity'
      ? 'dashboard'
      : activeRoute.view === 'admin-panel'
        ? 'admin-panel'
        : 'score-sheet';

  const tabThemeVars = useMemo(() => getTabCssVariables(currentNavTabId), [currentNavTabId]);

  const navItems: NavBarItem[] = useMemo(() => {
    const scoreTab = config.tabs.find((t) => t.id === 'score-sheet');
    const items: NavBarItem[] = [];

    if ((scoreTab?.visible !== false || adminToken) && allow.sheet) {
      items.push({
        id: 'score-sheet',
        label: lang === 'en' ? 'Score Sheet' : (scoreTab?.label || tr("شيت التقييم")),
        icon: <ClipboardCheck className="w-4 h-4" />,
      });
    }

    if ((dashboardTab?.visible !== false || adminToken) && allow.analysis) {
      items.push({
        id: 'dashboard',
        label: lang === 'en' ? 'Analysis' : (dashboardTab?.label || tr("لوحة التحليل")),
        icon: <BarChart3 className="w-4 h-4" />,
        locked: isDashboardLocked,
      });
    }

    if (allow.admin) items.push({
      id: 'admin-panel',
      label: (() => {
        const custom = config.tabs.find((t) => t.id === 'admin-panel')?.label?.trim();
        // the old default name was «لوحة التحكم»; it now shows as «لوحة الإدارة»
        if (!custom || custom === 'لوحة التحكم' || custom === 'لوحة الإدارة') return lang === 'en' ? 'Admin Panel' : tr("لوحة الإدارة");
        return custom;
      })(),
      icon: <Sliders className="w-4 h-4" />,
      locked: !adminToken,
    });

    return items;
  }, [adminToken, config.tabs, dashboardTab, isDashboardLocked, lang, allow]);

  if (authPhase === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EEF0FA] dark:bg-[#0D1220]">
        <div className="w-10 h-10 rounded-full border-4 border-[#0046FF]/20 border-t-[#0046FF] animate-spin" aria-label={tr('جاري التحميل')} />
      </div>
    );
  }
  if (authPhase === 'out') {
    return (
      <LoginScreen
        mode={authMode}
        onSignedIn={(u) => {
          setMe(u);
          setAuthPhase('in');
          loadData();
        }}
      />
    );
  }

  // Standalone full-screen Admin Control Password Gate
  if (activeRoute.view === 'admin-login') {
    return (
      <AdminLoginView
        initialTheme={config.systemTargets.gateTheme || 'padlock'}
        initialSoundEnabled={config.soundSettings.enabled}
        darkMode={darkMode}
        onToggleDarkMode={handleToggleDarkMode}
        onSuccess={handleLoginSuccess}
        onCancel={() => setActiveRoute({ view: 'score-sheet' })}
      />
    );
  }

  const mobileTitle =
    activeRoute.view === 'score-sheet'
      ? tr("شيت التقييم")
      : activeRoute.view === 'dashboard'
        ? tr("لوحة التحليل")
        : activeRoute.view === 'productivity'
        ? tr('الإنتاجية')
        : activeRoute.view === 'plan'
        ? tr('خطة اليوم')
        : activeRoute.view === 'me'
        ? tr('تقييماتي')
        : tr("لوحة التحكم");

  return (
    <div
      style={tabThemeVars}
      className="min-h-screen flex flex-col lg:flex-row bg-[#EEF0FA] dark:bg-[#0D1220] text-[#0F172A] dark:text-slate-100 relative transition-colors duration-300"
    >
      {/* Dynamic Per-Tab Background Aura */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[340px] opacity-80 dark:opacity-45 transition-all duration-500"
        style={{
          background:
            'radial-gradient(ellipse 75% 60% at 45% -10%, var(--tab-color-soft), transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Mobile Top Bar */}
      <header className="no-print lg:hidden sticky top-0 z-30 h-14 bg-white/90 dark:bg-[#161C2E]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#0F172A] dark:text-white hover:bg-[#EEF0FA] dark:hover:bg-slate-800"
          aria-label={tr("فتح القائمة")}
        >
          <Menu className="w-6 h-6" />
        </button>

        <span className="text-sm font-extrabold truncate" style={{ color: 'var(--tab-color)' }}>
          {mobileTitle}
        </span>

        <div className="flex items-center">
        {me && !me.demo && !isDesktop && (
          <NotificationBell items={notifications} userKey={me.email || me.name} userName={me.name} onAction={handleNotifAction} />
        )}
        <button
          type="button"
          onClick={handleToggleDarkMode}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-amber-300"
          aria-label={tr("تبديل الوضع الليلي")}
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        </div>
      </header>

      {/* Sidebar */}
      <Sidebar
        tabs={config.tabs}
        analysisSections={config.analysisSections}
        activeRoute={activeRoute}
        isAdmin={Boolean(adminToken)}
        adminUsername={adminUsername}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        lang={lang}
        collapsed={sidebarCollapsed}
        width={sidebarWidth}
        resizing={sidebarResizing}
        user={me}
        onSignOut={handleSignOut}
      />

      {/* Desktop: drag the sidebar's inner edge to resize it */}
      {!sidebarCollapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={tr("تغيير عرض القائمة الجانبية")}
          aria-valuemin={SIDEBAR_MIN}
          aria-valuemax={SIDEBAR_MAX}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          title={tr("اسحب لتغيير العرض · دبل كليك يرجّعه للأصل")}
          onPointerDown={startSidebarResize}
          onDoubleClick={() => {
            setSidebarWidth(SIDEBAR_DEFAULT);
            saveSidebarWidth(SIDEBAR_DEFAULT);
          }}
          onKeyDown={(e) => {
            const grow = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
            const shrink = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
            if (e.key === grow) nudgeSidebar(16);
            if (e.key === shrink) nudgeSidebar(-16);
          }}
          style={{ [dir === 'rtl' ? 'right' : 'left']: sidebarWidth - 4 }}
          className={`no-print hidden lg:block fixed inset-y-0 z-[54] w-2 cursor-col-resize group focus-visible:outline-none`}
        >
          <span
            className={`absolute inset-y-0 left-1/2 -translate-x-1/2 w-[3px] rounded-full transition-colors ${
              sidebarResizing ? 'bg-white/90' : 'bg-transparent group-hover:bg-white/60 group-focus-visible:bg-white/80'
            }`}
          />
        </div>
      )}

      {/* Desktop sidebar handle: sits on the sidebar's edge; when hidden it becomes a tab on the screen edge */}
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={sidebarCollapsed ? tr("إظهار القائمة الجانبية") : tr("إخفاء القائمة الجانبية")}
        aria-expanded={!sidebarCollapsed}
        title={sidebarCollapsed ? tr("إظهار القائمة الجانبية") : tr("إخفاء القائمة الجانبية")}
        style={{ [dir === 'rtl' ? 'right' : 'left']: sidebarCollapsed ? 0 : sidebarWidth - 14 }}
        className={`no-print hidden lg:flex fixed top-[122px] z-[55] items-center justify-center ${sidebarResizing ? '' : 'transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]'} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0046FF] ${
          sidebarCollapsed
            ? `w-8 h-12 bg-[#0046FF] text-white shadow-[0_6px_18px_rgba(0,70,255,0.35)] hover:w-10 ${dir === 'rtl' ? 'rounded-l-xl' : 'rounded-r-xl'}`
            : 'w-7 h-7 rounded-full bg-white text-[#0046FF] border border-[#0046FF]/20 shadow-[0_4px_12px_rgba(15,23,42,0.18)] hover:scale-110'
        }`}
      >
        {(dir === 'rtl') !== sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
      </button>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-28 lg:pb-10 max-w-[1380px] w-full mx-auto">
        {/* Desktop Inline Floating Capsule Navbar Header */}
        <div
          ref={desktopHeaderRef}
          className={`no-print hidden lg:flex items-center justify-center relative gap-4 mb-7 rounded-3xl transition-all duration-300 ${
            headerHighlight ? 'ring-2 ring-offset-4 ring-[var(--tab-color)]' : ''
          }`}
        >
          <div className="flex-1 flex justify-center">
            {navItems.length > 1 && <FloatingCapsuleNav
              items={navItems}
              activeId={currentNavTabId}
              styleMode={navStyle}
              dir={dir}
              onSelect={handleSelectNavTab}
              variant="header"
            />}
          </div>

          <div className="absolute left-0 flex items-center gap-2 shrink-0">
            {me && !me.demo && isDesktop && (
              <NotificationBell
                items={notifications}
                userKey={me.email || me.name}
                userName={me.name}
                onAction={handleNotifAction}
              />
            )}
            <button
              type="button"
              onClick={handleToggleLang}
              className="min-w-[40px] min-h-[40px] px-3 flex items-center justify-center rounded-2xl bg-white/90 dark:bg-[#171E31] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-extrabold shadow-xs hover:shadow transition-all"
              title={lang === 'ar' ? 'Switch to English' : tr("التحويل للعربية")}
            >
              {lang === 'ar' ? 'EN' : tr("عربي")}
            </button>

            <button
              type="button"
              onClick={handleToggleDarkMode}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-2xl bg-white/90 dark:bg-[#171E31] border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-amber-300 shadow-xs hover:shadow transition-all"
              aria-label={darkMode ? tr("الوضع النهاري") : tr("الوضع الليلي")}
              title={darkMode ? tr("الوضع النهاري") : tr("الوضع الليلي")}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {loadError && (
          <div className="mb-5 p-4 rounded-2xl bg-[#FDECEC] dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex flex-wrap items-center justify-between gap-3 text-sm font-bold text-[#DC2626] dark:text-rose-300">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => loadData()}
              className="px-4 py-1.5 rounded-xl bg-[#DC2626] text-white text-xs font-bold"
            >
              {tr("إعادة المحاولة")}
            </button>
          </div>
        )}

        {activeRoute.view === 'score-sheet' && (
          <ScoreSheetView
            key={editingEval ? `edit-${editingEval.id}` : 'new'}
            config={config}
            lang={lang}
            evaluations={evaluations}
            onSubmitted={handleEvaluationSubmitted}
            prefill={sheetPrefill}
            onPrefillConsumed={() => setSheetPrefill(undefined)}
            onOpenChange={setSheetBusy}
            user={me}
            aiEnabled={aiOn}
            editing={adminToken ? editingEval : null}
            adminToken={adminToken || ''}
            onEditDone={() => {
              setEditingEval(null);
              setAdminReturnTab('edit-evaluations');
              setActiveRoute({ view: 'admin-panel' });
            }}
          />
        )}

        {activeRoute.view === 'dashboard' &&
          !isSectionLocked(config, activeRoute.subTab as AnalysisSectionId, Boolean(adminToken)) && (
          <AnalysisDashboardView
            subTab={activeRoute.subTab}
            config={config}
            evaluations={evaluations}
            lastUpdated={lastUpdated}
            loading={loading}
            darkMode={darkMode}
            onToggleDarkMode={handleToggleDarkMode}
            onRefresh={loadData}
            onGoToScoreSheet={() => setActiveRoute({ view: 'score-sheet' })}
          />
        )}

        {activeRoute.view === 'me' && (allow.me && me && activeRoute.agent === me.name ? (
          <MyEvaluationsView
            config={config}
            evaluations={evaluations}
            agentName={me.name}
            coaching={coaching}
            onAcknowledgeCoaching={async (id) => {
              try {
                const c = await acknowledgeCoaching(id);
                setCoaching((prev) => prev.map((x) => (x.id === id ? c : x)));
              } catch (err) {
                setLoadError(err instanceof Error ? err.message : String(err));
              }
            }}
            onAcknowledge={async (id) => {
              try {
                const ev = await acknowledgeEvaluation(id);
                setEvaluations((prev) => prev.map((e) => (e.id === id ? ev : e)));
              } catch (err) {
                setLoadError(err instanceof Error ? err.message : String(err));
              }
            }}
          />
        ) : adminToken ? (
          <MyEvaluationsView
            config={config}
            evaluations={evaluations}
            agentName={activeRoute.agent}
            coaching={coaching}
            preview
            onExitPreview={() => setActiveRoute({ view: 'admin-panel' })}
          />
        ) : null)}

        {activeRoute.view === 'plan' && !isSectionLocked(config, 'plan', Boolean(adminToken)) && (
          <DailyPlanView
            config={config}
            evaluations={evaluations}
            onlyQa={perms && perms.plan === 'self' && me ? me.name : undefined}
            title={getAnalysisSections(config).find((s) => s.id === 'plan')?.label?.trim() ? tr(getAnalysisSections(config).find((s) => s.id === 'plan')!.label!.trim()) : undefined}
            onStart={(employee, evaluator) => {
              setSheetPrefill({ employee, evaluator, nonce: Date.now() });
              setActiveRoute({ view: 'score-sheet' });
            }}
          />
        )}

        {activeRoute.view === 'coaching' && allow.coaching && (
          <CoachingView
            config={config}
            evaluations={evaluations}
            cases={coaching}
            user={me}
            onChanged={(c) => setCoaching((prev) => prev.map((x) => (x.id === c.id ? c : x)))}
          />
        )}

        {activeRoute.view === 'kpis' && allow.kpis && (
          <KpisView
            config={config}
            evaluations={evaluations}
            cases={coaching}
            onlyQa={perms && perms.productivity === 'self' && me ? me.name : undefined}
            canShare={Boolean(me?.perms.owner)}
          />
        )}

        {activeRoute.view === 'productivity' && !isSectionLocked(config, 'productivity', Boolean(adminToken)) && (
          <ProductivityView
            config={perms && perms.productivity === 'self' && me ? { ...config, qaMembers: config.qaMembers.filter((q) => q.name === me.name) } : config}
            evaluations={perms && perms.productivity === 'self' && me ? evaluations.filter((e) => e.evaluator === me.name) : evaluations}
          />
        )}

        {activeRoute.view === 'admin-panel' && adminToken && (
          <AdminPanelView
            config={config}
            evaluations={evaluations}
            adminToken={adminToken}
            darkMode={darkMode}
            currentNavStyle={navStyle}
            onApplyNavStyle={(next) => {
              setNavStyle(next);
              setConfig((prev) => ({
                ...prev,
                systemTargets: { ...prev.systemTargets, navStyle: next },
              }));
            }}
            onHighlightHeader={handleHighlightHeader}
            initialTab={adminReturnTab}
            onEditEvaluation={(ev) => {
              setEditingEval(ev);
              setActiveRoute({ view: 'score-sheet' });
            }}
            onConfigSaved={(nextConfig) => {
              setConfig(nextConfig);
              loadData().catch(() => {}); // evaluations may have been stamped with their team
              if (nextConfig.systemTargets?.navStyle) {
                setNavStyle(nextConfig.systemTargets.navStyle as NavAnimationStyle);
              }
            }}
            onEvaluationsImported={loadData}
            onLogout={handleLogout}
            onPreviewEmployee={(name) => setActiveRoute({ view: 'me', agent: name })}
          />
        )}
      </main>

      {/* Mobile Floating Bottom Dock Pill */}
      {navItems.length > 1 && <div className="no-print lg:hidden fixed bottom-3 inset-x-3 z-40 pointer-events-none">
        <div className="pointer-events-auto">
          <FloatingCapsuleNav
            items={navItems}
            activeId={currentNavTabId}
            styleMode={navStyle}
            dir={dir}
            onSelect={handleSelectNavTab}
            variant="dock"
          />
        </div>
      </div>}
    </div>
  );
}
