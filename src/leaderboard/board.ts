// The leaderboard's index (HOR-2716): every stored run's summary, slim, and the boards, tiers, players and statistics
// the API answers from them (server/leaderboard.ts). Pure: the store (server/leaderboardStore.ts) feeds it the runs as
// it reads its file and as they come.
//
// Storage revised 24 Oct (docs/design/2026-10-24-leaderboards.md#storage-revised-24-oct):
//  - Retention: a run keeps its whole record only while it's among the first 100 of its board, overall or for its
//    class, shown with flagged runs, without them or flagged alone (`kept`). One that falls out never comes back (a
//    new run only pushes the others down), so its record goes and its summary stays (`retain`, the ids it gives up).
//  - The summary: what the boards, tiers, players and statistics read, and nothing else, its strings shared (`Pool`),
//    its times in whole seconds and tenths. Names (a skill's, a unique's base, a merc's type) live once in `names`.
//  - The roll-up: a summary past ROLL_DAYS that isn't kept goes into its day's totals for its board and class (`rollUp`),
//    which the statistics' counts, furthest tiers and days read with the summaries.
//
// Verified climbs (HOR-3060, docs/design/2026-10-25-verified-climbs.md): a tier run whose chain doesn't earn its tier is
// unverified (Summary.uv, its reasons): never on the main board, the tiers or the statistics, which read the runs that
// count as they read the unflagged, but on its board's unverified list (BoardResponse.unverified) with why, and on its
// player's page. The heroes' chain heads and each player's furthest verified tier are `chains` (chains.ts).
//
// Hardcore (HOR-3540): its runs are on its own boards (`hc-normal`... `hc-tier-N`, record.ts boardKey), with the same
// clear times, rules and checks, and nothing crosses: its heroes' climbs are `hcChains`, apart from Softcore's, and the
// tiers, a player's page and the statistics read one mode's runs (Softcore's by default, as they always did). Its heroes'
// lives (life.ts) are `lives`, which the Hardcore ladder ranks (`ladder`).
//
// A name search (HOR-4132, `find`): each mode's players, one entry each (`Named`), kept up to date as runs are added
// and removed, so a search reads the players, never the runs; name.ts findPlayers' match over them.
//
// The old service kept its runs in a database from HOR-4117 till it was retired (19 Dec 2026), which answered what
// the index answers (`RunIndex`): this index is the tests'.
import type { BoardResponse, BoardRow, FindResponse, FlaggedFilter, FoundPlayer, LadderResponse, LadderRow, ModMedians, ModOptionStat, ModSkillStat, PlayerResponse, ShareRow, StatsResponse, StoredRun, TiersResponse } from './api.ts';
import { BAND_MIN_RUNS, BAND_TIERS, Chains, paceOf, whyBits, whyList, type Band } from './chains.ts';
import { ladderOrder, Lives, type LifeState } from './life.ts';
import { findPlayers } from './name.ts';
import { boardKey, FINALE_ACT_NAME, FLAGS, HC_PREFIX, hcBoard, plainBoard, tierOfKey, UBER_ACTS, type Flag, type TierAct } from './record.ts';
import { CLASSES, DIFFICULTIES, SKILL_MOD_NAMES, type LbClass, type LbMercType } from './rules.ts';

/** The board's first rows a run keeps its record in. */
export const BOARD_LIMIT = 100;
/** A summary that isn't kept rolls into its day's totals once it's this old. */
export const ROLL_DAYS = 90;
/** Times are kept as whole seconds since this (2026-01-01), small enough to stay small integers. */
export const EPOCH = Date.UTC(2026, 0, 1) / 1000;
/** What a ranking takes: the API's flagged filters (`hide` the runs that count: unflagged and verified), or the unverified. */
export type Filter = FlaggedFilter | 'unverified';
export const FILTERS: Filter[] = ['show', 'hide', 'only', 'unverified'];
/** A skill modifier's median on a board is read only from this many of its runs there (HOR-3048, the owner's 20). */
export const MOD_MIN_RUNS = 20;
/** An option picked by under this share of the runs that hold its skill is rarely picked (HOR-3048). */
export const MOD_RARE = 0.15;
/** An option this much slower than its skill's other runs (or this much lower a tier) is well behind them (HOR-3048). */
export const MOD_BEHIND = 0.15;

/**
 * A player as a name search reads her (HOR-4132), in one mode: her latest named run's name and its end, her runs with
 * each class, her highest level, her runs and her latest run's end (seconds since EPOCH). Unflagged runs only.
 */
interface Named {
  player: string;
  name: string | null;
  nameAt: number;
  classes: Map<LbClass, number>;
  level: number;
  runs: number;
  last: number;
}

/** A string kept once, however many summaries hold it. */
export class Pool {
  private strings = new Map<string, string>();
  get(s: string): string {
    let held = this.strings.get(s);
    if (held === undefined) this.strings.set(s, (held = s));
    return held;
  }
}

/** What the index keeps of a run: about 0.25-0.3 KB of heap. */
export interface Summary {
  id: string;
  player: string;
  name: string | null;
  class: LbClass;
  level: number;
  /** Tenths of a second. */
  time10: number;
  /** Seconds since EPOCH: as the boss fell (the player's clock), and as the service took it. */
  ended: number;
  received: number;
  board: string;
  /** The tier, or 0. */
  tier: number;
  /** FLAGS as bits. */
  flags: number;
  /** 1 continued, 2 the glow, 4 a replay. */
  marks: number;
  /** A tier's act: 1-5, 6 the Moo Moo Farm, 0 none. */
  act: number;
  /**
   * Her skills with their levels, her passives, her uniques and her skill modifiers (HOR-3048), as the index's
   * dictionary numbers them, packed into one string (a character a number: the count, then each), shared by every run
   * with the same build.
   */
  build: string;
  merc: LbMercType | null;
  /** Why it's unverified (HOR-3060, chains.ts whyBits), 0 for a run that counts. */
  uv: number;
  /** Its damage a second and kills a minute (chains.ts paceOf, whole), 0 where it can't tell: the class's band. */
  dp: number;
  kp: number;
}

/** A day's runs on one board by one class, past ROLL_DAYS: what the statistics still read of them. */
export interface DayTotal {
  day: string;
  board: string;
  class: LbClass;
  runs: number;
  flagged: number;
  /** The furthest tier, of all and of the unflagged. */
  tier: number;
  tierClean: number;
  /** The fastest time (a difficulty's, in tenths), of all and of the unflagged, 0 with none. */
  best: number;
  bestClean: number;
}

