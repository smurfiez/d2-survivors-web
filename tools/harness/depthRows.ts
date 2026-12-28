/**
 * The depth test's heroes, rows and report (HOR-4942, depth.ts): pure, so tests/depthHeroes.test.ts holds them.
 *
 * Each build of the archetype ladder (tools/balance/ladder.ts ARCHETYPES) is put on its class's fixed Terror hero
 * (tools/harness/heroes/<class>-terror.json, the balance check's) as the ladder holds it: its skills and passives at
 * the ladder's levels, D2's 5 points a level three to its stat for one to Vitality, every tree's +3, and one fixed kit
 * (the ladder's Terror accessories and the build's own Terror weapon, uniques rolled at item level 99), at one level.
 * Her charms, carried items, skill modifiers and hireling go, and every class has the same Charsi's ranks, so the build
 * is all that differs. The bot plays her through one tier (its only offer, Act I, III or V by seed) until its boss falls,
 * the tier's 10 minutes run out, or her Resurrects do: each death a Resurrect takes over is one more on the run's count.
 */
import type { CheckpointFile, SourceStamp } from './checkpoints.ts';
import type { RunRecord } from './summary.ts';
import { FINALE_ACT, UBER_LEVELS, UBERS } from '../../src/game/acts/pandemonium.ts';

/** The tiers it plays: Terror 10 to 200. */
export const DEPTH_TIERS = [10, 30, 60, 100, 150, 200];

/** A tier's time limit in seconds (src/leaderboard/rules.ts TIER_TIME_LIMIT; tests/depthHeroes.test.ts holds the two together). */
export const TIER_SECONDS = 600;

/** Without Terror's class shares ("off", the game since HOR-4942) and, in a report from before, with them ("on"). */
export type Way = 'on' | 'off';

/** The plan the bot plays each archetype by (builds.ts): the same id but where the harness's build has another. */
export const HARNESS_BUILD: Record<string, string> = { fury: 'shapeshift', druidSummoner: 'summon' };

/**
 * A change to every build played (depth.ts --variant), to find what carries a build in deep Terror: a unique added to
 * or put in a slot of the kit, skills or passives dropped from the build or added at its end (the build's lists, before
 * the stage's slots take the first ten), or points moved to Dexterity. Each is one mechanic the live boards' deep heroes hold and the kit doesn't.
 */
export interface DepthVariant {
  what: string;
  gear?: Partial<Record<'weapon' | 'head' | 'amulet' | 'shield' | 'body' | 'gloves' | 'ring1' | 'ring2' | 'belt' | 'boots', [string, string]>>;
  skills?: { drop?: string[]; add?: string[] };
  passives?: { drop?: string[]; add?: string[] };
  /** Cards of five points moved from a Strength build's stat to Dexterity, on a hero holding a shield (DepthBuild.dexterity). */
  dexterity?: number;
  /** A Hellfire Torch of her own class in the Charms window (HOR-6202: the ubers' measures). */
  torch?: true;
}

export const VARIANTS: Record<string, DepthVariant> = {
  cb: { what: "Crushing Blow: Goblin Toe's 25% on the boots, a slot the kit leaves empty", gear: { boots: ['Goblin Toe', 'Light Plated Boots'] } },
  leech: { what: "Life Stolen: Bul-Kathos' Wedding Band's 4% (and +1 skills, as the Stone of Jordan it replaces)", gear: { ring2: ["Bul-Kathos' Wedding Band", 'Ring'] } },
  cbleech: { what: 'Crushing Blow and Life Stolen, both above', gear: { boots: ['Goblin Toe', 'Light Plated Boots'], ring2: ["Bul-Kathos' Wedding Band", 'Ring'] } },
  noSalvation: { what: 'the Paladin without Salvation, his one resist aura in most builds', passives: { drop: ['salvation'] } },
  noExile: { what: "the Paladin without Exile, Holy Shield's evolution: its block for good, and its blast", skills: { drop: ['exile'] } },
  noWarcries: { what: 'the Barbarian without Battle Cry, Grim Ward and Taunt', skills: { drop: ['battleCry', 'grimWard', 'taunt'] } },
  noStamina: { what: 'the Barbarian without Increased Stamina', passives: { drop: ['increasedStamina'] } },
  // HOR-5146: 90 points, Dexterity 50 to 140, D2's 75% for a level 99 Paladin's Herald of Zakarum (52 with his 30) and
  // Holy Shield (about 38): 75 × 198 / 120 + 15, 139.
  block: { what: "Dexterity for D2's most block: 90 of Strength's points, on a Strength build holding a shield", dexterity: 18 },
  blockleech: { what: 'Dexterity for the most block and Life Stolen, both above', gear: { ring2: ["Bul-Kathos' Wedding Band", 'Ring'] }, dexterity: 18 },
  // HOR-8038: Corpse Explosion carries every Necromancer build it's in (49-72% of the deep heroes' damage); without it,
  // what the build's own engine (poison, bone, the army) deals.
  noCorpseExplosion: { what: 'the Necromancer without Corpse Explosion', skills: { drop: ['corpseExplosion'] } },
  // HOR-6202: what the ubers' chase pays, a charm the kit has no slot for.
  torch: { what: "a Hellfire Torch of her own class in the Charms window: +3 to her class's skills, all attributes and resistances (one roll)", torch: true },
};

