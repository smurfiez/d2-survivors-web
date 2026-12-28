// A run saved to resume (HOR-314): D2's Save and Exit Game keeps the character, and coming back starts it in the town of
// the act it was in. Here that's the act's start: as each act after the first begins, out of the loading screen, the run
// is written into the save (meta.ts Hero.run, one per class's hero), and CONTINUE at the campfire starts that act over with
// the hero's level, build, belt and allowance as they stood then. The monsters start over too, as D2's respawn.
//
// What a saved run keeps is what the run built, not what the hero owns: the class, difficulty, act and the world time
// it began at; the hero's level and experience; the build (skills with their levels and banked levels, passives,
// attribute and tree picks, D2's unspent stat points (HOR-389), rerolls, skips and banishes left, the banished cards,
// and the order it all came in); the level-ups and chests the act opened with; kills, revives and the potion belt.
// Never gear and never gold. The hero's
// gear lives in the save and goes on changing (picked up, sold, stashed) whatever the run does, so the resumed hero
// wears and carries what it owns at that moment: a saved run that held items could hand back one already sold or
// stashed. Gold is banked as the run leaves (Game.saveAndExit), so a resumed run starts with none of its own.
//
// The hero's stats aren't stored but replayed (replayHero): the level-ups and the passive, attribute and tree picks
// again in the order the run took them (Build.history), as some depend on what came before (the Barbarian's Increased
// Stamina adds a share of his life), and what the class's upkeep gives the hero from its first frame (Kit.setUp: the
// Barbarian's Strength). Then the run travels into the act as a portal takes it (RunHost.travel), so the act's
// spawner, scripted events and timers start as a natural run's do.
//
// A save holds what anyone could have written (a save code is pasted text), so readSavedRun trusts nothing in one: every
// id from the game's own tables, every number finite and in range, every list capped, the build consistent with its
// history, and the result a new object built from those fields alone.
import { kitFor, type Kit } from './classes/index.ts';
import { SHARED_PASSIVE_IDS, type ClassName } from './classes/kit.ts';
import { BELT_COLUMNS, BELT_POTIONS, type Belt, type BeltPotion } from './belt.ts';
import { MAX_LEVEL, MAX_PASSIVES, MAX_RUN_SLOTS, MAX_SKILLS, SLOTS_PER_DIFFICULTY } from './config.ts';
import { DIFFICULTIES, isDifficulty, nextDifficulty, type Difficulty } from './difficulty.ts';
import { MAX_TIER } from './terror.ts';
import { RUN_ID } from '../leaderboard/record.ts';
import { xpForLevel } from './experience.ts';
import { gearLevelUp, type StatTotals } from './items.ts';
import { gainLevelLife } from './life.ts';
import { SKILLS } from './skills.ts';
import type { ThiefRoll } from './thief.ts';
import { readSiegeRun, type SiegeRun } from './siege/siege.ts';
import { isSeed } from './shards.ts';
import type { PassiveId, Player, SkillId, SkillState, World } from './types.ts';
import { ATTRIBUTE_DEFS, ATTRIBUTE_POINTS, ATTRIBUTES, difficultySlots, gainDifficultySlots, evolutionBans, heldPicks, MAX_TREE_PICKS, PASSIVES, requiredLevel, skillSlots, syncPassives, unlearnBuild, type Attribute, type Build } from './upgrades.ts';

/** The run's own counters, kept by Game. */
export interface RunCounters {
  xp: number;
  level: number;
  pendingLevelUps: number;
  /** Chests picked up and not opened yet: true for an act boss's (its own comes along from the act before). */
  pendingChests: boolean[];
  buildFullAt: number | null;
  /**
   * A run continued past Baal into Nightmare or Hell (HOR-375): the world time its difficulty began at, which its best
   * time on it counts from (kept apart from a fresh run's, meta.ts continuedBest). Unset in a run that started there.
   */
  continuedAt?: number;
  /** And how many times it has gone on past Baal (1 or 2). */
  pastBaal?: number;
  /**
   * A Terror tier run (HOR-558, terror.ts): its tier. Its act is SavedRun.act's, on Hell as a continued run; CONTINUE
   * starts it over there at the tier's monster level. Unset in any other run.
   */
  terror?: number;
  /**
   * A run of The Siege (HOR-8155, siege/siege.ts SiegeRun): its clock's start, jumps, acts and depth. Its act is
   * SavedRun.act's, on Hell as a continued run; CONTINUE starts that act over, its world clock back at `time` (the act's
   * start) and its Siege clock where the last checkpoint left it (HOR-8617, runSave.ts capture: its start counted back
   * from `time` by the played time then, siege.ts siegeSaved), at the tier it stood at; past a fallen act boss, the act
   * of his first red portal with no treat (siege.ts continueDoor). A siege run has no `terror`: it isn't a tier of the
   * climb. Unset in any other run.
   */
  siege?: SiegeRun;
  /**
   * A kept hero whose build Akara reset (HOR-1127, resetSnapshot): the picks she re-drafts before the run starts, in
   * bundled cards (upgrades.ts redraftChoices). Unset once she has, and in any other run.
   */
  redraft?: number;
  /**
   * Started on a page that counts for no quest of Cain's (HOR-1633, quests.ts cleanPage: a dev build, a play-changing
   * parameter, a browser under automation), or from a run or kept hero that was: it carries this for good, through
   * CONTINUE on a clean page and into every hero kept from it (takeSnapshot). Unset in a run that counts.
   */
  tainted?: true;
  /**
   * The run's treasure thief (HOR-2552, thief.ts ThiefRoll): his act (0-4) and second, rolled as the run first plays,
   * and once he has come, `met`, so CONTINUE never brings him again. Unset in a run without one (or from before him).
   */
  thief?: ThiefRoll;
  /**
   * The run's Krampus (HOR-9088, krampus.ts KrampusRoll): set only in a Christmas run, rolled as it first plays, and once
   * he has come, `met`, so CONTINUE never brings him again. Its being there is the run's being a Christmas run.
   */
  krampus?: ThiefRoll;
  /**
   * Whether the run drops Krampus's Horns (HOR-9089, christmas.ts hornsDropRun): decided as it first plays, so CONTINUE
   * keeps it whatever the day it continues on.
   */
  horns?: true;
  /**
   * The run's seed for the Shattered Light (HOR-3194, shards.ts shardPlan): where and when its next Worldstone Shard
   * lies in each act, rolled as the run starts, so CONTINUE lays the same one the same way. Unset from before it, or
   * one that made no sense: the run rolls another.
   */
  light?: number;
  /**
   * The charges the hero's gear has spent this run (HOR-3570, gearSkills.ts spentCharges), by charge stat
   * (`charge:frostNova:8`): CONTINUE refilled them. Unset while none is spent.
   */
  charges?: Record<string, number>;
}

/** The build as plain data (upgrades.ts Build without its kit, the banished cards as a list). */
export interface SavedBuild {
  level: number;
  skills: SkillState[];
  passives: Partial<Record<PassiveId, number>>;
  banished: string[];
  attributes: Record<Attribute, number>;
  trees: [number, number, number];
  rerolls: number;
  skips: number;
  banishes: number;
  history: string[];
  /** Upgrades.ts Build.slots: a Nightmare or Hell run's (HOR-375, HOR-467); unset, Normal's 6 and 6. */
  slots?: number;
  /** Upgrades.ts Build.unspent: D2's unspent stat points (HOR-389); unset, none. */
  unspent?: number;
}

export interface SavedRun {
  version: 1;
  cls: ClassName;
  difficulty: Difficulty;
  /**
   * The act it begins (2-5, or 1: a continued run's new difficulty, or the run as it took the cow portal in Act I,
   * HOR-375) and the world time it begins at.
   */
  act: number;
  time: number;
  run: RunCounters;
  build: SavedBuild;
  hero: { revives: number };
  /**
   * Its kills, the world time they count from (World.killsFrom, HOR-4168: unset in a kept hero's and older saves) and its
   * belt; a tier run's leaderboard id (World.runId, HOR-5971), which its checkpoints sent before it was saved carry.
   */
  world: { kills: number; killsFrom?: number; runId?: string; belt: Belt | null };
}

