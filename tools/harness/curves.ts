/**
 * The pacing review's measures (HOR-394, HOR-447), from one matrix run's record (matrix.ts): an act's pace (pacing.ts's
 * columns: level, kills, lives, clear, power over threat, elites and the boss), her life in an act (how low it fell, what
 * she drank and what came back to her, her level over the field's), the damage she took by what dealt it and where she
 * stood, how long she stood still (--afk), the chests she opened, and when her levels, build and evolutions came. Pure,
 * for the tests; pacing.ts prints them (--life, --hits, --afk, --chests) and the pacing check (targets.ts) judges them.
 */
import { hitContext } from './driver.ts';
import { median, type RunRecord } from './summary.ts';

/** A minute of a run as the driver writes it (driver.ts sample): the fields read here, the newer ones optional. */
export interface MinuteRow {
  minute: number;
  act: number;
  level: number;
  maxLife: number;
  damage: number;
  /** The ordinary monsters on the field as the minute closed: their average life and hit. */
  monsterLife?: number;
  monsterHit?: number;
  monsterLevel?: number;
  /** D2's own level of the field's monsters on the difficulty (HOR-394); older runs have none. */
  d2Level?: number;
  /** What she dealt that minute, and her kills so far in the run. */
  dealt?: number;
  kills?: number;
  /**
   * HOR-394's tallies: what she dealt before the monsters' life capped it (`raw`, her overkill too), what hit her before
   * her resistances and damage reduction (`takenRaw`), the life and number of the monsters that came onto the field, and
   * each champion's or unique's seconds from its arrival to its death.
   */
  raw?: number;
  takenRaw?: number;
  arrivedLife?: number;
  arrived?: number;
  elites?: number[];
  lowest?: number;
  drinks?: number;
  healed?: number;
  /**
   * HOR-980's (driver.ts tallyHeals): her regen as the minute closed (life a second) and the Replenish Life card's
   * level, the life her regen gave back in the minute and what every other heal did.
   */
  regen?: number;
  card?: number;
  regenHealed?: number;
  otherHealed?: number;
  /** Whether she stood still the minute (matrix.ts --afk, driver.ts still). */
  afk?: boolean;
}

export type CurveRun = RunRecord & { perMinute?: MinuteRow[] };

/** One act's pace, as pacing.ts's table has it (HOR-394). */
export interface ActPace {
  /** As the act ended (or as the stretch measured ended). */
  level: number;
  kills: number;
  /** Lives lost a minute: damage taken over her average maximum life. */
  lives: number;
  /** What she dealt before the monsters' life capped it, over the life that came onto the field: 1 just keeps up. */
  clear: number;
  /**
   * Power over threat, raw: her damage a second (overkill included) times her effective life (her maximum times what
   * her resistances and damage reduction take off the hits) over the field's arriving life a second times its average
   * hit. pacing.ts and the pacing check give it against fresh Normal's Act I.
   */
  pt: number;
  /** A champion's or unique's median seconds from its arrival to its death. */
  elite: number;
  /** The act boss's seconds from its arrival to its death; NaN where it didn't die. */
  boss: number;
  deaths: number;
}

/**
 * Run act `act`'s pace (1-15), whole, or over its own minutes `from` to `to` (pacing.ts --split: 0-2 and 3 on), or null
 * where the run has none of it. Runs played before HOR-394's probe additions (no `raw` in their minutes) give kills,
 * lives, level and the boss only.
 */
