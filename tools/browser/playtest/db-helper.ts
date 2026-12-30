// @ts-nocheck
// Playtest DB helper: seeds accounts/sessions, inspects server DB state, and
// runs the local adjudicator against the real d2-private-server modules.
import { existsSync, statSync } from 'node:fs';
import { openDb } from '../../../../d2-private-server/src/db.ts';
import { mintSession } from '../../../../d2-private-server/src/auth/session.ts';
import { REPLAY_LOCK, BUILD } from '../../../../d2-private-server/src/config.ts';
import { adjudicateRun } from '../../../../d2-private-server/src/replay/adjudicator.ts';
import { shutdownWarmWorker } from '../../../../d2-private-server/src/replay/verify.ts';

function parseArgs(argv: string[]) {
  const out = { cmd: '', flags: {} as Record<string, string | boolean> };
  const rest = [...argv];
  out.cmd = rest.shift() ?? '';
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) throw new Error(`unexpected argument: ${arg}`);
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      out.flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out.flags[key] = next;
      i++;
    } else {
      out.flags[key] = true;
    }
  }
  return out;
}

function requireFlag(flags: Record<string, string | boolean>, name: string): string {
  const v = flags[name];
  if (typeof v !== 'string' || !v.length) throw new Error(`missing required --${name}`);
  return v;
}

function optionalFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const v = flags[name];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw new Error(`--${name} requires a value`);
  return v;
}

function listColumns(db, table: string): Set<string> {
  return new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => String(c.name)));
}

function stripSaveAtStart(row: any) {
  if (!row) return null;
  const { save_at_start, ...rest } = row;
  const bytes = typeof save_at_start === 'string'
    ? save_at_start.length
    : save_at_start == null ? null : String(save_at_start).length;
  return { ...rest, save_at_start_bytes: bytes };
}

function uniqueName(db, base: string): string {
  const exists = db.prepare('SELECT 1 FROM accounts WHERE lower(name) = lower(?)').get(base);
  if (!exists) return base;
  const used = new Set(
    db.prepare('SELECT name FROM accounts WHERE name IS NOT NULL').all()
      .map((r) => String(r.name).toLowerCase()),
  );
  let n = 2;
  while (true) {
    const suffix = `~${n}`;
    const maxBase = Math.max(1, 20 - suffix.length);
    const candidate = `${base.length + suffix.length > 20 ? base.slice(0, maxBase) : base}${suffix}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
    n++;
  }
}

function cmdSeedAccount(flags: Record<string, string | boolean>) {
  const dbPath = requireFlag(flags, 'db');
  const displayName = optionalFlag(flags, 'name');
  const accountId = optionalFlag(flags, 'account-id')
    ?? `acct_playtest_${crypto.randomUUID().slice(0, 8)}`;
  const db = openDb(dbPath);
  try {
    const cols = listColumns(db, 'accounts');
    const name = uniqueName(db, displayName || 'PlaytestHero');
    const now = Date.now();
    const row: Record<string, any> = {
      id: accountId,
      name,
      invite_needed: 0,
      claimed: 0,
      name_reset: 0,
      created_at: now,
    };
    if (cols.has('standing')) row.standing = 'ok';
    const keys = Object.keys(row);
    const sql = `INSERT INTO accounts (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
    db.prepare(sql).run(...keys.map((k) => row[k]));

    db.prepare(`INSERT INTO account_files (account_id, manifest_hash, build, install_kind, attested_at)
                VALUES (?, ?, ?, ?, ?)`)
      .run(accountId, 'seed', BUILD, 'browser', now);

    const token = mintSession(db, accountId);
    db.close();
    return {
      ok: true,
      accountId,
      name,
      token,
      build: BUILD,
      lockId: REPLAY_LOCK.lockId,
    };
  } catch (err) {
    try { db.close(); } catch { /* ignore */ }
    throw err;
  }
}

function cmdInspect(flags: Record<string, string | boolean>) {
  const dbPath = requireFlag(flags, 'db');
  const accountId = requireFlag(flags, 'account');
  const runId = optionalFlag(flags, 'run');
  const db = openDb(dbPath);
  try {
    const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) ?? null;
    const accountSignals = db.prepare('SELECT * FROM account_signals WHERE account_id = ?').get(accountId) ?? null;
    const saves = db.prepare(
      `SELECT account_id, mode, version, hash, save_rev, lineage_run_id, updated_at,
              length(save_json) AS save_bytes
       FROM saves WHERE account_id = ?`,
    ).all(accountId);

    const runsRaw = runId
      ? db.prepare('SELECT * FROM runs WHERE account_id = ? AND id = ? ORDER BY started_at ASC').all(accountId, runId)
      : db.prepare('SELECT * FROM runs WHERE account_id = ? ORDER BY started_at ASC').all(accountId);
    const runs = runsRaw.map(stripSaveAtStart);

    const epochsByRun: Record<string, any[]> = {};
    const actsByRun: Record<string, any[]> = {};
    const actionsByRun: Record<string, any[]> = {};
    const adjudicationsByRun: Record<string, any[]> = {};
    const epochStmt = db.prepare(
      `SELECT run_id, epoch_idx, tick_start, tick_end, turns_hash, server_unpaused_ms,
              received_at, act, act_completed, final, turns_hash_verified
       FROM run_epochs WHERE run_id = ? ORDER BY epoch_idx ASC`,
    );
    const actsStmt = db.prepare(
      'SELECT run_id, act, seed, issued_at FROM run_acts WHERE run_id = ? ORDER BY act ASC',
    );
    const actionsStmt = db.prepare('SELECT * FROM run_actions WHERE run_id = ? ORDER BY id ASC');
    const adjStmt = db.prepare('SELECT * FROM adjudications WHERE run_id = ?');
    for (const run of runs) {
      epochsByRun[run.id] = epochStmt.all(run.id);
      actsByRun[run.id] = actsStmt.all(run.id);
      actionsByRun[run.id] = actionsStmt.all(run.id);
      adjudicationsByRun[run.id] = adjStmt.all(run.id);
    }

    const auditTotal = db.prepare('SELECT COUNT(*) AS n FROM audit_log').get().n;
    let auditLog;
    if (auditTotal < 100) {
      auditLog = db.prepare('SELECT * FROM audit_log ORDER BY id ASC').all();
    } else {
      const targetIds = [accountId, ...runs.map((r) => r.id)];
      const placeholders = targetIds.map(() => '?').join(', ');
      auditLog = db.prepare(
        `SELECT * FROM audit_log WHERE target_id IN (${placeholders}) OR actor_id = ? ORDER BY id ASC`,
      ).all(...targetIds, accountId);
    }

    db.close();
    return {
      ok: true,
      account,
      accountSignals,
      saves,
      runs,
      epochsByRun,
      actsByRun,
      actionsByRun,
      adjudicationsByRun,
      auditLog,
    };
  } catch (err) {
    try { db.close(); } catch { /* ignore */ }
    throw err;
  }
}

