// The balance probe (HOR-193): what a run deals and takes, and from what, for the balance harness (tools/harness).
// Dev builds only, and only with ?probe in the URL; it keeps its tallies on window.__probe for the harness to read.
//
// Damage dealt is put down to the skill or source dealing it (World.source: a skill while it casts, skills.ts, and what
// it leaves flying, burning or scheduled, effects.ts; a summon by its group, poison by what laid it, gear by its skill)
// and damage taken to the monster or missile kind that dealt it (takenFrom, set just before the hit). Everything is
// counted per act as well, the act boss's arrival and death with it, so the harness can say where a run struggled.
import { keepsDistance } from './bestiary.ts';
import { deathCause, oneShot, type BlowRank } from './deathCause.ts';
import type { Element, Enemy, World } from './types.ts';
import { blockChance, heroResistance, physicalTaken, resistCap, resistPenaltyOf, resistTotal } from './combat.ts';
import { terrorCaps } from './terrorCaps.ts';
import { heroDefense } from './defense.ts';

/** Whether the probe records: a dev build opened with ?probe. */
export const PROBE = import.meta.env.DEV && new URLSearchParams(location.search).has('probe');

/** Damage and kills one source dealt. */
export interface Dealt {
  damage: number;
  kills: number;
}

/** Damage one monster or missile kind dealt the hero, and in how many hits. */
export interface Taken {
  damage: number;
  hits: number;
  /** The damage by the act's own minute (HOR-208). */
  byMinute: number[];
}

/** The hero's defenses at one moment (ProbeAct.guard, HOR-5902). */
export interface ProbeGuard {
  t: number;
  life: number;
  maxLife: number;
  mana: number;
  defense: number;
  block: number;
  reduced: number;
  physical: number;
  taken: number;
  /** By element: [her sources with the difficulty's penalty, her resistance as a hit takes it, her cap]. */
  resist: Record<string, [number, number, number]>;
  absorb: Record<string, number>;
}

/** The act's second her guard is read at: buffs cast and gear's charges up. */
const GUARD_AT = 20;

/** One act of the run, from its arrival to the run's leaving it. */
export interface ProbeAct {
  act: number;
  /** World time it began and was last seen at. */
  start: number;
  end: number;
  levelIn: number;
  levelOut: number;
  killsIn: number;
  killsOut: number;
  dealt: Record<string, Dealt>;
  /** How many times each of the hero's skills fired here (skills.ts updateSkills, HOR-3151): its casts, not its hits. */
  casts: Record<string, number>;
  taken: Record<string, Taken>;
  /** Life the monsters took in all (in god mode, what they would have); the hero's own price (Sacrifice) is only in `taken`. */
  damageTaken: number;
  /** Of damageTaken: what champions, uniques, their minions and act bosses (and their missiles) dealt, in all and by the act's minute (HOR-208). */
  eliteTaken: number;
  eliteByMinute: number[];
  /** damageTaken by the act's own minute (HOR-208). */
  takenByMinute: number[];
  /**
   * Of damageTaken, by its element (physical, magic, fire, cold, lightning, poison, HOR-412): `raw` before her
   * resistance and the difficulty's ResistPenalty, `dealt` after them and Absorb (what damageTaken counts), and in how
   * many hits (a poison's ticks count as one hit a dose).
   */
  elements: Record<string, { raw: number; dealt: number; hits: number }>;
  /**
   * Seconds she was slowed (chilled, frozen or Decrepified), by what last slowed her: the attacker named as the slow came
   * or grew, " (minion)" after a unique's minion (HOR-412).
   */
  slowed: Record<string, number>;
  /** Monsters' teleports to her side (the Teleportation mod), by monster, " (minion)" after a unique's minion (HOR-412). */
  blinks: Record<string, number>;
  /**
   * Monsters' rolls to hit her (defense.ts monsterHits, HOR-5089): melee blows and physical missiles that reached her,
   * their chances summed (the average chance she faced is chance / rolls) and the ones that missed (none while
   * DEFENSE_ROLLS is off).
   */
  hitRolls?: { rolls: number; chance: number; misses: number };
  /**
   * Her guard as the act's GUARD_AT second found it (HOR-5902): life, D2 Defense, block standing, Damage Reduced's
   * points and what a physical hit leaves, each element's sources and what her cap leaves of them, Damage Taken.
   */
  guard?: ProbeGuard;
  /** The hero's maximum life summed once a second, and how many seconds: its average, for lives lost a minute. */
  maxLifeSum: number;
  seconds: number;
  /** Lives lost here: the hero's life ran out (a revive's or the run's end). */
  deaths: number;
  /**
   * The act boss: its name, when it came and when it fell (world time); the levels it rose to meet her (HOR-456,
   * Enemy.lift), and when its doom began (stage.ts), null if it fell before.
   */
  boss: { name: string; at: number; killed: number | null; lift?: number; doomed?: number | null } | null;
  /** The monsters slain here by kind (monsterLabel), HOR-414: how many, their life in all, and their seconds alive in all. */
  slain: Record<string, Slain>;
}

