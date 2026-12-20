import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Droplets,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GateTheme } from '../../types';
import { playGateSound } from '../../utils/gateAudio';
import { CombinationPadlock3D, type GateStatus } from './CombinationPadlock3D';
import { LiquidGlassOrb } from './LiquidGlassOrb';

import { getLang, tr } from '../../i18n';
interface LockScreenStudioViewProps {
  selectedTheme: GateTheme;
  soundEnabled: boolean;
  appDarkMode: boolean;
  onSelectTheme: (theme: GateTheme) => void;
  onSaveNow?: (theme: GateTheme) => Promise<void>;
  saving?: boolean;
}

const THEME_OPTIONS: Array<{
  id: GateTheme;
  titleAr: string;
  titleEn: string;
  badge: string;
  description: string;
  highlights: string[];
}> = [
  {
    id: 'padlock',
    titleAr: 'قفل الأرقام ثلاثي الأبعاد',
    titleEn: '3D Combination Padlock',
    badge: '3D Physics',
    description:
      'قفل معدني ثلاثي الأبعاد يميل مع حركة الماوس، مع 6 عجلات أرقام تدور وتتشوش أثناء الكتابة وتقفز لأعلى مع احتفال عند الفتح.',
    highlights: ['ميلان ثلاثي الأبعاد بالماوس', '6 عجلات ميكانيكية متحركة', 'فتح القفل مع كونفيتي'],
  },
  {
    id: 'orb',
    titleAr: 'الكرة الزجاجية السائلة',
    titleEn: 'Liquid Glass Orb',
    badge: 'Fluid Canvas',
    description:
      'كرة زجاجية تفاعلية يرتفع بداخلها السائل والأمواج والفقاعات مع كل حرف، وتتحول لدوامة خضراء عند النجاح أو تتشقق عند الخطأ.',
    highlights: ['فيزياء أمواج وفقاعات حية', 'نسبة امتلاء تتصاعد بالكتابة', 'تشقق زجاجي عند الخطأ'],
  },
];