/** What a run is resumed through: Game's run, and the steps a restore takes through it. */
export interface RunHost {
  readonly world: World;
  readonly build: Build;
  cls(): ClassName;
  difficulty(): Difficulty;
  run(): RunCounters;
  setRun(run: RunCounters): void;
  /** What the worn gear gives (its level-up stats go on with each level replayed). */
  gearTotals(): StatTotals;
  /** A new run of the class playing, at the start of Act I: newBuild's, with Charsi's ranks on its allowance. */
  reset(): void;
  /** Holds the new run still (no frame runs) until it travels. */
  hold(): void;
  /** Loads these skills' art, as a natural run has it in by now. */
  loadSkillArt(skills: SkillId[]): Promise<unknown>;
  /** Gear that now meets its requirements goes on; the build's art is kept. */
  settle(): void;
  /**
   * Through the portal into the next act (Game.travel), or past Baal into the next difficulty's Act I (`difficulty`, as
   * CONTINUE TO NIGHTMARE goes: Game.enterNextDifficulty, HOR-465); resolved once it's in play. `into`: the act's
   * index it goes into, by default the next one (Director.nextAct).
   */
  travel(to?: 'act' | 'difficulty', into?: number): Promise<void>;
}

/**
 * A run's world clock, at most. A kept Terror hero's goes on from tier to tier (7-9 minutes each), so 6 hours dropped her
 * past tier 25-35 (HOR-1005), and 1,000 hours at about tier 8,000, short of MAX_TIER (HOR-1601). An hour for each tier
 * a save can hold: every tier there is, at several times the pace any climb has.
 */
const MAX_RUN_TIME = MAX_TIER * 3600;
/** Chests a run carries into an act: an act boss's and what lay on the floor, a handful at most. */
export const MAX_CHESTS = 64;
/** Cards a run can have banished: each base skill, passive, attribute and tree of a class at most, with room to spare. */
const MAX_BANISHED = 128;
/**
 * The longest history every build before HOR-1338 reads: a step per level, a pick per level-up or chest reward, a bank
 * per level-up or chest banked as stat points and a step for each point spent (HOR-389). Past a full build that's 6 a
 * chest and 7 a level, and a kept Terror hero passed it about tier 25 (HOR-1338). A history past it is written folded
 * (foldHistory), so it's read by an older build too, as long as the fold brings it under.
 */
const MAX_HISTORY = 2000;
/**
 * The longest history this version reads, folded as it's read: one an older build wrote (every point a step: 6 a chest)
 * or a folded one (about a step a chest), past any length play reaches. MAX_TIER's 9,999 tiers are some 64,000 chests
 * at the climb's 6.4 a tier, and a save code holds about 1 MB, under 60,000 steps. Garbage past it is refused, and
 * reading one is linear in its length.
 */
