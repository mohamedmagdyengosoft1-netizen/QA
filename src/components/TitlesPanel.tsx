import React from 'react';
import { BarChart3, CalendarCheck, HeartHandshake, Timer, BadgeCheck, Crown, Info, KeyRound, Plus, Trash2, UserCheck, Users, ClipboardCheck } from 'lucide-react';
import type { AgentTarget, JobTitle } from '../types';
import { OWNER_EMAIL, titleOf, titlePerms } from '../utils/people';
import { tr, trf } from '../i18n';

/**
 * Admin → "التايتلات والصلاحيات": job titles and what each one can do.
 * The employee's title (picked in "إضافة موظف") decides where they show and whether they see the Admin Panel.
 */
/** what each title sees after signing in: everyone / own team / only themself / nothing */
const SCOPES: Array<{ key: 'analytics' | 'productivity' | 'plan' | 'coaching'; label: string; hint: string; icon: React.ReactNode; options: Array<['all' | 'team' | 'self' | 'none', string]> }> = [
  { key: 'analytics', label: 'التحليلات', hint: 'لوحة التحليل: الكل، أو فريقه بس (لمسؤول الفريق)، أو مايشوفهاش', icon: <BarChart3 className="w-4 h-4" />, options: [['all', 'الكل'], ['team', 'فريقه'], ['none', 'لا']] },
  { key: 'productivity', label: 'الإنتاجية', hint: 'وقت التقييم: كل الكوالتي، أو أرقامه هو بس، أو مايشوفهاش', icon: <Timer className="w-4 h-4" />, options: [['all', 'الكل'], ['self', 'نفسه'], ['none', 'لا']] },
  { key: 'coaching', label: 'الكوتشينج', hint: 'Coaching Tracking: كل الحالات، أو حالات فريقه، أو الحالات اللي عليه/عنه بس، أو مايشوفهاش (الـ Agent بيشوف الكوتشينج بتاعه في «تقييماتي»)', icon: <HeartHandshake className="w-4 h-4" />, options: [['all', 'الكل'], ['team', 'فريقه'], ['self', 'نفسه'], ['none', 'لا']] },
  { key: 'plan', label: 'خطة اليوم', hint: 'خطة اليوم: خطط كل الكوالتي، أو خطته هو بس، أو مايشوفهاش', icon: <CalendarCheck className="w-4 h-4" />, options: [['all', 'الكل'], ['self', 'نفسه'], ['none', 'لا']] },
];

const PERMS: Array<{ key: 'admin' | 'evaluates' | 'leadsTeam' | 'evaluated'; label: string; hint: string; icon: React.ReactNode }> = [
  { key: 'evaluates', label: 'يقيّم مكالمات', hint: 'يظهر كمقيّم في شيت التقييم وفي أهداف الجودة والإنتاجية', icon: <ClipboardCheck className="w-4 h-4" /> },
  { key: 'leadsTeam', label: 'مسؤول فريق', hint: 'الـ Agents يتربطوا بيه، وفريقه يظهر في أداء الفرق', icon: <Users className="w-4 h-4" /> },
  { key: 'evaluated', label: 'بيتقيّم على مكالماته', hint: 'يظهر في شيت التقييم والتارجت (لو قسمه مبيعات)', icon: <UserCheck className="w-4 h-4" /> },
];