export function actPace(r: CurveRun, act: number, from = 0, to = Infinity): ActPace | null {
  const pa = r.probe?.acts[act - 1];
  if (!pa) return null;
  const rows = (r.perMinute ?? []).filter((m) => m.act === act);
  // The act's own minute: rows are written as each minute of world time closes.
  const own = rows.filter((m) => {
    const at = m.minute * 60 - pa.start;
    return at > from * 60 && at <= to * 60 + 60;
  });
  const whole = from === 0 && to === Infinity;
  const minutes = (pa.end - pa.start) / 60;
  const sum = (f: (m: MinuteRow) => number) => own.reduce((s, m) => s + (f(m) || 0), 0);
  const avg = (f: (m: MinuteRow) => number) => (own.length ? sum(f) / own.length : NaN);
  let kills = NaN;
  let lives = NaN;
  if (whole) {
    kills = minutes > 0.5 ? (pa.killsOut - pa.killsIn) / minutes : NaN;
    const maxLife = pa.maxLifeSum / Math.max(1, pa.seconds);
    lives = minutes > 0.5 ? pa.damageTaken / maxLife / minutes : NaN;
  } else if (own.length >= 1) {
    const before = rows.filter((m) => m.minute * 60 - pa.start <= from * 60).pop();
    const killsAt = before ? (before.kills ?? NaN) : pa.killsIn;
    kills = ((own[own.length - 1].kills ?? NaN) - killsAt) / own.length;
    lives = sum((m) => m.damage) / avg((m) => m.maxLife) / own.length;
  }
  const raw = sum((m) => m.raw ?? NaN);
  const arrived = sum((m) => m.arrivedLife ?? NaN);
  const clear = arrived > 0 ? raw / arrived : NaN;
  // Effective life: her maximum times what mitigation takes off (the hits before it over what she lost).
  const mitigation = sum((m) => m.damage) > 0 ? sum((m) => m.takenRaw ?? NaN) / sum((m) => m.damage) : NaN;
  const power = (raw / 60 / Math.max(1, own.length)) * avg((m) => m.maxLife) * mitigation;
  const threat = (arrived / 60 / Math.max(1, own.length)) * avg((m) => m.monsterHit ?? NaN);
  const elites = own.flatMap((m) => m.elites ?? []);
  const boss = whole && pa.boss?.killed != null ? pa.boss.killed - pa.boss.at : NaN;
  const level = own.length ? own[own.length - 1].level : pa.levelOut;
  return { level: whole ? pa.levelOut : level, kills, lives, clear, pt: power / threat, elite: median(elites), boss, deaths: whole ? pa.deaths : 0 };
}

/**
 * Her level at world time `t`: the level of the last level-up she took by then (the level-up screens and the points
 * banked without one, as the driver logs them in `picks`), else the level she began the first act played at.
 */
export function levelAt(r: CurveRun, t: number): number {
  let level = -Infinity;
  for (const p of r.picks ?? []) if (p.t <= t) level = Math.max(level, p.level);
  if (level > -Infinity) return level;
  const first = r.probe?.acts.find(Boolean);
  return first ? first.levelIn : NaN;
}

/** Her level as run act `act`'s boss arrived (Andariel's is act 1, Baal's 5), or NaN where it never came. */
export function bossLevel(r: CurveRun, act: number): number {
  const boss = r.probe?.acts[act - 1]?.boss;
  return boss ? levelAt(r, boss.at) : NaN;
}

/** When she first stood at `level` or past it (world seconds): the first level-up she took there; NaN if never. */
export function levelReached(r: CurveRun, level: number): number {
  const pick = (r.picks ?? []).find((p) => p.level >= level);
  return pick ? pick.t : NaN;
}

/**
 * When her build first filled (Game.ts notePacing: every slot at its max), in world seconds. A run that killed Baal with
 * it unfilled counts as later than any (Infinity); one that died with it unfilled, or a record without the note, is NaN:
 * when it would have filled is unknown.
 */
export function buildFull(r: CurveRun): number {
  const at = r.end?.buildFullAt;
  if (typeof at === 'number') return at;
  return at === null && r.end?.reason === 'victory' ? Infinity : NaN;
}

/** The chests that evolved a skill (HOR-394's chest log): their world time and run act; null for a run without the log. */
export function evolutions(r: CurveRun): { t: number; act: number }[] | null {
  if (!r.chests) return null;
  return r.chests.filter((c) => c.lines.some((l) => / evolved into /.test(l))).map((c) => ({ t: c.t, act: c.act }));
}

/** The field's ordinary monsters' average hit over run act `act`'s minutes (driver.ts sample), or NaN. */
export function fieldHit(r: CurveRun, act: number): number {
  const hits = (r.perMinute ?? []).filter((m) => m.act === act && (m.monsterHit ?? 0) > 0).map((m) => m.monsterHit!);
  return hits.length ? hits.reduce((s, h) => s + h, 0) / hits.length : NaN;
}

export interface ActLife {
  /** The lowest share of her life in the act: 0 where she died in it. Older runs: the probe's 5-second samples. */
  lowest: number;
  /** Belt drinks a minute, and the life that came back to her a minute in lives; NaN for runs before HOR-394's tallies. */
  drinks: number;
  healed: number;
  /**
   * Her level as the act ended over its field's (D2's own level for them on the difficulty, the driver's d2Level; on
   * Normal its monstats Level); NaN where the run has neither.
   */
  gap: number;
  /**
   * The same over the act's minutes: the median minute's (HOR-447). Steadier than the end's: Act V ends on Baal's Throne,
   * whose last minute holds Lister's Minions (level 55) in one run and the Throne's Stygian Furies (35) in the next.
   */
  midGap: number;
  deaths: number;
}