const MAX_STORED_HISTORY = 100_000;
const MAX_KILLS = 10_000_000;
/** The most a run goes on past Baal (RunCounters.pastBaal): Normal's and Nightmare's. */
const MAX_PAST_BAAL = 2;
/** Rerolls, skips and banishes: two each plus Charsi's three ranks, and room to spare. */
const MAX_ALLOWANCE = 99;
/** Attribute points a run starts with: Charsi's ten ranks of each attribute (meta.ts POWER_UPS). */
const MAX_STARTING_ATTRIBUTE = ATTRIBUTE_POINTS * 10;
/** D2's deepest belt (belt.ts beltRows). */
const MAX_BELT_ROWS = 4;
/** Resurrect's ranks at Charsi's, generously (meta.ts checks the save's own maximum). */
const MAX_REVIVES = 9;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** The run as it stands, as the act `act` (by default the one it's in) begins. */
export function captureRun(host: RunHost, act = host.world.act + 1): SavedRun {
  const { world, build } = host;
  return {
    version: 1,
    cls: host.cls(),
    difficulty: host.difficulty(),
    act,
    time: world.actStart,
    run: clone(host.run()),
    build: {
      level: build.level,
      skills: build.skills.map((s) => ({ ...s })),
      passives: { ...build.passives },
      banished: [...build.banished],
      attributes: { ...build.attributes },
      trees: [...build.trees],
      rerolls: build.rerolls,
      skips: build.skips,
      banishes: build.banishes,
      history: storedHistory(build.history ?? []),
      ...(build.slots !== undefined && { slots: build.slots }),
      ...(build.unspent && { unspent: build.unspent }),
    },
    hero: { revives: world.player.revives },
    world: { kills: world.kills, killsFrom: world.killsFrom ?? 0, ...(world.terror && world.runId && { runId: world.runId }), belt: world.belt ? copyBelt(world.belt) : null },
  };
}

const copyBelt = (belt: Belt): Belt => ({ rows: belt.rows, columns: belt.columns.map((column) => [...column]) });

/**
 * The saved build onto a new run's (the kit stays the run's own). Attribute points are the new run's starting ones
 * (Charsi's ranks as they are now, which the hero's stats have too) plus the picks the run made.
 */
export function applyBuild(build: Build, b: SavedBuild) {
  const start = build.attributes;
  // Five for each card picked, and one for each banked point spent (HOR-389).
  const picks = (a: Attribute) => b.history.filter((step) => step === `attribute:${a}`).length;
  const points = (a: Attribute) => b.history.filter((step) => step === `point:${a}`).length;
  build.level = b.level;
  build.skills = b.skills.map((s) => ({ ...s }));
  build.passives = { ...b.passives };
  build.banished = new Set(b.banished);
  build.attributes = {
    strength: start.strength + ATTRIBUTE_POINTS * picks('strength') + points('strength'),
    dexterity: start.dexterity + ATTRIBUTE_POINTS * picks('dexterity') + points('dexterity'),
    vitality: start.vitality + ATTRIBUTE_POINTS * picks('vitality') + points('vitality'),
    energy: start.energy + ATTRIBUTE_POINTS * picks('energy') + points('energy'),
  };
  build.trees = [...b.trees];
  build.rerolls = b.rerolls;
  build.skips = b.skips;
  build.banishes = b.banishes;
  build.history = [...b.history];
  if (b.slots !== undefined) build.slots = b.slots;
  else delete build.slots;
  if (b.unspent) build.unspent = b.unspent;
  else delete build.unspent;
}

/**
 * Replays on a new level-1 hero what made her the run's: each level gained (its life, and the worn gear's per-level
 * stats, as Game.gainXp gives them) and each passive, attribute and tree pick (upgrades.ts applyChoice), in the order
 * the run took them.
 */
export function replayHero(player: Player, history: string[], gear: StatTotals) {
  // Passives at their level with gear's +skills, as the run had them (upgrades.ts syncPassives, HOR-386).
  const passives: Partial<Record<PassiveId, number>> = {};
  for (const step of history) {
    if (step === 'level') {
      player.level++;
      gainLevelLife(player);
      gearLevelUp(player, gear, player.level - 1);
      syncPassives(player, passives);
      continue;
    }
    // A level-up banked as stat points (HOR-389) gives nothing until they're spent.
    if (step === 'bank') continue;
    const [type, id] = step.split(':');
    if (type === 'passive') passives[id as PassiveId] = (passives[id as PassiveId] ?? 0) + 1;
    else if (type === 'attribute' && (ATTRIBUTES as string[]).includes(id)) ATTRIBUTE_DEFS[id as Attribute].apply(player);
    // One banked point, as upgrades.ts spendPoints spends it.
    else if (type === 'point' && (ATTRIBUTES as string[]).includes(id)) ATTRIBUTE_DEFS[id as Attribute].apply(player, 1 / ATTRIBUTE_POINTS);
    else if (type === 'tree') player.treeSkills[Number(id) - 1] += 1;
    else throw new Error(`resume: unknown step ${step}`);
    syncPassives(player, passives);
  }
}

/**
 * A history with its spent stat points folded (HOR-1338): each five points spent on one attribute become the one
 * `attribute:<attribute>` step a card of five writes, where the fifth was spent, and a bank goes with them, so a full
 * build's chest is about a step instead of six. It's the same hero, in the steps every build since HOR-389 reads:
 *
 * - replayed the same (replayHero): five points do what a card's five do (upgrades.ts spendPoints), and what an
 *   attribute gives adds up whatever came between (Increased Stamina's share is taken again as it's synced);
 * - the same attributes (five for an `attribute:` step, one a `point:`) and the same unspent points (five a bank, less
 *   the points), as readBuild counts them, and the same reset (resetSnapshot turns an `attribute:` step into a bank);
 * - still a point spent only once banked: the banks that go are the last ones. Before the first of them every step
 *   has what it had banked or more (only spent points went). From it on, every bank after a step is one that goes, so
 *   what's left banked at a step is never below the unspent points the history ends with.
 *
 * Each attribute keeps the points short of five (four at most), so a folded history folds to itself. AUTO STATS' split
 * (upgrades.ts autoAssign) counts the points as they stand, so after a folded one is read it goes on 3:1 from those.
 */
export function foldHistory(history: readonly string[]): string[] {
  const spent = new Map<string, number>();
  for (const step of history) if (step.startsWith('point:')) spent.set(step, (spent.get(step) ?? 0) + 1);
  // The first fives of each attribute's points fold; what's short of a five stays as points.
  const folding = new Map<string, number>();
  let folds = 0;
  for (const [step, n] of spent) {
    const fives = Math.floor(n / ATTRIBUTE_POINTS);
    folding.set(step, fives * ATTRIBUTE_POINTS);
    folds += fives;
  }
  if (folds === 0) return [...history];
  const out: string[] = [];
  const seen = new Map<string, number>();
  for (const step of history) {
    const fold = folding.get(step) ?? 0;
    const n = seen.get(step) ?? 0;
    if (n < fold) {
      seen.set(step, n + 1);
      if ((n + 1) % ATTRIBUTE_POINTS === 0) out.push(`attribute:${step.slice('point:'.length)}`);
      continue;
    }
    out.push(step);
  }
  // A bank a fold, the last ones: a history a point is spent only once banked in has a bank for each five spent.
  let drop = folds;
  for (let i = out.length - 1; i >= 0 && drop > 0; i--) {
    if (out[i] !== 'bank') continue;
    out[i] = '';
    drop--;
  }
  return out.filter((step) => step !== '');
}

/** A history as the save writes it: as it stands while an older build reads it, else folded (HOR-1338). */
const storedHistory = (history: readonly string[]) => (history.length > MAX_HISTORY ? foldHistory(history) : [...history]);

/**
 * Past Baal into the next difficulty (HOR-375), on the run's world and build, as CONTINUE TO NIGHTMARE and a snapshot's
 * start (HOR-465) both take it: the difficulty after the run's, the run gone on past Baal once more, and its two more
 * skill and two more passive slots (upgrades.ts gainDifficultySlots: a re-drafted kept hero holds them already). The cards banished below open again, as an early ban
 * would lock a card for the whole climb (HOR-738), but an evolution banished in a re-draft, which holds until her next
 * re-draft (HOR-4849); the banishes left stay. Returns that difficulty and the level-ups
 * owed to the new slots, to offer at once (Game.slotPicks): cards of new skills, then of new passives. Null past Hell.
 */
export function goOnPastBaal(world: World, build: Build): { next: Difficulty; picks: ('skill' | 'passive')[] } | null {
  const next = nextDifficulty(world.difficulty);
  if (!next) return null;
  world.difficulty = next;
  // Twice at most, what a saved run reads (readCounters): a Hell hero's Nightmare replay (replayStart's 2) went on into
  // Hell at 3, and its saved run and her next bank were refused as the game next opened (HOR-3128).
  world.pastBaal = Math.min(MAX_PAST_BAAL, (world.pastBaal ?? 0) + 1);
  gainDifficultySlots(build, next);
  build.banished = new Set(evolutionBans(build.banished));
  const picks: ('skill' | 'passive')[] = [];
  for (let i = 0; i < SLOTS_PER_DIFFICULTY; i++) picks.push('skill');
  for (let i = 0; i < SLOTS_PER_DIFFICULTY; i++) picks.push('passive');
  return { next, picks };
}

/** The skills whose art a natural run has in at this point: the build's, and the evolutions that are ready. */
function skillsDrawn(build: Build): SkillId[] {
  const ids = build.skills.map((s) => s.id);
  for (const s of build.skills) {
    const evolution = SKILLS[s.id].evolution;
    if (evolution && s.level >= SKILLS[s.id].maxLevel && (build.passives[evolution.passive as PassiveId] ?? 0) > 0) ids.push(evolution.into);
  }
  return ids;
}

/**
 * Starts the run over from `saved`: a new run of the class playing (its hero in the gear it wears now, at full life as
 * D2's characters come into a game), the saved build replayed on it, and the portal's way into the saved act. Resolves
 * once the act is in play. `prepare` runs just before it travels (the harness puts back what it keeps beyond this).
 * `onward` (a snapshot's start, HOR-465): the run stands in the saved act, Baal fallen, and goes on past him into the
 * next difficulty's Act I, as CONTINUE TO NIGHTMARE takes it.
 * `newRun` (by default `onward`'s): a kept hero's start, `onward`'s or a Terror tier's (HOR-558), is a new run, not a
 * saved one resumed. Its rerolls, skips and banishes are a new run's, as `reset` made them (newBuild's and Charsi's
 * ranks, which her wares give "per run"), not what the hero had left as Baal or her last tier fell (HOR-1015).
 */
export async function restoreRun(host: RunHost, saved: SavedRun, { prepare, onward = false, newRun = onward }: { prepare?: () => void; onward?: boolean; newRun?: boolean } = {}) {
  host.reset();
  host.hold();
  const { world, build } = host;
  const { player } = world;
  const allowance = { rerolls: build.rerolls, skips: build.skips, banishes: build.banishes };
  applyBuild(build, saved.build);
  if (newRun) Object.assign(build, allowance);
  // At least the difficulty's slots (HOR-467): a fresh Nightmare or Hell run saved before it started with them has fewer.
  const least = difficultySlots(saved.difficulty);
  if (skillSlots(build) < least) build.slots = least;
  replayHero(player, saved.build.history, host.gearTotals());
  build.level = player.level = saved.run.level;
  // What the class's upkeep gives the hero on its first frame (the Barbarian's Strength), now: the run's hero had it as
  // the act began, and the first frame would be too late for the stats a restore is checked by (HOR-385).
  build.kit.setUp?.(world);
  host.setRun(clone(saved.run));
  host.settle();
  player.revives = saved.hero.revives;
  player.life = player.maxLife;
  world.kills = saved.world.kills;
  if (world.belt && saved.world.belt) fillBelt(world.belt, saved.world.belt);
  world.time = saved.time;
  // Where its kills count from (HOR-4168, leaderboard.ts runPace): a kept hero's start has none yet, so from here; a run
  // saved before this kept no start, and its kills count from where its difficulty or tier began, or the run's.
  world.killsFrom = saved.world.killsFrom ?? (saved.world.kills > 0 ? (saved.run.continuedAt ?? 0) : saved.time);
  // A resumed tier run's id goes on (HOR-5971): its checkpoints before the save are its own. A new run's start, a new
  // tier's among them, keeps the id its tier began with (Game.ts enterTier, in setRun above).
  if (!newRun && (saved.run.terror !== undefined || saved.run.siege) && saved.world.runId) world.runId = saved.world.runId;
  // The saved act's own, while the run loads: the game draws its frames all the while, the HUD naming the act (an act
  // before Act I, -1, threw in every one of them, HOR-552). The portal then takes the run into it, or onward past Baal.
  // Act I's opening (its title card) is gone with it.
  const into = saved.act - 1;
  world.act = into;
  world.events = [];
  prepare?.();
  await host.loadSkillArt(skillsDrawn(build));
  await (onward ? host.travel('difficulty') : host.travel('act', into));
  return { act: world.act + 1, time: world.time, level: player.level };
}

/** The saved belt's potions into the worn belt's columns, as many as it's deep (a shallower belt has less room). */
function fillBelt(belt: Belt, saved: Belt) {
  for (let i = 0; i < BELT_COLUMNS; i++) belt.columns[i] = (saved.columns[i] ?? []).slice(0, belt.rows);
}

// ——— Reading a saved run ———

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isNum = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
/** A record's own keys are all among `allowed` (a JSON "__proto__" key is an own key, and isn't). */
const onlyKeys = (value: Record<string, unknown>, allowed: ReadonlySet<string>) => Object.keys(value).every((key) => allowed.has(key));
const count = (list: string[], step: string) => list.reduce((n, s) => n + (s === step ? 1 : 0), 0);

/** The skill ids and passive ids a class's build can hold: its kit's skills (evolutions too), the shared and its own passives. */
function idsOf(kit: Kit) {
  const skills = new Set<string>(Object.keys(kit.skills));
  const passives = new Set<string>([...SHARED_PASSIVE_IDS, ...Object.keys(kit.passives)]);
  return { skills, passives };
}

/** The card keys (upgrades.ts choiceKey) a class can be offered, the only ones it can banish. */
function cardKeys(kit: Kit) {
  const { skills, passives } = idsOf(kit);
  return new Set<string>([
    ...[...skills].map((id) => `skill:${id}`),
    ...[...passives].map((id) => `passive:${id}`),
    ...ATTRIBUTES.map((a) => `attribute:${a}`),
    'tree:1',
    'tree:2',
    'tree:3',
    'potion',
    'gold',
  ]);
}

function readCounters(raw: unknown): RunCounters | null {
  if (!isRecord(raw)) return null;
  const { xp, level, pendingLevelUps, pendingChests, buildFullAt, continuedAt, pastBaal, terror, siege, redraft, tainted, thief, krampus, horns, light, charges } = raw;
  // The level-ups owed: a level's each, and as a kept hero goes on past Baal, a re-draft's picks that had no slot
  // (Game.enterNextDifficulty), as many as `redraft` holds (HOR-1601).
  if (!isInt(level, 1, MAX_LEVEL) || !isNum(xp, 0, xpForLevel(level)) || !isInt(pendingLevelUps, 0, MAX_LEVEL + MAX_HISTORY)) return null;
  if (!Array.isArray(pendingChests) || pendingChests.length > MAX_CHESTS || !pendingChests.every((c) => typeof c === 'boolean')) return null;
  if (buildFullAt !== null && !isNum(buildFullAt, 0, MAX_RUN_TIME)) return null;
  if ((continuedAt === undefined) !== (pastBaal === undefined)) return null;
  // One past MAX_PAST_BAAL (goOnPastBaal before HOR-3128) is read as it: set aside, a Terror hero came back once read.
  if (continuedAt !== undefined && (!isNum(continuedAt, 0, MAX_RUN_TIME) || !isInt(pastBaal, 1, MAX_PAST_BAAL + 1))) return null;
  // A tier run (HOR-558) is a continued one, as its start makes it (terror.ts tierStart).
  if (terror !== undefined && (!isInt(terror, 1, MAX_TIER) || continuedAt === undefined)) return null;
  // A run of The Siege (HOR-8155): a continued one too, never a tier's, its clock as it makes sense.
  const siegeRead = siege === undefined ? null : readSiegeRun(siege);
  if (siege !== undefined && (!siegeRead || terror !== undefined || continuedAt === undefined)) return null;
  // A reset hero's picks to re-draft (HOR-1127): one at least, never more than a history holds.
  if (redraft !== undefined && !isInt(redraft, 1, MAX_HISTORY)) return null;
  // A run started where Cain's quests don't count (HOR-1633): true or unset, and anything else is no saved run of ours.
  if (tainted !== undefined && tainted !== true) return null;
  // The treasure thief's roll (HOR-2552): one that doesn't make sense is dropped, never the run.
  const thiefRead = readThiefRoll(thief);
  // Krampus's (HOR-9088), the same shape and the same way.
  const krampusRead = readThiefRoll(krampus);
  const chargesRead = readCharges(charges);
  return {
    xp,
    level,
    pendingLevelUps,
    pendingChests: [...pendingChests],
    buildFullAt,
    ...(continuedAt !== undefined && { continuedAt, pastBaal: Math.min(MAX_PAST_BAAL, pastBaal as number) }),
    ...(terror !== undefined && { terror }),
    ...(siegeRead && { siege: siegeRead }),
    ...(redraft !== undefined && { redraft }),
    ...(tainted && { tainted }),
    ...(thiefRead && { thief: thiefRead }),
    ...(krampusRead && { krampus: krampusRead }),
    ...(horns === true && { horns: true as const }),
    // The Shattered Light's seed (HOR-3194): a whole 32-bit number, else dropped, never the run.
    ...(isSeed(light) && { light }),
    ...(chargesRead && { charges: chargesRead }),
  };
}

/** A charge stat (items.ts GearSkillStat): its skill and level. */
const CHARGE_STAT = /^charge:[A-Za-z]{1,48}:\d{1,3}$/;
/** Charge stats a run's gear can have spent from, with room to spare. */
const MAX_CHARGE_STATS = 64;

/** A saved run's spent charges (RunCounters.charges), or null if they aren't: dropped, never the run. */
function readCharges(raw: unknown): Record<string, number> | null {
  if (!isRecord(raw)) return null;
  const entries = Object.entries(raw);
  if (!entries.length || entries.length > MAX_CHARGE_STATS || !entries.every(([stat, n]) => CHARGE_STAT.test(stat) && isInt(n, 1, MAX_KILLS))) return null;
  return Object.fromEntries(entries) as Record<string, number>;
}

/** A saved run's treasure thief (RunCounters.thief), or null if it isn't one. */
function readThiefRoll(raw: unknown): ThiefRoll | null {
  // Act I to V's index, and a second of the act.
  if (!isRecord(raw) || !isInt(raw.act, 0, 4) || !isNum(raw.at, 0, MAX_RUN_TIME)) return null;
  if (raw.met !== undefined && raw.met !== true) return null;
  return { act: raw.act, at: raw.at, ...(raw.met && { met: true as const }) };
}

/**
 * The saved skills: none at all too, since a run starts with none (HOR-420: D2's Attack outside the slots, the first
 * pick skipped or a passive). One saved before holds the class's old starting skill, at any level it had: D2's own
 * skills, kept as they are (upgrades.ts requiredLevel).
 */
function readSkills(raw: unknown, kit: Kit, slots: number): SkillState[] | null {
  if (!Array.isArray(raw) || raw.length > slots) return null;
  const { skills: known } = idsOf(kit);
  const skills: SkillState[] = [];
  for (const s of raw) {
    if (!isRecord(s) || typeof s.id !== 'string' || !known.has(s.id)) return null;
    const id = s.id as SkillId;
    if (skills.some((had) => had.id === id)) return null;
    const max = SKILLS[id].maxLevel;
    if (!isInt(s.level, 1, max) || !isNum(s.cooldown, -MAX_RUN_TIME, MAX_RUN_TIME)) return null;
    if (s.banked !== undefined && !isInt(s.banked, 0, max)) return null;
    if (s.rested !== undefined && typeof s.rested !== 'boolean') return null;
    // Cooldowns start over with the act, as a new run's do; a rested skill stays rested (HOR-373).
    skills.push({ id, level: s.level, cooldown: 0, ...(s.banked !== undefined ? { banked: s.banked } : {}), ...(s.rested ? { rested: true } : {}) });
  }
  return skills;
}

function readHistory(raw: unknown, kit: Kit): string[] | null {
  // An older build's long one too (every point a step), folded once it's read (HOR-1338).
  if (!Array.isArray(raw) || raw.length > MAX_STORED_HISTORY) return null;
  const { passives } = idsOf(kit);
  const steps = new Set<string>([
    'level',
    'bank',
    ...[...passives].map((id) => `passive:${id}`),
    ...ATTRIBUTES.flatMap((a) => [`attribute:${a}`, `point:${a}`]),
    'tree:1',
    'tree:2',
    'tree:3',
  ]);
  if (!raw.every((step) => typeof step === 'string' && steps.has(step))) return null;
  // A level banks one level-up's points at most (HOR-389), and a point is spent only once banked.
  let banked = 0;
  for (const step of raw as string[]) {
    if (step === 'bank') banked += ATTRIBUTE_POINTS;
    else if (step.startsWith('point:') && --banked < 0) return null;
  }
  // No more banks than levels was the rule until a chest's stat points banked as a level's do (HOR-956): a long
  // continued run or a kept Terror hero who opened many chests has more, and was refused, losing CONTINUE or the hero
  // (HOR-1017). The history's length (MAX_STORED_HISTORY) and a point spent only once banked hold it. One past
  // MAX_HISTORY was refused too, so a kept hero lost her start from about Terror tier 25 (HOR-1338): it's folded now,
  // as it's written, the same hero in fewer steps. A chest banks stat points only within D2's ceiling for the level
  // now (HOR-1352, HOR-1487), and a hero kept before keeps every point they gave.
  return storedHistory(raw as string[]);
}

/**
 * How far repairMasterySwaps's search for the old swaps a history holds goes before giving up, in steps tried. Its dead
 * ends are remembered (HOR-1601), so it tries a mastery step at a set of mastery levels once at most.
 */
const MASTERY_REPAIR_TRIES = 200_000;

/**
 * A history HOR-1102's builds wrote for a Barbarian's weapon mastery swap (20261020.2 to 20261021.1), as the swap writes
 * it now (HOR-1646, upgrades.ts applyChoice): the old mastery's picks become the new one's, as many as its level, and the
 * one step the swap added goes. Read the old way, Axe Mastery 5 for Sword Mastery left five `passive:axeMastery` steps
 * and one `passive:swordMastery` against Sword Mastery 5, and readBuild refused the run and the kept hero. Only the
 * weapon masteries' steps are looked at, and only a history whose every passive then has its pick per level comes
 * back: each step for a mastery not held is either a new pick of it or a swap from one held. First as those builds
 * swapped (upgrades.ts masteryChoice): from the highest held (the class's first of those tied), at the level the
 * character's level then allowed. Then, if that fits none, from any one held at any level it had. Null when none fits.
 *
 * The rest of a history plays out the same from the same mastery levels, whichever steps gave them, so a step at levels
 * that led nowhere once is never tried again (HOR-1601): without it the search grew exponentially with the swaps, and a
 * Terror Barbarian holding three masteries ran out of tries after seven to ten swaps and was refused.
 */
function repairMasterySwaps(history: string[], passives: Partial<Record<PassiveId, number>>, kit: Kit): string[] | null {
  const masteries = [...idsOf(kit).passives].filter((id) => PASSIVES[id as PassiveId].weapon) as PassiveId[];
  if (masteries.length === 0) return null;
  const masteryOf = (step: string) => (step.startsWith('passive:') && masteries.includes(step.slice('passive:'.length) as PassiveId) ? (step.slice('passive:'.length) as PassiveId) : undefined);
  // Each mastery step, with the character's level as it was taken.
  const steps: { at: number; id: PassiveId; level: number }[] = [];
  let level = 1;
  history.forEach((step, at) => {
    if (step === 'level') level++;
    const id = masteryOf(step);
    if (id) steps.push({ at, id, level });
  });
  let tries = 0;
  // `held`: each mastery held, and the history's steps that count for it. `exact`: only the swap those builds offered.
  const repair = (exact: boolean) => {
    const deadEnds = new Set<string>();
    const search = (i: number, held: Map<PassiveId, number[]>): Map<PassiveId, number[]> | null => {
      if (++tries > MASTERY_REPAIR_TRIES) return null;
      const key = `${i}:${masteries.map((id) => held.get(id)?.length ?? 0).join(',')}`;
      if (deadEnds.has(key)) return null;
      const found = next(i, held);
      if (!found) deadEnds.add(key);
      return found;
    };
    const next = (i: number, held: Map<PassiveId, number[]>): Map<PassiveId, number[]> | null => {
      if (i === steps.length) return masteries.every((id) => (held.get(id)?.length ?? 0) === (passives[id] ?? 0)) ? held : null;
      const { at, id, level } = steps[i];
      const had = held.get(id);
      // A pick of one held, never past its max.
      if (had) return had.length < PASSIVES[id].maxLevel ? search(i + 1, new Map(held).set(id, [...had, at])) : null;
      // A new pick of it...
      const picked = search(i + 1, new Map(held).set(id, [at]));
      if (picked) return picked;
      // ...or a swap: this step goes, and the one it replaced has its picks become this one's.
      const cap = Math.max(1, Math.min(PASSIVES[id].maxLevel, level - requiredLevel({ kit }, id) + 1));
      const olds = masteries.filter((m) => held.has(m)).sort((a, b) => held.get(b)!.length - held.get(a)!.length);
      for (const old of exact ? olds.slice(0, 1) : olds) {
        const picks = held.get(old)!;
        const levels = exact ? [Math.min(picks.length, cap)] : [Math.min(picks.length, cap), ...Array.from({ length: picks.length }, (_, n) => picks.length - n)];
        for (const keep of new Set(levels)) {
          const swapped = new Map(held);
          swapped.delete(old);
          const found = search(i + 1, swapped.set(id, picks.slice(0, keep)));
          if (found) return found;
        }
      }
      return null;
    };
    return search(0, new Map());
  };
  const held = repair(true) ?? repair(false);
  if (!held) return null;
  const counted = new Map<number, PassiveId>();
  for (const [id, picks] of held) for (const at of picks) counted.set(at, id);
  return history.flatMap((step, at) => (masteryOf(step) === undefined ? [step] : counted.has(at) ? [`passive:${counted.get(at)}`] : []));
}

function readBuild(raw: unknown, kit: Kit): SavedBuild | null {
  if (!isRecord(raw)) return null;
  const { level, rerolls, skips, banishes, slots, unspent } = raw;
  if (!isInt(level, 1, MAX_LEVEL)) return null;
  // A Nightmare or Hell run's slots: Normal's and SLOTS_PER_DIFFICULTY more at each step, MAX_RUN_SLOTS at most.
  if (slots !== undefined && !(isInt(slots, MAX_SKILLS + SLOTS_PER_DIFFICULTY, MAX_RUN_SLOTS) && (slots - MAX_SKILLS) % SLOTS_PER_DIFFICULTY === 0)) return null;
  const skillSlots = slots ?? MAX_SKILLS;
  const passiveSlots = slots ?? MAX_PASSIVES;
  if (!isInt(rerolls, 0, MAX_ALLOWANCE) || !isInt(skips, 0, MAX_ALLOWANCE) || !isInt(banishes, 0, MAX_ALLOWANCE)) return null;
  const skills = readSkills(raw.skills, kit, skillSlots);
  const read = readHistory(raw.history, kit);
  if (!skills || !read) return null;
  let history = read;
  // Unspent stat points (HOR-389): what the banked level-ups gave less what was spent, never written as 0.
  const left = ATTRIBUTE_POINTS * count(history, 'bank') - ATTRIBUTES.reduce((n, a) => n + count(history, `point:${a}`), 0);
  if (unspent === undefined ? left !== 0 : !isInt(unspent, 1, ATTRIBUTE_POINTS * MAX_STORED_HISTORY) || unspent !== left) return null;
  // Passives: the class's own and the shared ones, each at a level it has, and each pick of it in the history.
  const { passives: knownPassives } = idsOf(kit);
  if (!isRecord(raw.passives) || !onlyKeys(raw.passives, knownPassives)) return null;
  const passives: Partial<Record<PassiveId, number>> = {};
  for (const id of knownPassives) {
    const value = raw.passives[id];
    if (value === undefined) continue;
    if (!isInt(value, 1, PASSIVES[id as PassiveId].maxLevel)) return null;
    passives[id as PassiveId] = value;
  }
  if (Object.keys(passives).length > passiveSlots) return null;
  const picked = (steps: string[]) => [...knownPassives].every((id) => count(steps, `passive:${id}`) === (passives[id as PassiveId] ?? 0));
  if (!picked(history)) {
    // A weapon mastery's swap as an older build wrote it (HOR-1646): repaired, so the run and the kept hero come back.
    const repaired = repairMasterySwaps(history, passives, kit);
    if (!repaired || !picked(repaired)) return null;
    history = repaired;
  }
  // Attribute points: Charsi's starting ones, in whole ranks, and five for each pick the history made.
  const attributeKeys = new Set<string>(ATTRIBUTES);
  if (!isRecord(raw.attributes) || !onlyKeys(raw.attributes, attributeKeys)) return null;
  const attributes = { strength: 0, dexterity: 0, vitality: 0, energy: 0 };
  for (const a of ATTRIBUTES) {
    const value = raw.attributes[a];
    const start = isInt(value, 0, Number.MAX_SAFE_INTEGER) ? value - ATTRIBUTE_POINTS * count(history, `attribute:${a}`) - count(history, `point:${a}`) : -1;
    if (!isInt(start, 0, MAX_STARTING_ATTRIBUTE) || start % ATTRIBUTE_POINTS !== 0) return null;
    attributes[a] = value as number;
  }
  // +1 to a tree: up to MAX_TREE_PICKS each, as many as the history picked.
  const trees = raw.trees;
  if (!Array.isArray(trees) || trees.length !== 3) return null;
  for (let i = 0; i < 3; i++) if (!isInt(trees[i], 0, MAX_TREE_PICKS) || trees[i] !== count(history, `tree:${i + 1}`)) return null;
  // Banished cards: ones the class could have been offered, each once.
  const keys = cardKeys(kit);
  const { banished } = raw;
  if (!Array.isArray(banished) || banished.length > MAX_BANISHED || !banished.every((key) => typeof key === 'string' && keys.has(key))) return null;
  if (new Set(banished).size !== banished.length) return null;
  return {
    level,
    skills,
    passives,
    banished: [...(banished as string[])],
    attributes,
    trees: [trees[0], trees[1], trees[2]],
    rerolls,
    skips,
    banishes,
    history,
    ...(slots !== undefined && { slots }),
    ...(unspent !== undefined && { unspent: unspent as number }),
  };
}

function readBelt(raw: unknown): Belt | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !isInt(raw.rows, 1, MAX_BELT_ROWS)) return undefined;
  const rows = raw.rows;
  const { columns } = raw;
  if (!Array.isArray(columns) || columns.length !== BELT_COLUMNS) return undefined;
  const belt: Belt = { rows, columns: [] };
  for (const column of columns) {
    if (!Array.isArray(column) || column.length > rows) return undefined;
    // A column holds one kind of potion, as belt.ts stow fills it: a found one or Akara's (HOR-3298).
    if (!column.every((p) => BELT_POTIONS.includes(p as BeltPotion) && p === column[0])) return undefined;
    belt.columns.push([...(column as BeltPotion[])]);
  }
  return belt;
}