const newId = () => `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const TitlesPanel: React.FC<{
  titles: JobTitle[];
  people: AgentTarget[];
  onChange: (titles: JobTitle[]) => void;
}> = ({ titles, people, onChange }) => {
  const usage = (id: string) => people.filter((p) => titleOf(p, titles)?.id === id).length;
  const patch = (id: string, p: Partial<JobTitle>) => onChange(titles.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const set = (id: string, key: keyof JobTitle, on: boolean) => {
    const t = titles.find((x) => x.id === id)!;
    const next: Partial<JobTitle> = { [key]: on };
    // "evaluated on calls" is a sales agent; it doesn't mix with evaluating others or leading a team
    if (key === 'evaluated' && on) Object.assign(next, { evaluates: false, leadsTeam: false });
    if ((key === 'evaluates' || key === 'leadsTeam') && on && t.evaluated) next.evaluated = false;
    patch(id, next);
  };
  const dupName = (t: JobTitle) => titles.some((x) => x.id !== t.id && x.name.trim().toLowerCase() === t.name.trim().toLowerCase());

  return (
    <section className="bg-white dark:bg-[#171E31] rounded-3xl shadow-[0_10px_30px_rgba(20,29,64,0.05)] border border-slate-200/70 dark:border-slate-800 overflow-hidden">
      <div className="p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-[#0F172A] dark:text-white flex items-center gap-2">
            <BadgeCheck className="w-5 h-5 text-[#0046FF]" />
            {tr('التايتلات والصلاحيات')}
          </h2>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1 max-w-2xl leading-relaxed">
            {tr('كل موظف بتختارله تايتل في «إضافة موظف»، والتايتل هو اللي بيحدد يشوف إيه.')}
          </p>
          <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900 text-xs font-extrabold">
            <Crown className="w-3.5 h-3.5 shrink-0" />
            {tr('لوحة الإدارة لصاحب السيستم بس:')} <span className="font-latin" dir="ltr">{OWNER_EMAIL}</span> {tr('— ثابت في الكود ومش بيتغيّر من هنا.')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange([...titles, { id: newId(), name: '', admin: false, evaluates: false, leadsTeam: false, evaluated: false }])}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-extrabold shadow-[0_8px_20px_rgba(22,163,74,0.25)]"
        >
          <Plus className="w-4 h-4" />
          {tr('إضافة تايتل')}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[1240px]">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/60 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
              <th className="ps-6 pe-3 py-3 text-start">{tr('التايتل')}</th>
              {PERMS.map((p) => (
                <th key={p.key} className="px-3 py-3 text-center" title={tr(p.hint)}>
                  <span className="inline-flex flex-col items-center gap-1">
                    <span className="text-[#0046FF] dark:text-blue-400">{p.icon}</span>
                    {tr(p.label)}
                  </span>
                </th>
              ))}
              {SCOPES.map((p) => (
                <th key={p.key} className="px-2 py-3 text-center" title={tr(p.hint)}>
                  <span className="inline-flex flex-col items-center gap-1">
                    <span className="text-[#0046FF] dark:text-blue-400">{p.icon}</span>
                    {tr(p.label)}
                  </span>
                </th>
              ))}
              <th className="px-3 py-3 text-center">{tr('الموظفين')}</th>
              <th className="pe-6 ps-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {titles.map((t) => {
              const used = usage(t.id);
              const bad = !t.name.trim() || dupName(t);
              const lastAdmin = Boolean(t.owner);
              return (
                <tr key={t.id} className="border-t border-slate-100 dark:border-slate-800/70 hover:bg-[#EEF0FA]/40 dark:hover:bg-slate-800/30">
                  <td className="ps-6 pe-3 py-3">
                    <input
                      value={t.name}
                      onChange={(e) => patch(t.id, { name: e.target.value })}
                      placeholder={tr('اسم التايتل')}
                      className={`w-52 min-h-[40px] px-3 rounded-xl bg-[#EEF0FA] dark:bg-slate-900 border text-sm font-bold dark:text-white outline-none focus:border-[#0046FF] ${bad ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'}`}
                    />
                    {t.owner && (
                      <span className="ms-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900 text-[11px] font-extrabold align-middle" title={tr('أدمن النظام: صلاحية الإدارة دايماً شغالة ومش بيتحذف')}>
                        <Crown className="w-3.5 h-3.5" />
                        {tr('أدمن النظام')}
                      </span>
                    )}
                    {bad && <div className="text-[11px] font-bold text-[#DC2626] mt-1">{t.name.trim() ? tr('الاسم ده متكرر') : tr('اكتب اسم التايتل')}</div>}
                  </td>
                  {PERMS.map((p) => {
                    const on = Boolean(t[p.key]);
                    const locked = false;
                    return (
                      <td key={p.key} className="px-3 py-3 text-center">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={`${t.name} — ${tr(p.label)}`}
                          title={locked ? tr('صاحب السيستم بيدير السيستم — مش بيقيّم مكالمات ومش بيتقيّم') : tr(p.hint)}
                          disabled={locked}
                          onClick={() => set(t.id, p.key, !on)}
                          className={`relative w-11 h-6 rounded-full transition-colors duration-300 disabled:opacity-60 ${on ? (p.key === 'admin' ? 'bg-amber-500' : 'bg-[#0046FF]') : 'bg-slate-300 dark:bg-slate-700'}`}
                        >
                          <span
                            className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all duration-300 ease-[cubic-bezier(.34,1.56,.64,1)]"
                            style={{ insetInlineStart: on ? 'calc(100% - 1.375rem)' : '0.125rem' }}
                          />
                        </button>
                      </td>
                    );
                  })}
                  {SCOPES.map((p) => {
                    const value = titlePerms(t)[p.key];
                    return (
                      <td key={p.key} className="px-2 py-3 text-center">
                        <select
                          value={value}
                          aria-label={`${t.name} — ${tr(p.label)}`}
                          title={tr(p.hint)}
                          onChange={(e) => patch(t.id, { [p.key]: e.target.value } as Partial<JobTitle>)}
                          className={`min-h-[36px] px-2 rounded-xl border text-xs font-extrabold outline-none focus:border-[#0046FF] disabled:opacity-60 ${
                            value === 'none'
                              ? 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                              : 'bg-blue-50 text-[#0046FF] border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900'
                          }`}
                        >
                          {p.options.map(([v, l]) => (
                            <option key={v} value={v}>
                              {tr(l)}
                            </option>
                          ))}
                        </select>
                      </td>
                    );
                  })}
                  <td className="px-3 py-3 text-center font-num font-extrabold text-slate-700 dark:text-slate-200">{used}</td>
                  <td className="pe-6 ps-3 py-3 text-end">
                    <button
                      type="button"
                      disabled={used > 0 || lastAdmin}
                      onClick={() => onChange(titles.filter((x) => x.id !== t.id))}
                      title={used > 0 ? trf('مستخدم مع {0} موظف — غيّر تايتلهم الأول', [used]) : tr('حذف التايتل')}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-[#DC2626] disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-500"
                      aria-label={tr('حذف التايتل')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="m-6 mt-4 p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed flex gap-2.5">
        <Info className="w-4 h-4 shrink-0 text-[#0046FF] mt-0.5" />
        <div>
          <span className="font-extrabold">{tr('أدمن النظام')}:</span> {tr('التايتل اللي عليه التاج (Quality Manager) هو أدمن السيستم — صلاحية الإدارة بتاعته مقفولة على «شغالة» ومش بيتحذف، حتى لو غيّرت اسمه. لما تسجيل الدخول يتفعّل، هو بس اللي هيقدر يعدّل التاب دي.')}
          <br />
          {tr('«بيتقيّم على مكالماته» ما بيتجمعش مع «يقيّم مكالمات» أو «مسؤول فريق». التايتل اللي مستخدم مع موظفين مش بيتحذف لحد ما تغيّر تايتلهم. والتعديلات بتتحفظ لما تدوس «حفظ التغييرات» فوق.')}
          <br />
          {tr('إخفاء أيقونة الإدارة بيشتغل مع تسجيل الدخول بإيميل الشركة — لحد ما يتفعّل، الأيقونة ظاهرة ومقفولة بالباسورد زي دلوقتي.')}
        </div>
      </div>
    </section>
  );
};