const toSeconds = (iso: string) => Math.round(Date.parse(iso) / 1000 - EPOCH);
export const toIso = (seconds: number) => new Date((seconds + EPOCH) * 1000).toISOString();
/** When a summary's run ended, in milliseconds (the player's clock): the clean-up's for a run kept as a summary alone. */
export const endedMs = (s: Pick<Summary, 'ended'>) => (s.ended + EPOCH) * 1000;
/** As the service took it, in ms. */
export const receivedMs = (s: Pick<Summary, 'received'>) => (s.received + EPOCH) * 1000;
export const dayOf = (seconds: number) => toIso(seconds).slice(0, 10);
export const flagBits = (flags: readonly Flag[]) => flags.reduce((n, f) => n | (1 << FLAGS.indexOf(f)), 0);
export const flagList = (bits: number): Flag[] => FLAGS.filter((_, i) => bits & (1 << i));
// A tier's act as the store keeps it: 1-5, the farm 6, the Pandemonium levels 7 to 9 (HOR-6176) and Uber Tristram 10
// (HOR-6185).
const UBER_CODE = 7;
export const FINALE_CODE = 10;
const ACT_CODE = (act: TierAct | undefined) =>
  act === 'cows' ? 6 : act === FINALE_ACT_NAME ? FINALE_CODE : typeof act === 'string' ? UBER_CODE + UBER_ACTS.indexOf(act) : (act ?? 0);
const actOf = (code: number): TierAct | undefined =>
  code === 6 ? 'cows' : code === FINALE_CODE ? FINALE_ACT_NAME : code >= UBER_CODE ? UBER_ACTS[code - UBER_CODE] : code || undefined;

/** The names a summary's ids stand for, learned from the records the index sees (and kept in the store's file). */
export interface Names {
  skills: Record<string, string>;
  passives: Record<string, string>;
  /** A unique's base, by its name. */
  uniques: Record<string, string>;
  mercs: Record<string, string>;
}

/**
 * A summary's build, unpacked: [skill, level] pairs, passives, uniques and [skill or passive, option] pairs (HOR-3048),
 * as dictionary numbers.
 */
export interface BuildCodes {
  skills: number[];
  passives: number[];
  uniques: number[];
  mods: number[];
}

/**
 * A build packed into a string: a character a number (each under 65,536), the count before each list. A summary from
 * before HOR-3048 ends after its uniques: it has no modifiers.
 */
export function packBuild(b: BuildCodes): string {
  const mods = b.mods.length ? [b.mods.length / 2, ...b.mods] : [];
  return String.fromCharCode(b.skills.length / 2, ...b.skills, b.passives.length, ...b.passives, b.uniques.length, ...b.uniques, ...mods);
}

export function unpackBuild(build: string): BuildCodes {
  const codes: number[] = [];
  for (let i = 0; i < build.length; i++) codes.push(build.charCodeAt(i));
  let at = 0;
  const take = (n: number) => codes.slice(at, (at += n));
  const skills = take(1)[0] ?? 0;
  const s = take(skills * 2);
  const p = take(take(1)[0] ?? 0);
  const u = take(take(1)[0] ?? 0);
  const m = take((take(1)[0] ?? 0) * 2);
  return { skills: s, passives: p, uniques: u, mods: m };
}

