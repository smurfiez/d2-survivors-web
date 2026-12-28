/**
 * What the balance report makes of the matrix's runs (HOR-193): each run in a few numbers, the runs of each class,
 * build and mode taken together, the outliers against the classes' median band, and the Markdown it's written as.
 * Pure (no Node), so the tests run it as it is; report.ts reads and writes the files.
 */
import type { QuestTime } from './cain.ts';
import type { Immunity, ProbeDeath } from '../../src/game/balanceProbe.ts';

/** Damage and kills one source dealt, as the probe counts them (src/game/balanceProbe.ts Dealt). */
export interface Dealt {
  damage: number;
  kills: number;
}

/** One act of a run, as the probe keeps it (balanceProbe.ts ProbeAct). */
export interface ProbeAct {
  act: number;
  start: number;
  end: number;
  levelIn: number;
  levelOut: number;
  killsIn: number;
  killsOut: number;
  dealt: Record<string, Dealt>;
  taken: Record<string, { damage: number; hits: number }>;
  damageTaken: number;
  /** Of damageTaken, what champions, uniques, their minions and act bosses dealt (HOR-208; older runs have none). */
  eliteTaken?: number;
  maxLifeSum: number;
  seconds: number;
  deaths: number;
  boss: { name: string; at: number; killed: number | null } | null;
  /** The monsters slain by kind (HOR-414): count, life in all, seconds alive in all. */
  slain?: Record<string, { kills: number; life: number; alive: number }>;
}

/** A run as matrix.ts writes it: what it was, how it ended, and the probe's tallies. */
/** One tier of a Terror run (driver.ts watchTier): world seconds, her level in and out, its kills, and its end. */
export interface TierPlayed {
  tier: number;
  /** The act, 1-5 (the Moo Moo Farm's FARM_ACT for the Cow tier, `cow`: HOR-551). */
  act: number;
  cow?: true;
  affixes: string[];
  start: number;
  end: number;
  levelIn: number;
  levelOut: number;
  kills: number;
  /** The page's heap as it began, MB (driver.ts heapMB), where the engine tells it. */
  heapMB?: number | null;
  /** 'cleared' (its boss fell), 'died', or 'over' (the run stopped in it: the time limit). */
  outcome: 'cleared' | 'died' | 'over' | null;
  /** What monsters' resistances took of her hits here (balanceProbe.ts Immunity, HOR-2215). Older runs have none. */
  immunity?: Immunity;
}

/** One run of a career (driver.ts attemptEnded): 'won' as Baal fell, 'died', or 'over' at the career's time. */
export interface CareerAttempt {
  difficulty: string;
  outcome: 'won' | 'died' | 'over';
  act: number;
  seconds: number;
  levelIn: number;
  levelOut: number;
  kills: number;
}

/** A visit to the camp between runs (driver.ts camp): its gold in and out and what it got for it. */
export interface CampVisit {
  t: number;
  difficulty: string;
  goldIn: number;
  goldOut: number;
  rings: number;
  key?: boolean;
  rewards: number;
  used?: string[];
  resurrected?: string;
  hired?: string;
  picks?: string;
  bought?: Record<string, number>;
}

/** One run of a career (driver.ts attemptEnded): 'won' as Baal fell, 'died', or 'over' at the career's time. */
export interface CareerAttempt {
  difficulty: string;
  outcome: 'won' | 'died' | 'over';
  act: number;
  seconds: number;
  levelIn: number;
  levelOut: number;
  kills: number;
}

/** A visit to the camp between runs (driver.ts camp): its gold in and out and what it got for it. */
export interface CampVisit {
  t: number;
  difficulty: string;
  goldIn: number;
  goldOut: number;
  rings: number;
  key?: boolean;
  rewards: number;
  used?: string[];
  resurrected?: string;
  hired?: string;
  picks?: string;
  bought?: Record<string, number>;
}

