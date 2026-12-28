/**
 * The testers' real history for the stage (HOR-7871, deploy/stage.md): every beta account pulled from a server's export
 * call (online/src/accountExport.ts, read-only, the admin key) into a fixture folder, and a fixture put into a stage's
 * storage (stores.ts) as that account's records stand. A fixture is players' data: it lives in the git-ignored .stage/
 * (or wherever --out says), never in the repo, and tests/noGameFiles.test.ts refuses one committed.
 *
 *   node tools/stage/fixtures.ts pull [--base https://api-staging.d2survivors.example] [--out .stage/fixtures/<date>]
 *     [--id <account>] [--all]       every account that played (or every one), or one; the key from the environment
 *                                    or .env.deploy (ONLINE_STAGING_ADMIN_KEY), never printed; --key for another server
 *   node tools/stage/fixtures.ts show <dir>   what a fixture folder holds: each account's runs, places and logs
 *
 * One file a account, `<id>.json`: the manifest (its D1 rows, each mode's tables with their SQL), each table's rows,
 * and each run log R2 holds of it.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Alarms, fileD1, objectFile, objectName, writeFileMade } from './stores.ts';

export interface Fixture {
  account: string;
  exported: { at: number; environment: string };
  d1: Record<string, Record<string, unknown>[]>;
  objects: Record<string, { tables: { name: string; sql: string; rows: number }[]; alarm: number | null }>;
  rows: Record<string, Record<string, Record<string, unknown>[]>>;
  r2: Record<string, string>;
}

const ROOT = resolve(import.meta.dirname, '../..');

/** A line of .env.deploy, from this checkout or the main one (a worktree has none of its own), or the environment. */
export function deployValue(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  let common = ROOT;
  try {
    common = join(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim(), '..');
  } catch {
    // Not a git checkout: this one alone.
  }
  for (const dir of [ROOT, common]) {
    const file = join(dir, '.env.deploy');
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((text) => text.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  return undefined;
}

/** One GET of the export call: its JSON, or an error naming the status (never the key). */
async function ask(base: string, key: string, query: string): Promise<Record<string, any>> {
  const answer = await fetch(`${base}/v1/admin/account/export?${query}`, { headers: { authorization: `Bearer ${key}`, 'x-d2s-build': 'dev' } });
  const text = await answer.text();
  if (!answer.ok) throw new Error(`the export call answered ${answer.status} for ?${query.replace(/object=[^&]*/, 'object=…')}: ${text.slice(0, 200)}`);
  return JSON.parse(text) as Record<string, any>;
}

/** An account's whole fixture, read page by page from the export call at `base`. */
export async function pullAccount(base: string, key: string, id: string): Promise<Fixture> {
  const manifest = await ask(base, key, `id=${encodeURIComponent(id)}`);
  const rows: Fixture['rows'] = {};
  for (const [mode, held] of Object.entries(manifest.objects as Fixture['objects'])) {
    rows[mode] = {};
    for (const table of held.tables) {
      const all: Record<string, unknown>[] = [];
      let after = 0;
      for (;;) {
        const page = await ask(base, key, `id=${encodeURIComponent(id)}&mode=${mode}&table=${encodeURIComponent(table.name)}&after=${after}`);
        all.push(...(page.rows as Record<string, unknown>[]));
        if (page.next === null) break;
        after = page.next as number;
      }
      rows[mode][table.name] = all;
    }
  }
  const r2: Record<string, string> = {};
  for (const { key: object } of manifest.r2 as { key: string }[]) r2[object] = (await ask(base, key, `id=${encodeURIComponent(id)}&object=${encodeURIComponent(object)}`)).base64 as string;
  return { account: id, exported: manifest.exported, d1: manifest.d1, objects: manifest.objects, rows, r2 };
}

/** The accounts to pull: those that played, or every one. */
export async function listAccounts(base: string, key: string, all = false): Promise<string[]> {
  const ids: string[] = [];
  let after = '';
  for (;;) {
    const page = await ask(base, key, `list=1${all ? '&all=1' : ''}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    ids.push(...(page.accounts as { id: string }[]).map((a) => a.id));
    if (!page.next) return ids;
    after = page.next as string;
  }
}

/** A JSON cell back to SQLite: {$b64} a blob. */
const value = (v: unknown): SQLInputValue => (v && typeof v === 'object' && '$b64' in (v as object) ? new Uint8Array(Buffer.from(String((v as { $b64: string }).$b64), 'base64')) : (v as SQLInputValue));

/**
 * A fixture put into a stage's folder, no server running: each mode's object file made with its tables' SQL and rows
 * (rowids kept), its alarm, its run logs in the RUNS bucket's folder, and its D1 rows into `d1.sqlite` (`migrations`, the old
 * commit's, applied first where they weren't), each column the table has now, the others said. What it left out.
 */
export function importFixture(state: string, fixture: Fixture, migrations: string, runsBucket = 'RUNS'): string[] {
  const said: string[] = [];
  // The directory as the old commit's server makes it: its migrations applied, where they weren't.
  fileD1(join(state, 'd1.sqlite'), migrations).db.close();
  const alarms = new Alarms(join(state, 'objects', 'alarms.json'));
  for (const [mode, held] of Object.entries(fixture.objects)) {
    if (!held.tables.length) continue;
    const name = `${fixture.account}:${mode}`;
    const file = objectFile(join(state, 'objects'), name);
    mkdirSync(join(state, 'objects'), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec('BEGIN');
    for (const table of held.tables) {
      db.exec(table.sql.replace(/^CREATE TABLE\s+(?!IF NOT EXISTS)/i, 'CREATE TABLE IF NOT EXISTS '));
      for (const row of fixture.rows[mode]?.[table.name] ?? []) {
        const { _rowid, ...cells } = row;
        const columns = Object.keys(cells);
        db.prepare(`INSERT OR REPLACE INTO "${table.name}" (rowid, ${columns.map((c) => `"${c}"`).join(', ')}) VALUES (?, ${columns.map(() => '?').join(', ')})`).run(Number(_rowid), ...columns.map((c) => value(cells[c])));
      }
    }
    db.exec('COMMIT');
    db.close();
    if (held.alarm !== null) alarms.set(name, held.alarm);
  }
  alarms.save();
  for (const [key, base64] of Object.entries(fixture.r2)) writeFileMade(join(state, 'r2', runsBucket, encodeURIComponent(key)), Buffer.from(base64, 'base64'));
  const d1 = new DatabaseSync(join(state, 'd1.sqlite'));
  d1.exec('PRAGMA foreign_keys = OFF');
  d1.exec('BEGIN');
  for (const [table, rows] of Object.entries(fixture.d1)) {
    const has = new Set((d1.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map((c) => c.name));
    if (!has.size) {
      said.push(`D1 table ${table} isn't in this commit's directory: its ${rows.length} row(s) left out`);
      continue;
    }
    for (const row of rows) {
      const columns = Object.keys(row).filter((c) => has.has(c));
      const dropped = Object.keys(row).filter((c) => !has.has(c));
      if (dropped.length) said.push(`D1 ${table}: column(s) ${dropped.join(', ')} not in this commit's directory`);
      d1.prepare(`INSERT OR REPLACE INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...columns.map((c) => value(row[c])));
    }
  }
  d1.exec('COMMIT');
  d1.close();
  return [...new Set(said)];
}

/** D1's tables never put in a fixture (accountExport.ts's PRIVATE): a way into an account, or nobody's. */
const PRIVATE = new Set(['sessions', 'identities', 'oauth_starts', 'oauth_handoffs', 'codes', 'codes_new', 'code_attempts', 'limits', 'd1_migrations']);

/** A blob as the export writes it. */
const cellOf = (v: unknown) => (v instanceof Uint8Array ? { $b64: Buffer.from(v).toString('base64') } : v);

/**
 * An account's fixture read straight from a stage's storage, in the export call's shape (accountExport.ts): what the
 * stage makes its own history from where it has no testers' records, and what proves an import gives back what it took.
 */
export function fixtureFromState(state: string, account: string, at = Date.now()): Fixture {
  const objects: Fixture['objects'] = {};
  const rows: Fixture['rows'] = {};
  const alarms = new Alarms(join(state, 'objects', 'alarms.json'));
  for (const mode of ['softcore', 'hardcore']) {
    const file = objectFile(join(state, 'objects'), `${account}:${mode}`);
    objects[mode] = { tables: [], alarm: alarms.get(`${account}:${mode}`) };
    rows[mode] = {};
    if (!existsSync(file)) continue;
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      for (const t of db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all() as { name: string; sql: string }[]) {
        const all = (db.prepare(`SELECT rowid AS _rowid, * FROM "${t.name}" ORDER BY rowid`).all() as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, cellOf(v)])));
        objects[mode].tables.push({ name: t.name, sql: t.sql, rows: all.length });
        rows[mode][t.name] = all;
      }
    } finally {
      db.close();
    }
  }
  const d1: Fixture['d1'] = {};
  const db = new DatabaseSync(join(state, 'd1.sqlite'), { readOnly: true });
  try {
    for (const { name, sql } of db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all() as { name: string; sql: string }[]) {
      if (PRIVATE.has(name)) continue;
      const column = name === 'accounts' ? 'id' : /[(,]\s*account\s+TEXT/i.test(sql ?? '') ? 'account' : null;
      if (!column) continue;
      d1[name] = (db.prepare(`SELECT * FROM "${name}" WHERE "${column}" = ?`).all(account) as Record<string, unknown>[]).map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, /address|folded/i.test(k) ? null : cellOf(v)])));
    }
  } finally {
    db.close();
  }
  const r2: Fixture['r2'] = {};
  const runs = join(state, 'r2', 'RUNS');
  if (existsSync(runs)) {
    for (const f of readdirSync(runs)) {
      const key = decodeURIComponent(f);
      if (key.startsWith(`runs/${account}/`)) r2[key] = readFileSync(join(runs, f)).toString('base64');
    }
  }
  return { account, exported: { at, environment: 'stage' }, d1, objects, rows, r2 };
}

/** The accounts a stage's storage holds (each with an object of its own). */
export function accountsIn(state: string): string[] {
  const dir = join(state, 'objects');
  if (!existsSync(dir)) return [];
  return [...new Set(readdirSync(dir).filter((f) => f.endsWith('.sqlite')).map(objectName).filter((n) => n.includes(':')).map((n) => n.slice(0, n.lastIndexOf(':'))))].sort();
}

/** Every fixture in a folder. */
export function readFixtures(dir: string): Fixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture);
}

/** What a fixture holds, a line: its runs and how they stand, its places, its logs. */
export function describe(f: Fixture): string {
  const parts: string[] = [];
  for (const [mode, tables] of Object.entries(f.rows)) {
    const runs = tables.runs ?? [];
    if (!runs.length) continue;
    const proofs = new Map<string, number>();
    for (const r of runs) proofs.set(String(r.proof ?? 'none'), (proofs.get(String(r.proof ?? 'none')) ?? 0) + 1);
    parts.push(`${mode}: ${runs.length} runs (${[...proofs].map(([k, n]) => `${n} ${k}`).join(', ')})`);
  }
  const board = f.d1.board_runs ?? [];
  return `${f.account} ${String(f.d1.accounts?.[0]?.name ?? '')}: ${parts.join('; ') || 'no runs'}; ${board.length} board rows; ${Object.keys(f.r2).length} logs in R2`;
}

if (process.argv[1] === import.meta.filename) {
  const args = process.argv.slice(2);
  const opt = (name: string, fallback = '') => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
  };
  if (args[0] === 'pull') {
    const base = opt('base', 'https://api-staging.d2survivors.example').replace(/\/$/, '');
    const key = opt('key') || deployValue(base.includes('staging') ? 'ONLINE_STAGING_ADMIN_KEY' : 'ONLINE_LIVE_ADMIN_KEY') || '';
    if (!key) throw new Error('No admin key: ONLINE_STAGING_ADMIN_KEY in the environment or .env.deploy, or --key.');
    const out = resolve(opt('out', join(ROOT, '.stage', 'fixtures', new Date().toISOString().slice(0, 10))));
    const ids = opt('id') ? [opt('id')] : await listAccounts(base, key, args.includes('--all'));
    mkdirSync(out, { recursive: true });
    for (const id of ids) {
      const fixture = await pullAccount(base, key, id);
      writeFileSync(join(out, `${id}.json`), JSON.stringify(fixture), { mode: 0o600 });
      console.log(describe(fixture));
    }
    console.log(`${ids.length} account(s) into ${out}`);
  } else if (args[0] === 'show') {
    for (const f of readFixtures(resolve(args[1]))) console.log(describe(f));
  } else {
    console.log('node tools/stage/fixtures.ts pull [--base url] [--out dir] [--id account] [--all] | show <dir>');
    process.exit(2);
  }
}
