import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Languages,
  Layers,
  Play,
  Sliders,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  getTabCssVariables,
  NAV_ANIMATION_STYLES,
  TAB_THEMES,
  type NavAnimationStyle,
  type NavTabKey,
} from '../../config/navThemes';
import { FloatingCapsuleNav, type NavBarItem } from './FloatingCapsuleNav';

import { getLang, tr } from '../../i18n';
interface NavPlaygroundViewProps {
  currentHeaderStyle: NavAnimationStyle;
  isAdminUnlocked: boolean;
  onApplyStyleToHeader: (style: NavAnimationStyle) => void;
  onHighlightHeader: () => void;
}

const MiniStyleIllustration: React.FC<{ styleId: NavAnimationStyle; active: boolean }> = ({
  styleId,
  active,
}) => {
  const accent = active ? 'var(--tab-color)' : '#2563EB';
  return (
    <div className="w-16 h-11 rounded-xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shrink-0 overflow-hidden relative">
      {styleId === 'bubble-hop' && (
        <div className="relative flex items-end gap-1.5">
          <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" />
          <span
            className="w-4 h-4 rounded-full -translate-y-2 shadow-sm"
            style={{ background: accent }}
          />
          <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>
      )}
      {styleId === 'gooey-drop' && (
        <svg viewBox="0 0 56 30" className="w-12 h-7">
          <circle cx="19" cy="15" r="7" fill={accent} />
          <path d="M23 11 Q28 14 33 12 L33 18 Q28 16 23 19 Z" fill={accent} opacity="0.8" />
          <circle cx="36" cy="15" r="5" fill={accent} />
        </svg>
      )}
      {styleId === 'morph-notch' && (
        <svg viewBox="0 0 56 30" className="w-12 h-7">
          <circle cx="28" cy="9" r="5" fill={accent} />
          <path
            d="M4 15 L18 15 C22 15 23 22 28 22 C33 22 34 15 38 15 L52 15 L52 26 L4 26 Z"
            fill="#94A3B8"
            opacity="0.45"
          />
        </svg>
      )}
      {styleId === 'mac-dock' && (
        <div className="flex items-end gap-1">
          <span className="w-2 h-2 rounded bg-slate-400/60" />
          <span className="w-2.5 h-2.5 rounded bg-slate-400/80 -translate-y-0.5" />
          <span className="w-3.5 h-3.5 rounded -translate-y-1.5" style={{ background: accent }} />
          <span className="w-2.5 h-2.5 rounded bg-slate-400/80 -translate-y-0.5" />
        </div>
      )}
      {styleId === 'trampoline-arc' && (
        <svg viewBox="0 0 56 30" className="w-12 h-7">
          <path
            d="M12 22 Q28 3 44 22"
            fill="none"
            stroke={accent}
            strokeWidth="2"
            strokeDasharray="3 2"
          />
          <circle cx="28" cy="10" r="4.5" fill={accent} />
        </svg>
      )}
      {styleId === 'coin-flip-3d' && (
        <div
          className="w-6 h-6 rounded-full border-2 border-white shadow-sm flex items-center justify-center text-[9px] font-extrabold text-white"
          style={{
            background: accent,
            transform: 'perspective(60px) rotateY(28deg)',
          }}
        >
          3D
        </div>
      )}
      {styleId === 'elastic-worm' && (
        <div className="flex items-center">
          <div className="w-9 h-4 rounded-full" style={{ background: accent }} />
        </div>
      )}
      {styleId === 'spotlight-island' && (
        <div className="w-12 h-7 rounded-lg bg-[#0B1120] flex flex-col items-center pt-1">
          <div className="w-5 h-0.5 rounded-full" style={{ background: accent }} />
          <div
            className="w-7 h-5 opacity-60"
            style={{
              clipPath: 'polygon(20% 0%, 80% 0%, 100% 100%, 0% 100%)',
              background: `linear-gradient(180deg, ${accent}, transparent)`,
            }}
          />
        </div>
      )}
    </div>
  );
};

