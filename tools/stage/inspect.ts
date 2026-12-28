/**
 * The stage's storage read as it stands (HOR-7871): each account object's runs and how they're proven, and the boards'
 * rows, straight from the files (stores.ts), whichever commit's server wrote them. What the scenarios judge by, beside
 * the server's own answers.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { objectName } from './stores.ts';
import { unpackJson } from '../../online/src/packed.ts';

export interface RunRow {
  account: string;
  mode: string;
  id: string;
  proof: string | null;
  state: string;
  started: number;
  ended: number | null;
  batches: number;
  /** Whether a replay asked for it as a place (a Terror board's or Hardcore's ladder: its player sees it "being checked"). */
  place: boolean;
  /** Its jobs' states, and the last one's verdict error where it erred. */
  jobs: string[];
  error: string | null;
  /** The account's proven point in this mode (chain.ts chain_point): its chain is the unproven runs after it. */
  point: number | null;
}

/** Every account object's runs. */
export function runsOf(state: string): RunRow[] {
  const dir = join(state, 'objects');
  if (!existsSync(dir)) return [];
  const out: RunRow[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sqlite'))) {
    const name = objectName(file);
    const at = name.lastIndexOf(':');
    if (at < 0) continue;
    const db = new DatabaseSync(join(dir, file), { readOnly: true });
    try {
      const tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name));
      if (!tables.has('runs')) continue;
      const hasProof = (db.prepare('PRAGMA table_info(runs)').all() as { name: string }[]).some((c) => c.name === 'proof');
      const runs = db.prepare(`SELECT id, ${hasProof ? 'proof' : 'NULL AS proof'}, state, started, ended, batches FROM runs`).all() as { id: string; proof: string | null; state: string; started: number; ended: number | null; batches: number }[];
      const point = tables.has('chain_point') ? ((db.prepare('SELECT started FROM chain_point WHERE one = 1').get() as { started: number } | undefined)?.started ?? null) : null;
      const jobs = tables.has('replay_jobs') ? (db.prepare('SELECT run, reason, state, verdict FROM replay_jobs ORDER BY at').all() as { run: string; reason: string; state: string; verdict: string | null }[]) : [];
      for (const r of runs) {
        const own = jobs.filter((j) => j.run === r.id);
        const last = own.at(-1);
        let error: string | null = null;
        try {
          error = last?.verdict ? ((JSON.parse(unpackJson(last.verdict)) as { error?: string }).error ?? null) : null;
        } catch {
          error = null;
        }
        out.push({ account: name.slice(0, at), mode: name.slice(at + 1), id: r.id, proof: r.proof, state: r.state, started: r.started, ended: r.ended, batches: r.batches, place: own.some((j) => j.reason === 'place'), jobs: own.map((j) => j.state), error, point });
      }
    } finally {
      db.close();
    }
  }
  return out;
}

/** The boards' rows: each Terror clear's (board_runs) with its proof. */
export function boardRuns(state: string): { id: string; account: string; mode: string; proof: string; ended: number }[] {
  const file = join(state, 'd1.sqlite');
  if (!existsSync(file)) return [];
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare('SELECT id, account, mode, proof, ended FROM board_runs').all() as { id: string; account: string; mode: string; proof: string; ended: number }[];
  } finally {
    db.close();
  }
}

/**
 * The places "being checked" longer than `most` ms at `now`, as a player sees them, in two kinds (HOR-7858):
 * - `stuck`: nothing holds it: its own replay done, and no unproven run before it since the account's proven point (its
 *   chain whole), or its replay never ran (still queued once the queue is idle). A place like that is a bug.
 * - `held`: by its own replay's error, or by unproven runs before it: each a moderator's (replay-again, settle-run), as
 *   the flagged list shows them; said, never a failure on its own.
 * And a Terror board row "checking" with no run behind it is stuck.
 */
export function placesChecking(state: string, now: number, most: number): { stuck: string[]; held: string[] } {
  const runs = runsOf(state);
  const stuck: string[] = [];
  const held: string[] = [];
  for (const p of runs) {
    if (!p.place || p.proof !== 'checking' || p.ended === null || now - p.ended <= most) continue;
    const line = `${p.account} ${p.mode} ${p.id} ${Math.round((now - p.ended) / 60_000)} min`;
    if (p.jobs.includes('queued')) {
      stuck.push(`${line}: its replay never ran`);
      continue;
    }
    if (p.jobs.at(-1) === 'error') {
      held.push(`${line}: held by its own replay's error (${p.error ?? '?'})`);
      continue;
    }
    // A gap holds it: an unproven run before it since the proven point, but a place whose own replay is done (stuck
    // itself, or about to settle with it), which would hide a row of stuck places behind the first.
    const gaps = runs.filter((r) => r.account === p.account && r.mode === p.mode && r.state === 'ended' && r.batches > 0 && r.proof !== 'proven' && r.started < p.started && (p.point === null || r.started > p.point) && !(r.place && r.jobs.length > 0 && r.jobs.every((j) => j === 'done')));
    if (!gaps.length) stuck.push(`${line}: its chain whole, nothing holding it`);
    else held.push(`${line}: waiting on ${gaps.length} unproven run(s) before it (${gaps.slice(0, 2).map((g) => `${g.id} ${g.error ?? g.jobs.at(-1) ?? 'no replay'}`).join(', ')})`);
  }
  const known = new Set(runs.map((r) => r.id));
  for (const b of boardRuns(state)) {
    if (b.proof === 'checking' && now - b.ended > most && !known.has(b.id)) stuck.push(`${b.account} ${b.mode} ${b.id} on the board ${Math.round((now - b.ended) / 60_000)} min, no run behind it`);
  }
  return { stuck, held };
}

/** The places stuck "being checked" (placesChecking's `stuck`). */
export function stuckPlaces(state: string, now: number, most: number): string[] {
  return placesChecking(state, now, most).stuck;
}

/** The account's open run in `mode`, with the batches it's kept, or null. */
export function openRun(state: string, account: string, mode: string): { id: string; batches: number } | null {
  const file = join(state, 'objects', `${encodeURIComponent(`${account}:${mode}`).replace(/%/g, '~')}.sqlite`);
  if (!existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const has = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'runs'").all() as unknown[]).length > 0;
    if (!has) return null;
    return (db.prepare("SELECT id, batches FROM runs WHERE state = 'open' ORDER BY started DESC LIMIT 1").get() as { id: string; batches: number } | undefined) ?? null;
  } finally {
    db.close();
  }
}

/**
 * The background replays waiting (D1's replay_waiting, reason 'background': HOR-7772's spare-room proving), how many and
 * the oldest's age at `now`: what deploy's `maintenance.ts verify` calls parked past PARKED_MINUTES (HOR-7845: a box
 * whose service had no spare room parked them three hours).
 */
export function backgroundWaiting(state: string, now: number): { count: number; oldestMinutes: number | null } {
  const file = join(state, 'd1.sqlite');
  if (!existsSync(file)) return { count: 0, oldestMinutes: null };
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const columns = (db.prepare('PRAGMA table_info(replay_waiting)').all() as { name: string }[]).map((c) => c.name);
    if (!columns.includes('reason')) return { count: 0, oldestMinutes: null };
    const row = db.prepare("SELECT COUNT(*) AS n, MIN(asked) AS oldest FROM replay_waiting WHERE reason = 'background'").get() as { n: number; oldest: number | null };
    return { count: row.n, oldestMinutes: row.oldest === null ? null : Math.round((now - row.oldest) / 60_000) };
  } finally {
    db.close();
  }
}
