// An account's records as they are, for the stage (HOR-7871, deploy/stage.md): the release pipeline's part 1 plays each
// beta update on the Mac with the testers' real history before any player gets it, so it needs that history read out.
// Read-only, the moderator's key (moderation.ts), and staging's alone: on live it's refused unless ACCOUNT_EXPORT is
// "on" (the owner's word, wrangler.toml), as live's accounts are the players' own.
//
//   GET /v1/admin/account/export?list=1[&all=1][&after=<id>]  the accounts to pull: those that played (a board row, a
//                                                             claim), or every one with all=1, 1,000 a page
//   GET /v1/admin/account/export?id=<account>                 its manifest: the directory's rows that are its (D1),
//                                                             each mode's object's tables with their SQL and row count,
//                                                             and the run logs R2 keeps of it (keys and sizes)
//   GET /v1/admin/account/export?id=&mode=&table=[&after=<rowid>]  a page of one object table's rows, in rowid order
//   GET /v1/admin/account/export?id=&object=<key>             one of its run logs in R2, base64
//
// Left out on purpose: sessions, sign-in codes, identities and OAuth hand-offs (a way into the account), and the
// address hashes on its row (`address`, `folded`): the stage signs in as the account with its own session key.
import type { Env, Mode } from './env.ts';
import { MODES } from './env.ts';
import { ApiError } from './http.ts';

/** D1's tables never exported: a way into an account, or nobody's. */
const PRIVATE = new Set(['sessions', 'identities', 'oauth_starts', 'oauth_handoffs', 'codes', 'codes_new', 'code_attempts', 'limits', 'd1_migrations']);
/** A page of rows: at most this many, and about this many bytes of JSON. */
export const ROWS_MOST = 2000;
export const PAGE_BYTES = 3_000_000;
/** Run logs listed at most (each a run's input, kept till it's proven). */
const LOGS_MOST = 20_000;

/** A SQLite value as JSON: a blob as {$b64}. */
export function cell(value: unknown): unknown {
  if (value instanceof ArrayBuffer) return { $b64: bytesBase64(new Uint8Array(value)) };
  if (value instanceof Uint8Array) return { $b64: bytesBase64(value) };
  return value;
}

function bytesBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** An object's tables as its storage holds them: name, SQL and rows (Cloudflare's own `_cf_` tables left out). */
export function objectTables(sql: SqlStorage): { name: string; sql: string; rows: number }[] {
  const tables = sql.exec<{ name: string; sql: string }>("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").toArray();
  return tables.map((t) => ({ name: t.name, sql: t.sql, rows: Number(sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM "${t.name}"`).one().n) }));
}

/** A page of one object table's rows after `after` (rowid), in rowid order: each with its `_rowid`. */
export function objectRows(sql: SqlStorage, table: string, after: number, most = ROWS_MOST): { rows: Record<string, unknown>[]; next: number | null } {
  if (!objectTables(sql).some((t) => t.name === table)) throw new ApiError(404, 'no_table', 'No such table.');
  const rows: Record<string, unknown>[] = [];
  let bytes = 0;
  let last = after;
  for (const row of sql.exec<Record<string, SqlStorageValue>>(`SELECT rowid AS _rowid, * FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT ?`, after, most + 1).toArray()) {
    if (rows.length >= most || bytes > PAGE_BYTES) return { rows, next: last };
    const out = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cell(v)]));
    bytes += JSON.stringify(out).length;
    rows.push(out);
    last = Number(row._rowid);
  }
  return { rows, next: null };
}

/** Whether this environment exports at all: anywhere but live, and live only on the owner's word. */
export function exportAllowed(env: Pick<Env, 'ENVIRONMENT' | 'ACCOUNT_EXPORT'>): boolean {
  return env.ENVIRONMENT !== 'live' || env.ACCOUNT_EXPORT === 'on';
}

/** D1's rows that are the account's: each table with an `account` column (and its own row), the private ones left out. */
async function directoryRows(env: Env, id: string): Promise<Record<string, Record<string, unknown>[]>> {
  const { results } = await env.DB.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string; sql: string }>();
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const { name, sql } of results) {
    if (PRIVATE.has(name)) continue;
    const column = name === 'accounts' ? 'id' : /[(,]\s*account\s+TEXT/i.test(sql ?? '') ? 'account' : null;
    if (!column) continue;
    const rows = (await env.DB.prepare(`SELECT * FROM "${name}" WHERE "${column}" = ?1`).bind(id).all<Record<string, unknown>>()).results;
    // The address hashes on the account's row: never needed, and a way to tie it to an email.
    out[name] = rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, /address|folded/i.test(k) ? null : cell(v)])));
  }
  return out;
}

/** The account's run logs in R2: key and size. */
async function runLogs(env: Env, id: string): Promise<{ key: string; size: number }[]> {
  if (!env.RUNS) return [];
  const out: { key: string; size: number }[] = [];
  let cursor: string | undefined;
  do {
    const listed = await env.RUNS.list({ prefix: `runs/${id}/`, ...(cursor && { cursor }) });
    for (const o of listed.objects) out.push({ key: o.key, size: o.size });
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor && out.length < LOGS_MOST);
  return out;
}

/** What the account object answers to `export` (account.ts). */
export type ObjectExport = { tables: { name: string; sql: string; rows: number }[]; alarm: number | null } | { rows: Record<string, unknown>[]; next: number | null };

const ACCOUNT = /^a[A-Za-z0-9_-]{8,40}$/;

/**
 * The admin call (the module's header). `ask` reaches a mode's object (askAccount), so the tests and the Worker share
 * this.
 */
export async function accountExport(env: Env, url: URL, now: number, ask: (id: string, created: number, mode: Mode, call: { table?: string; after?: number }) => Promise<ObjectExport>): Promise<unknown> {
  if (!exportAllowed(env)) throw new ApiError(403, 'export_off', 'Export is off here: live exports only where ACCOUNT_EXPORT is "on" (the owner\'s word).');
  const p = url.searchParams;
  if (p.get('list')) {
    const after = p.get('after') ?? '';
    // Each account of the page looked up in each table by its account index: a list of every account that ever played
    // read each table's whole account index (1.7M board runs on live) for a page of 1,000.
    const played = `(${['board_runs', 'board_runs_reset', 'board_heroes', 'siege_runs', 'claims'].map((t) => `EXISTS (SELECT 1 FROM ${t} WHERE account = accounts.id)`).join(' OR ')})`;
    const { results } = await env.DB.prepare(`SELECT id, name, created, state, admitted FROM accounts WHERE id > ?1 ${p.get('all') ? '' : `AND ${played}`} ORDER BY id LIMIT 1000`).bind(after).all<{ id: string }>();
    return { accounts: results, next: results.length === 1000 ? results[results.length - 1].id : null };
  }
  const id = p.get('id') ?? '';
  if (!ACCOUNT.test(id)) throw new ApiError(400, 'account', 'id is an account id.');
  const found = await env.DB.prepare('SELECT id, created FROM accounts WHERE id = ?1').bind(id).first<{ id: string; created: number }>();
  if (!found) throw new ApiError(404, 'no_account', 'No such account.');
  const object = p.get('object');
  if (object !== null) {
    if (!object.startsWith(`runs/${id}/`) || object.includes('..')) throw new ApiError(400, 'object', "object is one of the account's run logs (runs/<id>/...).");
    const got = await env.RUNS?.get(object);
    if (!got) throw new ApiError(404, 'no_object', 'No such object.');
    return { key: object, size: got.size, etag: got.etag, base64: bytesBase64(new Uint8Array(await got.arrayBuffer())) };
  }
  const table = p.get('table');
  if (table !== null) {
    const mode = p.get('mode') as Mode;
    if (!MODES.includes(mode)) throw new ApiError(400, 'mode', 'mode is softcore or hardcore.');
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(table)) throw new ApiError(400, 'table', 'table is a table name.');
    return { account: id, mode, table, ...(await ask(found.id, found.created, mode, { table, after: Math.max(0, Number(p.get('after')) || 0) })) };
  }
  const objects: Record<string, unknown> = {};
  for (const mode of MODES) objects[mode] = await ask(found.id, found.created, mode, {});
  return { account: id, exported: { at: now, environment: env.ENVIRONMENT }, d1: await directoryRows(env, id), objects, r2: await runLogs(env, id) };
}