/**
 * `cls`'s saved run from a save, or null for anything this version wouldn't have written: a known class's, on a known
 * difficulty, in Act II to V (or Act I: a continued difficulty's or the cow portal's, HOR-375), its ids from the class's own kit and the game's tables, every number in range, every list
 * capped, and its build matching its history (a level step per level, a pick per passive level and tree point). The
 * result is built anew from those fields alone: nothing else in `raw` survives.
 */
export function readSavedRun(raw: unknown, cls: ClassName): SavedRun | null {
  const kit = kitFor(cls);
  if (!kit || !isRecord(raw) || raw.version !== 1 || raw.cls !== cls) return null;
  const { difficulty, act, time } = raw;
  if (!isDifficulty(difficulty) || !isInt(act, 1, 5) || !isNum(time, 0, MAX_RUN_TIME)) return null;
  const run = readCounters(raw.run);
  const build = readBuild(raw.build, kit);
  if (!run || !build) return null;
  if (build.level !== run.level || count(build.history, 'level') !== run.level - 1) return null;
  const { hero, world } = raw;
  if (!isRecord(hero) || !isInt(hero.revives, 0, MAX_REVIVES)) return null;
  if (!isRecord(world) || !isInt(world.kills, 0, MAX_KILLS)) return null;
  const belt = readBelt(world.belt);
  if (belt === undefined) return null;
  // A start past the run's clock is no start: the restore takes the older saves' (restoreRun), never the run away.
  const killsFrom = isNum(world.killsFrom, 0, time) ? world.killsFrom : undefined;
  // A tier run's leaderboard id (HOR-5971), of the shape the service takes; none outside a tier, and a wrong one is dropped.
  const runId = (run.terror !== undefined || run.siege) && typeof world.runId === 'string' && RUN_ID.test(world.runId) ? world.runId : undefined;
  return {
    version: 1,
    cls,
    difficulty,
    act,
    time,
    run,
    build,
    hero: { revives: hero.revives },
    world: { kills: world.kills, ...(killsFrom !== undefined && { killsFrom }), ...(runId && { runId }), belt },
  };
}

