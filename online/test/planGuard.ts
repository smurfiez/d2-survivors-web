// The guard on shard 0's reads (14 Dec, live: shard 0 froze again and again, each time on the next statement that read a
// large table whole, 1.3 s, 6 s, 9 s, 83 s, every player's call waiting behind it on its one thread). Every D1
// statement the online tests send (bindings.ts' fake D1) is planned by SQLite against D1's schema as the migrations make
// it, with no sqlite_stat1, as live's has none; a statement that reads a large table broadly fails the test file that
// sent it. So a slow query fails CI, not live.
//
// Broadly: a SCAN of the table, or a SEARCH whose index narrows by nothing but columns that split it a few ways (a mode,
// a class, a state, a proof...), which reads a share of the whole table. Narrow is an equality on a key column (an id,
// an account, a job...) or a window on a time column (`at > ?`, `leased < ?`). A sort SQLite has to make (USE TEMP
// B-TREE FOR ORDER BY) over a window of a large table is broad too: it reads the whole window to sort it.
//
// A statement that must read broadly (a moderator's rare action, a sweep that reads its slices by design) is named in
// ALLOWED with why it is bounded. Adding one there is a choice a review sees.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * The tables that grow with the game (runs, leases, replays, the log), past ~50,000 rows on live (14 Dec: run_facts 2.4M, player_leases 2.3M, board_runs 1.7M, replay_waiting 1.3M, player_jobs 1.1M, record_bases 2.4M,
 * moderation 479k, replay_canaries 67k by their highest rowid), and those that grow as they do. Accounts, names,
 * sessions and the like grow with players alone (~10k). `replay_waiting` is the replays' queue (a job leaves it as it's
 * judged: 26,000-54,000 at its worst, 22 Nov-11 Dec), counted here all the same: its rowids passed 1.3M.
 */
export const LARGE = new Set([
  'board_runs',
  'board_runs_reset',
  'moderation',
  'player_jobs',
  'player_leases',
  'record_bases',
  'replay_canaries',
  'replay_waiting',
  'run_facts',
]);
// Not The Siege's (`siege_runs`, `siege_runs_reset`): 492 runs on live (14 Dec), its board off since HOR-8155's season.

/** Columns an equality on which picks a few rows: ids, owners, keys. */
const KEY = /^(id|rowid|account|player|run|job|lease|key|address|folded|name|hour|day|grp|net)$/;
/** Columns a range on which is a window of time (or of ids paged through). */
const WINDOW = /^(at|leased|due|asked|ended|started|created|settled|window|since|computed|expires|second_by|back|done|sent|ready|taken|pulled|rowid|id|time|reset_at|until|minute)$/;

/**
 * Partial indexes that hold a working set, not the table: the jobs open, the replays parked or waiting for players, the
 * rows being checked. A read through one is as small as the set (a job leaves it as it settles).
 */
const WORKING_SETS = new Set([
  'board_heroes_checking',
  'player_jobs_again',
  'player_jobs_audit',
  'player_jobs_audit_after',
  'player_jobs_drawable',
  'player_jobs_lapsed',
  'player_jobs_refuse_after',
  'player_jobs_second',
  'player_replayers_stopped',
  'replay_waiting_back',
  'replay_waiting_players',
  'replay_waiting_players_kind',
  'replay_waiting_players_old',
  'replay_waiting_ready',
  'replay_waiting_taken',
  'replay_waiting_unparked',
  'run_facts_integrity',
  'siege_runs_checking',
]);

/** A column's values that only a working set holds (a row being checked, a lease out, a job open): an equality to one is narrow. */
const RARE: Record<string, RegExp> = {
  proof: /^'checking'$/,
  state: /^'(out|open|again|audit|audit-after|refuse-after)'$/,
};

/**
 * Every statement that may read a large table broadly, each with why it's bounded. Matched by its text's start; `code`, where
 * the code builds that start from a template, is its literal text there.
 */