/** The monsters of one kind slain in an act (HOR-414): count, the life they had, the seconds from arrival to death. */
export interface Slain {
  kills: number;
  life: number;
  alive: number;
}

export interface ProbeDeath {
  t: number;
  act: number;
  level: number;
  /** The last kind of hit she took before her life ran out. */
  killer: string;
  /**
   * The killing blow as the death screen tells it (deathCause.ts, HOR-963; HOR-971 counts the souls' kills by it): the
   * monster, its rank and mods, its skill or missile, the life it took and hers as it landed, whether it was a one-shot,
   * and her last seconds' hits in all. Older runs have none.
   */
  cause?: {
    who: string | null;
    rank: BlowRank | null;
    mods: string[];
    what: string | null;
    element: Element;
    amount: number;
    life: number;
    maxLife: number;
    oneShot: boolean;
    burst: number;
    burstHits: number;
    /** Of the burst, what the killing blow's monster kind dealt, and in how many hits. */
    burstBySame: number;
    burstHitsBySame: number;
  };
}

/**
 * The field at one moment (HOR-208): the monsters alive (not props, not ones backing off), how many of them keep their
 * distance and shoot or cast (bestiary.ts keepsDistance) and how many are in view, and the same by monster name.
 */
export interface CensusSample {
  /** World time, and the act (1-5) and its own clock. */
  t: number;
  act: number;
  at: number;
  alive: number;
  ranged: number;
  /** In view: inside the camera's half-width and half-height of the hero. */
  on: number;
  rangedOn: number;
  /** By monster name: [in view, out of view]. */
  kinds: Record<string, [number, number]>;
}

/** Seconds of world time between census samples. */
export const CENSUS_EVERY = 10;

/** Counts the field (a census sample): pure, for the tests. */
export function census(world: Pick<World, 'enemies' | 'player' | 'view' | 'time' | 'act' | 'actStart'>): CensusSample {
  const s: CensusSample = { t: Math.round(world.time), act: runAct(world) + 1, at: Math.round(world.time - world.actStart), alive: 0, ranged: 0, on: 0, rangedOn: 0, kinds: {} };
  const { player, view } = world;
  for (const e of world.enemies) {
    if (e.dead || e.retiring || e.rank === 'breakable') continue;
    const on = Math.abs(e.x - player.x) < view.halfW && Math.abs(e.y - player.y) < view.halfH;
    const ranged = keepsDistance(e.type);
    s.alive++;
    if (on) s.on++;
    if (ranged) s.ranged++;
    if (ranged && on) s.rangedOn++;
    (s.kinds[e.type.name] ??= [0, 0])[on ? 0 : 1]++;
  }
  return s;
}

