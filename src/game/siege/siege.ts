// The Siege (HOR-8155, docs/design/2026-11-17-pit-and-endless.md: its "Endless"; "Decided" has the owner's calls): the
// farm mode. One long run with the class's banked hero, from Terror 1, its tier climbing with its clock (pace.ts), a
// chain of acts the player picks at each act boss's fall: a blue Town Portal home with everything, or one of three red
// portals on, each into an act rolled as Terror's offers are. Loot, gold and experience drop all run at the run's
// tier; a death ends it. The Infernal Siege, which starts at Terror 300 and pays more, opens once the class's hero has
// cleared Terror 300 in the Pit (HOR-8728, INFERNAL_UNLOCK).
//
// What a run is as the world holds it (World.siege, SiegeRun), what the save keeps of a class's (Save.siege,
// SiegeRecord: the best run), the portals' roll and labels, and the board's order. Pure, for
// the tests and the server; Game.ts plays it (startSiege, updateSiege, the boss's doors).
import { ACTS } from '../acts/index.ts';
import { FARM_ACT, FARM_NAME } from '../acts/cows.ts';
import type { ClassName } from '../classes/kit.ts';
import { KEY_HOLDERS } from '../pandemonium.ts';
import { MAX_TIER, terrorOf } from '../terror.ts';
import type { Save } from '../meta.ts';
import { INFERNAL_KEYS, INFERNAL_SHARE, SIEGE_ELITE_SHARE } from '../terrorAffixes.ts';
import { actJump, nextTierIn, SIEGE_PACE, startClock, tierAt } from './pace.ts';
import type { SavedRun } from '../resume.ts';
import { readBoons, type BoonState } from './boons.ts';

export { SIEGE_PACE } from './pace.ts';

/** The waypoint's rows and the HUD's name for the run. */
export const SIEGE_NAME = 'The Siege';
export const INFERNAL_NAME = 'The Infernal Siege';
/** The end screen's title when the gate falls (SIEGE_RULES.gateFalls): the run ends alive. */
export const SIEGE_GATE_FELL = 'The gate fell';

/**
 * The Siege's own rules beside its pace (HOR-8155), to tune with it: a stretch's chance of the treasure thief (he
 * leaves Terror for The Siege: decided), its elites' share of Hell's item chances, and The Infernal Siege's bonus on
 * drops (the owner: "at every same minute it's harder and pays better"): its share 1.25 times The Siege's (the endgame
 * economy, decided 17 Nov: its items come more, as D2's Hell over Nightmare's), and its key holders' chance times `keys`
 * (combat.ts's key roll, pandemonium.ts keyChance; measured 18 Nov and kept, below). Their numbers live in
 * terrorAffixes.ts, which combat.ts reads.
 */
export const SIEGE_RULES = {
  /**
   * A red portal's act holds the treasure thief this often: one of the three doors at most. Measured on the live heroes
   * and kept (18 Nov, docs/balance/2026-11-18-endgame-measured.md): a player who takes his door meets him every fourth
   * act, 3-5 an hour, and a caught thief pays 4 items, about 2-3% of a strong hero's act: a treat beside the key acts
   * (every hand of three holds one), never a farm that would pull her off them.
   */
  thiefChance: 0.25,
  /**
   * A red portal is the Moo Moo Farm without Wirt's Leg this often: one in 12, as a Terror offer was until the farm
   * left the Pit's offers for The Siege (HOR-8155, docs/design/2026-11-17-pit-and-endless.md).
   */
  cowChance: 1 / 12,
  /** The act's seconds the thief comes between, as a run's (thief.ts THIEF_WINDOW): before the boss, past the start. */
  thiefWindow: [30, 150] as const,
  infernal: { share: INFERNAL_SHARE, keys: INFERNAL_KEYS },
  /**
   * The gate falls: the waves' field standing at its cap this many seconds in a row ends the run alive, everything
   * carried kept, as a tier's 10:00 does (the endgame economy, decided 17 Nov: a mid Barbarian at T500-T700 never died,
   * and a run that ends only at a death held him there for ever). The field read once the second's batch has come in,
   * so a trickle of kills doesn't start it over (HOR-8245). stage.ts Director.fieldFull, Game.ts updateSiege.
   */
  gateFalls: 60,
  /** The elites' share of Hell's item chances in The Siege (combat.ts terrorShare). */
  eliteShare: SIEGE_ELITE_SHARE,
} as const;