export const ALLOWED: { sql: string; why: string; code?: string }[] = [
  // A moderator's acts, one at a time, never a player's call nor a cron's.
  { sql: 'SELECT mode, tier, proof, COUNT(*) AS n FROM board_runs WHERE tier > ', why: "a board reset's plan (online-mod board-reset), the runs past the tier it starts over from" },
  { sql: 'INSERT OR REPLACE INTO board_runs_reset (', why: 'a board reset applied: it moves every run past its tier, once' },
  { sql: 'DELETE FROM board_runs WHERE tier > ', why: 'a board reset applied: it moves every run past its tier, once' },
  { sql: 'SELECT h.account, h.player, h.class, h.life, h.deep, h.run, COALESCE((SELECT MAX(b.tier)', code: 'SELECT h.account, h.player, h.class, h.life, h.deep, h.run, ', why: "a board reset's plan: each Hardcore hero past its tier, its deepest clear kept" },
  { sql: 'UPDATE board_heroes SET deep = COALESCE((SELECT MAX(b.tier)', code: 'UPDATE board_heroes SET deep = ', why: "a board reset applied: each Hardcore hero past its tier, its deepest clear kept, once" },
  { sql: "SELECT account, mode, COUNT(DISTINCT run) AS runs, MAX(at) AS last FROM moderation INDEXED BY moderation_actor WHERE actor = 'replays' AND action = 'unplayable'", why: "the owner's view of the unplayable runs: that action's lines alone, by the actor index" },
  { sql: 'SELECT m.at, m.action, m.account, m.mode, m.run, m.reason, a.name, a.state FROM moderation m LEFT JOIN accounts a ON a.id = m.account WHERE m.actor = ', why: "the owner's lists of runs held on another build or unplayable: those actions' lines alone, by the actor index, 500 at most" },
  { sql: 'SELECT m.at, m.account, m.mode, m.run, m.reason, a.name, a.state FROM moderation m LEFT JOIN accounts a ON a.id = m.account WHERE m.actor = ', why: "the owner's list of runs held: that action's lines alone, by the actor index" },
  { sql: "SELECT COUNT(*) AS n FROM player_jobs WHERE state = 'box' AND why IN (", code: 'const open = `state = \'box\' AND why IN (', why: "online-mod players-back's count, a moderator's one look: the box's jobs of the last two days (pruned after)" },
  { sql: "UPDATE player_jobs SET state = 'again', tries = 0", why: 'online-mod players-back applied, once: the box\'s jobs of the last two days (pruned after)' },
  { sql: "UPDATE player_jobs SET state = 'open', tries = 0", why: 'online-mod players-back applied, once: the box\'s jobs of the last two days (pruned after)' },
  { sql: 'UPDATE replay_waiting SET players = NULL, ready = MAX(ready, ', why: 'online-mod players-back applied, once: the box\'s jobs of the last two days (pruned after)' },
  { sql: "SELECT (SELECT COUNT(*) FROM player_jobs WHERE state = 'open') AS open,", code: "const n = (where: string) => `(SELECT COUNT(*) FROM player_jobs", why: "the owner's replays view: each count a rare state's jobs by its index (open, again, audits), the day's by when they settled" },
  { sql: 'SELECT COUNT(*) AS jobs, MIN(asked) AS oldest, SUM(priority >= 500)', why: "the owner's view of the queue (online-mod replays): the queue itself, tens of thousands of jobs at its worst" },
  // At a release (retire.ts), once.
  { sql: 'SELECT DISTINCT account FROM replay_canaries', why: "a release's retire list: the canaries' accounts by their index, 90 days of canaries" },
  { sql: 'SELECT job, account, mode, reason, priority, build, kind FROM replay_waiting WHERE job > ', why: "a release's retire: the retired builds' waiting jobs, paged by job" },
  // Read by their index's order and stopped by a LIMIT: the plan shows the index's range, not where the read stops.
  { sql: 'SELECT * FROM moderation ORDER BY id DESC LIMIT ', why: 'the log\'s latest lines by id, the LIMIT\'s alone' },
  { sql: 'SELECT (SELECT MAX(tier) FROM board_runs WHERE mode = ', why: 'MIN and MAX of an index\'s column read its first and last entry alone' },
  { sql: 'SELECT b.rowid AS rid, b.account, b.tier, b.time, b.level FROM board_runs b INDEXED BY board_runs_top', why: 'the top 20 of a class, read from the head of its ranked index down to its 20th player' },
  { sql: 'SELECT mode, tier, class FROM board_runs INDEXED BY board_runs_board WHERE (mode, tier, class) > ', why: "the hourly sweep's slice end: one index entry past an OFFSET of a slice's size" },
  { sql: "SELECT tier FROM board_runs INDEXED BY board_runs_tiers WHERE mode = ", why: "the tiers' summary's slice end: one index entry past an OFFSET of a slice's size" },
  { sql: 'SELECT t.tier, t.runs, t.players, t.placed, t.time, t.level, t.ended, t.class, t.classes, a.name FROM (', why: "the tiers' summary, a slice of tiers a statement (HOR-8468)" },
  { sql: 'WITH v AS ( SELECT b.tier, b.time, b.level, b.ended, b.class, b.account, a.name AS name,', why: "tiersOf: the whole query the tests hold the tiers' summary to; no route sends it" },
  { sql: 'WITH best AS (', why: "the hourly sweep's and the tiers' summary's slices along the boards, a slice a statement (HOR-8468)" },
  { sql: 'WITH cand AS MATERIALIZED (', why: "the hourly sweep's accepted rows, a slice a statement (HOR-8468)" },
  { sql: 'SELECT (SELECT COUNT(*) FROM (SELECT DISTINCT b.account FROM board_runs b JOIN accounts c', why: "headlineClear: each count stops at the headline's 25 players; deeper heroes of a class are met within a few tiers below the top" },
];

/** D1's schema as the migrations make it, empty, with no statistics. */
let schema: DatabaseSync | null = null;
function schemaDb() {
  if (schema) return schema;
  schema = new DatabaseSync(':memory:');
  const dir = join(import.meta.dirname, '../migrations');
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) schema.exec(readFileSync(join(dir, file), 'utf8'));
  return schema;
}