export interface Probe {
  version: 1;
  acts: ProbeAct[];
  /** The field every CENSUS_EVERY seconds (HOR-208). */
  census: CensusSample[];
  deaths: ProbeDeath[];
  /** Every five seconds of world time: [time, life, maxLife]. */
  life: [number, number, number][];
  /** The hero's level at the end of each whole minute. */
  levels: number[];
  /** The last kind of hit taken, for a death's killer. */
  lastHit: string;
  /** Listeners the kiting harness (tools/harness/kite.ts) sets for its own per-minute tallies. */
  /**
   * `raw` is the hit before the hero's resistances, damage reduction and absorb (HOR-394); `from` the monster that
   * dealt it (a missile's shooter), when there is one: the pacing review reads where it stood and what it was.
   */
  onTaken?: (amount: number, element: string, source: string, raw: number, from: Enemy | null) => void;
  /** `raw` is the hit before the monster's life capped it (its overkill too): what the hero could deal (HOR-394). */
  onDealt?: (amount: number, source: string, raw: number) => void;
  /** What monsters' resistances and immunities took of the hero's hits, the run's in all (HOR-2215). */
  immunity: Immunity;
}

/**
 * What monsters' resistances took of the hero's hits (HOR-2215's immunity row), hers and her summons' (not her merc's),
 * the overkill in: `full` at no resistance, of it `immune` what an immunity stopped whole and `resisted` what a
 * resistance under 100 took off (a part-immune split hit's part too; a resistance under 0 adds, so counts less). And the
 * champions, uniques (rank 'boss') and act bosses slain: those immune to one of her hits apart, with their seconds from arrival to death
 * in all. The run's in all; the harness tells each Terror tier's apart (driver.ts watchTier).
 */
export interface Immunity {
  full: number;
  immune: number;
  resisted: number;
  elites: { immune: { kills: number; alive: number }; other: { kills: number; alive: number } };
}

const probe: Probe | null = PROBE ? { version: 1, acts: [], census: [], deaths: [], life: [], levels: [], lastHit: 'unknown', immunity: { full: 0, immune: 0, resisted: 0, elites: { immune: { kills: 0, alive: 0 }, other: { kills: 0, alive: 0 } } } } : null;
if (probe) Object.assign(window, { __probe: probe });

/** What the hero is being hit by right now: a monster's name or a missile's, set just before the hit lands. */
let attacker = 'unknown';
/** Whether that attacker is a champion, a unique, a unique's minion or an act boss. */
let elite = false;
/** Whether that attacker is a unique's minion (HOR-412). */
let minion = false;
/** The monster itself (a missile's shooter), or null for a hit no monster dealt (a death's burst), for onTaken. */
let attackerUnit: Enemy | null = null;
/** What slowed her last, what's about to (slowedBy), and how slowed she was the frame before (HOR-412). */
let slower = 'unknown';
let nextSlower: string | null = null;
let lastSlow = 0;
let lastFrame = 0;

/** A monster's name for the slow and teleport tallies: " (minion)" after a unique's minion. */
const minionLabel = (label: string, isMinion: boolean) => (isMinion ? `${label} (minion)` : label);

/** The act's index in the whole run: a continued difficulty's acts come after the one before's (HOR-375). */
const runAct = (world: Pick<World, 'act' | 'pastBaal'>) => world.act + 5 * (world.pastBaal ?? 0);

function actOf(world: World): ProbeAct {
  const acts = probe!.acts;
  const index = runAct(world);
  let a = acts[index];
  if (!a) {
    const level = world.player.level;
    a = acts[index] = {
      act: index + 1,
      start: world.time,
      end: world.time,
      levelIn: level,
      levelOut: level,
      killsIn: world.kills,
      killsOut: world.kills,
      dealt: {},
      casts: {},
      taken: {},
      damageTaken: 0,
      eliteTaken: 0,
      eliteByMinute: [],
      takenByMinute: [],
      elements: {},
      slowed: {},
      blinks: {},
      maxLifeSum: 0,
      seconds: 0,
      deaths: 0,
      boss: null,
      slain: {},
    };
  }
  return a;
}

