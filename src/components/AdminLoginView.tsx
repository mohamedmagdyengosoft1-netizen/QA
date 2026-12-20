import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Lock,
  Moon,
  Sun,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { adminLoginRequest } from '../services/sheetService';
import type { GateTheme } from '../types';
import { playGateSound } from '../utils/gateAudio';
import { PASSCODE_LENGTH } from './gate/LiquidGlassOrb';
import { CombinationPadlock3D, type GateStatus } from './gate/CombinationPadlock3D';
import { LiquidGlassOrb } from './gate/LiquidGlassOrb';

import { getLang, tr } from '../i18n';
interface AdminLoginViewProps {
  initialTheme?: GateTheme;
  initialSoundEnabled?: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSuccess: (token: string, username: string) => void;
  onCancel: () => void;
}

type Lang = 'ar' | 'en';

const COPY = {
  ar: {
    back: 'العودة لمساحة الجودة',
    soundOn: 'الصوت مفعل',
    soundMuted: 'الصوت مكتوم',
    titleIdle: 'الدخول إلى لوحة الإدارة',
    titleSuccess: 'تم التحقق بنجاح!',
    titleError: 'رمز المرور غير صحيح',
    subtitleIdle: 'أدخل رمز الإدارة المكوّن من 6 أرقام للوصول إلى لوحة الإدارة.',
    subtitleSuccess: 'جاري فتح لوحة التحكم والأدوات الإدارية...',
    subtitleError: 'تأكد من كتابة رمز مرور الإدارة الصحيح وحاول مرة تانية.',
    label: 'رمز الإدارة (6 أرقام)',
    placeholder: '• • • • • •',
    unlockBtn: 'فتح لوحة الإدارة',
    verifyingBtn: 'جاري التحقق...',
    unlockedBtn: 'تم الفتح بنجاح',
    emptyErr: 'الرمز لازم يكون 6 أرقام.',
  },
  en: {
    back: 'Back to Quality Workspace',
    soundOn: 'Sound On',
    soundMuted: 'Muted',
    titleIdle: 'Admin Control Gate',
    titleSuccess: 'Access Granted!',
    titleError: 'Access Denied',
    subtitleIdle: 'Enter the 6-digit admin passcode to open the Admin Panel.',
    subtitleSuccess: 'Unlocking the administrative dashboard...',
    subtitleError: 'Please verify your admin passcode and try again.',
    label: 'Admin Passcode (6 digits)',
    placeholder: '• • • • • •',
    unlockBtn: 'Unlock Admin Panel',
    verifyingBtn: 'Verifying...',
    unlockedBtn: 'Unlocked',
    emptyErr: 'The passcode must be 6 digits.',
  },
};

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({
  initialTheme = 'padlock',
  initialSoundEnabled = true,
  darkMode,
  onToggleDarkMode,
  onSuccess,
  onCancel,
}) => {
  const [lang, setLang] = useState<Lang>(getLang());
  const gateTheme: GateTheme = initialTheme;
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialSoundEnabled);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<GateStatus>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [redFlash, setRedFlash] = useState(false);

  const pageRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const unlockedRef = useRef(false);
  const silentTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  const t = COPY[lang];
  const isRtl = lang === 'ar';

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      if (silentTimerRef.current) window.clearTimeout(silentTimerRef.current);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const triggerSuccessSequence = useCallback(
    (token: string, username: string) => {
      if (unlockedRef.current) return;
      unlockedRef.current = true;
      if (silentTimerRef.current) window.clearTimeout(silentTimerRef.current);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);

      setErrorMsg(null);
      setStatus('success');
      playGateSound('unlock', soundEnabled);

      window.setTimeout(() => {
        onSuccess(token, username);
      }, 1350);
    },
    [onSuccess, soundEnabled],
  );

  const triggerErrorSequence = useCallback(
    (message: string) => {
      if (unlockedRef.current) return;
      setStatus('error');
      setErrorMsg(message);
      // orb: glass shatters · padlock: shackle jams against the bolt
      playGateSound(gateTheme === 'orb' ? 'shatter' : 'clank', soundEnabled);

      if (gateTheme === 'orb') {
        window.setTimeout(() => setRedFlash(true), 190);
        window.setTimeout(() => setRedFlash(false), 560);
      }

      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(
        () => {
          setPassword('');
          setStatus('idle');
          inputRef.current?.focus();
        },
        gateTheme === 'orb' ? 1900 : 1350,
      );
    },
    [gateTheme, soundEnabled],
  );

  // Soft warning (e.g. fewer than 6 digits): message + small nudge, no shatter/jam
  const warn = (message: string) => {
    setErrorMsg(message);
    pageRef.current?.animate(
      [
        { transform: 'translate3d(0,0,0)' },
        { transform: 'translate3d(-6px,0,0)' },
        { transform: 'translate3d(6px,0,0)' },
        { transform: 'translate3d(0,0,0)' },
      ],
      { duration: 260, easing: 'ease-in-out' },
    );
    playGateSound('backspace', soundEnabled);
  };

  const verify = async (code: string) => {
    if (unlockedRef.current) return;
    setStatus('verifying');
    setErrorMsg(null);
    try {
      const res = await adminLoginRequest(code);
      triggerSuccessSequence(res.token, res.username);
    } catch (err: unknown) {
      triggerErrorSequence(err instanceof Error ? err.message : t.subtitleError);
    }
  };

  const handlePasswordChange = (rawVal: string) => {
    if (unlockedRef.current || status === 'verifying' || status === 'error') return;
    const nextVal = rawVal.replace(/\D/g, '').slice(0, PASSCODE_LENGTH);
    if (nextVal === password) return;

    const prevLen = password.length;
    setPassword(nextVal);
    setErrorMsg(null);
    setStatus(nextVal.length > 0 ? 'typing' : 'idle');

    if (nextVal.length > prevLen) {
      playGateSound(gateTheme === 'orb' ? 'splash' : 'tick', soundEnabled);
    } else if (nextVal.length < prevLen) {
      playGateSound('backspace', soundEnabled);
    }

    // 6th digit → let the orb finish filling / the last drum settle, then verify
    if (silentTimerRef.current) window.clearTimeout(silentTimerRef.current);
    if (nextVal.length === PASSCODE_LENGTH) {
      silentTimerRef.current = window.setTimeout(() => verify(nextVal), 650);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unlockedRef.current || status === 'verifying' || status === 'error') return;
    if (password.length !== PASSCODE_LENGTH) {
      warn(t.emptyErr);
      return;
    }
    if (silentTimerRef.current) window.clearTimeout(silentTimerRef.current);
    await verify(password);
  };

  const centralBlobStyle =
    status === 'success'
      ? 'radial-gradient(circle, rgba(16,185,129,0.38) 0%, rgba(16,185,129,0) 68%)'
      : status === 'error'
        ? 'radial-gradient(circle, rgba(220,38,38,0.38) 0%, rgba(220,38,38,0) 68%)'
        : darkMode
          ? 'radial-gradient(circle, rgba(249,115,22,0.22) 0%, rgba(234,88,12,0) 68%)'
          : 'radial-gradient(circle, rgba(251,146,60,0.32) 0%, rgba(253,186,116,0.12) 44%, rgba(255,255,255,0) 72%)';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`fixed inset-0 z-50 overflow-y-auto overflow-x-hidden transition-colors duration-300 ${
        darkMode
          ? 'bg-[#090D1A] text-slate-100'
          : 'bg-[#F8F7FC] text-[#0F172A]'
      }`}
    >
      {/* Full-Screen Multicolor Mesh Gradient Backdrop */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        {/* Teal blob */}
        <div
          className="absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full blur-3xl opacity-45 dark:opacity-25"
          style={{ background: 'radial-gradient(circle, rgba(45,212,191,0.36), transparent 70%)' }}
        />
        {/* Violet blob */}
        <div
          className="absolute -bottom-32 -left-16 w-[560px] h-[560px] rounded-full blur-3xl opacity-55 dark:opacity-30"
          style={{ background: 'radial-gradient(circle, rgba(167,139,250,0.34), transparent 70%)' }}
        />
        {/* Pink blob */}
        <div
          className="absolute -bottom-24 -right-24 w-[540px] h-[540px] rounded-full blur-3xl opacity-45 dark:opacity-25"
          style={{ background: 'radial-gradient(circle, rgba(244,114,182,0.32), transparent 70%)' }}
        />
        {/* Amber blob */}
        <div
          className="absolute -top-24 right-1/4 w-[480px] h-[480px] rounded-full blur-3xl opacity-45 dark:opacity-20"
          style={{ background: 'radial-gradient(circle, rgba(251,191,36,0.32), transparent 70%)' }}
        />
        {/* State-reactive central blob */}
        <div
          className="absolute inset-0 transition-all duration-500"
          style={{ background: centralBlobStyle }}
        />
      </div>

      {/* Red Screen Flash on Orb Error */}
      <div
        className={`fixed inset-0 pointer-events-none bg-rose-600/20 transition-opacity duration-300 z-40 ${
          redFlash ? 'opacity-100' : 'opacity-0'
        }`}
        aria-hidden="true"
      />

      {/* Main Container */}
      <div ref={pageRef} className="relative z-10 min-h-screen flex flex-col justify-between px-4 sm:px-8 py-5 sm:py-7">
        {/* Top Bar */}
        <header className="w-full max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Back Button */}
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/85 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/80 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-sm hover:shadow transition-all whitespace-nowrap"
          >
            {isRtl ? <ArrowRight className="w-4 h-4 text-[#F97316]" /> : <ArrowLeft className="w-4 h-4 text-[#F97316]" />}
            <span>{t.back}</span>
          </button>

          {/* Controls Group: Language, Dark/Light, Sound */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Bilingual Language Toggle */}
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white/85 dark:bg-slate-900/80 backdrop-blur-md border border-amber-200/70 dark:border-slate-700/80 shadow-sm">
              <Languages className="w-4 h-4 text-[#F97316] mx-1.5" />
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[34px] px-2.5 rounded-full font-latin text-xs font-extrabold transition-all ${
                  lang === 'en'
                    ? 'bg-[#F97316] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`min-h-[34px] px-3 rounded-full text-xs font-extrabold transition-all ${
                  lang === 'ar'
                    ? 'bg-[#F97316] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tr("عربي")}
              </button>
            </div>

            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={onToggleDarkMode}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/85 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/80 text-violet-600 dark:text-amber-300 shadow-sm hover:shadow transition-all"
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Sound On / Muted Toggle */}
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full backdrop-blur-md border text-xs font-bold shadow-sm transition-all whitespace-nowrap ${
                soundEnabled
                  ? 'bg-white/85 dark:bg-slate-900/80 border-amber-200/80 dark:border-amber-700/60 text-[#D97706] dark:text-amber-400'
                  : 'bg-white/75 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
              <span>{soundEnabled ? t.soundOn : t.soundMuted}</span>
            </button>
          </div>
        </header>

        {/* Center Gate Stage */}
        <div className="my-auto py-4 flex flex-col items-center justify-center">
          {/* Theme 2: 320x320 Liquid Glass Orb sits above the card */}
          {gateTheme === 'orb' && (
            <div className="mb-1">
              <LiquidGlassOrb
                passwordLength={password.length}
                status={status}
                darkMode={darkMode}
              />
            </div>
          )}

          {/* Centered Glassmorphic Access Card (max-width ~456px) */}
          <div className="relative w-full max-w-[456px] rounded-[28px] bg-white/88 dark:bg-[#141B2D]/88 backdrop-blur-xl shadow-[0_24px_60px_rgba(15,23,42,0.12)] border border-white/80 dark:border-slate-800 overflow-hidden transition-all duration-300">
            {/* Top gradient accent strip */}
            <div
              className={`h-[3.5px] w-full transition-all duration-300 ${
                status === 'success'
                  ? 'bg-gradient-to-r from-emerald-400 to-emerald-600'
                  : status === 'error'
                    ? 'bg-gradient-to-r from-rose-500 to-red-600'
                    : 'bg-gradient-to-r from-[#F59E0B] via-[#F97316] to-[#EF4444]'
              }`}
            />

            <div className="p-6 sm:p-8">
              {/* Theme 1: 3D Combination Padlock sits in the top stage of the card */}
              {gateTheme === 'padlock' && (
                <div className="mb-2">
                  <CombinationPadlock3D
                    passwordLength={password.length}
                    status={status}
                  />
                </div>
              )}

              {/* Dynamic Heading & Subtitle */}
              <div className="text-center space-y-2 mb-6">
                <h1
                  className={`text-2xl font-extrabold transition-colors duration-300 ${
                    status === 'success'
                      ? 'text-[#10B981]'
                      : status === 'error'
                        ? 'text-[#EF4444]'
                        : 'text-[#0F172A] dark:text-white'
                  }`}
                >
                  {status === 'success'
                    ? t.titleSuccess
                    : status === 'error'
                      ? t.titleError
                      : t.titleIdle}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-[340px] mx-auto">
                  {status === 'success'
                    ? t.subtitleSuccess
                    : status === 'error'
                      ? t.subtitleError
                      : t.subtitleIdle}
                </p>
              </div>

              {/* Error Alert Banner */}
              {errorMsg && (
                <div
                  role="alert"
                  className="mb-4 p-3.5 rounded-2xl bg-[#FDECEC] dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center gap-2.5 text-xs font-bold text-[#DC2626] dark:text-rose-300 animate-pop-in"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Passcode Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-gate-password"
                    className="block text-xs font-extrabold text-[#0F172A] dark:text-slate-200 mb-2"
                  >
                    {t.label}
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound
                      className={`w-4 h-4 text-[#F59E0B] absolute ${
                        isRtl ? 'right-4' : 'left-4'
                      } pointer-events-none`}
                    />
                    <input
                      ref={inputRef}
                      id="admin-gate-password"
                      type={showPassword ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={PASSCODE_LENGTH}
                      autoComplete="off"
                      value={password}
                      disabled={status === 'success' || status === 'verifying' || status === 'error'}
                      onChange={(e) => handlePasswordChange(e.target.value)}
                      placeholder={t.placeholder}
                      className={`w-full min-h-[50px] ${
                        isRtl ? 'pr-11 pl-12' : 'pl-11 pr-12'
                      } py-3 rounded-2xl bg-[#FFFDF7] dark:bg-slate-900/90 border text-center font-num text-xl tracking-[0.6em] font-extrabold text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-all ${
                        status === 'error'
                          ? 'border-rose-400 focus:ring-rose-400'
                          : status === 'success'
                            ? 'border-emerald-400 focus:ring-emerald-400'
                            : 'border-amber-200/90 dark:border-slate-700 focus:ring-[#F97316]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center absolute ${
                        isRtl ? 'left-1' : 'right-1'
                      } text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors`}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={status === 'success' || status === 'verifying'}
                  className={`w-full min-h-[50px] inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl text-white text-sm font-extrabold shadow-lg active:scale-[0.98] transition-all duration-200 ${
                    status === 'success'
                      ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 shadow-emerald-500/30'
                      : 'bg-gradient-to-r from-[#F59E0B] via-[#F97316] to-[#EF4444] hover:brightness-105 shadow-orange-500/30'
                  }`}
                >
                  {status === 'success' ? (
                    <Unlock className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {status === 'success'
                      ? t.unlockedBtn
                      : status === 'verifying'
                        ? t.verifyingBtn
                        : t.unlockBtn}
                  </span>
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="h-4" aria-hidden="true" />
      </div>
    </div>
  );
};
