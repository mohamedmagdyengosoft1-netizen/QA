// SQLite storage (Node's built-in node:sqlite — no native module to compile).
// One file, safe with several people saving at once, daily backups next to it.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppConfig, CoachingCase, EvaluationSubmission, ShareLink } from '../src/types.ts';
import type { AuditEntry } from '../src/utils/audit.ts';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), '.data'));
const DB_FILE = path.join(DATA_DIR, 'engosoft-qa.db');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const LEGACY_STORE = path.join(DATA_DIR, 'engosoft-store.json');
const LEGACY_AUDIT = path.join(DATA_DIR, 'audit-log.jsonl');
const KEEP_BACKUPS = Number(process.env.BACKUP_KEEP_DAYS) || 14;

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS evaluations (
    id TEXT PRIMARY KEY,
    employee TEXT, evaluator TEXT, call_date TEXT, submitted_at TEXT,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS ev_employee ON evaluations(employee);
  CREATE INDEX IF NOT EXISTS ev_evaluator ON evaluations(evaluator);
  CREATE INDEX IF NOT EXISTS ev_date ON evaluations(call_date);
  CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, at TEXT NOT NULL, actor TEXT, action TEXT, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS audit_at ON audit(at);
  CREATE TABLE IF NOT EXISTS coaching (
    id TEXT PRIMARY KEY, agent TEXT, assignee TEXT, status TEXT, created_at TEXT, due_at TEXT,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS coaching_agent ON coaching(agent);
  CREATE INDEX IF NOT EXISTS coaching_assignee ON coaching(assignee);
  CREATE TABLE IF NOT EXISTS share_links (token TEXT PRIMARY KEY, id TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
  -- the audit log is append-only: the app never updates or deletes from it
  CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
  CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
`);

function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---------------------------------------------------------------- config
export function loadConfigRaw(): Partial<AppConfig> | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get('config') as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as Partial<AppConfig>) : null;
}
export function saveConfig(config: AppConfig): void {
  db.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('config', JSON.stringify(config));
}

// ---------------------------------------------------------------- evaluations
const upsertEv = db.prepare(
  `INSERT INTO evaluations(id, employee, evaluator, call_date, submitted_at, data) VALUES(?, ?, ?, ?, ?, ?)
   ON CONFLICT(id) DO UPDATE SET employee = excluded.employee, evaluator = excluded.evaluator,
     call_date = excluded.call_date, submitted_at = excluded.submitted_at, data = excluded.data`,
);
const putEv = (e: EvaluationSubmission) => upsertEv.run(e.id, e.employee || '', e.evaluator || '', e.callDate || '', e.timestamp || '', JSON.stringify(e));

export function loadEvaluations(): EvaluationSubmission[] {
  const rows = db.prepare('SELECT data FROM evaluations ORDER BY submitted_at DESC').all() as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as EvaluationSubmission);
}
export function saveEvaluation(e: EvaluationSubmission): void {
  putEv(e);
}
export function saveEvaluations(list: EvaluationSubmission[]): void {
  tx(() => list.forEach(putEv));
}
export function deleteEvaluation(id: string): boolean {
  return Number(db.prepare('DELETE FROM evaluations WHERE id = ?').run(id).changes) > 0;
}

// ---------------------------------------------------------------- coaching cases
const upsertCase = db.prepare(
  `INSERT INTO coaching(id, agent, assignee, status, created_at, due_at, data) VALUES(?, ?, ?, ?, ?, ?, ?)
   ON CONFLICT(id) DO UPDATE SET agent = excluded.agent, assignee = excluded.assignee, status = excluded.status,
     created_at = excluded.created_at, due_at = excluded.due_at, data = excluded.data`,
);
export function loadCoaching(): CoachingCase[] {
  const rows = db.prepare('SELECT data FROM coaching ORDER BY created_at DESC').all() as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as CoachingCase);
}
export function saveCase(c: CoachingCase): void {
  upsertCase.run(c.id, c.agent, c.assignee, c.status, c.createdAt, c.dueAt, JSON.stringify(c));
}
export function deleteCase(id: string): void {
  db.prepare('DELETE FROM coaching WHERE id = ?').run(id);
}

// ---------------------------------------------------------------- read-only share links (HR)
export function listShareLinks(): ShareLink[] {
  return (db.prepare('SELECT data FROM share_links').all() as Array<{ data: string }>).map((r) => JSON.parse(r.data) as ShareLink);
}
export function saveShareLink(l: ShareLink): void {
  db.prepare('INSERT INTO share_links(token, id, data) VALUES(?, ?, ?) ON CONFLICT(token) DO UPDATE SET data = excluded.data').run(l.token, l.id, JSON.stringify(l));
}
export function shareLinkByToken(token: string): ShareLink | null {
  const r = db.prepare('SELECT data FROM share_links WHERE token = ?').get(token) as { data: string } | undefined;
  return r ? (JSON.parse(r.data) as ShareLink) : null;
}

// ---------------------------------------------------------------- audit (append-only)
export function appendAudit(e: AuditEntry): void {
  db.prepare('INSERT INTO audit(id, at, actor, action, data) VALUES(?, ?, ?, ?, ?)').run(e.id, e.at, e.actor, e.action, JSON.stringify(e));
}
export function readAudit(limit = 5000): AuditEntry[] {
  const rows = db.prepare('SELECT data FROM audit ORDER BY at DESC LIMIT ?').all(limit) as Array<{ data: string }>;
  return rows.map((r) => JSON.parse(r.data) as AuditEntry);
}

// ---------------------------------------------------------------- sessions (only a hash of the cookie is stored)
export function createSession(tokenHash: string, email: string, ttlMs: number): void {
  const now = Date.now();
  db.prepare('INSERT INTO sessions(token_hash, email, created_at, expires_at) VALUES(?, ?, ?, ?)').run(tokenHash, email, now, now + ttlMs);
}
export function sessionEmail(tokenHash: string): string | null {
  const row = db.prepare('SELECT email, expires_at FROM sessions WHERE token_hash = ?').get(tokenHash) as { email: string; expires_at: number } | undefined;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    deleteSession(tokenHash);
    return null;
  }
  return row.email;
}
export function deleteSession(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}
export function purgeExpiredSessions(): void {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
}

// ---------------------------------------------------------------- one-time import of the old JSON files
export function migrateLegacyFiles(): void {
  if (!loadConfigRaw() && fs.existsSync(LEGACY_STORE)) {
    try {
      const old = JSON.parse(fs.readFileSync(LEGACY_STORE, 'utf8')) as { config?: AppConfig; evaluations?: EvaluationSubmission[] };
      tx(() => {
        if (old.config) saveConfig(old.config);
        (old.evaluations || []).filter((e) => e && e.id).forEach(putEv);
      });
      fs.renameSync(LEGACY_STORE, `${LEGACY_STORE}.migrated`);
      console.log(`[db] imported ${old.evaluations?.length ?? 0} evaluations from engosoft-store.json`);
    } catch (err) {
      console.error('[db] could not import engosoft-store.json', err);
    }
  }
  if (fs.existsSync(LEGACY_AUDIT)) {
    try {
      const lines = fs.readFileSync(LEGACY_AUDIT, 'utf8').split('\n').filter(Boolean);
      tx(() => {
        for (const l of lines) {
          try {
            const e = JSON.parse(l) as AuditEntry;
            db.prepare('INSERT OR IGNORE INTO audit(id, at, actor, action, data) VALUES(?, ?, ?, ?, ?)').run(e.id, e.at, e.actor, e.action, l);
          } catch {
            /* skip a damaged line */
          }
        }
      });
      fs.renameSync(LEGACY_AUDIT, `${LEGACY_AUDIT}.migrated`);
    } catch (err) {
      console.error('[db] could not import audit-log.jsonl', err);
    }
  }
}

// ---------------------------------------------------------------- daily backups: .data/backups/engosoft-qa-YYYY-MM-DD.db
export function backupNow(): string | null {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const file = path.join(BACKUP_DIR, `engosoft-qa-${new Date().toISOString().slice(0, 10)}.db`);
    if (fs.existsSync(file)) fs.rmSync(file);
    db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
    const old = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => /^engosoft-qa-\d{4}-\d{2}-\d{2}\.db$/.test(f))
      .sort()
      .reverse()
      .slice(KEEP_BACKUPS);
    old.forEach((f) => fs.rmSync(path.join(BACKUP_DIR, f)));
    return file;
  } catch (err) {
    console.error('[db] backup failed', err);
    return null;
  }
}
export function scheduleBackups(): void {
  backupNow();
  setInterval(() => {
    backupNow();
    purgeExpiredSessions();
  }, 24 * 60 * 60 * 1000).unref();
}