/** `lists` (an archetype's skills or passives) with `change` made: its drops out, its adds at the end. */
export function varied(lists: string[], change: { drop?: string[]; add?: string[] } | undefined) {
  if (!change) return lists;
  return [...lists.filter((id) => !change.drop?.includes(id)), ...(change.add ?? []).filter((id) => !lists.includes(id))];
}

/** A ladder build as its hero holds it (ladder.ts learnedAt). */
export interface DepthBuild {
  cls: string;
  id: string;
  stat: 'strength' | 'dexterity' | 'energy';
  skills: { id: string; level: number }[];
  passives: Record<string, number>;
  /** Cards of five points of the build's stat put in Dexterity instead (VARIANTS.block). */
  dexterity?: number;
}

const ATTRIBUTES = ['strength', 'dexterity', 'vitality', 'energy'] as const;

/**
 * `b` at `level` on `base` (a fixed hero's Terror save), wearing `kit` (slot → the game's item), with `ranks` (every
 * class's the same) and `belt`. Her kept hero is what readKept (src/game/resume.ts) reads: a history that gives her
 * levels, her attribute cards and passive picks, and every tree's +3.
 */
export function depthHero(base: CheckpointFile, b: DepthBuild, kit: Record<string, unknown>, o: { level: number; xp: number; ranks: Record<string, number>; belt: unknown; stamp: SourceStamp }): CheckpointFile {
  const save = structuredClone(base.checkpoint);
  const cls = b.cls;
  const kept = save.heroes[cls].kept;
  const levels = o.level - 1;
  // D2's 5 points a level, three to the build's stat for one to Vitality (ladder.ts heroAt), as cards of five.
  const stat = Math.round(levels * 0.75);
  const cards: Record<string, number> = { [b.stat]: stat - (b.dexterity ?? 0), vitality: levels - stat, ...(b.dexterity && { dexterity: b.dexterity }) };
  const history = [
    ...Array.from({ length: levels }, () => 'level'),
    ...Object.entries(cards).flatMap(([a, n]) => Array.from({ length: n }, () => `attribute:${a}`)),
    ...Object.entries(b.passives).flatMap(([id, n]) => Array.from({ length: n }, () => `passive:${id}`)),
    ...[1, 2, 3].flatMap((t) => Array.from({ length: 3 }, () => `tree:${t}`)),
  ];
  // Charsi's starting points (meta.ts: five a rank) and her cards'.
  const attributes = Object.fromEntries(ATTRIBUTES.map((a) => [a, 5 * Math.min(10, Math.floor(o.ranks[a] ?? 0)) + 5 * (cards[a] ?? 0)]));
  kept.run = { ...kept.run, xp: o.xp, level: o.level, pendingLevelUps: 0, pendingChests: [] };
  kept.build = {
    level: o.level,
    skills: b.skills.map((s) => ({ id: s.id, level: s.level, cooldown: 0 })),
    passives: { ...b.passives },
    banished: [],
    attributes,
    trees: [3, 3, 3],
    rerolls: kept.build.rerolls,
    skips: kept.build.skips,
    banishes: kept.build.banishes,
    history,
    slots: 10,
  };
  kept.hero = { revives: 0 };
  kept.world = { kills: 0, belt: o.belt };
  save.equippedByClass[cls] = kit;
  save.inventoryByClass[cls] = [];
  save.charmsByClass = { ...save.charmsByClass, [cls]: [] };
  save.ranks = { ...o.ranks };
  save.extraRanks = {};
  if (save.skillMods) delete save.skillMods[cls];
  if (save.mercs) delete save.mercs[cls];
  return { meta: { ...base.meta, build: b.id, difficulty: 'depth', ...o.stamp, savedAt: new Date().toISOString(), from: `${cls}-terror.json` }, checkpoint: save };
}

