// Sign-in with Zoho (OpenID Connect, authorization-code flow) + cookie sessions.
// Only people in the Admin → Employees directory (by email) — plus the system owner (OWNER_EMAIL) — get in;
// what they see comes from their job title.
import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type { AppConfig, SessionUser } from '../src/types.ts';
import { OWNER_EMAIL, isOwnerEmail, jobTitles, lockPerms, titleOf, titlePerms } from '../src/utils/people.ts';
import { createSession, deleteSession, sessionEmail } from './db.ts';

export type AuthMode = 'zoho' | 'dev' | 'unconfigured';

const CLIENT_ID = process.env.ZOHO_CLIENT_ID?.trim() || '';
const CLIENT_SECRET = process.env.ZOHO_CLIENT_SECRET?.trim() || '';
const ACCOUNTS_URL = (process.env.ZOHO_ACCOUNTS_URL?.trim() || 'https://accounts.zoho.com').replace(/\/+$/, '');
const APP_URL = (process.env.APP_URL?.trim() || '').replace(/\/+$/, '');
const SESSION_DAYS = Math.max(1, Number(process.env.SESSION_DAYS) || 7);
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const COOKIE = 'eqa_session';
const STATE_COOKIE = 'eqa_oauth';
const SECURE = APP_URL.startsWith('https://');

export const AUTH_MODE: AuthMode =
  process.env.AUTH_MODE === 'dev'
    ? 'dev'
    : CLIENT_ID && CLIENT_SECRET && APP_URL
      ? 'zoho'
      : process.env.NODE_ENV === 'production'
        ? 'unconfigured'
        : 'dev';

if (AUTH_MODE === 'dev') console.warn('[auth] AUTH_MODE=dev — anyone can sign in by typing an email. Never use this on the real server.');
if (AUTH_MODE === 'unconfigured') console.warn('[auth] Zoho sign-in is not configured (ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET / APP_URL). Nobody can sign in yet.');
console.log(`[auth] system owner (only Admin Panel account): ${OWNER_EMAIL}`);

// Zoho data centres (the callback tells us which one the user belongs to)
const ZOHO_ACCOUNTS = /^https:\/\/accounts\.zoho\.(com|eu|in|com\.au|jp|com\.cn|sa|ca|uk)$/;

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

function readCookie(req: Request, name: string): string {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}
function setCookie(res: Response, name: string, value: string, maxAgeMs: number): void {
  const isHttps = SECURE || Boolean(res.req?.secure);
  const sameSite = AUTH_MODE === 'dev' && isHttps ? 'SameSite=None' : 'SameSite=Lax';
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', sameSite, `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (isHttps) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev : prev ? [String(prev)] : [];
  res.setHeader('Set-Cookie', [...list, parts.join('; ')]);
}

/** Who this email is in the directory, with their page access — or null if they may not sign in. */
export function resolveUser(email: string, config: AppConfig): SessionUser | null {
  const e = email.trim().toLowerCase();
  if (!e) return null;
  const person = config.agents.find((a) => (a.email || '').trim().toLowerCase() === e && (a.active !== false || isOwnerEmail(e)));
  const owner = isOwnerEmail(e);
  if (!person && !owner) return null;
  const titles = jobTitles(config);
  const title = person ? titleOf(person, titles) : titles.find((t) => t.owner);
  const perms = lockPerms(titlePerms(title), owner);
  return {
    email: e,
    name: person?.name || e.split('@')[0],
    personId: person?.id || '',
    title: title?.name || '',
    perms,
  };
}

export interface AuthDeps {
  getConfig: () => AppConfig;
  /** is an AI provider set (the client hides the AI box if not) */
  aiEnabled?: () => boolean;
  audit: (actor: string, action: 'auth.login' | 'auth.denied' | 'auth.logout', summary: string) => void;
}

export function currentUser(req: Request, deps: AuthDeps): SessionUser | null {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const email = sessionEmail(sha(token));
  return email ? resolveUser(email, deps.getConfig()) : null;
}

/** Express middleware: 401 unless signed in (and still in the directory). Puts the user on res.locals.user. */
export function requireUser(deps: AuthDeps) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = currentUser(req, deps);
    if (!user) {
      res.status(401).json({ error: 'لازم تسجّل دخول بإيميل إنجيسوفت.', auth: AUTH_MODE });
      return;
    }
    res.locals.user = user;
    next();
  };
}