/** Her life in run act `act` (1-15) of `r`, or null where the run has none of it. */
export function actLife(r: CurveRun, act: number): ActLife | null {
  const pa = r.probe?.acts[act - 1];
  if (!pa) return null;
  const rows = (r.perMinute ?? []).filter((m) => m.act === act);
  const minutes = Math.max(1 / 60, (pa.end - pa.start) / 60);
  const maxLife = pa.maxLifeSum / Math.max(1, pa.seconds);
  const lows = rows.map((m) => m.lowest).filter((x): x is number => Number.isFinite(x));
  const samples = (r.probe?.life ?? []).filter(([t]) => t >= pa.start && t <= pa.end).map(([, life, max]) => life / max);
  const seen = lows.length ? lows : samples;
  const lowest = pa.deaths > 0 ? 0 : seen.length ? Math.max(0, Math.min(...seen)) : NaN;
  const tallied = rows.some((m) => m.drinks !== undefined);
  const drinks = tallied ? rows.reduce((s, m) => s + (m.drinks ?? 0), 0) / minutes : NaN;
  const healed = tallied && maxLife > 0 ? rows.reduce((s, m) => s + (m.healed ?? 0), 0) / maxLife / minutes : NaN;
  const over = (m: MinuteRow) => {
    const fieldLevel = m.d2Level ?? (r.difficulty === 'normal' && act <= 5 ? m.monsterLevel : undefined);
    return fieldLevel ? m.level - fieldLevel : NaN;
  };
  const last = rows[rows.length - 1];
  const gap = last ? over(last) : NaN;
  return { lowest, drinks, healed, gap, midGap: median(rows.map(over)), deaths: pa.deaths };
}

/** What came back to her in an act against what hit her (HOR-980, driver.ts tallyHeals), each a second. */
export interface ActHeals {
  /** Life the monsters took (the minutes' damage, as `lives` counts it). */
  taken: number;
  /** Her regen (Player.regen, life a second) and the Replenish Life card's level: the act's median minute's. */
  regen: number;
  card: number;
  /** Life her regen gave back, and what every other heal did (leech, absorb, life after each kill, potions, her class's). */
  regenHealed: number;
  otherHealed: number;
  /** The world seconds of minutes these are over. */
  seconds: number;
}

/**
 * Her heals in run act `act` (1-15) of `r` over its minutes (an AFK run's: the minutes she stood still), or null for a
 * run without HOR-980's tallies or the act.
 */
export function actHeals(r: CurveRun, act: number): ActHeals | null {
  const rows = (r.perMinute ?? []).filter((m) => m.act === act && m.regenHealed !== undefined && (!r.afk || m.afk));
  if (!rows.length) return null;
  const seconds = rows.length * 60;
  const sum = (f: (m: MinuteRow) => number | undefined) => rows.reduce((s, m) => s + (f(m) ?? 0), 0);
  return {
    taken: sum((m) => m.damage) / seconds,
    regen: median(rows.map((m) => m.regen ?? NaN)),
    card: median(rows.map((m) => m.card ?? NaN)),
    regenHealed: sum((m) => m.regenHealed) / seconds,
    otherHealed: sum((m) => m.otherHealed) / seconds,
    seconds,
  };
}

/** The damage she took in an act, by heading (driver.ts HitContext), and in all. */
export interface ActHits {
  /** What the monsters dealt her (as the probe's damageTaken counts it: her own Sacrifice left out). */
  total: number;
  /** Her own Sacrifice's price, apart. */
  self: number;
  /** The monsters' damage by kind: melee, missile, burst, poison. */
  kind: Record<string, number>;
  /** By the attacker's rank; for an older run only `elite` (champions, uniques, their minions, act bosses) and the rest. */
  rank: Record<string, number>;
  /** Where she stood as a blow or missile landed (driver.ts HitContext); they add up to the melee and missile damage. */
  situation: Record<string, number>;
  cursed: number;
  aura: number;
  /** Whether the run had the hit tally (HOR-394): situation, cursed and aura are empty for an older one. */
  tallied: boolean;
}

/** The situations a monster's blow or missile can land in (driver.ts HitContext); the rest is other. */
const POSITIONAL = ['surrounded', 'into', 'caught', 'standing', 'chip', 'pressed'];