/** The ubers the depth test plays (HOR-6202, `--uber`): a Pandemonium level, or Uber Tristram. */
export const UBER_ARMS = [...UBER_LEVELS, 'tristram'] as const;
export type UberArm = (typeof UBER_ARMS)[number];

/** A Terror hero's save opening `tier` alone: its one offer, in Act I, III or V by seed (the balance check's atTier). */
export function atTier(file: CheckpointFile, cls: string, tier: number, act: number, uber?: UberArm): CheckpointFile {
  const data = structuredClone(file);
  const record = (data.checkpoint.terror ??= {})[cls] ?? {};
  // An uber's tier (HOR-6202): the offer as a set it took makes it, so the game's own takeOffer and enterTier play it,
  // its act the uber's; none spent, as the save holds no set.
  const offer = uber === 'tristram' ? { tier, act: FINALE_ACT, affixes: [], finale: true } : uber ? { tier, act: UBERS[uber].act, affixes: [], uber } : { tier, act, affixes: [] };
  data.checkpoint.terror[cls] = { ...record, open: tier, best: tier - 1, cleared: tier - 1, offers: [offer, offer, offer] };
  return data;
}

/** One killing blow: who dealt it, with what and its element, and whether it took her from full. */
export interface Killer {
  who: string;
  what: string | null;
  element: string;
  rank: string | null;
  oneShot: boolean;
}

/** One run of the depth test. */
export interface DepthRow {
  way: Way;
  archetype: string;
  cls: string;
  tier: number;
  seed: number;
  error?: string;
  /** The tier's end: its boss fell, she died with no Resurrect left, or its 10 minutes ran out. */
  outcome: 'cleared' | 'died' | 'over' | 'error';
  /** Seconds from the tier's start to its boss's fall, or to its end. */
  seconds: number;
  /** Her deaths, a Resurrect's or the last, and the seconds into the tier of the first. */
  deaths: number;
  firstDeath: number | null;
  killers: Killer[];
  kills: number;
  kpm: number;
  /** Seconds into the tier its act boss came, or null. */
  bossAt: number | null;
  /** Her average maximum life, and the lives she lost a minute (damage taken over it). */
  life: number;
  livesPerMinute: number;
  /** What she took by element after her resistances (shares), and how much of it her resistances took off in all. */
  taken: Record<string, number>;
  resisted: number;
  /** What dealt her damage: each source's share, the top five. */
  dealt: Record<string, number>;
  /**
   * Monsters' rolls to hit her (defense.ts monsterHits, HOR-5089): how many melee blows and physical missiles reached
   * her, their average chance and the share that missed. Tallied with the roll off too (its chance, none missed); unset
   * on older runs.
   */
  hitRolls?: { rolls: number; chance: number; missed: number };
  realSeconds: number;
}

const share = (parts: Record<string, number>, top = 5) => {
  const total = Object.values(parts).reduce((s, n) => s + n, 0) || 1;
  return Object.fromEntries(Object.entries(parts).sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, n]) => [k, Math.round((n / total) * 1000) / 1000]));
};