/** A run of The Siege as the world holds it (World.siege), and its saved run carries it to CONTINUE (resume.ts). */
export interface SiegeRun {
  /** The Infernal Siege (from Terror 300, SIEGE_PACE.infernalTier, its bonus on drops). */
  infernal: boolean;
  /**
   * The world time its clock counts from: the run's start, moved on by every wait at an act's portals (siegeResumes,
   * HOR-8616), so its played time is the live play alone.
   */
  began: number;
  /** The seconds fast acts have moved its clock on (pace.ts actJump). */
  jumps: number;
  /** The acts it has cleared, each boss a checkpoint. */
  acts: number;
  /** The deepest tier it has reached: its place on the board. */
  deepest: number;
  /**
   * Its run levels and boons (HOR-8155, boons.ts): the bar, the picks and the boon cards' Reroll, Skip and Banish, saved
   * with the run for CONTINUE (readSiegeRun). Unset on a run from before them: Game.enterSiege gives it new ones.
   */
  boons?: BoonState;
  /**
   * The world time its act came in at (Game.travel), what a fast act's time counts from. Not saved: CONTINUE starts the
   * act over, and its coming in sets it again.
   */
  actAt?: number;
  /**
   * The world time its clock stopped at (HOR-8616): an act boss's fall, while his act's portals wait. Unset while it
   * runs. Standing at his portals climbed the tier for nothing: the boss down, life held at 1, the gate unable to fall
   * and the portals never taking the hero, the deepest tier rose by the minute, The Infernal Siege opened at 25:00 and
   * the blue portal wrote the deep place, a free board depth and a Hardcore exit without risk. So depth, the board's time
   * and the 25:00 opening (till HOR-8728) count only live play: the clock stands from the fall (siegeActCleared) till a red portal's act
   * begins (siegeResumes, its start moved on by the wait); the blue portal ends the run at the clock the fall stopped.
   * Never saved: a saved run's clock is folded at its own time (siegeSaved).
   */
  held?: number;
}

/**
 * The run a Siege starts as (resume.ts restoreRun): the kept hero (`snapshot`, as her last Baal or tier left her) into
 * Act I of Hell as a continued run, its clock from her bank's world time, with Charsi's `revives` as any new run has.
 * Its boons come new as the run is entered (Game.enterSiege: boons.ts newBoons, Charsi's Reroll, Skip and Banish in them).
 */
export function siegeStart(snapshot: SavedRun, infernal: boolean, revives: number): SavedRun {
  const run = JSON.parse(JSON.stringify(snapshot)) as SavedRun;
  const counters = { ...run.run, continuedAt: run.time, pastBaal: run.run.pastBaal ?? 1, siege: newSiege(infernal, run.time) };
  delete counters.terror;
  return { ...run, difficulty: 'hell', act: 1, run: counters, hero: { revives } };
}

/** A new run at world time `now`. */
export function newSiege(infernal: boolean, now: number): SiegeRun {
  return { infernal, began: now, jumps: 0, acts: 0, deepest: tierAt(startClock(infernal)) };
}

/** The clock's fields its time is read from. */
type SiegeClock = Pick<SiegeRun, 'infernal' | 'began' | 'jumps' | 'held'>;

/**
 * The run's played seconds at world time `now`: the clock the HUD shows, the time the board says. Stopped at `held`
 * while an act's portals wait (HOR-8616).
 */
export const siegePlayed = (run: Pick<SiegeRun, 'began' | 'held'>, now: number) => Math.max(0, (run.held ?? now) - run.began);

/** The run's place on the curve at world time `now` (seconds): where it started, its played time and its jumps. */
export const siegeClock = (run: SiegeClock, now: number) => startClock(run.infernal) + siegePlayed(run, now) + run.jumps;