export interface RunRecord {
  id: string;
  cls: string;
  build: string;
  mode: 'kite' | 'god';
  difficulty: string;
  run: number;
  minutes: number;
  realSeconds: number;
  /** A seeded run's seed (matrix.ts --seed, HOR-513), with the frames it stepped and the screen it played on. */
  seed?: number;
  steps?: number;
  screen?: { width: number; height: number };
  trace?: { draws: number; sites: string[]; frames: string[] };
  error: string | null;
  end: { reason: string; act: number; time: number; level: number; kills: number; gold?: number; build?: string; buildFullAt?: number | null; tier?: number | null; cleared?: number } | null;
  probe: {
    acts: (ProbeAct | null)[];
    /** Each death, and its killing blow as the death screen tells it (balanceProbe.ts ProbeDeath.cause; older runs have none). */
    deaths: { t: number; act: number; level: number; killer: string; cause?: ProbeDeath['cause'] }[];
    levels: number[];
    /** The field every 10 s (HOR-208; older runs have none). */
    census?: CensusSample[];
    /** Every five seconds of world time: [time, life, maximum life] (balanceProbe.ts). */
    life?: [number, number, number][];
    /** What monsters' resistances took of her hits, the run's in all (balanceProbe.ts Immunity, HOR-2215; older runs have none). */
    immunity?: Immunity;
  } | null;
  /** The act it started at: past Act I, from a checkpoint (HOR-216, matrix.ts --from-act); unset is Act I. */
  fromAct?: number;
  /** The act it stopped after (matrix.ts --to-act), if any. */
  toAct?: number;
  /** The checkpoint it started from, and the hero's stats the restore came out with differently. */
  restore?: { file: string; commit: string; notes: string[]; diff: string[]; left: Record<string, number> };
  /**
   * The act it was to start at from a checkpoint (matrix.ts --from-act) that there was none of, or --fresh ignored: it
   * played a full run from Act I instead (HOR-1145). The pacing check leaves such runs out of their arm.
   */
  missingCheckpoint?: number;
  /**
   * The source it was played on (HOR-1145): the commit, checkpoints.ts's hero and world hashes, whether the tree had
   * uncommitted changes, and when. matrix.ts keeps a run already written only when it matches the source checked out.
   */
  source?: { commit: string; hero: string; world: string; dirty?: boolean; playedAt?: string };
  /**
   * A Terror tier run (matrix.ts --terror, HOR-836): the tier and act it began on, its affixes, whether it climbed, and
   * the hero it started as (her level as Hell's Baal fell, and the checkpoint).
   */
  terror?: { tier: number; act: number; affixes: string[]; climb: boolean; heroLevel: number; hero: string; notes: string[] };
  /** Each tier a Terror run played (driver.ts): its tier, act and affixes, her level and kills in it, and how it ended. */
  tiers?: TierPlayed[];
  /** A continued run past Hell's Baal (HOR-836): the hero he kept for the Terror tiers, her level and its checkpoint. */
  terrorHero?: { level: number; file: string };
  /**
   * A career (matrix.ts --career, HOR-2215, career.ts): each run it played (its difficulty, how it ended, its world
   * seconds and levels), each camp between them, the saves it reached ('hell', 'terror') and their files, and the
   * Search for Cain's steps as she played them (driver.ts watchSearch).
   */
  career?: { attempts: CareerAttempt[]; camps: CampVisit[]; reached: ('hell' | 'terror')[]; saves: Record<string, string>; search?: Record<string, number> };
  /** A run from a career's save (matrix.ts --from-save, HOR-2215): the point, its file, and the run act, level, tier and world time (its career's clock) it began at. */
  fromSave?: { point: 'hell' | 'terror' | 'craft' | 'siege'; file: string; commit: string; notes: string[]; act: number; level: number; tier: number | null; time?: number };
  /** A Tools of the Trade run's log (HOR-8111, Game.ts craftNote): its waves' starts and ends, the smiths, its end. */
  craft?: Record<string, number>[] | null;
  /** The gear axis's kit (matrix.ts --gear-kit, HOR-2215) and what she wore, slot by slot ('rare Doom Visor'). */
  gearKit?: { kit: string; worn: Record<string, string> };
  /** The Resurrects she started with (job.ts Settings.revives, the depth test's, HOR-4942). */
  revives?: number;
  /** The camps between a climb's tiers (HOR-2215). */
  camps?: CampVisit[];
  /** Played with a hireling (matrix.ts --merc, HOR-1680), and the world time he fell in it, or null. */
  merc?: string;
  mercFell?: number | null;
  /** Charsi's three wares for him at this many ranks (matrix.ts --merc-ranks, HOR-2544). */
  mercRanks?: number;
  mercGear?: 'endgame';
  /** A Nightmare or Hell run's carried start (HOR-178, src/game/carryOver.ts): Charsi's ranks and the gear worn. */
  carried?: { ranks: Record<string, number>; gear: Record<string, string> };
  /** The monster missiles aimed at the hero, and how many of them hit her (driver.ts tallyMissiles, HOR-228). */
  missiles?: { aimed: number; hit: number };
  /** The last 40 hits she took: world time, damage, what dealt it, its element (a death's are its last seconds). */
  recent?: { t: number; amount: number; source: string; kind: string }[];
  /** Played with --equip (HOR-282): she wore what she found and left the rest. */
  equip?: boolean;
  /** With --equip, what she wore as each act began: its worth (gear.ts wornRecord) and each item. */
  gear?: ({ act: number; t: number; level: number } & GearSnapshot)[];
  /** With --equip, each swap: what went on, when, how much it raised the set's worth, and the set's worth after. */
  equips?: { t: number; act: number; level: number; slot: string; name: string; base: string; rarity: string; req?: number; gain: number; worth: number }[];
  /**
   * With --equip (HOR-451), each worn item that waited for her level: its Required Level, her level and the world time
   * it went on (`from`), and when it came on (`on`) or came off still waiting (`off`); both null at the run's end.
   */
  waited?: { name: string; rarity: string; slot: string; req: number; level: number; from: number; on: number | null; off: number | null }[];
  /** With --equip, the items she left behind, and how many she dropped again after walking back over them. */
  dropped?: { items: number; again: number };
  /** Visits to the Secret Cow Level (driver.ts watchFarm, HOR-375). */
  farms?: unknown[];
  /** The treasure thieves met (driver.ts watchField, HOR-2552): his run act, when he came, and whether he was caught. */
  thieves?: { act: number; t: number; caught: boolean }[];
  /** --thief chase (HOR-2552): each run had a treasure thief for sure, and the bot chased him. */
  thief?: 'chase';
  /** How many times the run went on past Baal (matrix.ts --continue, HOR-375). */
  continued?: number;
  /** The run act she stood still from (matrix.ts --afk, --afk-from; HOR-394), if she did. */
  afk?: number;
  /** ?mana (HOR-570, matrix.ts --mana): overdrive mana on; the harness's build for tuning it (--mana-kit); the scales. */
  mana?: boolean;
  manaKit?: string;
  manaScales?: { cost?: number; regen?: number; throttle?: number };
  /** Charsi's ranks the run's checkpoint was restored with (matrix.ts --ranks, HOR-980): whole and past the maximum. */
  ranks?: { whole: Record<string, number>; extra: Record<string, number> };
  /** Each chest she opened (driver.ts, HOR-394 and HOR-416): world time, run act, level, an act boss's or not, and its haul's lines. */
  chests?: { t: number; act: number; level: number; actBoss: boolean; lines: string[] }[];
  /**
   * Each level-up she took (driver.ts levelUp: world seconds, her level then, the cards offered, what was done and the
   * card taken), and each level's points banked without a screen (`assign`, HOR-389).
   */
  picks?: { t: number; level: number; offered?: string[]; action?: string; key?: string | null }[];
  /** Each change in the skills and passives held, of the build's slots each (HOR-394). */
  slots?: { t: number; act: number; level: number; skills: number; passives: number; of: number }[];
  /**
   * By run act, the hits she took (HOR-394, driver.ts hitContext): damage in all and how many, by kind, attacker rank,
   * situation and monsters close by, and the damage taken while cursed or from an Aura Enchanted monster.
   */
  hits?: HitTally[];
  /** Cain's quests by id (src/game/quests.ts) the run would have completed, in order: report-only, as none counts (HOR-1633). */
  quests?: string[];
  /** The clocks Cain's windowed quests turn on (HOR-1638, job.ts): each act boss's fight and the Ancients'. */
  questTimes?: QuestTime[];
  /** Played with --cain (HOR-1638): the set of Cain's gifts, every one used, and the marks the save was given. */
  cain?: string;
  cainMarks?: Record<string, string>;
}