// ——— The hero as her last bank kept her (HOR-465, HOR-2240) ———
//
// D2's way into Nightmare and Hell: a difficulty is entered by the character who beat the one below, at her level, with
// her points and gear. As Baal falls on any difficulty, in a fresh run, a continued one or a replay, and as a Terror
// tier is cleared, the class's one hero is banked as she stands (meta.ts Hero.kept, bankHero; version 9 kept one a
// class for each difficulty Baal opens, Save.snapshots, folded into her by the migration): a saved run of Act V at the
// moment he fell, so her level and experience, her build (skills, passives, their levels,
// slots, attributes, unspent points, the allowance left, the order it all came in) and her belt. Like any saved run it
// holds no gear and no gold: what she wore and carried as he fell is the class's own in the save (equippedByClass,
// inventoryByClass), as a continued run carries it, and she goes on wearing it; a copy kept here could hand back an
// item sold, stashed or given to another hero since. Every waypoint row starts her from it (meta.ts heroStart,
// Game.startRun): the difficulty past the one she banked on as a new run that puts her back as Baal fell (restoreRun,
// onward) and goes on past him as CONTINUE TO NIGHTMARE does (Game.enterNextDifficulty), into its Act I with its slots
// and their cards at once, on a continued run's rules; any other into its Act I as herself (replayStart). Being a new run, it has a new run's rerolls, skips and banishes, not the allowance she had left
// (HOR-1015); a Terror tier's start too.

