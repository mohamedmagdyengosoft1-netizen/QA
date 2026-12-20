// Lightweight UI translation layer.
// The UI is written in Arabic; tr() returns the English text from the EN
// dictionary when the active language is English, and falls back to the
// Arabic text when no translation exists (e.g. admin-added items).
// Stored data (attribute names, error reasons, call types, final results)
// stays in Arabic — tr() is applied only when displaying it.
import { EN } from './en';

export type Lang = 'ar' | 'en';

const STORAGE_KEY = 'engosoft-lang';

function readStoredLang(): Lang {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === 'en'
      ? 'en'
      : 'ar';
  } catch {
    return 'ar';
  }
}

let currentLang: Lang = readStoredLang();

export function getLang(): Lang {
  return currentLang;
}

/** Sets the active language, persists it, and updates <html lang/dir>. */
export function setLang(lang: Lang): void {
  currentLang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage unavailable — keep in memory only */
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
  }
}

export function getDir(): 'rtl' | 'ltr' {
  return currentLang === 'en' ? 'ltr' : 'rtl';
}

// English texts typed by the admin (attribute names, sections, pass definitions,
// error reasons). They take priority over the built-in dictionary.
let runtimeEN: Record<string, string> = {};

/** Replace the admin-provided translations (called when the config loads/changes). */
export function setRuntimeTranslations(map: Record<string, string>): void {
  runtimeEN = map;
}

/** Translate an Arabic UI string (or stored Arabic value) for display. */
export function tr(text: string): string {
  if (currentLang !== 'en' || !text) return text;
  return runtimeEN[text] ?? runtimeEN[text.trim()] ?? EN[text] ?? EN[text.trim()] ?? text;
}

/** Translate a template such as "حذف {0}" and fill its {n} placeholders. */
export function trf(template: string, args: unknown[]): string {
  return tr(template).replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)] ?? ''));
}