/** The run's tier at world time `now`. */
export const siegeTier = (run: SiegeClock, now: number) => tierAt(siegeClock(run, now));

/** Seconds till the run's tier climbs one, at world time `now`. */
export const siegeNextIn = (run: SiegeClock, now: number) => nextTierIn(siegeClock(run, now));

/**
 * A red portal's act has begun at world time `now` (HOR-8616, Game.travel): the clock the boss's fall stopped runs again,
 * its start moved on by the wait, so the act comes in at the tier the fall left. Nothing on a clock that runs.
 */
export function siegeResumes(run: SiegeRun, now: number) {
  if (run.held === undefined) return;
  run.began += Math.max(0, now - run.held);
  delete run.held;
}

/**
 * The run's clock as a saved run keeps it, its world clock standing at `at` (HOR-8616): the played seconds it stands at
 * world time `now`, counted back from `at`, so CONTINUE (resume.ts: the world clock back at `at`) comes back at that
 * played time and tier. No `held` (a saved run's clock runs from its act's start), no `actAt` (its act sets it again).
 * Its start may stand before world time 0 where the played time is longer than the world's.
 */
export function siegeSaved(run: SiegeRun, at: number, now: number): SiegeRun {
  const { held: _, actAt: __, ...kept } = run;
  return { ...kept, began: at - siegePlayed(run, now) };
}

/** The run's tier at `now`, noted as its deepest where it's deeper. Returns the tier. */
export function noteDepth(run: SiegeRun, now: number) {
  const tier = siegeTier(run, now);
  if (tier > run.deepest) run.deepest = tier;
  return tier;
}

/**
 * An act's boss has fallen at world time `now`, the act `seconds` long: one act more, and a fast act's jump on the
 * clock (pace.ts actJump), which then stands while his portals wait (`held`, HOR-8616) till a red one's act begins
 * (siegeResumes). Returns the jump (seconds) and the tiers it moved (`tiers`: the "+6 tiers" the HUD flashes).
 */
export function siegeActCleared(run: SiegeRun, seconds: number, now: number) {
  const before = siegeTier(run, now);
  const jump = actJump(seconds);
  run.acts++;
  run.jumps += jump;
  const after = noteDepth(run, now);
  run.held = now;
  return { jump, tiers: after - before };
}

// ——— The doors at an act boss's fall ———

/**
 * A red portal on (HOR-8155): the act it goes into (0-4), the Moo Moo Farm's (`cow`, its act FARM_ACT), and whether
 * the treasure thief runs in it (`thief`: the act's second he comes at).
 */
export interface SiegeDoor {
  act: number;
  cow?: true;
  /** The farm by Wirt's Leg, not rolled: the leg is used up as it's taken. */
  leg?: true;
  thief?: number;
}

/** How many red portals open at a boss's fall: three, as Terror's offers. */
export const SIEGE_DOORS = 3;

/**
 * The three red portals at a boss's fall, rolled as Terror's offers are (terror.ts rollOffers): three different acts in
 * the acts' order, one in SIEGE_RULES.cowChance the Moo Moo Farm, one at most; with Wirt's Leg (`leg`) and none rolled,
 * one of the three drawn from the same generator, as D2's leg opens the farm (the Pit's offers no longer have it,
 * HOR-8155). Not always the last: the doors stand in the acts' order, so the last was Act V whenever it was rolled, and a hero
 * carrying the leg never had it to pick (HOR-8702). One of the acts' doors holds the treasure thief
 * SIEGE_RULES.thiefChance of the time, at a second of thiefWindow. From the run's generator: online, the act's stream the
 * replay draws the same.
 */