function startSession(res: Response, email: string): void {
  const token = crypto.randomBytes(32).toString('base64url');
  createSession(sha(token), email.toLowerCase(), SESSION_MS);
  setCookie(res, COOKIE, token, SESSION_MS);
}

function decodeJwt(jwt: string): Record<string, unknown> | null {
  const part = jwt.split('.')[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function registerAuthRoutes(app: Express, deps: AuthDeps): void {
  app.get('/api/me', (req: Request, res: Response) => {
    const user = currentUser(req, deps);
    if (!user) {
      res.status(401).json({ auth: AUTH_MODE });
      return;
    }
    res.json({ user, auth: AUTH_MODE, ai: deps.aiEnabled ? deps.aiEnabled() : false });
  });

  // ---- Zoho: step 1 — send the browser to Zoho
  app.get('/auth/login', (_req: Request, res: Response) => {
    if (AUTH_MODE !== 'zoho') {
      res.redirect('/?login_error=not_configured');
      return;
    }
    const state = crypto.randomBytes(16).toString('base64url');
    const nonce = crypto.randomBytes(16).toString('base64url');
    setCookie(res, STATE_COOKIE, `${state}.${nonce}`, 10 * 60 * 1000);
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: CLIENT_ID,
      scope: 'openid email profile',
      redirect_uri: `${APP_URL}/auth/callback`,
      state,
      nonce,
      prompt: 'select_account',
    });
    res.redirect(`${ACCOUNTS_URL}/oauth/v2/auth?${q}`);
  });

  // ---- Zoho: step 2 — Zoho sends the user back with a one-time code
  app.get('/auth/callback', async (req: Request, res: Response) => {
    const fail = (why: string) => res.redirect(`/?login_error=${why}`);
    if (AUTH_MODE !== 'zoho') return fail('not_configured');
    const [state, nonce] = readCookie(req, STATE_COOKIE).split('.');
    setCookie(res, STATE_COOKIE, '', 0);
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code || !state || req.query.state !== state) return fail('expired');
    const server = typeof req.query['accounts-server'] === 'string' && ZOHO_ACCOUNTS.test(req.query['accounts-server']) ? req.query['accounts-server'] : ACCOUNTS_URL;
    try {
      const r = await fetch(`${server}/oauth/v2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          redirect_uri: `${APP_URL}/auth/callback`,
          code,
        }),
      });
      const tok = (await r.json()) as { id_token?: string; error?: string };
      const claims = tok.id_token ? decodeJwt(tok.id_token) : null;
      // The token came straight from Zoho over HTTPS with our secret; still check it is for us and fresh.
      const ok =
        claims &&
        claims.aud === CLIENT_ID &&
        typeof claims.exp === 'number' &&
        claims.exp * 1000 > Date.now() &&
        String(claims.iss || '').includes('zoho') &&
        (claims.nonce === undefined || claims.nonce === nonce) &&
        claims.email_verified !== false &&
        typeof claims.email === 'string';
      if (!ok) {
        console.error('[auth] Zoho token rejected', tok.error || '');
        return fail('zoho');
      }
      const email = String(claims!.email).toLowerCase();
      const user = resolveUser(email, deps.getConfig());
      if (!user) {
        deps.audit(email, 'auth.denied', `محاولة دخول بإيميل مش متسجّل: ${email}`);
        return fail('not_allowed');
      }
      startSession(res, email);
      deps.audit(user.name, 'auth.login', `تسجيل دخول (${user.title || '—'})`);
      res.redirect('/');
    } catch (err) {
      console.error('[auth] Zoho sign-in failed', err);
      fail('zoho');
    }
  });

  // ---- testing only (AUTH_MODE=dev): type an email from the directory
  app.post('/auth/dev-login', (req: Request, res: Response) => {
    if (AUTH_MODE !== 'dev') {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const user = resolveUser(email, deps.getConfig());
    if (!user) {
      res.status(403).json({ error: 'الإيميل ده مش متسجّل في «إضافة موظف».' });
      return;
    }
    startSession(res, email);
    deps.audit(user.name, 'auth.login', `تسجيل دخول تجريبي (${user.title || '—'})`);
    res.json({ user });
  });

  app.post('/auth/logout', (req: Request, res: Response) => {
    const token = readCookie(req, COOKIE);
    if (token) {
      const user = currentUser(req, deps);
      deleteSession(sha(token));
      if (user) deps.audit(user.name, 'auth.logout', 'تسجيل خروج');
    }
    setCookie(res, COOKIE, '', 0);
    res.json({ ok: true });
  });
}