/** One run act's hits on the hero (driver.ts hitContext): damage by each heading. */
export interface HitTally {
  act: number;
  damage: number;
  count: number;
  cursed: number;
  aura: number;
  kind: Record<string, number>;
  rank: Record<string, number>;
  situation: Record<string, number>;
  close: Record<string, number>;
}

/** What she wears at a moment, as gear.ts records it (type-only, so this stays free of the game's modules). */
export interface GearSnapshot {
  worth: number;
  items: { slot: string; name: string; base: string; rarity: string; worth: number; stats: string[] }[];
}

/** The field at one moment, as the probe counts it (balanceProbe.ts CensusSample). */
export interface CensusSample {
  t: number;
  act: number;
  at: number;
  alive: number;
  ranged: number;
  on: number;
  rangedOn: number;
  kinds: Record<string, [number, number]>;
}

/**
 * One act's field over a run at its busiest (HOR-208): the 90th percentile of each count over its census samples, as an
 * act's field fills over its minutes and empties for its boss.
 */
export interface FieldLine {
  act: number;
  samples: number;
  alive: number;
  ranged: number;
  on: number;
  rangedOn: number;
  /** The most ranged monsters alive at once. */
  rangedPeak: number;
  /** Per monster name, the 90th percentile [in view, out of view]. */
  kinds: Record<string, [number, number]>;
}

/** The value `p` of the way up the sorted values. */
export function quantile(values: number[], p: number) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  return list.length ? list[Math.min(list.length - 1, Math.floor(p * list.length))] : NaN;
}

/** The census's measure of an act's busiest stretch. */
const BUSY = 0.9;

/** One act of a run in the report's numbers. */
export interface ActLine {
  act: number;
  minutes: number;
  kills: number;
  killsPerMinute: number;
  /** Damage taken a minute over her average maximum life: lives' worth a minute (god mode: would have). */
  livesPerMinute: number;
  /** Seconds from the act boss's arrival to its death; null if it didn't die. */
  bossSeconds: number | null;
  deaths: number;
  /** With --equip, the worth of what she wore as the act began (null: no record of it). */
  gear?: number | null;
}

