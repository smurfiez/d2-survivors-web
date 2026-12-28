// A save's wealth over time on the leaderboard service (HOR-6054, docs/reference/leaderboard.md#a-saves-wealth): what
// Charsi's ranks cost (wares.ts charsiGold) and the gold it holds (record.ts HeroRecord.gold), as each clear the service
// takes shows them. It reads, and never judges: no run is refused, flagged or marked unverified by it, and no answer
// changes. It is the measure a later rule's line will be set from (the owner, 3 Nov: no player flagged wrongly after
// the release), so it keeps what that needs and no more:
//
//  - Held by save (`hc` and the player's public id: Hardcore's save is another), on the store's WealthRows: the
//    database's `wealth` table, or a Map for MemoryStore and FileStore. Its first sighting, its peak, a trail of a mark
//    every WEALTH_STEP_MS at most (the latest WEALTH_KEPT), the seconds of the clears it saw, and how many. Gone
//    WEALTH_TTL_MS after it was last seen (pruned a step at a time), and with its player on a removal on request.
//  - Read from a clear the service takes (Softcore's and Hardcore's tiers; Hardcore's difficulty clears, stored
//    nowhere, so one sent again counts again), only one whose record names both every ware's ranks and the gold: an
//    older build's teaches nothing.
//  - Its candidate line (wealthLine): the first sighting's wealth, no more than the `ranks` rule's calendar line then,
//    plus RANKS_GOLD_SLACK times goldAnHourMost at the save's depth every hour since, plus WEALTH_FLOOR. A save past it
//    is logged as `would mark`, once a day at most, by class and level, never its player.
//  - `node server/leaderboardWealth.ts --dir <data dir>` prints what it holds as numbers alone (wealthReport).
//
// Every call goes through observeWealth, which catches whatever goes wrong and logs it: the run was stored before it, and
// nothing here can stop that or change its answer.
import { goldAnHourMost, goldByMost } from '../src/leaderboard/find.ts';
import { RANKS_GOLD_SLACK } from '../src/leaderboard/legit.ts';
import type { RunRecord } from '../src/leaderboard/record.ts';
import { charsiGold } from '../src/leaderboard/wares.ts';

/** One sighting: when (the service's clock, ms), the wealth (gold), and the save's deepest tier then. */
export type WealthMark = [at: number, wealth: number, deep: number];

/** What the service holds of one save's wealth. */
export interface Wealth {
  first: WealthMark;
  peak: WealthMark;
  /** A mark at most every WEALTH_STEP_MS, the latest WEALTH_KEPT, the oldest first; the latest is always the last seen. */
  trail: WealthMark[];
  /** The seconds of the clears it saw (their `time`): the play the service witnessed. */
  played: number;
  runs: number;
  /** When it last logged this save as past its line, 0 for never. */
  logged: number;
}

/** The store's rows of Wealth by save key (wealthKey). */
export interface WealthRows {
  get(key: string): Wealth | undefined;
  set(key: string, w: Wealth): void;
  all(): Iterable<Wealth>;
  /** The rows last seen before `before` (ms), `most` at most, the oldest first: how many went. */
  prune(before: number, most: number): number;
  /** The players' rows, both modes' (a removal on request): how many went. */
  forget(players: Iterable<string>): number;
  readonly size: number;
}

/** When `w` was last seen: its trail's latest mark. */
export const lastSeen = (w: Wealth) => w.trail[w.trail.length - 1][0];

/** For MemoryStore and FileStore: a Map, gone with a restart. */
export class MemoryWealth implements WealthRows {
  private rows = new Map<string, Wealth>();
  get(key: string) {
    return this.rows.get(key);
  }
  set(key: string, w: Wealth) {
    this.rows.set(key, w);
  }
  all() {
    return this.rows.values();
  }
  prune(before: number, most: number) {
    const old = [...this.rows].filter(([, w]) => lastSeen(w) < before).sort((a, b) => lastSeen(a[1]) - lastSeen(b[1])).slice(0, most);
    for (const [key] of old) this.rows.delete(key);
    return old.length;
  }
  forget(players: Iterable<string>) {
    let n = 0;
    for (const p of players) for (const hc of [false, true]) if (this.rows.delete(wealthKey(p, hc))) n++;
    return n;
  }
  get size() {
    return this.rows.size;
  }
}

/** A mark at most this often on the trail: an hour. */
export const WEALTH_STEP_MS = 3_600_000;
/** The trail's length: two days of an hour's marks. */
export const WEALTH_KEPT = 48;
/**
 * What the candidate line allows past the hourly growth, whatever the time (gold): a stash sold to Charsi at once, a
 * Buy Back page's worth, the rounding of a day's play. Ten million, over a full stash's sale at Terror's prices.
 */