/**
 * Each run counter as a bank holds it (HOR-3680): the hero's (`bank`), or the run's own (`run`), which no bank keeps:
 * its tier, its treasure thief, its Shattered Light seed, its gear's spent charges. Every counter is one or the other, so
 * a new one is sorted here before it compiles: 20261026.4 copied a run's counters into a bank with only some taken out
 * (bankAsStands), and a save code's strict read refused the bank over the rest, the hero coming in at level 1.
 */
const COUNTERS: Record<keyof RunCounters, 'bank' | 'run'> = {
  xp: 'bank',
  level: 'bank',
  pendingLevelUps: 'bank',
  pendingChests: 'bank',
  buildFullAt: 'bank',
  continuedAt: 'bank',
  pastBaal: 'bank',
  redraft: 'bank',
  tainted: 'bank',
  terror: 'run',
  siege: 'run',
  thief: 'run',
  krampus: 'run',
  horns: 'run',
  light: 'run',
  charges: 'run',
};
const BANK_COUNTERS = new Set(Object.keys(COUNTERS).filter((key) => COUNTERS[key as keyof RunCounters] === 'bank'));
/**
 * The run's own a bank saved by 20261026.4 may hold (HOR-3680), read with them stripped rather than refused. Not a tier:
 * a bank never holds one, and one with it is a tier run's, refused (readKept, readSnapshot).
 */
const LEAKED_COUNTERS = new Set(Object.keys(COUNTERS).filter((key) => COUNTERS[key as keyof RunCounters] === 'run' && key !== 'terror'));

/** `run`'s counters as a bank keeps them (COUNTERS): the hero's alone, none of the run's own. */
export function bankCounters(run: RunCounters): RunCounters {
  return Object.fromEntries(Object.entries(run).filter(([key]) => BANK_COUNTERS.has(key))) as unknown as RunCounters;
}

/** A snapshot's keys, as takeSnapshot writes them: an imported one (a save code) with any other is refused. */
const SNAPSHOT_KEYS = {
  top: new Set(['version', 'cls', 'difficulty', 'act', 'time', 'run', 'build', 'hero', 'world']),
  // A bank's counters, and what 20261026.4 left in one (LEAKED_COUNTERS), stripped as it's read.
  run: new Set([...BANK_COUNTERS, ...LEAKED_COUNTERS]),
  build: new Set(['level', 'skills', 'passives', 'banished', 'attributes', 'trees', 'rerolls', 'skips', 'banishes', 'history', 'slots', 'unspent']),
  skill: new Set(['id', 'level', 'cooldown', 'banked', 'rested']),
  hero: new Set(['revives']),
  world: new Set(['kills', 'belt']),
  belt: new Set(['rows', 'columns']),
};

/**
 * The hero as Baal falls (HOR-465): the run as it stands, as a saved run of Act V whose world time is the moment he fell.
 * What's the run's and not the hero's stays behind, as a new run has none of it: the chests not yet opened, the kills,
 * Resurrect's revives left (the start has Charsi's again) and the cards banished, which her next start opens again
 * anyway (HOR-738) and which, kept, locked them out of Akara's re-draft for good (HOR-1405). An evolution banished in a
 * re-draft (Akara's or a Token of Absolution's) stays with her (upgrades.ts evolutionBans): it holds until her next
 * re-draft, which clears it (resetSnapshot, resetRun), where dropped here a Terror hero's next tier evolved the skill
 * she'd banished at its first chest (HOR-4849: Iron Golem into Fire Golem). Cooldowns start over, as a saved run's do.
 */