/** The damage she took in run act `act`: the run's hit tally where it has one, else the probe's labels by kind. */
export function actHits(r: CurveRun, act: number): ActHits | null {
  const pa = r.probe?.acts[act - 1];
  if (!pa) return null;
  const hit = r.hits?.find((h) => h.act === act);
  if (hit) {
    const { self = 0, ...kind } = hit.kind;
    // The situations a blow or missile can have add up to their damage. In runs before the driver kept the rest out of
    // them, a burst, poison tick or Sacrifice taken in a crowd counted as surrounded: what's past their damage comes off.
    const situation = { ...hit.situation };
    const placed = POSITIONAL.reduce((s, k) => s + (situation[k] ?? 0), 0);
    const over = placed - ((kind.melee ?? 0) + (kind.missile ?? 0));
    if (over > 0 && situation.surrounded) situation.surrounded = Math.max(0, situation.surrounded - over);
    delete situation.other;
    return { total: hit.damage - self, self, kind, rank: { ...hit.rank }, situation, cursed: hit.cursed, aura: hit.aura, tallied: true };
  }
  const kind: Record<string, number> = {};
  let total = 0;
  let self = 0;
  for (const [label, t] of Object.entries(pa.taken)) {
    const k = hitContext(label, { x: 0, y: 0 }, { x: 0, y: 0 }, null, []).kind;
    if (k === 'self') {
      self += t.damage;
      continue;
    }
    kind[k] = (kind[k] ?? 0) + t.damage;
    total += t.damage;
  }
  const elite = pa.eliteTaken ?? 0;
  return { total, self, kind, rank: { elite, other: Math.max(0, total - elite) }, situation: {}, cursed: 0, aura: 0, tallied: false };
}

/** How long an AFK run (matrix.ts --afk) stood: from the act she stood still from to her death or the run's end. */
export interface Stood {
  /** The run act she stood still from (1-15). */
  from: number;
  /** World minutes from that act's start. */
  minutes: number;
  /** Her death past it: when, in which run act, at what level, to what. */
  death: { t: number; act: number; level: number; killer: string } | null;
  /** World seconds from that act's start to her death; Infinity where she never died. */
  diedAfter: number;
  /** How the run ended: died, victory, time limit... */
  reason: string;
  levelIn: number;
  levelOut: number;
  /** Over the acts she stood in: kills a minute and lives taken a minute (her damage taken over her average maximum life). */
  kills: number;
  lives: number;
}

/** An AFK run's stand, or null for one that never stood (or never reached the act she was to stand from). */
export function stood(r: CurveRun): Stood | null {
  const from = r.afk;
  const pa = from ? r.probe?.acts[from - 1] : null;
  if (!from || !pa || !r.end) return null;
  const acts = r.probe!.acts.slice(from - 1).filter((a): a is NonNullable<typeof a> => !!a);
  const minutes = Math.max(0, (r.end.time - pa.start) / 60);
  const seconds = acts.reduce((s, a) => s + a.seconds, 0);
  const maxLife = acts.reduce((s, a) => s + a.maxLifeSum, 0) / Math.max(1, seconds);
  const kills = acts.reduce((s, a) => s + a.killsOut - a.killsIn, 0);
  const taken = acts.reduce((s, a) => s + a.damageTaken, 0);
  const death = r.probe!.deaths.find((d) => d.act >= from) ?? null;
  const per = Math.max(1 / 60, minutes);
  const diedAfter = death ? Math.max(0, death.t - pa.start) : Infinity;
  return { from, minutes, death, diedAfter, reason: r.end.reason, levelIn: pa.levelIn, levelOut: r.end.level, kills: kills / per, lives: maxLife > 0 ? taken / maxLife / per : NaN };
}

/** The chests she opened in an act: how many, an act boss's among them, the level-ups and evolutions they gave. */
export interface ActChests {
  chests: number;
  actBoss: number;
  levelUps: number;
  evolutions: number;
}

/** Run act `act`'s chests (HOR-394's chest log), or null for a run without it. */
export function actChests(r: CurveRun, act: number): ActChests | null {
  if (!r.chests) return null;
  const own = r.chests.filter((c) => c.act === act);
  const evolved = (c: (typeof own)[number]) => c.lines.some((l) => / evolved into /.test(l));
  return {
    chests: own.length,
    actBoss: own.filter((c) => c.actBoss).length,
    // A haul's lines are its level-ups then its gold (upgrades.ts openChest); an evolution's is one line and the gold.
    levelUps: own.reduce((s, c) => s + (evolved(c) ? 0 : Math.max(0, c.lines.length - 1)), 0),
    evolutions: own.filter(evolved).length,
  };
}