async function cmdAdjudicate(flags: Record<string, string | boolean>) {
  const dbPath = requireFlag(flags, 'db');
  const runId = requireFlag(flags, 'run');
  const d2Dir = process.env.D2S_D2_DIR;
  if (!d2Dir) throw new Error('D2S_D2_DIR is not set');
  if (!existsSync(d2Dir) || !statSync(d2Dir).isDirectory()) {
    throw new Error(`D2S_D2_DIR does not exist or is not a directory: ${d2Dir}`);
  }
  const db = openDb(dbPath);
  try {
    const result = await adjudicateRun(db, runId, { decidedBy: 'playtest' });
    const rawRun = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId) ?? null;
    const run = stripSaveAtStart(rawRun);
    const accountId = rawRun?.account_id ?? null;
    const accountSignals = accountId
      ? (db.prepare('SELECT * FROM account_signals WHERE account_id = ?').get(accountId) ?? null)
      : null;
    const adjudicationRow = db.prepare('SELECT * FROM adjudications WHERE run_id = ?').get(runId) ?? null;
    const auditLog = db.prepare('SELECT * FROM audit_log WHERE target_id = ? ORDER BY id ASC').all(runId);
    return { ok: true, result, run, accountSignals, adjudicationRow, auditLog };
  } finally {
    await shutdownWarmWorker();
    try { db.close(); } catch { /* ignore */ }
  }
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  switch (cmd) {
    case 'seed-account':
      return cmdSeedAccount(flags);
    case 'inspect':
      return cmdInspect(flags);
    case 'adjudicate':
      return await cmdAdjudicate(flags);
    default:
      throw new Error(`unknown command: ${cmd || '(none)'} (expected seed-account|inspect|adjudicate)`);
  }
}

try {
  const out = await main();
  process.stdout.write(JSON.stringify(out) + '\n');
  process.exit(0);
} catch (err) {
  const error = err instanceof Error ? err.message : String(err);
  process.stderr.write(JSON.stringify({ ok: false, error }) + '\n');
  process.exit(1);
}