/** The row of one run's record. */
export function depthRowOf(meta: { way: Way; archetype: string; cls: string; tier: number; seed: number }, r: RunRecord & Record<string, any>): DepthRow {
  const blank = { ...meta, seconds: 0, deaths: 0, firstDeath: null, killers: [], kills: 0, kpm: 0, bossAt: null, life: 0, livesPerMinute: 0, taken: {}, resisted: 0, dealt: {}, realSeconds: r.realSeconds ?? 0 };
  const tier = r.tiers?.[0];
  if (r.error || !r.end || !tier) return { ...blank, outcome: 'error', error: String(r.error ?? (tier ? 'no end' : 'no tier')).split('\n')[0] };
  const start = tier.start;
  const end = tier.outcome ? tier.end : (r.end.time ?? start);
  const seconds = Math.max(0, end - start);
  const deaths = (r.probe?.deaths ?? []).filter((d: any) => d.t >= start - 1);
  // The probe keeps more of an act than summary.ts types: its elements by what she took (balanceProbe.ts ProbeAct).
  const acts = ((r.probe?.acts ?? []) as any[]).filter((a) => a && a.end >= start);
  const dealt: Record<string, number> = {};
  const raw: Record<string, number> = {};
  const after: Record<string, number> = {};
  let maxLifeSum = 0;
  let lifeSeconds = 0;
  let damageTaken = 0;
  const rolls = { rolls: 0, chance: 0, misses: 0 };
  for (const a of acts) {
    rolls.rolls += a.hitRolls?.rolls ?? 0;
    rolls.chance += a.hitRolls?.chance ?? 0;
    rolls.misses += a.hitRolls?.misses ?? 0;
    for (const [source, d] of Object.entries(a.dealt ?? {}) as [string, { damage: number }][]) dealt[source] = (dealt[source] ?? 0) + d.damage;
    for (const [element, e] of Object.entries(a.elements ?? {}) as [string, { raw: number; dealt: number }][]) {
      raw[element] = (raw[element] ?? 0) + e.raw;
      after[element] = (after[element] ?? 0) + e.dealt;
    }
    maxLifeSum += a.maxLifeSum ?? 0;
    lifeSeconds += a.seconds ?? 0;
    damageTaken += a.damageTaken ?? 0;
  }
  const life = lifeSeconds ? maxLifeSum / lifeSeconds : 0;
  const rawAll = Object.values(raw).reduce((s, n) => s + n, 0);
  const afterAll = Object.values(after).reduce((s, n) => s + n, 0);
  // The tier's 10 minutes running out ends it on the game-over screen as a death does (Game.ts die(timeUp)), alive.
  const last = deaths[deaths.length - 1];
  const timeUp = tier.outcome === 'died' && seconds >= TIER_SECONDS - 2 && !(last && last.t >= end - 2);
  const outcome = tier.outcome === 'cleared' ? 'cleared' : timeUp || tier.outcome === 'over' || r.end.reason === 'tier limit' ? 'over' : 'died';
  return {
    ...blank,
    outcome,
    seconds: Math.round(seconds),
    deaths: Math.max(deaths.length, outcome === 'died' ? 1 : 0),
    firstDeath: deaths.length ? Math.max(0, Math.round(deaths[0].t - start)) : null,
    killers: deaths.map((d: any) => ({ who: d.cause?.who ?? d.killer, what: d.cause?.what ?? null, element: d.cause?.element ?? 'unknown', rank: d.cause?.rank ?? null, oneShot: !!d.cause?.oneShot })),
    kills: tier.kills ?? 0,
    kpm: seconds > 0 ? Math.round(((tier.kills ?? 0) / seconds) * 60) : 0,
    bossAt: (tier as { pace?: { bossAt: number | null } }).pace?.bossAt ?? null,
    life: Math.round(life),
    livesPerMinute: life && seconds ? Math.round((damageTaken / life / (seconds / 60)) * 100) / 100 : 0,
    taken: share(after, 6),
    resisted: rawAll ? Math.round((1 - afterAll / rawAll) * 1000) / 1000 : 0,
    dealt: share(dealt),
    ...(rolls.rolls > 0 && { hitRolls: { rolls: rolls.rolls, chance: Math.round((rolls.chance / rolls.rolls) * 1000) / 1000, missed: Math.round((rolls.misses / rolls.rolls) * 1000) / 1000 } }),
  };
}

export const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** One build at one tier, one way, over its seeds. */
export interface DepthCell {
  runs: number;
  errors: number;
  cleared: number;
  /** Cleared with no death: what a hero without Resurrects does. */
  clean: number;
  /** Median minutes to clear, of the runs that cleared. */
  clearMinutes: number | null;
  deaths: number;
  /** Her kills over its runs, for deaths per 1,000 kills (HOR-5084's scorecard). */
  kills: number;
  /** Median seconds into the tier of her first death, of the runs she died in, and the runs she never did. */
  firstDeath: number | null;
  survived: number;
  kpm: number | null;
  /** The least and most kills a minute of its runs: the seeds' spread. */
  kpmRange: [number, number] | null;
  /** Her deaths' killers, "who (element)" by count, the top three. */
  killers: [string, number][];
  /** Lives lost a minute and the share her resistances took, medians. */
  livesPerMinute: number | null;
  resisted: number | null;
  /** What dealt her damage, the median run's top sources. */
  dealt: Record<string, number>;
}