const oneLine = (sql: string) => sql.replace(/\s+/g, ' ').trim();

/** The tables a statement's names stand for: each table and each alias given it (`board_runs b`). */
function namesOf(sql: string): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  const add = (name: string, table: string) => names.set(name, (names.get(name) ?? new Set()).add(table));
  const NOT_ALIAS = /^(WHERE|JOIN|ON|LEFT|INNER|CROSS|GROUP|ORDER|LIMIT|INDEXED|NOT|UNION|SET|USING|AND|OR|AS|VALUES|SELECT|DEFAULT|WINDOW|HAVING|RETURNING|EXCEPT|INTERSECT|DO)$/i;
  for (const m of sql.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+"?(\w+)"?(?:\s+(?:AS\s+)?(\w+))?/gi)) {
    add(m[1], m[1]);
    if (m[2] && !NOT_ALIAS.test(m[2])) add(m[2], m[1]);
  }
  return names;
}

/** What a plan step's index narrows by: `(mode=? AND tier>?)` as [['mode', '='], ['tier', '>']]. */
const constraintsOf = (detail: string) => [...(/\((\w+\s*(?:=|>|<|>=|<=)\s*\?.*?)\)(?:\s+LEFT-JOIN)?\s*$/.exec(detail)?.[1] ?? '').matchAll(/(\w+)\s*(=|>|<|>=|<=)\s*\?/g)].map((m) => [m[1], m[2]] as const);

/** Whether every value the statement sets `column` of `alias` (or the bare column) equal to is one only a working set holds. */
function rareIn(sql: string, alias: string, column: string, rare: RegExp): boolean {
  // An UPDATE's SET writes its values; its WHERE and what follows are what it reads by.
  const read = /^\s*UPDATE\b/i.test(sql) ? sql.slice(Math.max(0, sql.search(/\bWHERE\b/i))) : sql;
  const values = [...read.matchAll(new RegExp(`(?:\\b${alias}\\.|[^.\\w])${column}\\s*(?:=\\s*('[\\w-]+'|\\?\\d*)|IN\\s*\\(([^)]*)\\))`, 'g'))].flatMap((m) => (m[1] ? [m[1]] : m[2].split(',').map((v) => v.trim())));
  return values.length > 0 && values.every((v) => rare.test(v));
}

/** Each broad read of a large table in the statement's plan, as its plan step; none for a narrow statement. */
export function broadReads(sql: string): string[] {
  let plan: string[];
  try {
    plan = (schemaDb().prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
  } catch {
    // A table the migrations don't make (a test's own), or a statement D1 would refuse: not D1's to plan.
    return [];
  }
  const names = namesOf(sql);
  const large = (name: string) => [...(names.get(name) ?? [name])].some((t) => LARGE.has(t));
  const broad: string[] = [];
  let windowed = false;
  for (const detail of plan) {
    const step = /^(SCAN|SEARCH) (\w+)/.exec(detail);
    if (!step || !large(step[2])) continue;
    if (WORKING_SETS.has(/ INDEX (\w+)/.exec(detail)?.[1] ?? '')) continue;
    if (step[1] === 'SCAN') {
      broad.push(detail);
      continue;
    }
    const by = constraintsOf(detail);
    const equal = new Set(by.filter(([, op]) => op === '=').map(([column]) => column));
    // One board (a mode and a tier, its classes or one) is a board's rows, never the boards'.
    const board = equal.has('mode') && equal.has('tier');
    // One game's rows (a build and its data): a build is a release's, a few days of jobs.
    const game = equal.has('build') && equal.has('data');
    const rare = [...equal].some((column) => RARE[column] && rareIn(sql, step[2], column, RARE[column]));
    const keyed = board || game || rare || [...equal].some((column) => KEY.test(column));
    const window = by.some(([column]) => WINDOW.test(column));
    if (!keyed && !window) broad.push(detail);
    else if (!keyed) windowed = true;
  }
  // A sort of a window's rows (not of its groups: those are no more than the rows read).
  if (windowed && !/\bGROUP BY\b/i.test(sql)) broad.push(...plan.filter((d) => /USE TEMP B-TREE FOR ORDER BY/.test(d)));
  return broad;
}

/** Whether a statement is one ALLOWED names. */
export const allowed = (sql: string) => ALLOWED.some((a) => oneLine(sql).startsWith(oneLine(a.sql)));

/** Each statement sent, once, with its broad reads where it has any that ALLOWED doesn't name. */
export function guardOf() {
  const seen = new Map<string, string[]>();
  return {
    note(sql: string) {
      if (seen.has(sql)) return;
      seen.set(sql, allowed(sql) ? [] : broadReads(sql));
    },
    failures: () => [...seen].filter(([, broad]) => broad.length).map(([sql, broad]) => `${oneLine(sql).slice(0, 400)}\n    ${broad.join('\n    ')}`),
  };
}