export function rollDoors(random: () => number, leg = false): SiegeDoor[] {
  const acts = ACTS.map((_, i) => i);
  for (let i = acts.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [acts[i], acts[j]] = [acts[j], acts[i]];
  }
  const doors: SiegeDoor[] = acts
    .slice(0, SIEGE_DOORS)
    .sort((a, b) => a - b)
    .map((act) => ({ act }));
  const rolled = doors.findIndex(() => random() < SIEGE_RULES.cowChance);
  const cow = rolled >= 0 ? rolled : leg ? Math.min(doors.length - 1, Math.floor(random() * doors.length)) : -1;
  if (cow >= 0) doors[cow] = { act: FARM_ACT, cow: true, ...(rolled < 0 && { leg: true as const }) };
  if (random() < SIEGE_RULES.thiefChance) {
    const open = doors.map((d, i) => (d.cow ? -1 : i)).filter((i) => i >= 0);
    const at = open[Math.min(open.length - 1, Math.floor(random() * open.length))];
    const [from, to] = SIEGE_RULES.thiefWindow;
    if (at !== undefined) doors[at] = { ...doors[at], thief: Math.round(from + random() * (to - from)) };
  }
  return doors;
}

/**
 * The red portal CONTINUE goes through after an act boss's fall (HOR-8617): the run is saved past him at once, as any
 * other act boss's fall saves it (runSave.ts actWon), into the first of his doors that is neither the Moo Moo Farm nor
 * the treasure thief's, the act it names begun with none of them. A roll always has one (the farm once at most, the
 * thief once at most and never on the farm's door, of three). SAVE AND EXIT or a closed tab before a door is taken never
 * brings him back, nor his keys, at a tier that stood still: the choice of door and its treat are what leaving costs.
 */
export function continueDoor(doors: readonly SiegeDoor[]): SiegeDoor {
  const plain = doors.find((d) => !d.cow && d.thief === undefined);
  return plain ? { act: plain.act } : { act: doors.find((d) => !d.cow)?.act ?? 0 };
}

/** Whether `doors` is three the roll could have made: acts 0-4, no act twice, the farm once at most, the thief once. */
export function doorsFit(doors: readonly SiegeDoor[]): boolean {
  if (doors.length !== SIEGE_DOORS) return false;
  const acts = doors.filter((d) => !d.cow).map((d) => d.act);
  return (
    doors.every((d) => Number.isInteger(d.act) && d.act >= 0 && d.act < ACTS.length && (!d.cow || d.act === FARM_ACT)) &&
    new Set(acts).size === acts.length &&
    doors.filter((d) => d.cow).length <= 1 &&
    doors.filter((d) => d.thief !== undefined).length <= 1
  );
}

/** The key holder an act holds, by KEY_HOLDERS: his name and his key's, as the portal's label says them. */
function holderIn(act: number): { who: string; key: string } | null {
  const holder = Object.values(KEY_HOLDERS).find((h) => h.act === act);
  const said = holder?.may.match(/^(.*) may drop an? (.*)$/);
  return said ? { who: said[1], key: said[2] } : null;
}

/**
 * A red portal's label, D2's portal label over it (HOR-8155): the act and what it holds, "Act V · Nihlathak · Key of
 * Destruction", "Act I · The Secret Cow Level", "Act II · The treasure thief".
 */
export function doorLabel(door: SiegeDoor): string {
  if (door.cow) return `Act ${ACTS[FARM_ACT].numeral} · ${FARM_NAME}`;
  const parts = [`Act ${ACTS[door.act]?.numeral ?? door.act + 1}`];
  const holder = holderIn(door.act);
  if (holder) parts.push(holder.who, holder.key);
  if (door.thief !== undefined) parts.push('The treasure thief');
  return parts.join(' · ');
}

// ——— What the save keeps ———

/** A class's best run: its deepest tier, its time survived, its kills, and whether it was The Infernal Siege. */
export interface SiegeBest {
  tier: number;
  time: number;
  kills: number;
  infernal?: true;
}

/** A class's Siege in the save (Save.siege): its best run. */
export interface SiegeRecord {
  /**
   * The Infernal Siege opened by 25 minutes of The Siege, till HOR-8728: no longer written nor read (infernalOpen reads
   * the Pit), kept as old saves have it.
   */
  infernal?: true;
  best?: SiegeBest;
}

/**
 * The board's order (HOR-8155): the deeper tier first, then the more kills, then the shorter time (reached sooner).
 * Negative when `a` ranks above `b`.
 */
export function rankRuns(a: Pick<SiegeBest, 'tier' | 'kills' | 'time'>, b: Pick<SiegeBest, 'tier' | 'kills' | 'time'>): number {
  return b.tier - a.tier || b.kills - a.kills || a.time - b.time;
}