export function depthCell(rows: DepthRow[]): DepthCell {
  const ok = rows.filter((r) => r.outcome !== 'error');
  const cleared = ok.filter((r) => r.outcome === 'cleared');
  const died = ok.filter((r) => r.firstDeath !== null);
  const killers = new Map<string, number>();
  for (const r of ok) for (const k of r.killers) killers.set(`${k.who} (${k.element})`, (killers.get(`${k.who} (${k.element})`) ?? 0) + 1);
  const mid = [...ok].sort((a, b) => a.kpm - b.kpm)[ok.length >> 1];
  const round = (x: number | null, p = 1) => (x === null ? null : Math.round(x * 10 ** p) / 10 ** p);
  return {
    runs: rows.length,
    errors: rows.length - ok.length,
    cleared: cleared.length,
    clean: cleared.filter((r) => r.deaths === 0).length,
    clearMinutes: round(median(cleared.map((r) => r.seconds / 60)), 2),
    deaths: ok.reduce((s, r) => s + r.deaths, 0),
    kills: ok.reduce((s, r) => s + r.kills, 0),
    firstDeath: median(died.map((r) => r.firstDeath!)),
    survived: ok.length - died.length,
    kpm: median(ok.map((r) => r.kpm)),
    kpmRange: ok.length ? [Math.min(...ok.map((r) => r.kpm)), Math.max(...ok.map((r) => r.kpm))] : null,
    killers: [...killers].sort((a, b) => b[1] - a[1]).slice(0, 3),
    livesPerMinute: round(median(ok.map((r) => r.livesPerMinute)), 2),
    resisted: round(median(ok.map((r) => r.resisted)), 3),
    dealt: mid?.dealt ?? {},
  };
}

/**
 * A build's depth, one way, each the deepest tier of those played that most of its runs reach, every tier above it
 * too: `depth` clears it within its 10 minutes (Resurrects and all), `cleanDepth` clears it with no death (a hero with
 * none), `standDepth` lives through it with no death, cleared or not (survival alone: its kill speed left out).
 */
export interface DepthBuildSummary {
  way: Way;
  archetype: string;
  cls: string;
  cells: Record<number, DepthCell>;
  depth: number;
  cleanDepth: number;
  standDepth: number;
  /**
   * What stops a hero without Resurrects (HOR-5084): the first tier played that most runs don't clear with no death,
   * and why, 'deaths' where most of its runs died at least once, else 'timer' (alive, not cleared in its 10 minutes);
   * null where every tier played was cleared clean.
   */
  wall: { tier: number; by: 'deaths' | 'timer' } | null;
  /** Kills a minute over SCORE_KILLS' tiers (the geometric mean of each tier's kpm), and deaths per 1,000 kills over SCORE_DEATHS'. */
  scoreKpm: number | null;
  deathsPer1k: number | null;
}

/** One build in the arena at one tier (tests/depthArenaRun.test.ts): its kills and boss damage a second. */
export interface ArenaRow {
  archetype: string;
  cls: string;
  tier: number;
  kills: number;
  boss: number;
}

/** Each build's arena kills over its tiers (the geometric mean), ×the median build's: null without an arena read. */
export function arenaKills(arena: ArenaRow[] | undefined): Map<string, number> {
  const out = new Map<string, number>();
  if (!arena?.length) return out;
  const mean = new Map<string, number>();
  for (const key of new Set(arena.map((r) => `${r.cls} ${r.archetype}`))) {
    const ks = arena.filter((r) => `${r.cls} ${r.archetype}` === key && r.kills > 0).map((r) => r.kills);
    if (ks.length) mean.set(key, Math.exp(ks.reduce((n, k) => n + Math.log(k), 0) / ks.length));
  }
  const mid = median([...mean.values()]);
  for (const [key, k] of mean) if (mid) out.set(key, k / mid);
  return out;
}

/** The scorecard's tiers (HOR-4942's target: T10-60 for kills; deaths from T30, where the tiers start to bite). */
export const SCORE_KILLS = [10, 30, 60];
export const SCORE_DEATHS = [30, 60, 100];

type Depths = 'depth' | 'cleanDepth' | 'standDepth';