export const NavPlaygroundView: React.FC<NavPlaygroundViewProps> = ({
  currentHeaderStyle,
  isAdminUnlocked,
  onApplyStyleToHeader,
  onHighlightHeader,
}) => {
  const [previewTab, setPreviewTab] = useState<NavTabKey>('nav-playground');
  const [previewStyle, setPreviewStyle] = useState<NavAnimationStyle>(currentHeaderStyle);
  const [autoCycle, setAutoCycle] = useState(false);
  const [sandboxDir, setSandboxDir] = useState<'rtl' | 'ltr'>('rtl');

  useEffect(() => {
    setPreviewStyle(currentHeaderStyle);
  }, [currentHeaderStyle]);

  useEffect(() => {
    if (!autoCycle) return;
    const order: NavTabKey[] = ['score-sheet', 'dashboard', 'nav-playground', 'admin-panel'];
    const timer = window.setInterval(() => {
      setPreviewTab((prev) => {
        const idx = order.indexOf(prev);
        return order[(idx + 1) % order.length];
      });
    }, 1250);
    return () => window.clearInterval(timer);
  }, [autoCycle]);

  const sandboxItems: NavBarItem[] = [
    {
      id: 'score-sheet',
      label: sandboxDir === 'rtl' ? tr("شيت التقييم") : 'Score Sheet',
      icon: <ClipboardCheck className="w-4 h-4" />,
    },
    {
      id: 'dashboard',
      label: sandboxDir === 'rtl' ? tr("لوحة التحليل") : 'Analysis',
      icon: <BarChart3 className="w-4 h-4" />,
      locked: !isAdminUnlocked,
    },
    {
      id: 'nav-playground',
      label: sandboxDir === 'rtl' ? tr("استوديو الحركات") : 'Style Studio',
      icon: <Layers className="w-4 h-4" />,
    },
    {
      id: 'admin-panel',
      label: sandboxDir === 'rtl' ? tr("لوحة الإدارة") : 'Admin Panel',
      icon: <Sliders className="w-4 h-4" />,
      locked: !isAdminUnlocked,
    },
  ];

  const activeTheme = TAB_THEMES[previewTab];
  const cssVars = getTabCssVariables(previewTab);

  return (
    <div style={cssVars} className="space-y-6 animate-pop-in">
      {/* Live Sandbox Banner */}
      <section
        className="rounded-3xl p-6 md:p-8 border border-slate-200/80 dark:border-slate-800 shadow-[0_12px_34px_rgba(20,29,64,0.06)] transition-all duration-300 relative overflow-hidden"
        style={{
          background: `linear-gradient(135deg, var(--tab-tint) 0%, rgba(255,255,255,0.92) 55%, var(--tab-color-soft) 100%)`,
        }}
      >
        <div className="dark:bg-[#171E31]/80 dark:p-6 dark:-m-6 dark:md:p-8 dark:md:-m-8 rounded-3xl">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold" style={{ color: 'var(--tab-color)' }}>
                <Sparkles className="w-4 h-4" />
                <span>{tr("مختبر تجربة الحركات والألوان الديناميكية")}</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-[#0F172A] dark:text-white mt-1">
                {tr("استوديو التبويبات والحركات التفاعلية")}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                {tr("جرّب الـ 8 أنماط حركة وشاهد تغير الهوية اللونية لكل تبويب (")}{getLang() === 'en' ? activeTheme.labelEn : activeTheme.labelAr}:{' '}
                <span className="font-num font-bold" dir="ltr">
                  {activeTheme.color} → {activeTheme.colorDark}
                </span>
                ).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSandboxDir((d) => (d === 'rtl' ? 'ltr' : 'rtl'))}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                <Languages className="w-4 h-4" />
                <span className="font-latin">{sandboxDir.toUpperCase()}</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoCycle((prev) => !prev)}
                className={`min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-extrabold transition-all ${
                  autoCycle
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-200 dark:border-slate-700'
                }`}
              >
                {autoCycle ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{autoCycle ? tr("إيقاف التبديل التلقائي") : tr("تبديل تلقائي (Auto-Cycle)")}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onApplyStyleToHeader(previewStyle);
                  onHighlightHeader();
                }}
                style={{ background: 'var(--tab-grad)' }}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-white text-xs font-extrabold shadow-md hover:brightness-105 transition-all"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{tr("تطبيق ومعاينة في الهيدر")}</span>
              </button>
            </div>
          </div>

          {/* Interactive Embedded Floating Navbar Sandbox */}
          <div className="py-5 px-3 sm:px-6 rounded-2xl bg-white/75 dark:bg-slate-900/75 border border-slate-200/60 dark:border-slate-700/60 flex flex-col items-center justify-center gap-4">
            <FloatingCapsuleNav
              items={sandboxItems}
              activeId={previewTab}
              styleMode={previewStyle}
              dir={sandboxDir}
              onSelect={(id) => {
                setAutoCycle(false);
                setPreviewTab(id);
              }}
              variant="sandbox"
            />
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span>{tr("النمط المعروض:")}</span>
              <span className="font-num text-[#0F172A] dark:text-white" dir="ltr">
                {previewStyle}
              </span>
              <span aria-hidden="true">·</span>
              <span>{tr("التبويب النشط:")}</span>
              <span style={{ color: 'var(--tab-color)' }}>{getLang() === 'en' ? activeTheme.labelEn : activeTheme.labelAr}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2-Column Grid of 8 Selectable Style Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {NAV_ANIMATION_STYLES.map((styleMeta) => {
          const isHeaderActive = currentHeaderStyle === styleMeta.id;
          const isPreviewActive = previewStyle === styleMeta.id;

          return (
            <button
              key={styleMeta.id}
              type="button"
              onClick={() => {
                setPreviewStyle(styleMeta.id);
                onApplyStyleToHeader(styleMeta.id);
              }}
              className={`text-right rounded-3xl p-5 border transition-all duration-200 flex items-center gap-4 cursor-pointer ${
                isHeaderActive || isPreviewActive
                  ? 'bg-white dark:bg-[#171E31] shadow-[0_14px_34px_rgba(20,29,64,0.08)]'
                  : 'bg-white/85 dark:bg-[#171E31]/80 border-slate-200/80 dark:border-slate-800 hover:bg-white dark:hover:bg-[#171E31] hover:shadow-md'
              }`}
              style={
                isHeaderActive || isPreviewActive
                  ? { borderColor: 'var(--tab-color)' }
                  : undefined
              }
            >
              <MiniStyleIllustration styleId={styleMeta.id} active={isHeaderActive || isPreviewActive} />

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-white truncate">
                    {getLang() === 'en' ? styleMeta.titleEn : styleMeta.titleAr}
                  </h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold whitespace-nowrap shrink-0 ${
                      isHeaderActive
                        ? 'text-white'
                        : 'bg-[#EEF0FA] dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                    style={isHeaderActive ? { background: 'var(--tab-grad)' } : undefined}
                  >
                    {isHeaderActive ? tr("مفعّل") : tr("جرّب واستخدم")}
                  </span>
                </div>
                <div className="font-num text-[11px] font-bold text-slate-400 mt-0.5" dir="ltr">
                  {styleMeta.titleEn} · {styleMeta.subtitle}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {getLang() === 'en' ? styleMeta.descriptionEn : styleMeta.descriptionAr}
                </p>
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
};