/** A run's place as the board and the waypoint say it: "Terror 87 · 52:10". */
export const siegePlace = (best: Pick<SiegeBest, 'tier' | 'time'>) => `Terror ${best.tier} · ${clockText(best.time)}`;

/** `cls`'s record, or null for none yet. */
export const siegeOf = (save: { siege?: Partial<Record<ClassName, SiegeRecord>> }, cls: ClassName): SiegeRecord | null => save.siege?.[cls] ?? null;

/**
 * The Terror tier a class's hero must have cleared in the Pit to open The Infernal Siege (HOR-8728, the owner, 28 Nov:
 * "unlocked by pushing the pit past X level", as Tools of the Trade opens at Terror 100): the tier it starts at, so a
 * hero who stood there in the Pit may start there in the Siege. Till then 25 minutes alive in The Siege opened it.
 */
export const INFERNAL_UNLOCK = 300;

/**
 * Whether `cls` has The Infernal Siege open: its hero has cleared Terror INFERNAL_UNLOCK (the class's best tier, as
 * craftSave.ts craftUnlocked reads it). On the page and on the server alike (serverRules.ts), from the progress the server
 * already holds to each proven clear, so nothing of it is saved apart or claimed. In Hardcore it closes with the hero, as
 * the class's Terror progress does.
 */
export const infernalOpen = (save: Pick<Save, 'terror'>, cls: ClassName) => (terrorOf(save as Save, cls)?.best ?? 0) >= INFERNAL_UNLOCK;

/**
 * `cls`'s run has ended (a death, or the blue portal: the same on the board): its best kept where this one ranks above
 * it (rankRuns). Returns whether it's the new best; the caller writes the save.
 */
export function siegeEnded(save: { siege?: Partial<Record<ClassName, SiegeRecord>> }, cls: ClassName, run: SiegeBest): boolean {
  const record = siegeOf(save, cls) ?? {};
  if (record.best && rankRuns(run, record.best) >= 0) return false;
  save.siege = { ...save.siege, [cls]: { ...record, best: { tier: run.tier, time: run.time, kills: run.kills, ...(run.infernal && { infernal: true as const }) } } };
  return true;
}

// ——— Reading it ———

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
/** The longest a run's clock can say: as long as a saved run's world clock (resume.ts MAX_RUN_TIME). */
const MAX_TIME = MAX_TIER * 3600;
/** The most kills a record may hold. */
const MAX_KILLS = 1e9;

/** One class's record from a save, or null for one this version wouldn't write (`strict`: a key it doesn't know too). */
export function readSiegeRecord(raw: unknown, strict: boolean): SiegeRecord | null {
  if (!isRecord(raw)) return null;
  if (strict && !Object.keys(raw).every((k) => k === 'infernal' || k === 'best')) return null;
  const { infernal, best } = raw;
  if (infernal !== undefined && infernal !== true) return null;
  let bestRead: SiegeBest | undefined;
  if (best !== undefined) {
    if (!isRecord(best) || (strict && !Object.keys(best).every((k) => ['tier', 'time', 'kills', 'infernal'].includes(k)))) return null;
    if (!isInt(best.tier, 1, MAX_TIER) || !isNum(best.time, 0, MAX_TIME) || !isInt(best.kills, 0, MAX_KILLS) || (best.infernal !== undefined && best.infernal !== true)) return null;
    bestRead = { tier: best.tier, time: best.time, kills: best.kills, ...(best.infernal === true && { infernal: true as const }) };
  }
  if (!infernal && !bestRead) return null;
  return { ...(infernal && { infernal: true as const }), ...(bestRead && { best: bestRead }) };
}