export interface RunSummary {
  id: string;
  /** The run act she stood still from (--afk, HOR-394), or 0. */
  afk: number;
  /** The act it started at (1 for a full run, more from a checkpoint): the acts before weren't played and don't count. */
  fromAct: number;
  /** Played with --equip (HOR-282). */
  equip: boolean;
  cls: string;
  build: string;
  mode: string;
  difficulty: string;
  error: string | null;
  reason: string;
  /** The act the run ended in (5 and `victory` for one that killed Baal). */
  act: number;
  victory: boolean;
  /** Acts whose boss it killed. */
  cleared: number;
  /** World minutes it lasted (of the acts it played, from a checkpoint or with report.ts --acts). */
  minutes: number;
  level: number;
  kills: number;
  killsPerMinute: number;
  acts: ActLine[];
  dealt: Record<string, Dealt>;
  taken: Record<string, number>;
  /** Lives lost, by what landed the last hit. */
  killers: Record<string, number>;
  field: FieldLine[];
}

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

export function median(values: number[]) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return NaN;
  const mid = list.length >> 1;
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/**
 * A run in the report's numbers, over the acts it played (a run from a checkpoint has none before its first; summarizeActs
 * takes just some, as report.ts --acts does: a full run's Act IV against runs from Act IV).
 */
export function summarizeRun(r: RunRecord): RunSummary {
  return summarizeActs(r);
}

/** summarizeRun, counting only the acts in `only` when it's given. */
export function summarizeActs(r: RunRecord, only?: number[]): RunSummary {
  const fromAct = r.fromAct ?? 1;
  const acts = (r.probe?.acts ?? []).filter((a): a is ProbeAct => !!a && a.act >= fromAct && (!only || only.includes(a.act)));
  // Whole-run tallies count the acts it played: from the first one's start (Act I's is the run's), or just `only`.
  const partial = fromAct > 1 || !!only;
  const dealt: Record<string, Dealt> = {};
  const taken: Record<string, number> = {};
  for (const a of acts) {
    for (const [source, d] of Object.entries(a.dealt)) {
      const t = (dealt[source] ??= { damage: 0, kills: 0 });
      t.damage += d.damage;
      t.kills += d.kills;
    }
    for (const [label, t] of Object.entries(a.taken)) taken[label] = (taken[label] ?? 0) + t.damage;
  }
  const killers: Record<string, number> = {};
  const played = new Set(acts.map((a) => a.act));
  for (const d of r.probe?.deaths ?? []) if (!partial || played.has(d.act)) killers[d.killer] = (killers[d.killer] ?? 0) + 1;
  const time = partial ? acts.reduce((n, a) => n + (a.end - a.start), 0) : (r.end?.time ?? acts.at(-1)?.end ?? 0);
  const kills = partial ? acts.reduce((n, a) => n + a.killsOut - a.killsIn, 0) : (r.end?.kills ?? acts.at(-1)?.killsOut ?? 0);
  const victory = r.end?.reason === 'victory';
  const equip = !!r.equip;
  const gearAt = (act: number) => r.gear?.find((g) => g.act === act)?.worth ?? null;
  return {
    id: r.id,
    afk: r.afk ?? 0,
    fromAct,
    equip,
    cls: r.cls,
    build: r.build,
    mode: r.mode,
    difficulty: r.difficulty,
    error: r.error,
    reason: r.error ? 'error' : (r.end?.reason ?? 'unknown'),
    act: r.end?.act ?? acts.length,
    victory,
    cleared: acts.filter((a) => a.boss?.killed != null).length,
    minutes: round(time / 60, 1),
    level: r.end?.level ?? acts.at(-1)?.levelOut ?? 1,
    kills,
    killsPerMinute: round(kills / Math.max(1 / 60, time / 60), 1),
    acts: acts.map((a) => {
      const minutes = Math.max(1 / 60, (a.end - a.start) / 60);
      const maxLife = a.maxLifeSum / Math.max(1, a.seconds);
      return {
        act: a.act,
        minutes: round(minutes, 1),
        kills: a.killsOut - a.killsIn,
        killsPerMinute: round((a.killsOut - a.killsIn) / minutes, 1),
        livesPerMinute: round(maxLife ? a.damageTaken / maxLife / minutes : 0),
        bossSeconds: a.boss?.killed != null ? Math.round(a.boss.killed - a.boss.at) : null,
        deaths: a.deaths,
        ...(equip && { gear: gearAt(a.act) }),
      };
    }),
    dealt,
    taken,
    killers,
    field: fieldLines((r.probe?.census ?? []).filter((c) => c.act >= fromAct && (!only || only.includes(c.act)))),
  };
}