export interface DepthSummary {
  commit: string;
  made: string;
  level: number;
  revives: number;
  tiers: number[];
  /** The variant played (depth.ts --variant), and its change. */
  variant?: string;
  /** Whether the melee weapon builds waded into the pack (HOR-5084, depth.ts --wade); unset in a report from before it. */
  wade?: boolean;
  /** The arena's read beside the bot's (depth.ts --arena, tests/depthArenaRun.test.ts): each build's kills a second by tier. */
  arena?: ArenaRow[];
  builds: DepthBuildSummary[];
  /** Each way and tier: the median build's kills a minute; each way: the median build's depths and scorecard. */
  medians: Record<Way, { kpm: Record<number, number | null>; scoreKpm: number | null; deathsPer1k: number | null } & Record<Depths, number | null>>;
}

const most = (n: number, of: number) => of > 0 && n * 2 >= of;

export function summarizeDepth(rows: DepthRow[], meta: { commit: string; made: string; level: number; revives: number; tiers: number[]; variant?: string; wade?: boolean; arena?: ArenaRow[] }): DepthSummary {
  const builds: DepthBuildSummary[] = [];
  const keys = [...new Set(rows.map((r) => `${r.way} ${r.cls} ${r.archetype}`))];
  for (const key of keys) {
    const [way, cls, archetype] = key.split(' ') as [Way, string, string];
    const cells: Record<number, DepthCell> = {};
    for (const tier of meta.tiers) {
      const at = rows.filter((r) => r.way === way && r.cls === cls && r.archetype === archetype && r.tier === tier);
      if (at.length) cells[tier] = depthCell(at);
    }
    // The deepest tier cleared in most runs, below which every tier played was too (a lucky deep clear past a wall isn't depth).
    const reach = (ok: (c: DepthCell) => boolean) => {
      let deepest = 0;
      for (const tier of meta.tiers) {
        const c = cells[tier];
        if (!c) continue;
        if (!ok(c)) break;
        deepest = tier;
      }
      return deepest;
    };
    let wall: DepthBuildSummary['wall'] = null;
    for (const tier of meta.tiers) {
      const c = cells[tier];
      if (!c || most(c.clean, c.runs - c.errors)) continue;
      wall = { tier, by: most(c.runs - c.errors - c.survived, c.runs - c.errors) ? 'deaths' : 'timer' };
      break;
    }
    const kpms = SCORE_KILLS.flatMap((t) => (cells[t]?.kpm ? [cells[t].kpm!] : []));
    const deathCells = SCORE_DEATHS.flatMap((t) => (cells[t] ? [cells[t]] : []));
    const deathKills = deathCells.reduce((n, c) => n + c.kills, 0);
    builds.push({
      way,
      archetype,
      cls,
      cells,
      depth: reach((c) => most(c.cleared, c.runs - c.errors)),
      cleanDepth: reach((c) => most(c.clean, c.runs - c.errors)),
      standDepth: reach((c) => most(c.survived, c.runs - c.errors)),
      wall,
      scoreKpm: kpms.length ? Math.round(Math.exp(kpms.reduce((n, k) => n + Math.log(k), 0) / kpms.length)) : null,
      deathsPer1k: deathKills > 0 ? Math.round((deathCells.reduce((n, c) => n + c.deaths, 0) / deathKills) * 10000) / 10 : null,
    });
  }
  const medians = {} as DepthSummary['medians'];
  for (const way of ['on', 'off'] as Way[]) {
    const at = builds.filter((b) => b.way === way);
    if (!at.length) continue;
    medians[way] = {
      kpm: Object.fromEntries(meta.tiers.map((t) => [t, median(at.flatMap((b) => (b.cells[t]?.kpm !== null && b.cells[t] ? [b.cells[t].kpm!] : [])))])),
      depth: median(at.map((b) => b.depth)),
      cleanDepth: median(at.map((b) => b.cleanDepth)),
      standDepth: median(at.map((b) => b.standDepth)),
      scoreKpm: median(at.flatMap((b) => (b.scoreKpm === null ? [] : [b.scoreKpm]))),
      deathsPer1k: median(at.flatMap((b) => (b.deathsPer1k === null ? [] : [b.deathsPer1k]))),
    };
  }
  return { ...meta, builds, medians };
}

/** Under this share of the median build is an outlier the ticket names a cause for (HOR-4942's band, 0.75-1.33×). */
export const LOW = 0.75;
export const HIGH = 1.33;