export function takeSnapshot(host: RunHost): SavedRun {
  const run = captureRun(host, 5);
  // A tier's hero (HOR-558) is kept as any: the tier she cleared is the record's, not hers. A tainted run's hero is
  // tainted too (HOR-1633): her counters keep it.
  // Nor is the run's treasure thief (HOR-2552), nor its Shattered Light's seed (HOR-3194): her next run rolls its own.
  // Her gear's spent charges stay with the run too (HOR-3570): the next starts them full. A bank's counters alone
  // (bankCounters, HOR-3680).
  return {
    ...run,
    time: host.world.time,
    run: { ...bankCounters(run.run), pendingChests: [] },
    build: { ...run.build, skills: run.build.skills.map((s) => ({ ...s, cooldown: 0 })), banished: evolutionBans(run.build.banished) },
    hero: { revives: 0 },
    world: { kills: 0, belt: run.world.belt },
  };
}

/**
 * A kept hero's build reset (HOR-1127, Akara's): her level, experience and gear stay, and every pick she made comes
 * back. Her skills, passives and +1s to a tree go, to be drafted again before her next run starts (`redraft`, the
 * picks held: upgrades.ts heldPicks); her attribute picks come back as unspent stat points, five for each, as a banked
 * level-up's (HOR-389), and the points she'd spent of those as unspent too. The rest of her history (her levels) stays,
 * so she's replayed as the same level. Already being reset, she's returned as she is. None of her cards stay banished,
 * an evolution banished in her last re-draft neither (HOR-4849): a reset gives the whole class back, as D2's Token of Absolution does, and her runs' banishes kept a level-99 Assassin
 * from ever being offered the kicks she reset for (HOR-1405).
 * `most` (HOR-2926) is what a legit hero of hers holds (meta.ts legitMost): her stat points no more than its `points`
 * (a hero from before the chest cap gives back the banks past it, the last ones), and her picks to place no more than
 * its `picks` (an edited skill's levels go), so a re-draft makes her a hero the leaderboard takes.
 */
export function resetSnapshot(snapshot: SavedRun, kit: Kit, most: { points: number; picks: number } = { points: Infinity, picks: Infinity }): SavedRun {
  const run = clone(snapshot);
  const owed = Math.min(most.picks, heldPicks(kit, run.build) + (run.run.redraft ?? 0));
  const steps = run.build.history.flatMap((step) => (step === 'level' || step === 'bank' ? [step] : step.startsWith('attribute:') ? ['bank'] : []));
  // Past `most`, the last banks go (a hero from before the chest cap's); her levels stay where they were.
  let over = count(steps, 'bank') - Math.floor(most.points / ATTRIBUTE_POINTS);
  const history = [...steps].reverse().filter((step) => !(step === 'bank' && over-- > 0)).reverse();
  const unspent = ATTRIBUTE_POINTS * count(history, 'bank');
  const { unspent: _, ...build } = run.build;
  const start = { strength: 0, dexterity: 0, vitality: 0, energy: 0 };
  // Charsi's ranks as the hero had them: what the history's picks didn't give.
  for (const a of ATTRIBUTES) start[a] = run.build.attributes[a] - ATTRIBUTE_POINTS * count(run.build.history, `attribute:${a}`) - count(run.build.history, `point:${a}`);
  const { redraft: __, ...counters } = run.run;
  return {
    ...run,
    run: { ...counters, ...(owed > 0 && { redraft: owed }) },
    build: { ...build, skills: [], passives: {}, trees: [0, 0, 0], banished: [], attributes: start, history, ...(unspent > 0 && { unspent }) },
  };
}

/**
 * `snapshot`'s stat points given back to spend, and nothing else (HOR-8314, Akara's stats-only reset, meta.ts
 * resetHeroStats): each attribute card (`attribute:<a>`) a bank of five again and each point she placed (`point:<a>`)
 * unspent again, as resetSnapshot gives them back, taken off her attributes. Her skills, passives, +1s to a tree,
 * evolutions, banished cards, levels, Charsi's ranks and owed picks stay as they are. Within `most` (meta.ts
 * legitMost): past it the last banks go, as resetSnapshot's, so an older build's points over D2's come back no more.
 */
export function resetStats(snapshot: SavedRun, most: { points: number } = { points: Infinity }): SavedRun {
  const run = clone(snapshot);
  const steps = run.build.history.flatMap((step) => (step.startsWith('attribute:') ? ['bank'] : step.startsWith('point:') ? [] : [step]));
  let over = count(steps, 'bank') - Math.floor(most.points / ATTRIBUTE_POINTS);
  const history = [...steps].reverse().filter((step) => !(step === 'bank' && over-- > 0)).reverse();
  const unspent = ATTRIBUTE_POINTS * count(history, 'bank');
  const { unspent: _, ...build } = run.build;
  const attributes = { ...build.attributes };
  for (const a of ATTRIBUTES) attributes[a] -= ATTRIBUTE_POINTS * count(build.history, `attribute:${a}`) + count(build.history, `point:${a}`);
  return { ...run, build: { ...build, attributes, history, ...(unspent > 0 && { unspent }) } };
}

/** The stat points `hero`'s build has placed (HOR-8314): her attribute cards' and her points', what resetStats gives back. */
export function placedPoints(hero: SavedRun): number {
  return hero.build.history.reduce((n, step) => n + (step.startsWith('attribute:') ? ATTRIBUTE_POINTS : step.startsWith('point:') ? 1 : 0), 0);
}

/**
 * The run's build reset where she stands (HOR-3213, a Token of Absolution used in a run): what resetSnapshot makes of
 * the run as it stands (captureRun), within `most` (meta.ts legitMost), put on the live build and hero. Her skills,
 * passives and +1s to a tree go, taken off her (upgrades.ts unlearnBuild); her attribute picks and the points she
 * placed come back as unspent stat points; her levels, her Charsi's ranks, the act and its chests and level-ups owed
 * stay. None of her cards stay banished, her last re-draft's evolutions neither (HOR-4849). Returns the picks to re-draft (the run's own owed `redraft` among them), which
 * the caller re-drafts on the level-up's screens (Game.redraftLive) and keeps as the run's `redraft` what finds no slot.
 */
export function resetRun(host: RunHost, kit: Kit, most: { points: number; picks: number }): number {
  const { build, world } = host;
  const reset = resetSnapshot(captureRun(host), kit, most);
  unlearnBuild(world.player, build);
  build.skills = [];
  build.passives = {};
  build.trees = [0, 0, 0];
  build.banished = new Set();
  build.attributes = { ...reset.build.attributes };
  build.history = [...reset.build.history];
  if (reset.build.unspent) build.unspent = reset.build.unspent;
  else delete build.unspent;
  syncPassives(world.player, build.passives);
  return reset.run.redraft ?? 0;
}

/** A build as a saved one's (captureRun's), for a kept hero's re-drafted build written back to her (HOR-1127). */
export function savedBuild(build: Build): SavedBuild {
  return {
    level: build.level,
    skills: build.skills.map((s) => ({ ...s, cooldown: 0 })),
    passives: { ...build.passives },
    banished: [...build.banished],
    attributes: { ...build.attributes },
    trees: [...build.trees],
    rerolls: build.rerolls,
    skips: build.skips,
    banishes: build.banishes,
    history: storedHistory(build.history ?? []),
    ...(build.slots !== undefined && { slots: build.slots }),
    ...(build.unspent && { unspent: build.unspent }),
  };
}

/**
 * A kept hero's re-draft written back to her (HOR-1127, Game.redraftKept, at each card so a closed tab goes on from
 * there): `build` as it stands, `owed` the levels still to place. Its Reroll, Skip and Banish, and the cards banished,
 * hold for that re-draft alone (HOR-1405, HOR-1561): she keeps her own counts and none of its banished cards but an
 * evolution's, which holds until her next re-draft (HOR-4139, HOR-4849: a chest evolved Iron Golem into the Fire Golem
 * she'd banished).
 */
export function redraftWritten(hero: SavedRun, build: Build, owed: number): SavedRun {
  const { redraft: _, ...run } = hero.run;
  const { rerolls, skips, banishes } = hero.build;
  return { ...hero, build: { ...savedBuild(build), banished: evolutionBans(build.banished), rerolls, skips, banishes }, run: owed > 0 ? { ...run, redraft: owed } : run };
}