function dealtBy(world: World) {
  const a = actOf(world);
  const source = world.source ?? `other ${world.element ?? 'physical'}`;
  return (a.dealt[source] ??= { damage: 0, kills: 0 });
}

/** Damage a monster took from the hero's side, past its resistances: only the life it had counts, not the overkill. */
export function probeDealt(world: World, e: Enemy, amount: number) {
  if (!probe || e.rank === 'breakable') return;
  const dealt = Math.min(amount, Math.max(0, e.life));
  if (!(dealt > 0)) return;
  dealtBy(world).damage += dealt;
  probe.onDealt?.(dealt, world.source ?? 'other', amount);
}

/** A monster's roll to hit her (defense.ts monsterHits, HOR-5089): its chance, and whether it landed. */
export function probeHitRoll(world: World, chance: number, hit: boolean) {
  if (!probe) return;
  const r = (actOf(world).hitRolls ??= { rolls: 0, chance: 0, misses: 0 });
  r.rolls++;
  r.chance += chance;
  if (!hit) r.misses++;
}

/** One of the hero's skills fired (skills.ts updateSkills): its cast counted in the act's `casts` (HOR-3151). */
export function probeCast(world: World, id: string) {
  if (!probe) return;
  const casts = actOf(world).casts;
  casts[id] = (casts[id] ?? 0) + 1;
}

/** The monsters immune to one of the hero's hits so far (Immunity.elites). */
const immuneTo = new WeakSet<Enemy>();

/**
 * A hit of the hero's side on a monster (combat.ts damageEnemy): `full` before its resistance, `share` what that left
 * (combat.ts hitShare: none on an immune).
 */
export function probeResisted(world: World, e: Enemy, full: number, share: number) {
  // An act boss's doom deals its killing share as Infinity (stage.ts doomBoss): the stage's blow, not hers, and one
  // Infinity would leave the run's tally Infinity for good (22 Oct: every tier after a doomed boss read null).
  if (!probe || e.rank === 'breakable' || !(full > 0) || !Number.isFinite(full) || world.source?.startsWith('merc')) return;
  const t = probe.immunity;
  t.full += full;
  if (share > 0) t.resisted += full * (1 - share);
  else {
    t.immune += full;
    immuneTo.add(e);
  }
}

/** A monster killed: to whatever dealt the killing blow, and by its kind (ProbeAct.slain). */
export function probeKill(world: World, e: Enemy) {
  if (!probe) return;
  dealtBy(world).kills++;
  const slain = (actOf(world).slain[monsterLabel(e)] ??= { kills: 0, life: 0, alive: 0 });
  slain.kills++;
  slain.life += e.maxLife;
  slain.alive += world.time - e.born;
  if (e.rank !== 'normal' && e.rank !== 'breakable') {
    const elites = probe.immunity.elites[immuneTo.has(e) ? 'immune' : 'other'];
    elites.kills++;
    elites.alive += world.time - e.born;
  }
}

/** Names what hits the hero next (a monster, a missile, a burst), until something else does. */
export function takenFrom(label: string, from?: Pick<Enemy, 'rank' | 'leader'> | null) {
  if (!probe) return;
  attacker = label;
  elite = !!from && (from.rank !== 'normal' || !!from.leader);
  minion = !!from && from.rank === 'normal' && !!from.leader;
  attackerUnit = (from as Enemy | null | undefined) ?? null;
}

/** A monster teleported to her side (the Teleportation mod, enemies.ts blink). */
export function probeBlink(world: World, e: Enemy) {
  if (!probe) return;
  const blinks = (actOf(world).blinks ??= {});
  const label = minionLabel(monsterLabel(e), e.rank === 'normal' && !!e.leader);
  blinks[label] = (blinks[label] ?? 0) + 1;
}

