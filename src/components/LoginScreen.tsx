import React, { useEffect, useState } from 'react';
import { AlertTriangle, LogIn, Mail, ShieldCheck, UserRound } from 'lucide-react';
import type { SessionUser } from '../types';
import { devLogin, type AuthMode } from '../services/sheetService';
import { tr } from '../i18n';

const ERRORS: Record<string, string> = {
  not_allowed: 'الإيميل ده مش متسجّل في السيستم. كلّم الـ Quality Manager يضيفك من «إضافة موظف».',
  expired: 'انتهت مهلة تسجيل الدخول، جرّب تاني.',
  zoho: 'حصلت مشكلة مع Zoho أثناء تسجيل الدخول، جرّب تاني.',
  not_configured: 'تسجيل الدخول بـ Zoho لسه مش متظبّط على السيرفر. كلّم الـ IT.',
};

/** The only screen anyone sees before signing in with their Engosoft (Zoho) email. */
export const LoginScreen: React.FC<{ mode: AuthMode; onSignedIn: (u: SessionUser) => void }> = ({ mode, onSignedIn }) => {
  const params = new URLSearchParams(window.location.search);
  const [error, setError] = useState(params.get('login_error') ? ERRORS[params.get('login_error')!] || ERRORS.zoho : '');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  // public demo: pick who to "sign in" as (no passwords, no emails)
  const [people, setPeople] = useState<Array<{ id: string; name: string; title: string }>>([]);
  useEffect(() => {
    if (mode !== 'demo') return;
    fetch('/api/demo/people')
      .then((r) => r.json())
      .then((d) => setPeople(Array.isArray(d.people) ? d.people : []))
      .catch(() => {});
  }, [mode]);
  const demoLogin = async (personId: string, query?: string) => {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/auth/demo-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ personId, query }) });
      const d = await r.json();
      if (!r.ok || !d.user) throw new Error(d.error || tr('تعذر تسجيل الدخول.'));
      onSignedIn(d.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const groups = people.reduce<Record<string, typeof people>>((acc, p) => {
    (acc[p.title] = acc[p.title] || []).push(p);
    return acc;
  }, {});

  const dev = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await devLogin(email));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-5 bg-[#EEF0FA] dark:bg-[#0D1220]" dir="rtl">
      <div
        className="login-glow pointer-events-none fixed inset-x-0 top-0 h-[420px] opacity-90"
        style={{ background: 'radial-gradient(ellipse 70% 60% at 50% -10%, rgba(0,70,255,0.22), transparent 72%)' }}
        aria-hidden="true"
      />
      <main className="relative w-full max-w-[420px] rounded-[28px] bg-white dark:bg-[#171E31] shadow-[0_30px_80px_-20px_rgba(15,23,42,0.35)] border border-white dark:border-slate-800 overflow-hidden animate-pop-in">
        <div className="login-head bg-[#0046FF] px-8 pt-8 pb-7 text-center">
          <img src="/brand/engosoft-logo-dark.png" alt="Engosoft" className="mx-auto w-[170px] h-auto select-none" draggable={false} />
          <h1 className="mt-5 text-xl font-extrabold text-white">{tr('نظام جودة مكالمات المبيعات')}</h1>
          <p className="mt-1 text-sm font-semibold text-white/80">{tr('سجّل دخول بإيميل إنجيسوفت بتاعك')}</p>
        </div>

        <div className="p-7 space-y-4">
          {error && (
            <div role="alert" className="flex gap-2 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200 text-sm font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{tr(error)}</span>
            </div>
          )}

          {mode === 'zoho' && (
            <a
              href="/auth/login"
              className="w-full min-h-[52px] flex items-center justify-center gap-2.5 rounded-2xl bg-[#0046FF] hover:bg-blue-700 text-white text-base font-extrabold shadow-[0_10px_24px_rgba(0,70,255,0.3)] active:scale-[0.99] transition-all"
            >
              <LogIn className="w-5 h-5" />
              Sign in with Zoho
            </a>
          )}

          {mode === 'dev' && (
            <form onSubmit={dev} className="space-y-3">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-200 text-xs font-bold">
                {tr('وضع تجريبي (AUTH_MODE=dev): الدخول بالإيميل من غير باسورد. ما ينفعش يتساب كده على السيرفر الحقيقي.')}
              </div>
              <label className="block">
                <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">{tr('الإيميل')}</span>
                <span className="relative block">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoFocus
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@engosoft.com"
                    className="w-full min-h-[48px] pr-10 pl-3 rounded-2xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white text-left outline-none focus:ring-2 focus:ring-[#0046FF]"
                  />
                </span>
              </label>
              <button type="submit" disabled={busy} className="w-full min-h-[50px] rounded-2xl bg-[#0046FF] hover:bg-blue-700 text-white font-extrabold disabled:opacity-60">
                {busy ? tr('جاري الدخول...') : tr('دخول')}
              </button>
            </form>
          )}

          {mode === 'demo' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (email.trim()) demoLogin('', email.trim());
                }}
                className="space-y-3"
              >
                <label className="block">
                  <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">{tr('الإيميل')}</span>
                  <span className="relative block">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoFocus
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@engosoft.com"
                      className="w-full min-h-[48px] pr-10 pl-3 rounded-2xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-[#0F172A] dark:text-white text-left outline-none focus:ring-2 focus:ring-[#0046FF]"
                    />
                  </span>
                </label>
                <button type="submit" disabled={busy || !email.trim()} className="w-full min-h-[50px] flex items-center justify-center gap-2 rounded-2xl bg-[#0046FF] hover:bg-blue-700 text-white font-extrabold disabled:opacity-60">
                  <LogIn className="w-5 h-5" />
                  {busy ? tr('جاري الدخول...') : tr('دخول')}
                </button>
              </form>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 text-center">
                {tr('نسخة تجريبية من غير باسورد — اكتب الإيميل أو الاسم، أو اختار من تحت. على سيرفر الشركة الدخول بيبقى بـ Zoho.')}
              </p>
              <div className="flex items-center gap-3 text-[11px] font-extrabold text-slate-400">
                <span className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
                {tr('أو ادخل بسرعة كـ')}
                <span className="flex-1 h-px bg-slate-200 dark:bg-white/10" />
              </div>
              <div className="max-h-[30vh] overflow-y-auto combo-scroll space-y-3 pe-1">
                {Object.entries(groups).map(([title, list]) => (
                  <div key={title}>
                    <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 mb-1.5">{title}</div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {list.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          disabled={busy}
                          onClick={() => demoLogin(p.id)}
                          className="w-full min-h-[44px] flex items-center gap-2.5 px-3 rounded-2xl bg-[#EEF0FA] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-[#0F172A] dark:text-white text-start hover:border-[#0046FF] active:scale-[0.99] transition-all disabled:opacity-60"
                        >
                          <UserRound className="w-4 h-4 text-[#0046FF] dark:text-blue-300 shrink-0" />
                          <span className="truncate" dir="auto">{p.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'unconfigured' && !error && (
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 text-sm font-bold">
              {tr(ERRORS.not_configured)}
            </div>
          )}

          {mode !== 'demo' && <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 text-center">
            <ShieldCheck className="w-4 h-4" />
            {tr('الباسورد بيتكتب عند Zoho نفسه — السيستم ما بيشوفوش.')}
          </p>}
        </div>
      </main>
    </div>
  );
};