/**
 * The run a snapshot starts (restoreRun, onward): hers as Baal fell, with `revives`, Charsi's Resurrects, as any new run
 * has, and none of her cards banished, as she goes on into the next difficulty (HOR-738), but an evolution banished in
 * a re-draft, which holds until her next re-draft (HOR-4139, HOR-4849). Its rerolls, skips and banishes are a new run's
 * too, which restoreRun gives it (HOR-1015).
 */
export function snapshotStart(snapshot: SavedRun, revives: number): SavedRun {
  const run = clone(snapshot);
  return { ...run, build: { ...run.build, banished: evolutionBans(run.build.banished) }, hero: { revives } };
}

/**
 * `cls`'s snapshot that starts `start` (Nightmare or Hell, or the Terror tiers: HOR-558) from a save, or null for
 * anything takeSnapshot wouldn't have written: a saved run readSavedRun accepts, as Baal fell on the difficulty below in
 * Act V (Hell for the tiers: Hell's Baal, or a tier since, as a saved run of Act V too), with no chest, kill, revive or
 * tier of the run's, and no more slots than the difficulty she starts: a hero re-drafted at Akara holds her start's
 * (HOR-2066), as her run there does. An imported one (`strict`) is refused over a key it doesn't know too, at any depth
 * (a JSON `__proto__` among them).
 */
export function readSnapshot(raw: unknown, cls: ClassName, start: Difficulty | 'terror', strict = false): SavedRun | null {
  const beaten = start === 'terror' ? 'hell' : DIFFICULTIES[DIFFICULTIES.indexOf(start) - 1];
  if (!beaten || (strict && !snapshotKeys(raw))) return null;
  const run = readSavedRun(raw, cls);
  if (!run || run.difficulty !== beaten || run.act !== 5 || run.run.pendingChests.length > 0 || run.world.kills !== 0 || run.hero.revives !== 0) return null;
  if (run.run.terror !== undefined) return null;
  return skillSlots(run.build) <= difficultySlots(start === 'terror' ? 'hell' : start) ? { ...run, run: bankCounters(run.run) } : null;
}

/**
 * The class's hero as her last bank kept her (HOR-2240, meta.ts Hero.kept) from a save, or null for anything
 * takeSnapshot wouldn't have written: a saved run readSavedRun accepts, as the last boss fell in Act V on any difficulty
 * (Hell for a tier's), with no chest, kill, revive or tier of the run's. Any slots a run holds: a hero banked in Hell who
 * replays Normal and kills its Baal is kept there with Hell's. An imported one (`strict`) is refused over a key it doesn't
 * know too, at any depth. A run's own counters 20261026.4 left in a bank (HOR-3680: its thief, light and charges) are
 * stripped as it's read, stored or imported, so her next run rolls its own and the hero is never left behind over them.
 */
export function readKept(raw: unknown, cls: ClassName, strict = false): SavedRun | null {
  if (strict && !snapshotKeys(raw)) return null;
  const run = readSavedRun(raw, cls);
  if (!run || run.act !== 5 || run.run.pendingChests.length > 0 || run.world.kills !== 0 || run.hero.revives !== 0) return null;
  return run.run.terror === undefined ? { ...run, run: bankCounters(run.run) } : null;
}

/**
 * The run a waypoint row starts the hero on (HOR-2240) where it isn't the difficulty past her bank (that one goes on past
 * Baal, snapshotStart's): her bank put into Act I of `difficulty`, with Charsi's `revives` and none of her cards
 * banished, as any new run of hers, but an evolution banished in a re-draft (HOR-4139, until her next re-draft, HOR-4849). On Nightmare and Hell it's a continued run (its monsters take a continued run's
 * shares of D2's jump, HOR-383), its clock on the difficulty from her bank's; Normal has no jump, so Normal's rules.
 */
export function replayStart(kept: SavedRun, difficulty: Difficulty, revives: number): SavedRun {
  const run = clone(kept);
  const { continuedAt: _, pastBaal, ...counters } = run.run;
  const continued = difficulty !== 'normal';
  return {
    ...run,
    difficulty,
    act: 1,
    time: continued ? run.time : 0,
    run: { ...counters, ...(continued && { continuedAt: run.time, pastBaal: Math.min(2, Math.max(1, pastBaal ?? 1)) }) },
    build: { ...run.build, banished: evolutionBans(run.build.banished) },
    hero: { revives },
  };
}

/**
 * Her bank with her as she stands in a run (HOR-2607): `stands`, her saved run at its act's start, over `bank`. Her
 * level, experience, level-ups owed (a new difficulty's slot cards among them), re-draft owed, build and belt are the
 * run's, as a bank taken there would have them (takeSnapshot). The bank's frame stays, as readKept holds it: Act V, no
 * chest, kill, revive or tier, its own continued counters. Its difficulty is the harder of the two: a Hell run gone on
 * from Nightmare's Baal holds Hell's slots, so the Hell row replays her there rather than going on past Nightmare's
 * Baal and its slot cards again. Its clock is the later of the two. A tainted run's hero is tainted too. None of the
 * run's own counters (bankCounters): 20261026.4 kept its thief, light and charges here (HOR-3680). None of its cards
 * banished but an evolution's from a re-draft, which holds until her next re-draft (HOR-4139, HOR-4849).
 */
export function bankAsStands(bank: SavedRun, stands: SavedRun): SavedRun {
  const frame = clone(bank);
  const run = clone(stands);
  const { continuedAt: _at, pastBaal: _past, ...counters } = bankCounters(run.run);
  const tainted = frame.run.tainted ?? counters.tainted;
  return {
    ...frame,
    difficulty: DIFFICULTIES.indexOf(run.difficulty) > DIFFICULTIES.indexOf(frame.difficulty) ? run.difficulty : frame.difficulty,
    time: Math.max(frame.time, run.time),
    run: {
      ...counters,
      pendingChests: [],
      ...(frame.run.continuedAt !== undefined && { continuedAt: frame.run.continuedAt, pastBaal: frame.run.pastBaal }),
      ...(tainted && { tainted }),
    },
    build: { ...run.build, skills: run.build.skills.map((s) => ({ ...s, cooldown: 0 })), banished: evolutionBans(run.build.banished) },
    hero: { revives: 0 },
    world: { kills: 0, belt: run.world.belt },
  };
}

/** Whether a snapshot's records have only the keys takeSnapshot writes (the values are readSavedRun's to check). */
function snapshotKeys(raw: unknown): boolean {
  if (!isRecord(raw) || !onlyKeys(raw, SNAPSHOT_KEYS.top)) return false;
  const { run, build, hero, world } = raw;
  if (!isRecord(run) || !onlyKeys(run, SNAPSHOT_KEYS.run) || !isRecord(hero) || !onlyKeys(hero, SNAPSHOT_KEYS.hero)) return false;
  if (!isRecord(build) || !onlyKeys(build, SNAPSHOT_KEYS.build) || !Array.isArray(build.skills)) return false;
  if (!build.skills.every((s) => isRecord(s) && onlyKeys(s, SNAPSHOT_KEYS.skill))) return false;
  if (!isRecord(world) || !onlyKeys(world, SNAPSHOT_KEYS.world)) return false;
  return world.belt === null || (isRecord(world.belt) && onlyKeys(world.belt, SNAPSHOT_KEYS.belt));
}

/**
 * The display lost mid-run (display.ts, HOR-197): its notice reloads the page, and the reload goes straight back into
 * the hero's saved run, as CONTINUE at the campfire would. Only the hero's class is kept here, for this tab alone
 * (sessionStorage); the run itself is the save's, checked as strictly as ever when it's read.
 */
const RELOAD_CONTINUE = 'd2s:continue-after-reload';

/** The page is about to reload out of a lost display: it comes back into `cls`'s saved run. */
export function continueAfterReload(cls: ClassName) {
  try {
    sessionStorage.setItem(RELOAD_CONTINUE, cls);
  } catch {
    // No session storage (a private window's, blocked): the reload goes to the title, CONTINUE still at the campfire.
  }
}

/** Once, as the page loads: the hero whose saved run a lost display's reload goes back into, if it was one. */
export function takeContinueAfterReload(): Kit | null {
  try {
    const cls = sessionStorage.getItem(RELOAD_CONTINUE);
    sessionStorage.removeItem(RELOAD_CONTINUE);
    return cls ? (kitFor(cls) ?? null) : null;
  } catch {
    return null;
  }
}