/** Each act's field over a run at its busiest, from its census samples (an empty field, between acts, isn't counted). */
export function fieldLines(samples: CensusSample[]): FieldLine[] {
  const lines: FieldLine[] = [];
  for (let act = 1; act <= ACTS; act++) {
    const list = samples.filter((s) => s.act === act && s.alive > 0);
    if (!list.length) continue;
    const of = (f: (s: CensusSample) => number) => quantile(list.map(f), BUSY);
    const names = new Set(list.flatMap((s) => Object.keys(s.kinds)));
    const kinds: Record<string, [number, number]> = {};
    for (const name of names) kinds[name] = [of((s) => s.kinds[name]?.[0] ?? 0), of((s) => s.kinds[name]?.[1] ?? 0)];
    lines.push({ act, samples: list.length, alive: of((s) => s.alive), ranged: of((s) => s.ranged), on: of((s) => s.on), rangedOn: of((s) => s.rangedOn), rangedPeak: Math.max(...list.map((s) => s.ranged)), kinds });
  }
  return lines;
}

/** One mode's field act by act: medians over the runs that have a census there (HOR-208). */
export function fieldByAct(runs: RunSummary[], mode: string): (FieldLine & { runs: number })[] {
  const out: (FieldLine & { runs: number })[] = [];
  for (let act = 1; act <= ACTS; act++) {
    const lines = runs.filter((r) => !r.error && r.mode === mode).flatMap((r) => r.field.filter((f) => f.act === act));
    if (!lines.length) continue;
    const of = (f: (l: FieldLine) => number) => round(median(lines.map(f)), 1);
    const names = new Set(lines.flatMap((l) => Object.keys(l.kinds)));
    const kinds: Record<string, [number, number]> = {};
    for (const name of names) kinds[name] = [of((l) => l.kinds[name]?.[0] ?? 0), of((l) => l.kinds[name]?.[1] ?? 0)];
    out.push({ act, runs: lines.length, samples: lines.reduce((n, l) => n + l.samples, 0), alive: of((l) => l.alive), ranged: of((l) => l.ranged), on: of((l) => l.on), rangedOn: of((l) => l.rangedOn), rangedPeak: of((l) => l.rangedPeak), kinds });
  }
  return out;
}

/** The runs of one class, build, mode and difficulty taken together. */
export interface Group {
  key: string;
  /** The act its runs started at (1: full runs). */
  fromAct: number;
  /** Its runs wore what they found (--equip). */
  equip: boolean;
  /** The run act its runs stood still from (--afk, HOR-394), or 0. */
  afk: number;
  cls: string;
  build: string;
  mode: string;
  difficulty: string;
  runs: number;
  errors: number;
  /** The furthest act any run reached, and the median run's. */
  bestAct: number;
  medianAct: number;
  victories: number;
  /** Median world minutes, kills a minute, level at the end. */
  minutes: number;
  killsPerMinute: number;
  level: number;
  /** Per act (index 0 is Act I): the median kills a minute, lives lost a minute and boss seconds over the runs that got there. */
  killsPerAct: (number | null)[];
  livesPerMinute: (number | null)[];
  bossSeconds: (number | null)[];
  /** Per act, with --equip: the median worth of what she wore as the act began. */
  gearWorth: (number | null)[];
  /** The top sources of damage dealt and taken, with their share of it all (0-1). */
  topDealt: { source: string; share: number; kills: number }[];
  topTaken: { source: string; share: number }[];
  /** Lives lost over all its runs, by killer, most first. */
  killers: { killer: string; count: number }[];
  deaths: number;
}

const ACTS = 5;

function top<T>(totals: Record<string, T>, value: (t: T) => number, n: number) {
  const sum = Object.values(totals).reduce((s, t) => s + value(t), 0) || 1;
  return Object.entries(totals)
    .sort((a, b) => value(b[1]) - value(a[1]))
    .slice(0, n)
    .map(([source, t]) => ({ source, share: round(value(t) / sum, 3), t }));
}