const x = (n: number | null | undefined, of: number | null | undefined) => (n === null || n === undefined || !of ? null : n / of);
const fx = (v: number | null) => (v === null ? '–' : `${v.toFixed(2)}×${v < LOW ? ' ⚠' : v > HIGH ? ' ▲' : ''}`);
const f = (v: number | null | undefined, p = 0) => (v === null || v === undefined ? '–' : v.toFixed(p));

/** A build in HOR-4942's band: kills at least LOW× the median build, and deaths per 1,000 kills at most HIGH× its. */
export function viable(b: DepthBuildSummary, m: DepthSummary['medians'][Way]) {
  const k = x(b.scoreKpm, m.scoreKpm);
  const d = b.deathsPer1k === null || !m.deathsPer1k ? null : b.deathsPer1k / m.deathsPer1k;
  return { kills: k, deaths: d, ok: k !== null && k >= LOW && (d === null || d <= HIGH) };
}

/**
 * The scorecard (HOR-5084): each build's kills a minute over SCORE_KILLS' tiers and deaths per 1,000 kills over
 * SCORE_DEATHS', each ×the median build, the wall that stops a hero without Resurrects, and per class the builds in
 * HOR-4942's band (kills at least LOW×, deaths at most HIGH×): the owner's target is two a class.
 */
function scorecard(s: DepthSummary, name: (b: { archetype: string }) => string, ways: Way[]) {
  const out: string[] = [];
  const arena = arenaKills(s.arena);
  for (const w of ways) {
    const m = s.medians[w];
    const at = s.builds.filter((b) => b.way === w);
    out.push(
      `## Scorecard, ${w}`,
      '',
      `Kills a minute over T${SCORE_KILLS.join('/')} (geometric mean) and deaths per 1,000 kills over T${SCORE_DEATHS.join('/')}, ×the median build (${f(m.scoreKpm)} and ${f(m.deathsPer1k, 1)}). In band: kills at least ${LOW}×, deaths at most ${HIGH}×. Wall: the first tier a hero without Resurrects fails, by deaths or by the timer.`,
      '',
      ...(arena.size ? [`Arena: the same builds' kills in the arena at T${[...new Set(s.arena!.map((r) => r.tier))].join('/')}, exact and with no bot (geometric mean, ×the median build); "In band, arena" reads kills from it, deaths from the bot.`, ''] : []),
      `| Build | Class | Kills | Deaths/1k | Wall | In band |${arena.size ? ' Arena kills | In band, arena |' : ''}`,
      `| -- | -- | --: | --: | -- | -- |${arena.size ? ' --: | -- |' : ''}`,
    );
    for (const b of at) {
      const v = viable(b, m);
      const ak = arena.get(`${b.cls} ${b.archetype}`) ?? null;
      const arenaOk = ak !== null && ak >= LOW && (v.deaths === null || v.deaths <= HIGH);
      out.push(`| ${name(b)} | ${b.cls} | ${fx(v.kills)} | ${b.deathsPer1k === null ? '–' : `${f(b.deathsPer1k, 1)} (${v.deaths === null ? '–' : `${v.deaths.toFixed(2)}×${v.deaths > HIGH ? ' ⚠' : ''}`})`} | ${b.wall ? `T${b.wall.tier} ${b.wall.by}` : '–'} | ${v.ok ? 'yes' : 'no'} |${arena.size ? ` ${fx(ak)} | ${arenaOk ? 'yes' : 'no'} |` : ''}`);
    }
    out.push('', '| Class | Builds in band | Of |', '| -- | --: | --: |');
    for (const cls of [...new Set(at.map((b) => b.cls))]) {
      const mine = at.filter((b) => b.cls === cls);
      const ok = mine.filter((b) => viable(b, m).ok);
      out.push(`| ${cls} | ${ok.length}${ok.length ? ` (${ok.map(name).join(', ')})` : ''} | ${mine.length} |`);
    }
    out.push('');
  }
  return out;
}

