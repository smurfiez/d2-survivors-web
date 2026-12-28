// The online server's checks on a run of The Siege (HOR-8155, siege/siege.ts): which runs are one, how deep a run can
// have got by its game time, and what its batches may write of the class's Siege record (Save.siege). Pure, read from
// the client's save as plain data (it's never trusted to be well formed); serverRules.ts hands them to the server
// (online/src/runs.ts).
//
// - A run is one of The Siege's by its ticket (`siege`, its tier 1 or The Infernal Siege's start) or, for CONTINUE, by
//   the saved run the save it started from holds (resume.ts RunCounters.siege).
// - Its tier at the most, by its game time: the curve's at where it started, its played time before this ticket (a
//   saved run's), the ticks since and every fast act's jump it could have had (the most each act it began, and a saved
//   run's own).
// - What it writes of the record: never The Infernal Siege's old flag (the Pit's Terror 300 opens it, HOR-8728); a best no
//   deeper than that tier, no longer than its played time, ranking above the one it replaces; nothing by any other run,
//   but a Hardcore death's burial, which takes it out whole (HOR-8243).
// - What it writes of its saved run's Siege (HOR-8622, savedSiegeFault): the clock CONTINUE starts from, held to what the
//   server saw played, and boons its picks and its kills can have made, within Charsi's Reroll, Skip and Banish.
import { SIEGE_PACE } from '../siege/pace.ts';
import { newBoons, runLevelKills } from '../siege/boons.ts';
import type { ClassName } from '../classes/kit.ts';
import type { Save } from '../meta.ts';
import { rankRuns, readSiegeRecord, readSiegeRun, type SiegeBest } from '../siege/siege.ts';
import { startClock, tierAt } from '../siege/pace.ts';
import { DIFFICULTY_KILLS_A_MINUTE, killsAMinuteMost } from '../../leaderboard/legit.ts';

/** A run of The Siege as the server knows it: The Infernal Siege's or not, and what a CONTINUE's saved run had played. */
export interface SiegeTicket {
  infernal: boolean;
  /** Seconds the saved run had played before this ticket (CONTINUE), 0 for a new one. */
  played: number;
  /** Seconds fast acts had moved its clock on before this ticket. */
  jumps: number;
  /** The run levels its boons had reached before this ticket (HOR-8622: a CONTINUE's saved run's), 0 for a new one. */
  level?: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const at = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, k) => (isRecord(o) ? o[k] : undefined), v);

/** What a best time may stand past the run's ticks: the clock's sums of a tick's thirtieth, and more (runPatch.ts CLOCK_SLACK_S). */
const SLACK_S = 5;

/**
 * The run `kind` (tier `tier`) of `cls` from save `start` as one of The Siege's, or null for any other: a new one by its
 * ticket, The Infernal Siege's at its start tier; CONTINUE by the saved run of hers `start` holds.
 */
export function siegeRunOf(start: unknown, cls: string, kind: string, tier: number | null): SiegeTicket | null {
  if (kind === 'siege') return { infernal: tier === SIEGE_PACE.infernalTier, played: 0, jumps: 0, level: 0 };
  if (kind !== 'continue') return null;
  const saved = at(start, 'heroes', cls, 'run');
  const siege = readSiegeRun(at(saved, 'run', 'siege'));
  const time = at(saved, 'time');
  if (!siege || typeof time !== 'number' || !Number.isFinite(time)) return null;
  return { infernal: siege.infernal, played: Math.max(0, time - siege.began), jumps: siege.jumps, level: siege.boons?.level ?? 0 };
}

/** The most a fast act moves the clock on (pace.ts SIEGE_PACE.jumps): what each act begun may have added. */
const MOST_JUMP = Math.max(0, ...SIEGE_PACE.jumps.map((j) => j.minutes * 60));

/** The deepest tier a run of The Siege can stand at after `seconds` of game time on this ticket with `acts` begun. */
export function siegeMostTier(run: SiegeTicket, seconds: number, acts: number): number {
  return tierAt(startClock(run.infernal) + run.played + Math.max(0, seconds) + run.jumps + Math.max(0, acts) * MOST_JUMP);
}

/**
 * Whether a place (`best`) is further than run `run` can have got after `seconds` of game time on its ticket with `acts`
 * begun: its kind not the run's, its time past its played time, or its tier deeper than its clock can have reached. A
 * best written (siegeFault) and a Hardcore death's place (siegeBoard.ts siegeDeathBest, HOR-8621) alike.
 */
export function siegePlaceFar(best: SiegeBest, run: SiegeTicket, seconds: number, acts: number): boolean {
  const played = run.played + Math.max(0, seconds);
  return !!best.infernal !== run.infernal || best.time > played + SLACK_S || best.tier > siegeMostTier(run, seconds, acts);
}

/**
 * Why a batch's save writes `cls`'s Siege record (Save.siege) further than its run can have taken it, or null: `run`
 * the run as siegeRunOf read it (null for none of The Siege's), `seconds` its game time on this ticket, `acts` the acts
 * it has begun. `buried`: the batch says a Hardcore death, whose burial takes the record out whole (meta.ts buryHero,
 * HOR-8243), from any run.
 */