export function groupRuns(runs: RunSummary[]): Group[] {
  const groups = new Map<string, RunSummary[]>();
  for (const r of runs) {
    const key = `${r.cls}/${r.build}/${r.mode}/${r.difficulty}${r.fromAct > 1 ? `/from${r.fromAct}` : ''}${r.equip ? '/equip' : ''}${r.afk ? `/afk${r.afk}` : ''}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const ok = list.filter((r) => !r.error);
    const dealt: Record<string, Dealt> = {};
    const taken: Record<string, number> = {};
    const killers: Record<string, number> = {};
    for (const r of ok) {
      for (const [s, d] of Object.entries(r.dealt)) {
        const t = (dealt[s] ??= { damage: 0, kills: 0 });
        t.damage += d.damage;
        t.kills += d.kills;
      }
      for (const [s, d] of Object.entries(r.taken)) taken[s] = (taken[s] ?? 0) + d;
      for (const [k, n] of Object.entries(r.killers)) killers[k] = (killers[k] ?? 0) + n;
    }
    const perAct = (f: (a: ActLine) => number | null) =>
      Array.from({ length: ACTS }, (_, i) => {
        const values = ok.flatMap((r) => r.acts.filter((a) => a.act === i + 1).map(f)).filter((v): v is number => v !== null);
        return values.length ? round(median(values)) : null;
      });
    const [first] = list;
    return {
      key,
      fromAct: first.fromAct,
      equip: first.equip,
      afk: first.afk,
      cls: first.cls,
      build: first.build,
      mode: first.mode,
      difficulty: first.difficulty,
      runs: list.length,
      errors: list.length - ok.length,
      bestAct: Math.max(0, ...ok.map((r) => r.act)),
      medianAct: median(ok.map((r) => r.act)),
      victories: ok.filter((r) => r.victory).length,
      minutes: round(median(ok.map((r) => r.minutes)), 1),
      killsPerMinute: round(median(ok.map((r) => r.killsPerMinute)), 1),
      level: Math.round(median(ok.map((r) => r.level))),
      killsPerAct: perAct((a) => a.killsPerMinute).map((v) => (v === null ? null : Math.round(v))),
      livesPerMinute: perAct((a) => a.livesPerMinute),
      // Only an act long enough to have met its boss: a run that died before has none.
      bossSeconds: perAct((a) => a.bossSeconds),
      gearWorth: perAct((a) => a.gear ?? null).map((v) => (v === null ? null : Math.round(v))),
      topDealt: top(dealt, (d) => d.damage, 5).map(({ source, share, t }) => ({ source, share, kills: t.kills })),
      topTaken: top(taken, (d) => d, 5).map(({ source, share }) => ({ source, share })),
      killers: Object.entries(killers)
        .sort((a, b) => b[1] - a[1])
        .map(([killer, count]) => ({ killer, count })),
      deaths: Object.values(killers).reduce((s, n) => s + n, 0),
    };
  });
}

/** A run or group outside the band the classes' median sets, or a run that errored. */
export interface Flag {
  /** 'fail' breaks the quick check; 'warn' is for the report. */
  level: 'fail' | 'warn';
  cls: string;
  build?: string;
  mode: string;
  text: string;
}

/** Outside this band of the median is an outlier: twice the median kills a minute, or half of it. */
export const BAND = { high: 2, low: 0.5 };
/** Lives lost a minute below this are noise (a few stray hits): too few to call a class an outlier on. */
const LIVES_FLOOR = 0.15;
/** An act a run spent less than this many minutes in (it died on arrival) says nothing about how fast it kills there. */
const ACT_MINUTES = 1;

/** Kills a minute over all of `lines` together (their kills over their minutes): steadier than a median of few runs. */
function pooled(lines: { kills: number; minutes: number }[]) {
  const minutes = lines.reduce((n, l) => n + l.minutes, 0);
  return minutes > 0 ? lines.reduce((n, l) => n + l.kills, 0) / minutes : NaN;
}

/**
 * Outliers, per mode and difficulty. Failing the check: a class whose kills a minute over its runs (all its builds
 * together) are outside the band of the median class's; a class whose best run never got past an act most classes
 * pass; a run that errored. Warnings: the same kills a minute act by act (an act's few minutes, its packs and events,
 * swing it run to run: HOR-193's quick checks put a different class at the band's edge each time), each build's
 * against its own class's, and a class losing lives far faster than the median one in an act.
 */
export function flagOutliers(runs: RunSummary[], groups: Group[]): Flag[] {
  const flags: Flag[] = [];
  for (const r of runs) {
    if (r.error) flags.push({ level: 'fail', cls: r.cls, build: r.build, mode: r.mode, text: `run ${r.id} errored: ${r.error.split('\n')[0]}` });
  }
  const sets = new Map<string, RunSummary[]>();
  for (const r of runs.filter((r) => !r.error)) sets.set(`${r.mode}/${r.difficulty}`, [...(sets.get(`${r.mode}/${r.difficulty}`) ?? []), r]);
  for (const [set, list] of sets) {
    const [mode] = set.split('/');
    const classes = [...new Set(list.map((r) => r.cls))];
    if (classes.length < 3) continue;
    const ofClass = (cls: string) => list.filter((r) => r.cls === cls);
    // Over the whole run: the class against the median class.
    const classKills = new Map(classes.map((cls) => [cls, pooled(ofClass(cls))]));
    const mid = median([...classKills.values()]);
    for (const [cls, kills] of classKills) {
      const ratio = kills / mid;
      if (ratio > BAND.high || ratio < BAND.low) {
        flags.push({ level: 'fail', cls, mode, text: `${round(kills, 0)} kills/min is ${round(ratio, 2)}× the median class's ${round(mid, 0)} (band ${BAND.low}×–${BAND.high}×)` });
      }
    }
    // Act by act, over the runs that spent a minute there.
    for (let i = 0; i < ACTS; i++) {
      const perClass = classes
        .map((cls) => [cls, pooled(ofClass(cls).flatMap((r) => r.acts.filter((a) => a.act === i + 1 && a.minutes >= ACT_MINUTES)))] as const)
        .filter(([, v]) => Number.isFinite(v));
      if (perClass.length < 3) continue;
      const midAct = median(perClass.map(([, v]) => v));
      for (const [cls, kills] of perClass) {
        const ratio = kills / midAct;
        if (ratio > BAND.high || ratio < BAND.low) {
          flags.push({ level: 'warn', cls, mode, text: `Act ${i + 1}: ${round(kills, 0)} kills/min is ${round(ratio, 2)}× the median class's ${round(midAct, 0)}` });
        }
      }
    }
    // Each build against its class.
    for (const g of groups.filter((g) => `${g.mode}/${g.difficulty}` === set && g.runs > g.errors)) {
      const own = classKills.get(g.cls);
      if (!own) continue;
      const ratio = g.killsPerMinute / own;
      if (ratio > BAND.high || ratio < BAND.low) {
        flags.push({ level: 'warn', cls: g.cls, build: g.build, mode, text: `${g.killsPerMinute} kills/min is ${round(ratio, 2)}× its class's median ${round(own, 0)}` });
      }
    }
    // A class that never gets past an act most classes pass. A time-capped quick run stops short of the later acts, so
    // the act it ended in counts only when it died there.
    const best = new Map(classes.map((cls) => [cls, Math.max(...ofClass(cls).map((r) => (r.victory ? ACTS + 1 : r.act)))]));
    const typical = median([...best.values()]);
    for (const [cls, act] of best) {
      const died = ofClass(cls).every((r) => r.reason === 'died');
      if (act < typical && died) flags.push({ level: 'fail', cls, mode, text: `never passes Act ${act} (the median class's best run reaches Act ${Math.min(ACTS, typical)}${typical > ACTS ? ' and kills Baal' : ''})` });
    }
    // Lives lost a minute, act by act, where the median class loses enough of them to tell.
    for (let i = 0; i < ACTS; i++) {
      const perClass = classes
        .map((cls) => [cls, median(ofClass(cls).flatMap((r) => r.acts.filter((a) => a.act === i + 1).map((a) => a.livesPerMinute)))] as const)
        .filter(([, v]) => Number.isFinite(v));
      if (perClass.length < 3) continue;
      const midLives = median(perClass.map(([, v]) => v));
      for (const [cls, v] of perClass) {
        if (v > Math.max(LIVES_FLOOR, midLives * BAND.high)) {
          flags.push({ level: 'warn', cls, mode, text: `Act ${i + 1}: loses ${round(v)} lives/min, ${round(v / (midLives || LIVES_FLOOR), 1)}× the median class's ${round(midLives)}` });
        }
      }
    }
  }
  return flags;
}