/** A summary as the store's file keeps it (about 200 bytes): its build as dictionary numbers. */
export interface SummaryLine {
  id: string;
  p: string;
  n?: string;
  c: LbClass;
  l: number;
  t: number;
  e: number;
  r: number;
  b: string;
  f?: number;
  o?: number;
  a?: number;
  s?: number[];
  ps?: number[];
  u?: number[];
  /** Her skill modifiers (HOR-3048): [skill or passive, option] pairs. */
  md?: number[];
  m?: LbMercType;
  /**
   * Why it's unverified (HOR-3060), as bits; its damage a second and kills a minute (`km`). A summary from before has
   * none. `kp` is the kills a minute summaries kept before HOR-4168: a tier's, over the hero's whole clock, is read as
   * none (a difficulty's read as they were).
   */
  uv?: number;
  dp?: number;
  km?: number;
  kp?: number;
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isCodes = (v: unknown, below: number): v is number[] => v === undefined || (Array.isArray(v) && v.length <= 64 && v.every((x) => isInt(x) && x >= 0 && x < below));

/** Faster first; then the lower level (she did it with less); then the one that came first. */
export function compareRuns(a: Summary, b: Summary) {
  return a.time10 - b.time10 || a.level - b.level || a.received - b.received || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export const passes = (s: { flags: number; uv: number }, filter: Filter) =>
  filter === 'show' ? true : filter === 'hide' ? s.flags === 0 && s.uv === 0 : filter === 'only' ? s.flags !== 0 : s.flags === 0 && s.uv !== 0;

/** A row's build at a glance (HOR-2716): her skills, the highest first (ties as she took them), at most BUILD_SHOWN. */
export const BUILD_SHOWN = 6;
export function buildAtAGlance(skills: { id: string; name: string; level: number }[]): BoardRow['build'] {
  return skills
    .map((s, i) => ({ ...s, i }))
    .sort((a, b) => b.level - a.level || a.i - b.i)
    .slice(0, BUILD_SHOWN)
    .map(({ id, name, level }) => ({ id, name, level }));
}

export const median = (values: number[]) => {
  if (!values.length) return 0;
  // A typed array's sort is numeric and many times faster than a comparator's on the stats' tens of thousands of runs.
  const sorted = Float64Array.from(values).sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** What the service asks of its runs (HOR-4117): this index, or the old service's database's. */
export interface RunIndex {
  readonly size: number;
  readonly chains: Chains;
  readonly hcChains: Chains;
  readonly lives: Lives;
  has(id: string): boolean;
  get(id: string): Summary | null;
  flagsOf(id: string): Flag[];
  playerRunsOn(player: string, now: number): number;
  band(cls: LbClass, tier: number, hc?: boolean): Band;
  board(key: string, options?: { flagged?: FlaggedFilter; cls?: LbClass | null; limit?: number }): BoardResponse;
  tiers(flagged?: FlaggedFilter, hc?: boolean): TiersResponse;
  player(id: string, hc?: boolean): PlayerResponse;
  find(key: string, hc: boolean): FindResponse;
  ladder(options?: { cls?: LbClass | null; living?: boolean; limit?: number }): LadderResponse;
  stats(options?: { board?: string | null; flagged?: FlaggedFilter; now?: number; hc?: boolean }): StatsResponse;
}

/** A Hardcore hero's row on the ladder (HOR-3540), ranked (`rank` set after) or not. */
export function ladderRow(s: LifeState): LadderRow {
  return { rank: 0, player: s.player, name: s.name, class: s.cls, level: s.level, xp: s.xp, deep: s.deep, ...(s.dead && { dead: s.dead }), ...(s.odd && { odd: true }), ...(s.run && { run: s.run }) };
}

/** Whether a hero ranks on the ladder: one who died ranked stays, in red (her reason is her death). */
export const ladderRanks = (s: Pick<LifeState, 'why' | 'dead'>) => s.why === null || (s.why === 'dead' && !!s.dead);

export class LeaderboardIndex implements RunIndex {
  private runs = new Map<string, Summary>();
  /** Every skill, passive and unique id a summary names, numbered in the order seen (the store's file keeps it). */
  readonly dict: string[] = [];
  private numbered = new Map<string, number>();
  private byBoard = new Map<string, Summary[]>();
  private byPlayer = new Map<string, Summary[]>();
  /** The runs that keep their whole record: in a board's first BOARD_LIMIT, any filter, overall or by class. */
  readonly kept = new Set<string>();
  /** Days past ROLL_DAYS, by `day|board|class`. */
  readonly days = new Map<string, DayTotal>();
  /** Strings shared by the summaries; none (each kept as it comes) for the database's dictionary alone (HOR-4117). */
  readonly pool: Pick<Pool, 'get'>;
  readonly names: Names = { skills: {}, passives: {}, uniques: {}, mercs: {} };
  /** The heroes' chain heads and each player's furthest verified tier with each class (HOR-3060). */
  readonly chains = new Chains();
  /** Hardcore's heroes' chain heads and furthest verified tiers (HOR-3540): apart from Softcore's, so neither caps the other. */
  readonly hcChains = new Chains();
  /** Hardcore's heroes' lives (HOR-3540, life.ts): what the service saw of each, and the ladder's numbers. */
  readonly lives = new Lives();
  /**
   * While stats() runs: each build string it has read, unpacked once. A build is read four or five times a run there
   * (skills, passives, uniques, modifiers, the build sets), and unpacking was a quarter of its time on 117k runs.
   */
  private unpacked: Map<string, BuildCodes> | null = null;

  /** `pooled: false`: no string kept beyond the summary that holds it (the database's index holds no summaries). */
  constructor({ pooled = true }: { pooled?: boolean } = {}) {
    this.pool = pooled ? new Pool() : { get: (s: string) => s };
  }

  get size() {
    return this.runs.size;
  }

  /** `id`'s number in the dictionary, numbered now if it's new (`added` hears of it, for the store's file). */
  code(id: string, added?: (id: string) => void) {
    let n = this.numbered.get(id);
    if (n === undefined) {
      n = this.dict.length;
      this.dict.push(this.pool.get(id));
      this.numbered.set(id, n);
      added?.(id);
    }
    return n;
  }

  /**
   * A run's summary, its strings shared, its names learned, its build's ids numbered (`added` hears of each new one).
   */
  summarize(run: StoredRun, added?: (id: string) => void): Summary {
    const hero = run.hero;
    const names = this.names;
    for (const s of hero.skills) names.skills[s.id] ??= s.name;
    for (const p of hero.passives) names.passives[p.id] ??= p.name;
    for (const g of hero.gear) if (g.item.r === 'u') names.uniques[g.item.n] ??= g.item.b;
    if (run.merc) names.mercs[run.merc.type] ??= run.merc.typeName;
    const code = (id: string) => this.code(id, added);
    const build = packBuild({
      skills: hero.skills.flatMap((s) => [code(s.id), Math.max(0, Math.min(65_535, s.level))]),
      passives: hero.passives.map((p) => code(p.id)),
      uniques: hero.gear.filter((g) => g.item.r === 'u').map((g) => code(g.item.n)),
      mods: [...hero.skills, ...hero.passives].flatMap((s) => (s.mod ? [code(s.id), code(s.mod)] : [])),
    });
    return {
      id: run.runId,
      player: this.pool.get(run.player),
      name: run.name === null ? null : this.pool.get(run.name),
      class: hero.class,
      level: hero.level,
      time10: Math.round(run.time * 10),
      ended: toSeconds(run.endedAt),
      received: toSeconds(run.receivedAt),
      board: this.pool.get(boardKey(run.board, run.mode)),
      tier: run.board.kind === 'tier' ? run.board.tier : 0,
      flags: flagBits(run.flags),
      marks: (run.continued ? 1 : 0) | (hero.glow ? 2 : 0) | (run.replay ? 4 : 0),
      act: ACT_CODE(run.act),
      build: this.pool.get(build),
      merc: run.merc ? (this.pool.get(run.merc.type) as LbMercType) : null,
      uv: whyBits(run.unverified ?? []),
      dp: Math.round(paceOf(run).damage),
      kp: Math.round(paceOf(run).kills),
    };
  }

  /** A summary as the store's file keeps it. */
  summaryLine(s: Summary): SummaryLine {
    const b = unpackBuild(s.build);
    return {
      id: s.id,
      p: s.player,
      ...(s.name !== null && { n: s.name }),
      c: s.class,
      l: s.level,
      t: s.time10,
      e: s.ended,
      r: s.received,
      b: s.board,
      ...(s.flags && { f: s.flags }),
      ...(s.marks && { o: s.marks }),
      ...(s.act && { a: s.act }),
      ...(b.skills.length && { s: b.skills }),
      ...(b.passives.length && { ps: b.passives }),
      ...(b.uniques.length && { u: b.uniques }),
      ...(b.mods.length && { md: b.mods }),
      ...(s.merc && { m: s.merc }),
      ...(s.uv && { uv: s.uv }),
      ...(s.dp && { dp: s.dp }),
      ...(s.kp && { km: s.kp }),
    };
  }

  /** A summary line read back (its build's numbers the dictionary's as the file has grown it), or null. */
  readSummaryLine(raw: Record<string, unknown>): Summary | null {
    const { id, p, n, c, l, t, e, r, b, f = 0, o = 0, a = 0, s, ps, u, md, m, uv = 0, dp = 0 } = raw;
    if (!isStr(id) || !isStr(p) || (n !== undefined && !isStr(n)) || !(CLASSES as readonly unknown[]).includes(c) || !isInt(l) || !isInt(t) || !isInt(e) || !isInt(r) || !isStr(b)) return null;
    const below = this.dict.length;
    const kp = raw.km ?? (tierOfKey(b) > 0 ? 0 : (raw.kp ?? 0));
    if (!isInt(uv) || !isInt(dp) || !isInt(kp)) return null;
    if (!isInt(f) || !isInt(o) || !isInt(a) || !isCodes(s, Math.max(below, 65_536)) || !isCodes(ps, below) || !isCodes(u, below) || !isCodes(md, below) || (m !== undefined && !isStr(m))) return null;
    if (s && (s.length % 2 || s.some((x, i) => i % 2 === 0 && x >= below))) return null;
    if (md && md.length % 2) return null;
    return {
      id,
      player: this.pool.get(p),
      name: n === undefined ? null : this.pool.get(n),
      class: c as LbClass,
      level: l,
      time10: t,
      ended: e,
      received: r,
      board: this.pool.get(b),
      tier: tierOfKey(b),
      flags: f,
      marks: o,
      act: a,
      build: this.pool.get(packBuild({ skills: s ?? [], passives: ps ?? [], uniques: u ?? [], mods: md ?? [] })),
      merc: m === undefined ? null : (this.pool.get(m) as LbMercType),
      uv,
      dp,
      kp,
    };
  }

  /** `s`'s build unpacked, once a stats() call. */
  private codesOf(s: Summary): BuildCodes {
    const memo = this.unpacked;
    if (!memo) return unpackBuild(s.build);
    let codes = memo.get(s.build);
    if (!codes) memo.set(s.build, (codes = unpackBuild(s.build)));
    return codes;
  }

  /** A summary's skills, with their names and levels. */
  skillsOf(s: Summary) {
    const { skills } = this.codesOf(s);
    const out: { id: string; name: string; level: number }[] = [];
    for (let i = 0; i < skills.length; i += 2) {
      const id = this.dict[skills[i]] ?? '';
      out.push({ id, name: this.names.skills[id] ?? id, level: skills[i + 1] });
    }
    return out;
  }

  passivesOf(s: Summary) {
    return this.codesOf(s).passives.map((n) => this.dict[n] ?? '');
  }

  uniquesOf(s: Summary) {
    return this.codesOf(s).uniques.map((n) => this.dict[n] ?? '');
  }

  /** A summary's skill modifiers (HOR-3048): the option on, by skill or passive id. */
  modsOf(s: Summary) {
    const { mods } = this.codesOf(s);
    const out = new Map<string, string>();
    for (let i = 0; i < mods.length; i += 2) out.set(this.dict[mods[i]] ?? '', this.dict[mods[i + 1]] ?? '');
    return out;
  }

  has(id: string) {
    return this.runs.has(id);
  }

  get(id: string) {
    return this.runs.get(id) ?? null;
  }

  /** Her flags, by id. */
  flagsOf(id: string): Flag[] {
    const s = this.runs.get(id);
    return s ? flagList(s.flags) : [];
  }

  /** Adds a summary (`full`: its record is there to keep); false when its id is in already. */
  add(s: Summary, full = true) {
    if (this.runs.has(s.id)) return false;
    this.runs.set(s.id, s);
    for (const [map, key] of [
      [this.byBoard, s.board],
      [this.byPlayer, s.player],
    ] as const) {
      const list = map.get(key);
      if (list) list.push(s);
      else map.set(key, [s]);
    }
    if (full) this.kept.add(s.id);
    this.name(s);
    // A tier that counts is the player's to carry a claim on from (HOR-3060): every run stored before the chain counts.
    if (s.tier && !s.flags && !s.uv) this.chainsOf(s.board).learn(s.player, s.class, s.tier);
    return true;
  }

  /** The heroes' chains a board's runs walk: Hardcore's own, or Softcore's (HOR-3540). */
  chainsOf(board: string) {
    return hcBoard(board) ? this.hcChains : this.chains;
  }

  /** A day's totals read back from the store's file. */
  addDay(d: DayTotal) {
    const key = `${d.day}|${d.board}|${d.class}`;
    const held = this.days.get(key);
    if (!held) return void this.days.set(key, d);
    held.runs += d.runs;
    held.flagged += d.flagged;
    held.tier = Math.max(held.tier, d.tier);
    held.tierClean = Math.max(held.tierClean, d.tierClean);
    for (const k of ['best', 'bestClean'] as const) held[k] = held[k] && d[k] ? Math.min(held[k], d[k]) : held[k] || d[k];
  }

  /** The best run of each player with each class on `key`'s board under `flagged` (of `runs`), fastest first. */
  private ranked(key: string, flagged: Filter, cls: LbClass | null = null, runs: Summary[] = this.byBoard.get(key) ?? []) {
    const best = new Map<string, Summary>();
    for (const s of runs) {
      if (!passes(s, flagged) || (cls && s.class !== cls)) continue;
      const who = `${s.player}/${s.class}`;
      const held = best.get(who);
      if (!held || compareRuns(s, held) < 0) best.set(who, s);
    }
    return [...best.values()].sort(compareRuns);
  }

  /**
   * Which of `key`'s board's runs keep their records: the first BOARD_LIMIT under each filter, overall and for each
   * class. Gives back the ids that fell out (their records go; their summaries stay). A run already without its record
   * stays without: one that falls out never comes back (a new run only pushes the others down, or takes its player's
   * own row), so only the kept runs are ranked, a few thousand at most however long the board.
   */
  retain(key: string): string[] {
    const keep = new Set<string>();
    const candidates = (this.byBoard.get(key) ?? []).filter((s) => this.kept.has(s.id));
    for (const flagged of FILTERS) {
      const ranked = this.ranked(key, flagged, null, candidates);
      for (const s of ranked.slice(0, BOARD_LIMIT)) keep.add(s.id);
      const perClass = new Map<LbClass, number>();
      for (const s of ranked) {
        const n = perClass.get(s.class) ?? 0;
        if (n < BOARD_LIMIT) keep.add(s.id);
        perClass.set(s.class, n + 1);
      }
    }
    const dropped: string[] = [];
    for (const s of this.byBoard.get(key) ?? []) {
      if (this.kept.has(s.id) && !keep.has(s.id)) {
        this.kept.delete(s.id);
        dropped.push(s.id);
      }
    }
    return dropped;
  }

  /** Every board's retain: the ids that fell out. */
  retainAll(): string[] {
    return [...this.byBoard.keys()].flatMap((key) => this.retain(key));
  }

  /** Rolls each summary past ROLL_DAYS that isn't kept into its day's totals (`now` in ms); how many went. */
  rollUp(now: number): number {
    const cutoff = now / 1000 - EPOCH - ROLL_DAYS * 86_400;
    let rolled = 0;
    for (const s of this.runs.values()) {
      if (s.received >= cutoff || this.kept.has(s.id)) continue;
      const clean = s.flags === 0 && s.uv === 0;
      const time = s.tier ? 0 : s.time10;
      this.addDay({ day: dayOf(s.received), board: s.board, class: s.class, runs: 1, flagged: clean ? 0 : 1, tier: s.tier, tierClean: clean ? s.tier : 0, best: time, bestClean: clean ? time : 0 });
      this.runs.delete(s.id);
      rolled++;
    }
    if (rolled) this.dropGone();
    return rolled;
  }

  /**
   * The Terror boards wiped (HOR-3096, the owner's removal tool's --board tier, as the waves release went
   * live): every tier run (the Cow tier's too), the tiers' day totals, and every hero's chain and furthest tier (HOR-3060),
   * so every climb starts again. The difficulties' runs and days stay, and Hardcore's every board, chain and life
   * (HOR-3540): its tiers are `hc-tier-N`. Gives back what went.
   */
  wipeTiers(): { runs: string[]; days: number; chains: number } {
    // Counted first: a player left with no runs has hers forgotten as they go (remove).
    const chains = this.chains.size;
    const runs = this.remove([...this.runs.values()].filter((s) => s.board.startsWith('tier-')).map((s) => s.id));
    let days = 0;
    for (const [key, day] of this.days) {
      if (!day.board.startsWith('tier-')) continue;
      this.days.delete(key);
      days++;
    }
    this.chains.clear();
    return { runs, days, chains };
  }

  /**
   * Removes runs by id, their summaries and their records' place among the kept, on a player's request (the old
   * service's removal tool). A day's totals hold no player and stay. Gives back the ids it held.
   */
  remove(ids: Iterable<string>): string[] {
    const gone: string[] = [];
    const players = new Set<string>();
    for (const id of ids) {
      const s = this.runs.get(id);
      if (!s) continue;
      this.runs.delete(id);
      this.kept.delete(id);
      players.add(s.player);
      gone.push(id);
    }
    if (gone.length) this.dropGone();
    // A player with none of her runs left: her heroes' chains and her furthest tiers go with them (HOR-3060).
    for (const player of players) if (this.byPlayer.has(player)) players.delete(player);
    if (players.size) this.forget(players);
    return gone;
  }

  /** The players' heroes' chains and furthest tiers go, Softcore's and Hardcore's (a player with no runs left, HOR-3060). */
  forget(players: Set<string>) {
    this.chains.forget(players);
    this.hcChains.forget(players);
  }

  /**
   * A run's reasons as they stand now (`uv`, chains.ts whyBits), checked again by the old
   * service's re-check tool; a tier that counts now is the player's to carry a claim on from. False when it isn't
   * held.
   */
  reverify(id: string, uv: number) {
    const s = this.runs.get(id);
    if (!s) return false;
    s.uv = uv;
    if (s.tier && !s.flags && !s.uv) this.chainsOf(s.board).learn(s.player, s.class, s.tier);
    return true;
  }

  /** The boards' and players' lists without the runs no longer held. */
  private dropGone() {
    for (const map of [this.byBoard, this.byPlayer]) {
      for (const [key, list] of map) {
        const left = list.filter((s) => this.runs.has(s.id));
        if (left.length) map.set(key, left);
        else map.delete(key);
        // A player who lost runs is named again from those left (HOR-4132): her name, level and classes may go with them.
        if (map === this.byPlayer && left.length !== list.length) this.renamePlayer(key, left);
      }
    }
  }

  /** Every summary, oldest first, for the store's compaction. */
  summaries(): Summary[] {
    return [...this.runs.values()].sort((a, b) => a.received - b.received);
  }

  /** A board's or a player page's row: `kept`, whether its record is still held. */
  rowOf(s: Summary, rank: number, kept = this.kept.has(s.id)): BoardRow {
    const act = actOf(s.act);
    const skills = this.skillsOf(s);
    return {
      rank,
      id: s.id,
      player: s.player,
      name: s.name,
      class: s.class,
      level: s.level,
      time: s.time10 / 10,
      endedAt: toIso(s.ended),
      flags: flagList(s.flags),
      continued: !!(s.marks & 1),
      glow: !!(s.marks & 2),
      ...(s.tier && { replay: !!(s.marks & 4) }),
      ...(act !== undefined && { act }),
      build: buildAtAGlance(skills),
      ...(!kept && { kept: false }),
      ...(s.uv && { why: whyList(s.uv) }),
    };
  }

  /** How many runs `player` sent on the UTC day of `now` (the day's cap). */
  playerRunsOn(player: string, now: number) {
    const day = new Date(now).toISOString().slice(0, 10);
    return (this.byPlayer.get(player) ?? []).filter((s) => dayOf(s.received) === day).length;
  }

  /** A board: each player's best run with each class, fastest first. */
  board(key: string, { flagged = 'show', cls = null, limit = BOARD_LIMIT }: { flagged?: FlaggedFilter; cls?: LbClass | null; limit?: number } = {}): BoardResponse {
    const ranked = this.ranked(key, flagged, cls);
    const shown = Math.max(1, Math.min(BOARD_LIMIT, limit));
    const board: BoardResponse = { board: key, total: ranked.length, rows: ranked.slice(0, shown).map((s, i) => this.rowOf(s, i + 1)) };
    // A tier's unverified runs (HOR-3060), on their own list: shown, never ranked among the runs that count. On
    // Hardcore's every board, an unranked hero's runs too (HOR-3540).
    if ((key.startsWith('tier-') || hcBoard(key)) && flagged === 'hide') {
      const unverified = this.ranked(key, 'unverified', cls);
      if (unverified.length) board.unverified = unverified.slice(0, shown).map((s, i) => this.rowOf(s, i + 1));
    }
    return board;
  }

  /**
   * The class's band on the tiers around `tier` (HOR-3060, chains.ts verdict): the median damage a second and kills a
   * minute of its verified runs within BAND_TIERS (or a tenth of the tier) each side, each from BAND_MIN_RUNS runs that
   * tell it; null with fewer of both.
   */
  band(cls: LbClass, tier: number, hc = false): Band {
    const span = Math.max(BAND_TIERS, Math.floor(tier / 10));
    const damage: number[] = [];
    const kills: number[] = [];
    for (let t = Math.max(1, tier - span); t <= tier + span; t++) {
      for (const s of this.byBoard.get(`${hc ? HC_PREFIX : ''}tier-${t}`) ?? []) {
        if (s.class !== cls || !passes(s, 'hide')) continue;
        if (s.dp > 0) damage.push(s.dp);
        if (s.kp > 0) kills.push(s.kp);
      }
    }
    const of = (values: number[]) => (values.length >= BAND_MIN_RUNS ? median(values) : 0);
    const band = { damage: of(damage), kills: of(kills) };
    return band.damage || band.kills ? band : null;
  }

  /**
   * The tiers with runs, ascending, for the tier picker; a tier's runs count its days past ROLL_DAYS too. `hc`:
   * Hardcore's tiers (HOR-3540).
   */
  tiers(flagged: FlaggedFilter = 'show', hc = false): TiersResponse {
    const prefix = `${hc ? HC_PREFIX : ''}tier-`;
    const old = new Map<string, number>();
    for (const d of this.days.values()) if (d.board.startsWith(prefix)) old.set(d.board, (old.get(d.board) ?? 0) + (flagged === 'show' ? d.runs : flagged === 'hide' ? d.runs - d.flagged : d.flagged));
    const tiers: TiersResponse['tiers'] = [];
    for (const [key, list] of this.byBoard) {
      if (!key.startsWith(prefix)) continue;
      const shown = list.filter((s) => passes(s, flagged));
      if (!shown.length) continue;
      const best = shown.reduce((a, b) => (compareRuns(a, b) <= 0 ? a : b));
      tiers.push({ tier: tierOfKey(key), runs: shown.length + (old.get(key) ?? 0), players: new Set(shown.map((s) => s.player)).size, best: { time: best.time10 / 10, name: best.name, class: best.class } });
    }
    tiers.sort((a, b) => a.tier - b.tier);
    return { highest: tiers.at(-1)?.tier ?? 0, tiers };
  }

  /** Each mode's players as a name search reads them (HOR-4132), by player. */
  private named = { sc: new Map<string, Named>(), hc: new Map<string, Named>() };

  /** A run added to its player's entry (unflagged runs only), as `add` takes it. */
  private name(s: Summary) {
    if (s.flags) return;
    const mode = this.named[hcBoard(s.board) ? 'hc' : 'sc'];
    let n = mode.get(s.player);
    if (!n) mode.set(s.player, (n = { player: s.player, name: null, nameAt: -Infinity, classes: new Map(), level: 0, runs: 0, last: -Infinity }));
    n.runs++;
    n.level = Math.max(n.level, s.level);
    n.last = Math.max(n.last, s.ended);
    n.classes.set(s.class, (n.classes.get(s.class) ?? 0) + 1);
    if (s.name !== null && s.ended >= n.nameAt) Object.assign(n, { name: s.name, nameAt: s.ended });
  }

  /** A player's entries made again from the runs she has left (`dropGone`): only hers are read. */
  private renamePlayer(player: string, left: Summary[]) {
    this.named.sc.delete(player);
    this.named.hc.delete(player);
    for (const s of [...left].sort((a, b) => a.ended - b.ended)) this.name(s);
  }

  /**
   * The players with a name that holds `key` (name.ts findKey's), Softcore's or with `hc` Hardcore's (HOR-4132): her
   * name her latest named run's, flagged runs left out as on every view. Reads one entry a player, never her runs.
   */
  find(key: string, hc: boolean): FindResponse {
    const named: (Named & { name: string })[] = [];
    for (const n of this.named[hc ? 'hc' : 'sc'].values()) if (n.name !== null) named.push(n as Named & { name: string });
    const players = findPlayers(named, key).map((n): FoundPlayer => ({
      player: n.player,
      name: n.name,
      classes: [...n.classes].sort((a, b) => b[1] - a[1] || CLASSES.indexOf(a[0]) - CLASSES.indexOf(b[0])).map(([cls]) => cls),
      level: n.level,
      runs: n.runs,
      last: toIso(n.last),
    }));
    return { name: key, players };
  }

  /** One player's runs, newest first: Softcore's, or with `hc` Hardcore's (HOR-3540). */
  player(id: string, hc = false): PlayerResponse {
    const runs = (this.byPlayer.get(id) ?? []).filter((s) => hcBoard(s.board) === hc).sort((a, b) => b.received - a.received);
    return { player: id, runs: runs.slice(0, 500).map((s) => ({ ...this.rowOf(s, 0), board: s.board })) };
  }

  /**
   * The statistics, over every run or one board's, flagged runs in or out. The counts, the furthest tiers and the days
   * read the days past ROLL_DAYS too; the medians, players and what's held and worn read the summaries: the last
   * ROLL_DAYS days, and every board's first runs however old.
   */
  stats(options: { board?: string | null; flagged?: FlaggedFilter; now?: number; hc?: boolean } = {}): StatsResponse {
    this.unpacked = new Map();
    try {
      return this.statsNow(options);
    } finally {
      this.unpacked = null;
    }
  }

  private statsNow({ board = null, flagged = 'show', now = Date.now(), hc = false }: { board?: string | null; flagged?: FlaggedFilter; now?: number; hc?: boolean }): StatsResponse {
    // One mode's runs (HOR-3540, HOR-3541): Softcore's by default, Hardcore's with `hc`, never the two together. Its
    // boards are read by their plain keys (`hc-hell` as `hell`), so the answer has Softcore's shape.
    const all = [...this.runs.values()].filter((s) => passes(s, flagged) && hcBoard(s.board) === hc && (!board || s.board === board));
    const old = [...this.days.values()].filter((d) => hcBoard(d.board) === hc && (!board || d.board === board));
    const oldRuns = (d: DayTotal) => (flagged === 'show' ? d.runs : flagged === 'hide' ? d.runs - d.flagged : d.flagged);
    const oldTier = (d: DayTotal) => (flagged === 'hide' ? d.tierClean : d.tier);
    const oldBest = (d: DayTotal) => (flagged === 'hide' ? d.bestClean : d.best);
    const boards: StatsResponse['boards'] = { normal: 0, nightmare: 0, hell: 0, tiers: {} };
    const count = (key: string, tier: number, n: number) => {
      if (tier) boards.tiers[tier] = (boards.tiers[tier] ?? 0) + n;
      else boards[key as 'normal' | 'nightmare' | 'hell'] += n;
    };
    for (const s of all) count(plainBoard(s.board), s.tier, 1);
    for (const d of old) count(plainBoard(d.board), tierOfKey(d.board), oldRuns(d));
    const classes: StatsResponse['classes'] = [];
    const skills: StatsResponse['skills'] = {};
    const passives: StatsResponse['passives'] = {};
    const builds: StatsResponse['builds'] = {};
    const itemsByClass: StatsResponse['items']['byClass'] = {};
    const mercs: NonNullable<StatsResponse['mercs']> = {};
    const modStats: NonNullable<StatsResponse['mods']> = {};
    const skillsOf = (s: Summary) => this.skillsOf(s).map(({ id, name }) => ({ id, name }));
    for (const cls of CLASSES) {
      const runs = all.filter((s) => s.class === cls);
      const before = old.filter((d) => d.class === cls);
      const oldCount = before.reduce((n, d) => n + oldRuns(d), 0);
      if (!runs.length && !oldCount) continue;
      const medianTime: StatsResponse['classes'][number]['medianTime'] = {};
      for (const d of DIFFICULTIES) {
        const times = runs.filter((s) => plainBoard(s.board) === d).map((s) => s.time10 / 10);
        if (times.length) medianTime[d] = median(times);
      }
      classes.push({
        class: cls,
        runs: runs.length + oldCount,
        players: new Set(runs.map((s) => s.player)).size,
        // A loop, never a spread: V8 takes about 124k arguments, and a class past that many runs overflowed the stack (HOR-4117).
        highestTier: [...runs.map((s) => s.tier), ...before.map(oldTier)].reduce((most, t) => (t > most ? t : most), 0),
        medianTime,
        medianLevel: median(runs.map((s) => s.level)),
      });
      if (!runs.length) continue;
      skills[cls] = shares(runs, skillsOf);
      passives[cls] = shares(runs, (s) => this.passivesOf(s).map((id) => ({ id, name: this.names.passives[id] ?? id })));
      itemsByClass[cls] = this.uniqueShares(runs);
      mercs[cls] = this.mercShares(runs);
      modStats[cls] = this.modShares(runs);
      const sets = new Map<string, { skills: string[]; names: string[]; runs: number; highestTier: number }>();
      for (const s of runs) {
        const held = skillsOf(s).sort((a, b) => a.id.localeCompare(b.id));
        const key = held.map((k) => k.id).join(',');
        const set = sets.get(key) ?? { skills: held.map((k) => k.id), names: held.map((k) => k.name), runs: 0, highestTier: 0 };
        set.runs++;
        set.highestTier = Math.max(set.highestTier, s.tier);
        sets.set(key, set);
      }
      builds[cls] = [...sets.values()]
        // Ties by the set's skills (HOR-4117: before, in the order the runs were read, which no database keeps).
        .sort((a, b) => b.runs - a.runs || b.highestTier - a.highestTier || a.skills.join(',').localeCompare(b.skills.join(',')))
        .slice(0, 10)
        .map((b) => ({ ...b, share: b.runs / runs.length }));
    }
    const days = new Map<string, StatsResponse['daily'][number]>();
    const entry = (day: string) => {
      let e = days.get(day);
      if (!e) days.set(day, (e = { day, runs: 0, classes: {} }));
      return e;
    };
    const onDay = (day: string, cls: LbClass, board: string, runs: number, tier: number, best: number) => {
      if (!runs) return;
      const e = entry(day);
      e.runs += runs;
      const c = (e.classes[cls] ??= { runs: 0, highestTier: 0, best: {} });
      c.runs += runs;
      c.highestTier = Math.max(c.highestTier, tier);
      if (!board.startsWith('tier-') && best) {
        const d = board as 'normal' | 'nightmare' | 'hell';
        c.best[d] = Math.min(c.best[d] ?? Infinity, best);
      }
    };
    for (const s of all) onDay(dayOf(s.received), s.class, plainBoard(s.board), 1, s.tier, s.time10 / 10);
    for (const d of old) onDay(d.day, d.class, plainBoard(d.board), oldRuns(d), oldTier(d), oldBest(d) / 10);
    const oldTotal = old.reduce((n, d) => n + oldRuns(d), 0);
    const oldFlagged = old.reduce((n, d) => n + (flagged === 'hide' ? 0 : d.flagged), 0);
    return {
      generatedAt: new Date(now).toISOString(),
      filter: { board, flagged },
      totals: { runs: all.length + oldTotal, players: new Set(all.map((s) => s.player)).size, flagged: all.filter((s) => s.flags).length + oldFlagged },
      boards,
      classes,
      skills,
      passives,
      builds,
      items: { overall: this.uniqueShares(all), byClass: itemsByClass },
      mercs,
      mods: modStats,
      daily: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    };
  }

  /**
   * The Hardcore ladder (HOR-3540, D2's Battle.net ladder by experience): every hero the service saw play every run,
   * by level and experience, then her deepest tier, the living and the dead together (`living`: the living alone), the
   * dead with where they fell; and apart, the heroes it doesn't rank, with why. At most `limit` of each.
   */
  ladder({ cls = null, living = false, limit = BOARD_LIMIT }: { cls?: LbClass | null; living?: boolean; limit?: number } = {}): LadderResponse {
    const ranked: LadderRow[] = [];
    const unranked: LadderRow[] = [];
    const heroes = this.lives
      .entries()
      .map(([, s]) => s)
      .filter((s) => (!cls || s.cls === cls) && (!living || !s.dead) && s.level > 0)
      .sort(ladderOrder);
    for (const s of heroes) {
      const row = ladderRow(s);
      // A hero who died ranked stays on the ladder, in red (her reason is her death); one unranked before is apart.
      if (ladderRanks(s)) ranked.push({ ...row, rank: ranked.length + 1 });
      else unranked.push({ ...row, why: s.why! });
    }
    const shown = Math.max(1, Math.min(BOARD_LIMIT, limit));
    return { total: ranked.length, rows: ranked.slice(0, shown), unranked: unranked.slice(0, shown) };
  }

  /** The uniques worn across `runs`, by how many runs wear each, the top 20. */
  private uniqueShares(runs: Summary[]) {
    const count = new Map<string, ShareRow & { base: string | null }>();
    for (const s of runs) {
      for (const u of new Set(this.uniquesOf(s))) {
        const r = count.get(u) ?? { id: u, name: u, base: this.names.uniques[u] ?? null, runs: 0, share: 0 };
        r.runs++;
        count.set(u, r);
      }
    }
    return [...count.values()]
      .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name))
      .slice(0, 20)
      .map((r) => ({ ...r, share: runs.length ? r.runs / runs.length : 0 }));
  }

  /**
   * The skill modifiers across one class's `runs` (HOR-3048): each skill or aura with options that they hold, the most
   * held first, and every option's share of the runs holding it, with none's. Each option's medians (modMedians) beside
   * those of the skill's other runs, so an option rarely picked (MOD_RARE) or well behind them (MOD_BEHIND) shows.
   * An option a later build took away counts as none.
   */
  modShares(runs: Summary[]): ModSkillStat[] {
    const bySkill = new Map<string, { runs: Summary[]; on: Map<string, Summary[]> }>();
    for (const s of runs) {
      const mods = this.modsOf(s);
      const held = new Set([...this.skillsOf(s).map((k) => k.id), ...this.passivesOf(s)]);
      for (const id of held) {
        const options = Object.hasOwn(SKILL_MOD_NAMES, id) ? SKILL_MOD_NAMES[id] : null;
        if (!options) continue;
        const entry = bySkill.get(id) ?? { runs: [] as Summary[], on: new Map<string, Summary[]>() };
        bySkill.set(id, entry);
        entry.runs.push(s);
        const mod = mods.get(id);
        const key = mod && Object.hasOwn(options, mod) ? mod : '';
        const list = entry.on.get(key);
        if (list) list.push(s);
        else entry.on.set(key, [s]);
      }
    }
    const out: ModSkillStat[] = [];
    for (const [id, entry] of bySkill) {
      const row = (option: string): ModOptionStat => {
        const mine = entry.on.get(option) ?? [];
        // The skill's other runs: those of its other options (each run is in one option's list), joined.
        const others = [...entry.on].flatMap(([key, list]) => (key === option ? [] : list));
        const median = modMedians(mine);
        const theirs = modMedians(others);
        const share = mine.length / entry.runs.length;
        return {
          id: option,
          runs: mine.length,
          share,
          boards: modCounts(mine),
          median,
          others: theirs,
          ...(option && share < MOD_RARE && { rare: true as const }),
          ...(option && modBehind(median, theirs) && { behind: true as const }),
        };
      };
      out.push({ id, name: this.names.skills[id] ?? this.names.passives[id] ?? id, runs: entry.runs.length, options: Object.keys(SKILL_MOD_NAMES[id]).map(row), none: row('') });
    }
    return out.sort((a, b) => b.runs - a.runs || a.id.localeCompare(b.id));
  }

  /**
   * The mercenary types hired across `runs`, the most hired first, each its share of the runs (a run with none counts
   * towards the share, so the shares say how often a class fights with each); `none` the runs without one.
   */
  private mercShares(runs: Summary[]): NonNullable<StatsResponse['mercs']>[LbClass] {
    const count = new Map<string, ShareRow>();
    let none = 0;
    for (const s of runs) {
      if (!s.merc) {
        none++;
        continue;
      }
      const r = count.get(s.merc) ?? { id: s.merc, name: this.names.mercs[s.merc] ?? s.merc, runs: 0, share: 0 };
      r.runs++;
      count.set(s.merc, r);
    }
    const types = [...count.values()].sort((a, b) => b.runs - a.runs || a.id.localeCompare(b.id)).map((r) => ({ ...r, share: r.runs / runs.length }));
    return { types, none };
  }
}

/** The ids `pick` lists across `runs`, by how many runs hold each, the top 20. */
function shares(runs: Summary[], pick: (s: Summary) => { id: string; name: string }[]): ShareRow[] {
  const count = new Map<string, ShareRow>();
  for (const s of runs) {
    for (const { id, name } of new Map(pick(s).map((p) => [p.id, p])).values()) {
      const r = count.get(id) ?? { id, name, runs: 0, share: 0 };
      r.runs++;
      count.set(id, r);
    }
  }
  return [...count.values()]
    .sort((a, b) => b.runs - a.runs || a.id.localeCompare(b.id))
    .slice(0, 20)
    .map((r) => ({ ...r, share: r.runs / runs.length }));
}

/** Runs on each board kind (HOR-3048): each difficulty's, and the Terror tiers' as `tier`. */
function modCounts(runs: Summary[]): ModMedians {
  const out: ModMedians = {};
  for (const s of runs) {
    const key = s.tier ? 'tier' : (plainBoard(s.board) as 'normal' | 'nightmare' | 'hell');
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

/**
 * The medians of a set of runs (HOR-3048, api.ts ModMedians): the clear time on each difficulty's board, and the tier
 * of its Terror clears, each only from MOD_MIN_RUNS runs on it.
 */
export function modMedians(runs: Summary[]): ModMedians {
  const out: ModMedians = {};
  // One pass over the runs, not one a board (it runs for every option of every skill, twice).
  const times: Record<string, number[]> = { normal: [], nightmare: [], hell: [] };
  const tiers: number[] = [];
  for (const s of runs) {
    if (s.tier) tiers.push(s.tier);
    times[plainBoard(s.board)]?.push(s.time10 / 10);
  }
  for (const d of DIFFICULTIES) if (times[d].length >= MOD_MIN_RUNS) out[d] = median(times[d]);
  if (tiers.length >= MOD_MIN_RUNS) out.tier = median(tiers);
  return out;
}

/** Well behind (HOR-3048): on a median both have, MOD_BEHIND slower a clear, or MOD_BEHIND lower a tier. */
export function modBehind(mine: ModMedians, others: ModMedians) {
  for (const d of DIFFICULTIES) if (mine[d] !== undefined && others[d] !== undefined && mine[d] > others[d] * (1 + MOD_BEHIND)) return true;
  return mine.tier !== undefined && others.tier !== undefined && mine.tier < others.tier * (1 - MOD_BEHIND);
}