export function siegeFault(before: unknown, after: unknown, cls: string, run: SiegeTicket | null, seconds: number, acts: number, buried = false): string | null {
  const was = at(before, 'siege', cls);
  const now = at(after, 'siege', cls);
  if (JSON.stringify(was ?? null) === JSON.stringify(now ?? null)) return null;
  if (buried && now === undefined) return null;
  if (!run) return `siege.${cls}`;
  const read = readSiegeRecord(now, true);
  const old = was === undefined ? null : readSiegeRecord(was, false);
  if (!read) return `siege.${cls}`;
  // The record's old Infernal flag (HOR-8728): the Pit opens The Infernal Siege now, so no run writes it, nor takes it away.
  if (read.infernal && !old?.infernal) return `siege.${cls}.infernal`;
  if (!read.infernal && old?.infernal) return `siege.${cls}.infernal`;
  const best = read.best;
  if (JSON.stringify(best ?? null) === JSON.stringify(old?.best ?? null)) return null;
  if (!best) return `siege.${cls}.best`;
  if (siegePlaceFar(best, run, seconds, acts)) return `siege.${cls}.best`;
  if (old?.best && rankRuns(best, old.best) >= 0) return `siege.${cls}.best`;
  return null;
}

/**
 * The most kills a second a run of The Siege's run levels are held to at tier `tier` (HOR-8622): the larger of the
 * server's own caps, a difficulty's (legit.ts DIFFICULTY_KILLS_A_MINUTE, 12,000 a minute: The Siege's field, like a
 * difficulty's, has no wave hold) and a Terror tier's (killsAMinuteMost, which grows with the tier's count: 7,601 a
 * minute at tier 700, more past it and with any denser field). The fastest clears measured kill 3,182-3,995 a minute
 * (docs/balance/2026-11-17-terror-d2a-bosses.md), so an honest run never meets it; a flat 100 a second stood within
 * twice of them, and a refused batch ends the run. The levels' growth (16% more kills each) keeps what a forger gains
 * under it to a few levels.
 */
export const siegeKillsASecond = (tier: number) => Math.max(DIFFICULTY_KILLS_A_MINUTE, killsAMinuteMost(tier)) / 60;

/** The run levels `from` and `kills` more can reach at the most, a whole level's kills carried in as slack. */
function levelsBy(from: number, kills: number): number {
  let level = Math.max(0, from);
  let left = kills + runLevelKills(level);
  while (left >= runLevelKills(level)) left -= runLevelKills(level++);
  return level;
}

/**
 * Why a batch's save writes `cls`'s saved run's Siege (`heroes.<cls>.run.run.siege`, resume.ts RunCounters.siege) further
 * than its run can have taken it, or null (HOR-8622). CONTINUE reads its clock and boons (siegeRunOf; resume.ts restores
 * them), and they came from the client's batches unchecked: a batch could write a clock started long before the run
 * (its tier and the server's own bounds on a CONTINUE riding on it) or boons no hand dealt, and a CONTINUE's replay,
 * from that same save, agreed with every one of them. So, where the batch changes it: none by a run of no Siege; one
 * that reads (siege.ts readSiegeRun, its boons boons.ts readBoons with boonsFit: held the sum of picks, picks within
 * their colours and the run levels); its kind the run's; its played time (its world time less its start) no more than
 * the server saw played, before this ticket and on it; its jumps and deepest tier within its clock (siegeMostTier); its
 * boons the hero's class's, their run levels within what its kills can have made at siegeKillsASecond of the deepest tier its clock allows, and its
 * Reroll, Skip and Banish no more than the run starts with by the save's ranks of Charsi's (boons.ts newBoons). `run`,
 * `seconds` and `acts` as siegeFault's.
 */
export function savedSiegeFault(before: unknown, after: unknown, cls: string, run: SiegeTicket | null, seconds: number, acts: number): string | null {
  const was = at(before, 'heroes', cls, 'run', 'run', 'siege');
  const now = at(after, 'heroes', cls, 'run', 'run', 'siege');
  if (now === undefined || JSON.stringify(was ?? null) === JSON.stringify(now)) return null;
  const where = `heroes.${cls}.run.siege`;
  if (!run) return where;
  const siege = readSiegeRun(now);
  const time = at(after, 'heroes', cls, 'run', 'time');
  if (!siege || typeof time !== 'number' || !Number.isFinite(time) || siege.infernal !== run.infernal) return where;
  const played = run.played + Math.max(0, seconds);
  if (time - siege.began > played + SLACK_S) return `${where}.began`;
  if (siege.jumps > run.jumps + Math.max(0, acts) * MOST_JUMP || siege.deepest > siegeMostTier(run, seconds, acts)) return `${where}.deepest`;
  const boons = siege.boons;
  if (!boons) return null;
  if (boons.cls !== cls) return `${where}.boons`;
  if (boons.level > levelsBy(run.level ?? 0, siegeKillsASecond(siegeMostTier(run, seconds, acts)) * (Math.max(0, seconds) + SLACK_S))) return `${where}.boons.level`;
  const allowed = newBoons(cls as ClassName, isRecord(before) && isRecord(before.ranks) ? (before as unknown as Save) : undefined);
  if (boons.rerolls > allowed.rerolls || boons.skips > allowed.skips || boons.banishes > allowed.banishes) return `${where}.boons.rerolls`;
  return null;
}