/** Names what slows her next (an aura, a web), as takenFrom names a hit. */
export function slowedBy(label: string) {
  if (probe) nextSlower = label;
}

/** The monster kind for takenFrom: its name, and its rank when it's a champion or unique. */
export function monsterLabel(e: Enemy) {
  const rank = e.rank === 'champion' ? ' (champion)' : e.rank === 'boss' ? ' (unique)' : '';
  return `${e.type.name}${rank}`;
}

/**
 * Life the hero lost (in god mode, would have): to the attacker named last, or `label`. `raw` is the hit before her
 * resistances, damage reduction and absorb took their part (combat.ts takeHit, HOR-394); `unresisted` what it was
 * before her resistance and the difficulty's ResistPenalty only (HOR-412), `hit` false for a poison's tick after its
 * first.
 */
export function probeTaken(world: World, amount: number, element: Element | 'self' | null, label = attacker, raw = amount, hit = true, unresisted = raw) {
  if (!probe || !(amount > 0)) return;
  const a = actOf(world);
  const minute = Math.max(0, Math.floor((world.time - world.actStart) / 60));
  const t = (a.taken[label] ??= { damage: 0, hits: 0, byMinute: [] });
  t.damage += amount;
  t.hits++;
  addAt(t.byMinute, minute, amount);
  // Sacrifice's price is the hero's own doing, and never takes her last point of life: it's never what killed her.
  if (element !== 'self') {
    a.damageTaken += amount;
    addAt(a.takenByMinute, minute, amount);
    const byElement = (a.elements ??= {})[element ?? 'physical'] ??= { raw: 0, dealt: 0, hits: 0 };
    byElement.raw += unresisted;
    byElement.dealt += amount;
    if (hit) byElement.hits++;
    if (elite) {
      a.eliteTaken += amount;
      addAt(a.eliteByMinute, minute, amount);
    }
    probe.lastHit = label;
  }
  probe.onTaken?.(amount, element ?? 'physical', label, raw, label === attacker ? attackerUnit : null);
}

/** Adds to a per-minute tally, growing it to that minute. */
function addAt(list: number[], minute: number, amount: number) {
  for (let i = list.length; i <= minute; i++) list.push(0);
  list[minute] += amount;
}

/** What poisoned her last: D2's poison doesn't stack, a stronger dose replaces the one she has (playerAfflictions.ts). */
let poisoner = 'unknown';
/** Whether the poison ticking now has had its first tick counted as a hit. */
let doseCounted = false;

/** A dose of poison took: from the attacker named last. */
export function probePoisoned() {
  if (probe) poisoner = attacker;
  doseCounted = false;
}

/** Poison's tick on the hero, put down to what laid the dose; `raw` before her resistance (HOR-412). */
export function probePoison(world: World, amount: number, raw = amount) {
  if (!(amount > 0)) {
    doseCounted = false;
    return;
  }
  probeTaken(world, amount, 'poison', `${poisoner} poison`, raw, !doseCounted);
  doseCounted = true;
}

/** The hero's life ran out (a revive takes over, or the run ends). */
export function probeDeath(world: World) {
  if (!probe) return;
  actOf(world).deaths++;
  const death: ProbeDeath = { t: Math.round(world.time), act: runAct(world) + 1, level: world.player.level, killer: probe.lastHit };
  const cause = deathCause(world);
  if (cause) {
    const { blow } = cause;
    const hit = cause.recent.filter((b) => !b.self);
    const same = hit.filter((b) => b.who === blow.who && b.what === blow.what);
    const round = (n: number) => Math.round(n);
    death.cause = {
      who: blow.who,
      rank: blow.rank,
      mods: [...blow.mods],
      what: blow.what,
      element: blow.element,
      amount: round(blow.amount),
      life: round(blow.life),
      maxLife: round(blow.maxLife),
      oneShot: oneShot(blow),
      burst: round(hit.reduce((s, b) => s + b.amount, 0)),
      burstHits: hit.length,
      burstBySame: round(same.reduce((s, b) => s + b.amount, 0)),
      burstHitsBySame: same.length,
    };
  }
  probe.deaths.push(death);
}

