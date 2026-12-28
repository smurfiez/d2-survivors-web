// The chase ledger on the leaderboard service (HOR-6135; its rules are src/leaderboard/chase.ts's): what the service
// holds of each save's chase items, by id, and the two calls a clear makes, Softcore's (leaderboard.ts) and Hardcore's
// (leaderboardHc.ts).
//
//  - Held by save (`hc` and the player's public id, as the wealth rows are: Hardcore's save is another), on the store's
//    ChaseRows: the database's `chase` table, or a Map for MemoryStore and FileStore. A row an item: its kind, its find
//    as logged (when, and whether vouched for) and the first run it was spent in. Kept for good, as an item's history
//    is its proof; gone with its player on a removal on request.
//  - judgeChase, as a clear is judged: whether what it wears, what its checkpoints saw worn and what it spent hold.
//    One that doesn't is `chase`, kept unverified, never refused.
//  - noteChase, before the clear is stored: what it carried, logged. Before, so a store that fails after it leaves the
//    finds logged for the run sent again; logging one twice changes nothing.
import { chaseFaults, chaseNotes, VOUCHES_NOT, wornChase, type ChaseFaults, type ChaseFind, type ChaseRow } from '../src/leaderboard/chase.ts';
import type { Why } from '../src/leaderboard/climb.ts';
import type { RunRecord } from '../src/leaderboard/record.ts';

/** A save's key on the rows: Hardcore's (`hc`) apart, as wealthKey's. */
export const chaseKey = (player: string, hc: boolean) => `${hc ? 1 : 0}:${player}`;

/** The store's rows of ChaseRow, by save key and item id. */
export interface ChaseRows {
  get(key: string, id: string): ChaseRow | undefined;
  set(key: string, id: string, row: ChaseRow): void;
  /** How many rows the players' saves hold, both modes' (a removal on request's dry run). */
  count(players: Iterable<string>): number;
  /** The players' rows, both modes' (a removal on request): how many went. */
  forget(players: Iterable<string>): number;
  readonly size: number;
}

/** For MemoryStore and FileStore: a Map, gone with a restart. */
export class MemoryChase implements ChaseRows {
  private rows = new Map<string, Map<string, ChaseRow>>();
  get(key: string, id: string) {
    const row = this.rows.get(key)?.get(id);
    return row && structuredClone(row);
  }
  set(key: string, id: string, row: ChaseRow) {
    const save = this.rows.get(key) ?? new Map<string, ChaseRow>();
    save.set(id, structuredClone(row));
    this.rows.set(key, save);
  }
  count(players: Iterable<string>) {
    let n = 0;
    for (const p of players) for (const hc of [false, true]) n += this.rows.get(chaseKey(p, hc))?.size ?? 0;
    return n;
  }
  forget(players: Iterable<string>) {
    const list = [...players];
    const n = this.count(list);
    for (const p of list) for (const hc of [false, true]) this.rows.delete(chaseKey(p, hc));
    return n;
  }
  get size() {
    let n = 0;
    for (const save of this.rows.values()) n += save.size;
    return n;
  }
}

/** A clear's verdict on its chase: what doesn't hold, and whether that makes it `chase`. */
export interface ChaseVerdict {
  faults: ChaseFaults;
  faulty: boolean;
}

/**
 * Whether `record`'s chase holds for `player`'s save (chase.ts chaseFaults): the charms it wears and those its
 * checkpoints saw worn (`seen`, leaderboardChecks.ts runChecks), against what the service logged and what it carries.
 */
export function judgeChase(rows: ChaseRows, player: string, record: RunRecord, seen: readonly ChaseFind[] = []): ChaseVerdict {
  const key = chaseKey(player, record.mode === 'hc');
  const worn = [...wornChase(record)];
  for (const c of seen) if (!worn.some(([id]) => id === c[0])) worn.push(c);
  const faults = chaseFaults(record.chase, worn, (id) => rows.get(key, id));
  return { faults, faulty: faults.worn.length > 0 || faults.spent.length > 0 };
}

/**
 * What a clear about to be stored carried, logged for `player`'s save (chase.ts chaseNotes): its finds vouched for when
 * its spends held and its save is none VOUCHES_NOT names (`why`, its unverified reasons).
 */
export function noteChase(rows: ChaseRows, player: string, record: RunRecord, verdict: ChaseVerdict, why: readonly Why[], now: number) {
  if (!record.chase) return;
  const key = chaseKey(player, record.mode === 'hc');
  const vouch = !verdict.faults.spent.length && !why.some((w) => (VOUCHES_NOT as readonly Why[]).includes(w));
  for (const [id, row] of chaseNotes(record.chase, (i) => rows.get(key, i), vouch, now)) rows.set(key, id, row);
}

/** The log's line for a clear whose chase doesn't hold: its faults, each once, never the player or an id. */
export const chaseLine = (faults: ChaseFaults) => [...new Set([...faults.worn, ...faults.spent])].join(', ');