export const LockScreenStudioView: React.FC<LockScreenStudioViewProps> = ({
  selectedTheme,
  soundEnabled,
  appDarkMode,
  onSelectTheme,
  onSaveNow,
  saving = false,
}) => {
  const [previewTheme, setPreviewTheme] = useState<GateTheme>(selectedTheme);
  const [previewDark, setPreviewDark] = useState<boolean>(appDarkMode);
  const [previewSound, setPreviewSound] = useState<boolean>(soundEnabled);
  const [previewPassword, setPreviewPassword] = useState<string>('');
  const [showPreviewPassword, setShowPreviewPassword] = useState<boolean>(false);
  const [previewStatus, setPreviewStatus] = useState<GateStatus>('idle');
  const [redFlash, setRedFlash] = useState<boolean>(false);

  const stageCardRef = useRef<HTMLDivElement | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPreviewTheme(selectedTheme);
  }, [selectedTheme]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const clearPendingReset = () => {
    if (resetTimerRef.current) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  };

  const handleChooseTheme = (theme: GateTheme) => {
    clearPendingReset();
    setPreviewTheme(theme);
    setPreviewStatus('idle');
    setPreviewPassword('');
    onSelectTheme(theme);
    playGateSound('tick', previewSound);
  };

  const handlePreviewInputChange = (raw: string) => {
    clearPendingReset();
    const val = raw.replace(/\D/g, '').slice(0, 6);
    const prevLen = previewPassword.length;
    setPreviewPassword(val);
    setPreviewStatus(val.length > 0 ? 'typing' : 'idle');

    if (val.length > prevLen) {
      playGateSound(previewTheme === 'orb' ? 'splash' : 'tick', previewSound);
    } else if (val.length < prevLen) {
      playGateSound('backspace', previewSound);
    }
  };

  const handleSimulateTypingStep = () => {
    clearPendingReset();
    const next = previewPassword.length >= 6 ? '1' : `${previewPassword}${(previewPassword.length + 1) % 10}`;
    setPreviewPassword(next);
    setPreviewStatus('typing');
    playGateSound(previewTheme === 'orb' ? 'splash' : 'tick', previewSound);
  };

  const handleSimulateSuccess = () => {
    clearPendingReset();
    if (previewPassword.length < 4) {
      setPreviewPassword('••••••');
    }
    setPreviewStatus('success');
    playGateSound('unlock', previewSound);
    resetTimerRef.current = window.setTimeout(() => {
      setPreviewStatus('idle');
      setPreviewPassword('');
    }, 2400);
  };

  const handleSimulateError = () => {
    clearPendingReset();
    if (previewPassword.length === 0) {
      setPreviewPassword('1234');
    }
    setPreviewStatus('error');
    playGateSound(previewTheme === 'orb' ? 'shatter' : 'clank', previewSound);

    if (previewTheme === 'orb') {
      window.setTimeout(() => setRedFlash(true), 190);
      window.setTimeout(() => setRedFlash(false), 560);
    }

    resetTimerRef.current = window.setTimeout(
      () => {
        setPreviewStatus('idle');
        setPreviewPassword('');
      },
      previewTheme === 'orb' ? 1900 : 1350,
    );
  };

  const handleResetPreview = () => {
    clearPendingReset();
    setPreviewStatus('idle');
    setPreviewPassword('');
    playGateSound('backspace', previewSound);
  };

  const centralBlobStyle =
    previewStatus === 'success'
      ? 'radial-gradient(circle, rgba(16,185,129,0.38) 0%, rgba(16,185,129,0) 68%)'
      : previewStatus === 'error'
        ? 'radial-gradient(circle, rgba(220,38,38,0.38) 0%, rgba(220,38,38,0) 68%)'
        : previewDark
          ? 'radial-gradient(circle, rgba(249,115,22,0.22) 0%, rgba(234,88,12,0) 68%)'
          : 'radial-gradient(circle, rgba(251,146,60,0.32) 0%, rgba(253,186,116,0.12) 44%, rgba(255,255,255,0) 72%)';

  return (
    <div className="space-y-6 animate-pop-in">
      {/* Section 1: Visual Cards Selector (replaces dropdown list) */}
      <section className="bg-white dark:bg-[#171E31] rounded-3xl p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#F97316]">
              <Sparkles className="w-4 h-4" />
              <span>{tr("تخصيص بوابة دخول الإدارة")}</span>
            </div>
            <h2 className="text-lg md:text-xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">
              {tr("اختيار ومعاينة شاشة القفل (Lock Screen)")}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr("اختار شكل شاشة القفل وجرّب التفاعل الحي بتاعها قبل الاعتماد — الضغط على الكارت بيحدد الثيم فوراً.")}
            </p>
          </div>

          {onSaveNow && (
            <button
              type="button"
              onClick={() => onSaveNow(previewTheme)}
              disabled={saving}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-[0_8px_20px_rgba(37,99,235,0.25)] transition-all whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{tr("اعتماد وحفظ شاشة القفل")}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {THEME_OPTIONS.map((opt) => {
            const isActive = previewTheme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleChooseTheme(opt.id)}
                className={`text-right rounded-3xl p-5 border-2 transition-all flex flex-col justify-between gap-4 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-br from-amber-50/90 via-white to-orange-50/70 dark:from-amber-950/30 dark:via-[#171E31] dark:to-orange-950/20 border-[#F97316] shadow-[0_12px_28px_rgba(249,115,22,0.14)]'
                    : 'bg-[#EEF0FA]/55 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:border-orange-300 dark:hover:border-orange-700/70'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    {/* Mini Theme Thumbnail */}
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
                        opt.id === 'padlock'
                          ? 'bg-gradient-to-br from-[#F59E0B] to-[#EF4444] text-white'
                          : 'bg-gradient-to-br from-[#0EA5E9] via-[#8B5CF6] to-[#EC4899] text-white'
                      }`}
                    >
                      {opt.id === 'padlock' ? (
                        <Lock className="w-6 h-6" />
                      ) : (
                        <Droplets className="w-6 h-6" />
                      )}
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
                          {getLang() === 'en' ? opt.titleEn : opt.titleAr}
                        </h3>
                        <span className="font-latin text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {opt.badge}
                        </span>
                      </div>
                      <div className="font-latin text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                        {opt.titleEn}
                      </div>
                    </div>
                  </div>

                  {/* Active Pill */}
                  <span
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-extrabold shrink-0 ${
                      isActive
                        ? 'bg-[#F97316] text-white'
                        : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {isActive && <Check className="w-3.5 h-3.5" />}
                    <span>{isActive ? tr("مُختار للمعاينة") : tr("اضغط للاختيار")}</span>
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tr(opt.description)}
                </p>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
                  {opt.highlights.map((h) => (
                    <span
                      key={h}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      {tr(h)}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Live Interactive Lock Screen Stage Preview */}
      <section className="bg-white dark:bg-[#171E31] rounded-3xl p-4 sm:p-6 shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 space-y-4">
        {/* Preview Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#0F172A] dark:text-white">
              {tr("معاينة حية وتفاعلية لشاشة القفل")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr("حرّك الماوس فوق القفل أو اكتب في خانة التجربة أو استخدم أزرار المحاكاة لتجربة حالات الفتح والخطأ.")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSimulateTypingStep}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EEF0FA] dark:bg-slate-800 text-xs font-bold text-[#2563EB] dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-slate-700 transition-colors"
            >
              {tr("+ كتابة رمز")}
            </button>
            <button
              type="button"
              onClick={handleSimulateSuccess}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E7F6EE] dark:bg-emerald-950/60 text-xs font-bold text-[#16A34A] dark:text-emerald-300 hover:bg-emerald-100 transition-colors"
            >
              {tr("✓ محاكاة الفتح")}
            </button>
            <button
              type="button"
              onClick={handleSimulateError}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FDECEC] dark:bg-rose-950/60 text-xs font-bold text-[#DC2626] dark:text-rose-300 hover:bg-rose-100 transition-colors"
            >
              {tr("✕ محاكاة خطأ")}
            </button>
            <button
              type="button"
              onClick={handleResetPreview}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 transition-colors"
              aria-label={tr("إعادة ضبط المعاينة")}
              title={tr("إعادة ضبط")}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Embedded Interactive Gate Stage */}
        <div
          className={`relative rounded-3xl overflow-hidden border border-slate-200/80 dark:border-slate-800 transition-colors duration-300 px-4 py-7 sm:py-9 ${
            previewDark ? 'bg-[#090D1A] text-slate-100' : 'bg-[#F8F7FC] text-[#0F172A]'
          }`}
        >
          {/* Mesh Gradient Backdrop */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
            <div
              className="absolute -top-24 -left-16 w-[380px] h-[380px] rounded-full blur-3xl opacity-45"
              style={{ background: 'radial-gradient(circle, rgba(45,212,191,0.36), transparent 70%)' }}
            />
            <div
              className="absolute -bottom-24 -left-12 w-[400px] h-[400px] rounded-full blur-3xl opacity-50"
              style={{ background: 'radial-gradient(circle, rgba(167,139,250,0.34), transparent 70%)' }}
            />
            <div
              className="absolute -bottom-20 -right-16 w-[380px] h-[380px] rounded-full blur-3xl opacity-45"
              style={{ background: 'radial-gradient(circle, rgba(244,114,182,0.32), transparent 70%)' }}
            />
            <div
              className="absolute -top-20 right-1/4 w-[360px] h-[360px] rounded-full blur-3xl opacity-45"
              style={{ background: 'radial-gradient(circle, rgba(251,191,36,0.32), transparent 70%)' }}
            />
            <div
              className="absolute inset-0 transition-all duration-500"
              style={{ background: centralBlobStyle }}
            />
          </div>

          {/* Red Flash on Orb Error */}
          <div
            className={`absolute inset-0 pointer-events-none bg-rose-600/20 transition-opacity duration-300 z-20 ${
              redFlash ? 'opacity-100' : 'opacity-0'
            }`}
            aria-hidden="true"
          />

          {/* Top Preview Controls */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-4 max-w-3xl mx-auto">
            <div
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-extrabold backdrop-blur-md border ${
                previewDark
                  ? 'bg-slate-900/75 border-slate-700/80 text-slate-300'
                  : 'bg-white/85 border-slate-200/80 text-slate-600'
              }`}
            >
              {tr("معاينة:")} {previewTheme === 'padlock' ? tr("القفل الثلاثي الأبعاد") : tr("الكرة السائلة")}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewDark((d) => !d)}
                className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full border backdrop-blur-md transition-colors ${
                  previewDark
                    ? 'bg-slate-900/80 border-slate-700 text-amber-300'
                    : 'bg-white/85 border-slate-200 text-slate-600'
                }`}
                aria-label={tr("تبديل وضع المعاينة")}
                title={previewDark ? tr("وضع نهاري للمعاينة") : tr("وضع ليلي للمعاينة")}
              >
                {previewDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setPreviewSound((s) => !s)}
                className={`min-h-[38px] px-3 py-1.5 rounded-full border backdrop-blur-md text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  previewSound
                    ? previewDark
                      ? 'bg-slate-900/80 border-amber-500/40 text-amber-300'
                      : 'bg-white/85 border-amber-200 text-amber-600'
                    : previewDark
                      ? 'bg-slate-900/80 border-slate-700 text-slate-400'
                      : 'bg-white/85 border-slate-200 text-slate-500'
                }`}
              >
                {previewSound ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>{previewSound ? tr("صوت المعاينة مفعل") : tr("صوت المعاينة مكتوم")}</span>
              </button>
            </div>
          </div>

          {/* Interactive Gate Artifact + Glass Card */}
          <div ref={stageCardRef} className="relative z-10 w-full max-w-[440px] mx-auto">
            {previewTheme === 'orb' && (
              <div className="mb-3">
                <LiquidGlassOrb
                  passwordLength={previewPassword.length}
                  status={previewStatus}
                  darkMode={previewDark}
                />
              </div>
            )}

            <div
              className={`relative rounded-[28px] overflow-hidden backdrop-blur-2xl border shadow-[0_24px_60px_rgba(15,23,42,0.12)] transition-all duration-300 ${
                previewDark
                  ? 'bg-[#11182C]/82 border-slate-700/70'
                  : 'bg-white/84 border-white/90'
              }`}
            >
              {/* Top Accent Strip */}
              <div
                className={`h-1.5 w-full transition-all duration-500 ${
                  previewStatus === 'success'
                    ? 'bg-gradient-to-r from-[#10B981] to-[#34D399]'
                    : previewStatus === 'error'
                      ? 'bg-gradient-to-r from-[#DC2626] to-[#F43F5E]'
                      : 'bg-gradient-to-r from-[#F59E0B] via-[#F97316] to-[#EF4444]'
                }`}
              />

              <div className="p-6 sm:p-7">
                {previewTheme === 'padlock' && (
                  <div className="-mt-1 mb-2">
                    <CombinationPadlock3D
                      passwordLength={previewPassword.length}
                      status={previewStatus}
                    />
                  </div>
                )}

                <div className="text-center space-y-1.5 mb-5">
                  <h4
                    className={`text-xl font-extrabold ${
                      previewStatus === 'success'
                        ? 'text-[#10B981]'
                        : previewStatus === 'error'
                          ? 'text-[#DC2626]'
                          : previewDark
                            ? 'text-white'
                            : 'text-[#0F172A]'
                    }`}
                  >
                    {previewStatus === 'success'
                      ? tr("تم التحقق بنجاح!")
                      : previewStatus === 'error'
                        ? tr("رمز المرور غير صحيح")
                        : tr("الدخول إلى لوحة الإدارة")}
                  </h4>
                  <p
                    className={`text-xs leading-relaxed ${
                      previewDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {previewStatus === 'success'
                      ? tr("جاري فتح لوحة التحكم والأدوات الإدارية...")
                      : previewStatus === 'error'
                        ? tr("تأكد من كتابة رمز مرور الإدارة الصحيح وحاول مرة تانية.")
                        : tr("اكتب أي حروف أو أرقام هنا لتجربة حركة القفل وتأثير الصوت.")}
                  </p>
                </div>

                {previewStatus === 'error' && (
                  <div
                    role="alert"
                    className={`mb-4 px-3.5 py-2.5 rounded-2xl border flex items-center gap-2 text-xs font-bold ${
                      previewDark
                        ? 'bg-rose-950/60 border-rose-800/80 text-rose-300'
                        : 'bg-[#FDECEC] border-rose-200 text-[#DC2626]'
                    }`}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{tr("مثال تنبيه الخطأ في شاشة القفل")}</span>
                  </div>
                )}

                <div className="space-y-3.5">
                  <div className="relative">
                    <KeyRound
                      className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 right-4 ${
                        previewStatus === 'error' ? 'text-[#DC2626]' : 'text-[#F59E0B]'
                      }`}
                    />
                    <input
                      type={showPreviewPassword ? 'text' : 'password'}
                      value={previewPassword}
                      onChange={(e) => handlePreviewInputChange(e.target.value)}
                      placeholder={tr("جرّب تكتب رمز تجريبي هنا...")}
                      dir="rtl"
                      className={`w-full min-h-[48px] pr-11 pl-11 rounded-2xl border text-xs font-semibold transition-all focus:outline-none focus:ring-2 ${
                        previewDark
                          ? 'bg-slate-900/80 border-slate-700 text-white placeholder:text-slate-500 focus:ring-orange-500/40 focus:border-orange-500'
                          : 'bg-[#FFFBF5] border-amber-200/90 text-[#0F172A] placeholder:text-slate-400 focus:ring-orange-400/40 focus:border-orange-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPreviewPassword((v) => !v)}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 absolute top-1/2 -translate-y-1/2 left-1.5"
                      aria-label={showPreviewPassword ? tr("إخفاء الرمز") : tr("إظهار الرمز")}
                    >
                      {showPreviewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleSimulateSuccess}
                    className={`w-full min-h-[48px] rounded-2xl text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-all shadow-md ${
                      previewStatus === 'success'
                        ? 'bg-gradient-to-r from-[#10B981] to-[#059669]'
                        : 'bg-gradient-to-r from-[#F59E0B] via-[#F97316] to-[#EF4444]'
                    }`}
                  >
                    {previewStatus === 'success' ? (
                      <>
                        <Unlock className="w-4 h-4" />
                        <span>{tr("تم الفتح بنجاح")}</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>{tr("تجربة فتح لوحة الإدارة")}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