/** The report: depth by build both ways, kills a minute by tier, and each tier's runs. */
export function depthReport(s: DepthSummary, names: Record<string, string> = {}) {
  const name = (b: { archetype: string }) => names[b.archetype] ?? b.archetype;
  const ways = (['off', 'on'] as Way[]).filter((w) => s.medians[w]);
  const out = [
    '# Terror depth test',
    '',
    `Written by \`node tools/harness/depth.ts\` (HOR-4942) on ${s.commit}, ${s.made.slice(0, 10)}: every archetype of the ladder on its class's fixed Terror hero, level ${s.level}, the ladder's Terror kit, ${s.revives} Resurrects, the bot playing one tier (Act I, III or V by seed) until its boss falls or its 10 minutes run out. "off" is the game without Terror's class shares (gone since HOR-4942), "on" an older run's with them. ${s.variant ? `Every build with one change, ${s.variant}. ` : ''}Each depth is the deepest tier played that most runs reach, every tier above it too: Clear, cleared in its 10 minutes (Resurrects and all); Clean, cleared with no death; Stand, lived through with no death, cleared or not. ⚠ under ${LOW}× the median build, ▲ over ${HIGH}×.`,
    '',
    ...(s.wade ? ['The melee weapon builds wade into the pack while their life holds (HOR-5084, depth.ts --wade).', ''] : []),
    ...scorecard(s, name, ways),
    '## Depth',
    '',
    `| Build | Class | ${ways.map((w) => `Clear ${w} | Clean ${w} | Stand ${w} | ×median`).join(' | ')} |`,
    `| -- | -- | ${ways.map(() => '--: | --: | --: | --:').join(' | ')} |`,
  ];
  const first = s.builds.filter((b) => b.way === ways[0]);
  for (const b of first) {
    const cols = ways.map((w) => {
      const m = s.builds.find((o) => o.way === w && o.archetype === b.archetype && o.cls === b.cls);
      return m ? `${m.depth} | ${m.cleanDepth} | ${m.standDepth} | ${fx(x(m.standDepth, s.medians[w].standDepth))}` : '– | – | – | –';
    });
    out.push(`| ${name(b)} | ${b.cls} | ${cols.join(' | ')} |`);
  }
  out.push(`| **Median** | | ${ways.map((w) => `${f(s.medians[w].depth)} | ${f(s.medians[w].cleanDepth)} | ${f(s.medians[w].standDepth)} | |`).join(' ')}`, '');
  for (const w of ways) {
    out.push(`## Kills a minute, ${w}`, '', 'Each tier: the median run, its seeds\' least and most, and ×the median build.', '', `| Build | Class | ${s.tiers.map((t) => `T${t} | ×`).join(' | ')} |`, `| -- | -- | ${s.tiers.map(() => '--: | --:').join(' | ')} |`);
    for (const b of s.builds.filter((o) => o.way === w)) {
      out.push(`| ${name(b)} | ${b.cls} | ${s.tiers.map((t) => `${f(b.cells[t]?.kpm)}${b.cells[t]?.kpmRange ? ` (${b.cells[t].kpmRange![0]}-${b.cells[t].kpmRange![1]})` : ''} | ${fx(x(b.cells[t]?.kpm, s.medians[w].kpm[t]))}`).join(' | ')} |`);
    }
    out.push(`| **Median** | | ${s.tiers.map((t) => `${f(s.medians[w].kpm[t])} | `).join('| ')}|`, '');
  }
  for (const w of ways) {
    for (const t of s.tiers) {
      out.push(`## Tier ${t}, ${w}`, '', '| Build | Class | Cleared | Clean | Clear min | Deaths | First death s | Survived | Lives lost/min | Resisted | Killers | Top damage |', '| -- | -- | --: | --: | --: | --: | --: | --: | --: | --: | -- | -- |');
      for (const b of s.builds.filter((o) => o.way === w && o.cells[t])) {
        const c = b.cells[t];
        const ran = c.runs - c.errors;
        out.push(
          `| ${name(b)} | ${b.cls} | ${c.cleared}/${ran}${c.errors ? ` (${c.errors} err)` : ''} | ${c.clean}/${ran} | ${f(c.clearMinutes, 1)} | ${c.deaths} | ${f(c.firstDeath)} | ${c.survived}/${ran} | ${f(c.livesPerMinute, 2)} | ${c.resisted === null ? '–' : `${Math.round(c.resisted * 100)}%`} | ${c.killers.map(([k, n]) => `${k} ${n}`).join(', ') || '–'} | ${Object.entries(c.dealt).slice(0, 3).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ')} |`,
        );
      }
      out.push('');
    }
  }
  return out.join('\n');
}