// ——— Markdown ———

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
const pct = (share: number) => `${Math.round(share * 100)}%`;
const cell = (v: number | null | undefined, digits = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : String(round(v, digits)));
const actName = (g: Group) => (g.victories ? `Baal ${g.victories}/${g.runs}` : `Act ${NUMERALS[g.bestAct - 1] ?? g.bestAct}`);

export interface ReportMeta {
  title: string;
  date: string;
  commit: string;
  command: string;
  wallMinutes: number | null;
}

/** The report: the summary tables by mode, each build's sources and killers, and the flags. */
export function renderMarkdown(meta: ReportMeta, runs: RunSummary[], groups: Group[], flags: Flag[]) {
  const out: string[] = [];
  const sorted = [...groups].sort((a, b) => a.cls.localeCompare(b.cls) || (a.build === 'smart' ? 1 : b.build === 'smart' ? -1 : a.build.localeCompare(b.build)));
  out.push(`# ${meta.title}`, '');
  out.push(`${meta.date}, commit \`${meta.commit}\`. ${runs.length} runs (${runs.filter((r) => r.error).length} errored)${meta.wallMinutes !== null ? `, ${meta.wallMinutes} minutes of wall time` : ''}.`);
  out.push('', `Command: \`${meta.command}\``, '');
  out.push(
    'Each run plays a fresh profile (no gear, no Charsi upgrades) with the kiting driver (tools/harness/driver.ts) and a',
    "build's card plan (tools/harness/builds.ts); `god` runs can't die and count what they would have taken. Times are world",
    "minutes. Lives/min is the monsters' damage a minute over the average maximum life (Sacrifice's price is only among",
    "what's taken); boss is seconds from the act boss's arrival to its death. Values are medians over the runs.",
    '',
  );
  if (runs.some((r) => r.equip)) {
    out.push(
      'Builds marked +equip wore what they found (--equip, HOR-282: tools/harness/gear.ts): every 5 s and as each act began',
      "the hero put on the carried item that most raised her worn set's worth and dropped the rest. Gear I–V is that worth",
      "as each act began, by tools/loot-ladder.ts's weights (tenths of a level-up pick; attack-only stats left out for a",
      'caster build).',
      '',
    );
  }
  if (runs.some((r) => r.fromAct > 1)) {
    out.push(
      'Runs with a From act started there from an act-start checkpoint (HOR-216: tools/harness/checkpoints.ts), the hero',
      "restored as a full run had her; the acts before weren't played and count for nothing, minutes and kills included.",
      '',
    );
  }
  for (const mode of ['kite', 'god']) {
    const list = sorted.filter((g) => g.mode === mode);
    if (!list.length) continue;
    for (const difficulty of [...new Set(list.map((g) => g.difficulty))]) {
      const rows = list.filter((g) => g.difficulty === difficulty);
      out.push(`## ${mode === 'kite' ? 'Kiting' : 'God mode'}, ${difficulty}`, '');
      // Runs from a checkpoint (HOR-216) say the act they started at; the acts before are –, not played.
      const from = rows.some((g) => g.fromAct > 1);
      // --equip runs (HOR-282) add the worth she wore as each act began.
      const gear = rows.some((g) => g.equip);
      out.push(`| Class | Build | Runs |${from ? ' From |' : ''} Furthest | Median act | Minutes | Level | Kills/min | Kills/min I–V | Lives/min I–V | Boss s I–V |${gear ? ' Gear I–V |' : ''} Deaths |`);
      out.push(`|---|---|---|${from ? '---|' : ''}---|---|---|---|---|---|---|---|${gear ? '---|' : ''}---|`);
      for (const g of rows) {
        const kills = g.killsPerAct.map((v) => cell(v, 0)).join(' / ');
        const lives = g.livesPerMinute.map((v) => cell(v)).join(' / ');
        const boss = g.bossSeconds.map((v) => cell(v, 0)).join(' / ');
        const worth = g.gearWorth.map((v) => cell(v, 0)).join(' / ');
        out.push(
          `| ${g.cls} | ${g.build}${g.equip ? ' +equip' : ''}${g.afk ? ' +afk' : ''} | ${g.runs}${g.errors ? ` (${g.errors} err)` : ''} |${from ? ` Act ${NUMERALS[g.fromAct - 1]} |` : ''} ${actName(g)} | ${cell(g.medianAct, 1)} | ${cell(g.minutes, 1)} | ${g.level} | ${cell(g.killsPerMinute, 0)} | ${kills} | ${lives} | ${boss} |${gear ? ` ${g.equip ? worth : '–'} |` : ''} ${g.deaths} |`,
        );
      }
      out.push('');
    }
  }
  const fields = ['kite', 'god'].map((mode) => [mode, fieldByAct(runs, mode)] as const).filter(([, f]) => f.length);
  if (fields.length) {
    out.push('## The field', '');
    out.push("Each act's field at its busiest: per run, the 90th percentile over the act's census samples (every 10 s), then the");
    out.push('median over the runs. Ranged are the monsters that keep their distance (bestiary.ts keepsDistance); in view is inside');
    out.push("the camera's rectangle; the peak is the most ranged alive at once.", '');
    out.push('| Mode | Act | Runs | Alive | Ranged | In view | Ranged in view | Ranged out of view | Ranged peak | Most alive (in view + out) |');
    out.push('|---|---|---|---|---|---|---|---|---|---|');
    for (const [mode, lines] of fields) {
      for (const f of lines) {
        const kinds = Object.entries(f.kinds)
          .sort((a, b) => b[1][0] + b[1][1] - (a[1][0] + a[1][1]))
          .slice(0, 4)
          .map(([name, [on, off]]) => `${name} ${cell(on, 0)}+${cell(off, 0)}`)
          .join(', ');
        out.push(`| ${mode} | ${NUMERALS[f.act - 1]} | ${f.runs} | ${cell(f.alive, 0)} | ${cell(f.ranged, 0)} | ${cell(f.on, 0)} | ${cell(f.rangedOn, 0)} | ${cell(f.ranged - f.rangedOn, 0)} | ${cell(f.rangedPeak, 0)} | ${kinds} |`);
      }
    }
    out.push('');
  }
  out.push('## Flags', '');
  if (!flags.length) out.push('None: every class inside the band, no run errored.');
  for (const f of flags) out.push(`- **${f.level}** ${f.cls}${f.build ? ` ${f.build}` : ''} (${f.mode}): ${f.text}`);
  out.push('', '## Damage sources and killers', '');
  for (const g of sorted) {
    out.push(`### ${g.cls} ${g.build}${g.equip ? ' +equip' : ''}${g.afk ? ' +afk' : ''}, ${g.mode}, ${g.difficulty}`, '');
    out.push(`- Dealt: ${g.topDealt.map((d) => `${d.source} ${pct(d.share)} (${d.kills} kills)`).join(', ') || '–'}`);
    out.push(`- Taken: ${g.topTaken.map((d) => `${d.source} ${pct(d.share)}`).join(', ') || '–'}`);
    out.push(`- Deaths (${g.deaths}): ${g.killers.map((k) => `${k.killer} ${k.count}`).join(', ') || '–'}`);
    out.push('');
  }
  return out.join('\n');
}