/** The classes' records from a save (by `classes` only): what makes sense kept, an import (`strict`) refused (ok false) over anything else. */
export function readSiege(raw: unknown, classes: readonly ClassName[], strict: boolean): { siege?: Partial<Record<ClassName, SiegeRecord>>; ok: boolean } {
  if (raw === undefined) return { ok: true };
  if (!isRecord(raw)) return { ok: !strict };
  if (strict && !Object.keys(raw).every((k) => (classes as readonly string[]).includes(k))) return { ok: false };
  const siege: Partial<Record<ClassName, SiegeRecord>> = {};
  for (const cls of classes) {
    if (!Object.hasOwn(raw, cls)) continue;
    const record = readSiegeRecord(raw[cls], strict);
    if (record) siege[cls] = record;
    else if (strict) return { ok: false };
  }
  return Object.keys(siege).length ? { siege, ok: true } : { ok: true };
}

/** A saved run's Siege (RunCounters.siege) as read back, or null for one that makes no sense: the run is then no saved run of ours. */
export function readSiegeRun(raw: unknown): SiegeRun | null {
  if (!isRecord(raw)) return null;
  const { infernal, began, jumps, acts, deepest } = raw;
  // Its start may stand before world time 0 (HOR-8617, siegeSaved: a checkpoint's played time counted back from its
  // act's start, longer than the world's clock there).
  if (typeof infernal !== 'boolean' || !isNum(began, -MAX_TIME, MAX_TIME) || !isNum(jumps, 0, MAX_TIME) || !isInt(acts, 0, MAX_TIER) || !isInt(deepest, 1, MAX_TIER)) return null;
  // Its boons (boons.ts readBoons): none on a run from before them, refused where they're there and malformed.
  const boons = raw.boons === undefined ? undefined : readBoons(raw.boons);
  if (boons === null) return null;
  return { infernal, began, jumps, acts, deepest, ...(boons && { boons }) };
}

// ——— What the player reads ———

/** m:ss, as the HUD's clock shows a time. */
export function clockText(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The HUD's two rows at the top right, where Terror's stand (the owner, 17 Nov): "Terror 87", then "Terror 88 in 0:42". */
export function siegeRows(tier: number, nextIn: number): [string, string] {
  return [`Terror ${tier}`, Number.isFinite(nextIn) ? `Terror ${tier + 1} in ${clockText(Math.ceil(nextIn))}` : ''];
}

/** A fast act's jump as the HUD flashes it: "+6 tiers", "+1 tier". */
export const jumpLine = (tiers: number) => `+${tiers} ${tiers === 1 ? 'tier' : 'tiers'}`;

/** The fast acts' rules, the fastest first (pace.ts SIEGE_PACE.jumps, as actJump reads them). */
const fastestJumps = () => [...SIEGE_PACE.jumps].sort((a, b) => a.under - b.under);

/**
 * The fast act still in reach `seconds` into an act of The Siege, a row under the HUD's tier (HOR-8735, a player on the
 * beta: nothing said how fast an act must fall to bring the siege on), counting down the act's own time, as the HUD's
 * clock is the whole run's (HOR-8740): "Clear in 0:41: +2 min", then "Clear in 0:10: +1 min", then none.
 */
export function actJumpRow(seconds: number): string | null {
  const next = fastestJumps().find((j) => seconds < j.under);
  return next ? `Clear in ${clockText(Math.ceil(next.under - seconds))}: +${next.minutes} min` : null;
}


/** A fast act's flash with its reason (HOR-8735): "Act cleared in 1:48, under 1:55: +2 min, +56 tiers". */
export function jumpBanner(seconds: number, jump: number, tiers: number): string {
  const took = clockText(Math.floor(seconds));
  // The rule it beat: a jump comes only under one (actJump).
  const under = clockText(fastestJumps().find((j) => seconds < j.under)?.under ?? Math.ceil(seconds));
  const minutes = Math.round(jump / 60);
  return tiers === 1 ? `Act cleared in ${took}, under ${under}: +${minutes} min, +1 tier` : `Act cleared in ${took}, under ${under}: +${minutes} min, +${tiers} tiers`;
}

/** The waypoint's line under a row: the best run's place, or the Infernal's start. */
export const siegeRowLine = (record: SiegeRecord | null) => (record?.best ? `Best: ${siegePlace(record.best)}` : null);

/** What opens The Infernal Siege, under its greyed row (HOR-8728). */
export const INFERNAL_OPENS = 'Clear Terror 300 to open';