export const WEALTH_FLOOR = 10_000_000;
/** A save past its line is logged once a day at most. */
const LOG_EVERY_MS = 86_400_000;
/**
 * A save not seen for this long is forgotten (90 days): the privacy page's summaries' own, so its wealth outlives none
 * of its runs' detail. Pruned WEALTH_PRUNE_STEP rows at most every WEALTH_PRUNE_EVERY, a short statement each.
 */
export const WEALTH_TTL_MS = 90 * 86_400_000;
const WEALTH_PRUNE_STEP = 2_000;
const WEALTH_PRUNE_EVERY = 60_000;
/** When each store's rows were last pruned. */
const pruned = new WeakMap<WealthRows, number>();

/** The save key: Hardcore's save is another (HOR-3540). */
export const wealthKey = (player: string, hc: boolean) => `${hc ? 1 : 0}:${player}`;

/** A record's wealth: what every rank it names costs and the gold it says, or null when it names either not. */
export function wealthOf(record: Pick<RunRecord, 'hero'>): number | null {
  const { charsiRanks, gold } = record.hero;
  if (!charsiRanks || gold === undefined) return null;
  const w = charsiGold(charsiRanks) + gold;
  return Number.isFinite(w) && w >= 0 ? w : null;
}

/** A record's deepest Terror tier: its own board's, or its climb record's furthest (legit.ts deepestTier's). */
const deepOf = (record: Pick<RunRecord, 'board' | 'climb'>) => Math.max(record.board.kind === 'tier' ? record.board.tier : 0, record.climb?.deep ?? 0);

/**
 * The candidate line for a save at `now` (HOR-6054): what its wealth may be. Its first sighting's wealth, held to the
 * `ranks` rule's calendar line then (an edited save seen first buys no more room than that), plus RANKS_GOLD_SLACK
 * times goldAnHourMost at `deep` every hour since, plus WEALTH_FLOOR. Logged against, never enforced.
 */
export function wealthLine(w: Pick<Wealth, 'first'>, now: number, deep: number): number {
  const [at, wealth, firstDeep] = w.first;
  const anchor = Math.min(wealth, RANKS_GOLD_SLACK * goldByMost(at, firstDeep));
  return anchor + (RANKS_GOLD_SLACK * goldAnHourMost(deep) * Math.max(0, now - at)) / 3_600_000 + WEALTH_FLOOR;
}

/** `w` with a sighting of `wealth` at `now`, `deep` and `seconds` of play added (a new Wealth for a first one). */
export function withSighting(w: Wealth | undefined, now: number, wealth: number, deep: number, seconds: number): Wealth {
  const mark: WealthMark = [now, wealth, deep];
  if (!w) return { first: mark, peak: mark, trail: [mark], played: seconds, runs: 1, logged: 0 };
  const trail = [...w.trail];
  // The latest mark is always the last seen: replaced within the hour, a new one past it.
  if (trail.length > 1 && now - trail[trail.length - 2][0] < WEALTH_STEP_MS) trail[trail.length - 1] = mark;
  else trail.push(mark);
  while (trail.length > WEALTH_KEPT) trail.shift();
  const deepest = Math.max(deep, w.peak[2], w.first[2]);
  return {
    first: w.first,
    peak: wealth >= w.peak[1] ? [now, wealth, deepest] : [w.peak[0], w.peak[1], deepest],
    trail,
    played: w.played + seconds,
    runs: w.runs + 1,
    logged: w.logged,
  };
}

/**
 * A stored clear's sighting of its save (HOR-6054): kept, and the save logged once a day at most when past its candidate
 * line. Never throws: whatever goes wrong is logged, and the run, stored before, and its answer stay as they are.
 */
