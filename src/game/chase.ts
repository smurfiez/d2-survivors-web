// The chase ledger in the save (HOR-6135; src/leaderboard/chase.ts has its rules): each find and spend of the ubers'
// chase items, by id, that no stored clear has confirmed yet. Every run's record carries them (Game.ts runRecord), so
// the leaderboard service, which logs them as it stores a clear, sees a Hellfire Torch or Annihilus come down a chain it
// watched. Additive, as the climb records are (climb.ts): nothing in play reads it, and one missing or damaged only
// leaves a run wearing what it vouched for unverified.
//
//  - A find (chaseFound): a chase item dropped in play, or a Stone of Jordan gambled in the camp (HOR-2136's later
//    steps), which goes with the next run's record. Only while the save sends its runs (the owner's ledger, 3 Nov: one
//    found with SEND MY RUNS off never ranks), and only on a page whose runs go (leaderboardSend.ts runSends: never a
//    dev build's, nor ?chase's items, Game.ts layChase).
//  - A spend (chaseSpent): what a run uses up on the way (a key set, the organs, the Stone of Jordan sold), with the run
//    it was spent in, so the same spend carried again is no second one. Once an id, ever (`Save.chaseSpent`, HOR-6641):
//    a Clone who outlives a tier, or a Pandemonium level or Uber Tristram fought again, spends nothing more. Before,
//    only the unconfirmed list held it, so once a clear confirmed the spend the next fight spent it again in its run.
//  - Trimmed as the service confirms a run (chaseConfirmed, from leaderboardSend.ts's answers): what that record
//    carried is logged there, and the next carries the rest, so a death or a refused run loses none.
//  - Dropped as the save is found edited (meta.ts markEdited): an editor could have written in finds.
import { CHASE_ID, CHASE_MOST, readChaseRecord, type ChaseKind, type ChaseRecord } from '../leaderboard/chase.ts';
import { RUN_ID } from '../leaderboard/record.ts';
import type { Save } from './meta.ts';

/** The save's chase entries from a stored save or a code, as far as they make sense; any other is dropped, never the save. */
export function readChase(raw: unknown): ChaseRecord | undefined {
  return readChaseRecord(raw, RUN_ID) ?? undefined;
}

/**
 * `list` with `entry` at its end: once an id, only an id in the game's shape (CHASE_ID), the latest CHASE_MOST, so a
 * record never carries one the service refuses whole.
 */
function added<T extends [string, ...unknown[]]>(list: readonly T[] = [], entry: T): T[] | null {
  if (!CHASE_ID.test(entry[0]) || list.some(([id]) => id === entry[0])) return null;
  return [...list, entry].slice(-CHASE_MOST);
}

/**
 * `id` of `kind` found: on the save till a stored clear confirms it. Once an id; none with SEND MY RUNS off. The caller
 * calls it only on a page whose runs go (runSends).
 */
export function chaseFound(save: Save, id: string, kind: ChaseKind) {
  if (save.leaderboard?.off) return;
  const f = added(save.chase?.f, [id, kind]);
  if (f) save.chase = { ...save.chase, f };
}

/** The ids `Save.chaseSpent` keeps, the latest: far more than any save spends. */
const SPENT_KEPT = 500;

/**
 * `id` of `kind` spent in run `run` (World.runId): on the save till a stored clear confirms it. Once an id, ever
 * (`Save.chaseSpent`, HOR-6641): the uber it opened fought again spends nothing more.
 */
export function chaseSpent(save: Save, id: string, kind: ChaseKind, run: string) {
  if (!CHASE_ID.test(id) || save.chaseSpent?.includes(id)) return;
  save.chaseSpent = [...(save.chaseSpent ?? []), id].slice(-SPENT_KEPT);
  const s = added(save.chase?.s, [id, kind, run]);
  if (s) save.chase = { ...save.chase, s };
}

/** The ids a save spent from a stored save or a code: each in the game's shape, once, the latest. */
export function readChaseSpent(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids = [...new Set(raw.filter((id): id is string => typeof id === 'string' && CHASE_ID.test(id)))].slice(-SPENT_KEPT);
  return ids.length ? ids : undefined;
}

/**
 * The finds a save takes in as the ledger begins for a kind (HOR-406: the Stones of Jordan it held before the Clone came
 * in, clone.ts startSojLedger): as chaseFound's, whatever SEND MY RUNS says, since none was found under the ledger.
 */
export function chaseHeld(save: Save, ids: readonly string[], kind: ChaseKind) {
  for (const id of ids) {
    const f = added(save.chase?.f, [id, kind]);
    if (f) save.chase = { ...save.chase, f };
  }
}

/** What a run's record carries (record.ts RunRecord.chase): the save's unconfirmed entries, or none. */
export function chaseRecord(save: Save): ChaseRecord | undefined {
  const { f, s } = save.chase ?? {};
  return f?.length || s?.length ? { ...(f?.length && { f: [...f] }), ...(s?.length && { s: [...s] }) } : undefined;
}

/** A stored clear's record carried `sent`: those entries leave the save. Whether any did, for the caller to write. */
export function chaseConfirmed(save: Save, sent: ChaseRecord): boolean {
  if (!save.chase) return false;
  const found = new Set((sent.f ?? []).map(([id]) => id));
  const spent = new Set((sent.s ?? []).map(([id]) => id));
  const f = (save.chase.f ?? []).filter(([id]) => !found.has(id));
  const s = (save.chase.s ?? []).filter(([id]) => !spent.has(id));
  const before = (save.chase.f?.length ?? 0) + (save.chase.s?.length ?? 0);
  if (f.length + s.length === before) return false;
  if (f.length || s.length) save.chase = { ...(f.length && { f }), ...(s.length && { s }) };
  else delete save.chase;
  return true;
}