let lastSecond = -1;
let lastWorld: World | null = null;

/** Once a frame, after the world has moved: the act's clock, life, level and the act boss, sampled once a second. */
export function probeFrame(world: World) {
  if (!probe) return;
  // A new run (a new World) starts the tallies over, but for a saved hero's start (HOR-465), which goes on with the
  // run whose Baal she beat as a continued one does (the harness's --saved, HOR-530).
  if (world !== lastWorld && (world.pastBaal ?? 0) > 0 && lastWorld) lastWorld = world;
  if (world !== lastWorld) {
    lastWorld = world;
    lastSecond = -1;
    lastSlow = lastFrame = 0;
    probe.acts.length = probe.census.length = probe.deaths.length = probe.life.length = probe.levels.length = 0;
  }
  const a = actOf(world);
  // Slowed time, put down to what was hitting her as the slow came or grew.
  const af = world.afflictions;
  const slow = Math.max(af.chill, af.frozen, af.decrepify, af.webbed ?? 0);
  if (slow > lastSlow + 1e-6) slower = nextSlower ?? minionLabel(attacker, minion);
  nextSlower = null;
  if (slow > 0 && world.time > lastFrame) {
    const slowed = (a.slowed ??= {});
    slowed[slower] = (slowed[slower] ?? 0) + Math.min(0.1, world.time - lastFrame);
  }
  lastSlow = slow;
  lastFrame = world.time;
  a.end = world.time;
  a.levelOut = world.player.level;
  a.killsOut = world.kills;
  const boss = world.actBoss;
  if (boss) {
    a.boss ??= { name: boss.type.name, at: world.time, killed: null, lift: boss.lift ?? 0, doomed: null };
    if ((boss.doom ?? 1) > 1 && !a.boss.doomed) a.boss.doomed = world.time;
    if (boss.dead && a.boss.killed === null) a.boss.killed = world.time;
  }
  const second = Math.floor(world.time);
  if (second === lastSecond) return;
  lastSecond = second;
  const { player } = world;
  a.maxLifeSum += player.maxLife;
  a.seconds++;
  if (!a.guard && world.time - a.start >= GUARD_AT) a.guard = guardOf(world);
  if (second % 5 === 0) probe.life.push([second, Math.round(player.life), Math.round(player.maxLife)]);
  if (second % 60 === 0 && second > 0) probe.levels.push(player.level);
  if (second % CENSUS_EVERY === 0) probe.census.push(census(world));
}

/** Her guard now (ProbeAct.guard, HOR-5902). */
function guardOf(world: World): ProbeGuard {
  const { player } = world;
  const terror = terrorCaps(world);
  const resist: ProbeGuard['resist'] = {};
  for (const element of ['fire', 'cold', 'lightning', 'poison', 'magic'] as Element[]) {
    const penalty = resistPenaltyOf(world, element);
    resist[element] = [resistTotal(player, element, penalty), heroResistance(player, element, penalty, terror), resistCap(player, element, terror)];
  }
  const absorb: Record<string, number> = {};
  for (const [element, a] of Object.entries(player.absorb ?? {})) if (a) absorb[element] = a.percent;
  const was = player.stillFor;
  player.stillFor = 1;
  const block = blockChance(player);
  player.stillFor = was;
  return {
    t: world.time,
    life: Math.round(player.life),
    maxLife: Math.round(player.maxLife),
    mana: Math.round(player.manaMax ?? 0),
    defense: heroDefense(player),
    block,
    reduced: player.damageReduced ?? 0,
    physical: physicalTaken(player, 0, terror),
    taken: player.damageTaken ?? 1,
    resist,
    absorb,
  };
}