export function observeWealth(rows: WealthRows, player: string, record: RunRecord, now: number, log: (line: string) => void) {
  try {
    const wealth = wealthOf(record);
    if (wealth === null) return;
    const key = wealthKey(player, record.mode === 'hc');
    const deep = deepOf(record);
    const seconds = Number.isFinite(record.time) && record.time > 0 ? record.time : 0;
    const w = withSighting(rows.get(key), now, wealth, deep, seconds);
    const line = wealthLine(w, now, Math.max(deep, w.peak[2]));
    if (wealth > line && now - w.logged >= LOG_EVERY_MS) {
      w.logged = now;
      const hours = (now - w.first[0]) / 3_600_000;
      log(`leaderboard: wealth past its line, would mark (${record.mode === 'hc' ? 'hardcore ' : ''}${record.hero.class}, level ${record.hero.level}, tier ${deep}): ${gold$(wealth)} past ${gold$(line)}, first seen ${hours.toFixed(1)} h ago at ${gold$(w.first[1])}, ${(w.played / 3600).toFixed(1)} h played seen`);
    }
    rows.set(key, w);
    if (now - (pruned.get(rows) ?? -Infinity) >= WEALTH_PRUNE_EVERY) {
      pruned.set(rows, now);
      rows.prune(now - WEALTH_TTL_MS, WEALTH_PRUNE_STEP);
    }
  } catch (e) {
    log(`leaderboard: a save's wealth wasn't kept: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const gold$ = (v: number) => Math.round(v).toLocaleString('en');

/** A sorted list's value at `p` (0-1), 0 for none. */
const at = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0);

/**
 * What the rows hold, as numbers alone (no player, no save): how many saves and sightings, and for each save seen over
 * an hour apart its growth: gold an hour over the time between its first sighting and its peak, the fastest an hour
 * between two marks of its trail an hour or more apart, and gold per hour of play seen; then how many are past the
 * candidate line as it stands, and past it at other slacks, for the owner to set the rule's line from.
 */
/** The Terror depths the report breaks gold an hour of play into (HOR-7771), as online/src/runLimits.ts's bands. */
export const WEALTH_BANDS: readonly (readonly [low: number, high: number])[] = [
  [0, 30],
  [31, 60],
  [61, 90],
  [91, 120],
  [121, 150],
  [151, 200],
  [201, 300],
  [301, Infinity],
];

export function wealthReport(rows: WealthRows, now: number): string[] {
  const saves = [...rows.all()];
  const lines = [`${saves.length} saves, ${saves.reduce((n, w) => n + w.runs, 0)} clears seen with their wealth.`];
  const span: number[] = [];
  const burst: number[] = [];
  const perPlayed: number[] = [];
  const playedByDeep: [deep: number, perHour: number][] = [];
  const past: Record<string, number> = { '1x': 0, '2x (the line)': 0, '4x': 0 };
  for (const w of saves) {
    const hours = (w.peak[0] - w.first[0]) / 3_600_000;
    if (hours >= 1) span.push(Math.max(0, w.peak[1] - w.first[1]) / hours);
    if (w.played >= 600) {
      perPlayed.push(Math.max(0, w.peak[1] - w.first[1]) / (w.played / 3600));
      playedByDeep.push([w.peak[2] ?? 0, perPlayed[perPlayed.length - 1]]);
    }
    let fastest = 0;
    for (let i = 0; i < w.trail.length; i++)
      for (let j = i + 1; j < w.trail.length; j++) {
        const h = (w.trail[j][0] - w.trail[i][0]) / 3_600_000;
        if (h >= 1) fastest = Math.max(fastest, (w.trail[j][1] - w.trail[i][1]) / h);
      }
    if (fastest > 0) burst.push(fastest);
    const deep = w.peak[2];
    const grown = w.peak[1] - Math.min(w.first[1], RANKS_GOLD_SLACK * goldByMost(w.first[0], w.first[2])) - WEALTH_FLOOR;
    const hoursAll = Math.max(0, w.peak[0] - w.first[0]) / 3_600_000;
    for (const [label, slack] of [['1x', 1], ['2x (the line)', RANKS_GOLD_SLACK], ['4x', 4]] as const) if (grown > slack * goldAnHourMost(deep) * hoursAll) past[label]++;
  }
  const row = (label: string, v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    lines.push(`${label} (${s.length} saves): median ${gold$(at(s, 0.5))}, 90% ${gold$(at(s, 0.9))}, 99% ${gold$(at(s, 0.99))}, most ${gold$(s[s.length - 1] ?? 0)}`);
  };
  row('Gold an hour, first sighting to peak', span);
  row('Gold an hour, the fastest hour or more on the trail', burst);
  row('Gold an hour of play seen', perPlayed);
  // By the deepest tier a save reached (HOR-7771): what the online server's gold bound per depth is set from.
  for (const [low, high] of WEALTH_BANDS) {
    const band = playedByDeep.filter(([deep]) => deep >= low && deep <= high).map(([, perHour]) => perHour).sort((a, b) => a - b);
    lines.push(`  tier ${low}-${Number.isFinite(high) ? high : '+'} (${band.length} saves): median ${gold$(at(band, 0.5))}, 90% ${gold$(at(band, 0.9))}, 99% ${gold$(at(band, 0.99))}, 99.9% ${gold$(at(band, 0.999))}`);
  }
  lines.push(`Past the candidate line: ${Object.entries(past).map(([k, n]) => `${k} ${n}`).join(', ')} (the line: goldAnHourMost at the save's depth, every hour since it was first seen; ${gold$(WEALTH_FLOOR)} floor).`);
  lines.push(`As of ${new Date(now).toISOString()}.`);
  return lines;
}
