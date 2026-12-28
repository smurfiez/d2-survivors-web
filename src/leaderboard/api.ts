// The leaderboard API's answers (HOR-2716, docs/design/2026-10-24-leaderboards.md#the-api): what the game's board panel
// and the website read. The online server answers them under /v1/lb (online/src/boards.ts); the old service's
// /api/leaderboard (server/leaderboard.ts) is retired (19 Dec 2026).
import type { Why } from './climb.ts';
import type { LifeBase, LifeDeath, LifeWhy } from './life.ts';
import type { Flag, Note, RunRecord, TierAct } from './record.ts';
import type { LbClass } from './rules.ts';

export const API_BASE = '/api/leaderboard';
/** The online boards' (HOR-7091) under the online server's origin: the same paths and answers, online runs alone. */
export const ONLINE_BASE = '/v1/lb';

/** `flagged=` on a board or the statistics: shown with their mark (default), left out, or alone. */
export type FlaggedFilter = 'show' | 'hide' | 'only';

/** One row of a board: a run. */
export interface BoardRow {
  rank: number;
  /** The run's id, for GET /runs/<id>. */
  id: string;
  /** The player's public id (the hash of the save's), for GET /players/<id>. */
  player: string;
  /** Her name, or null: show her class. */
  name: string | null;
  class: LbClass;
  level: number;
  /** Seconds. */
  time: number;
  /** As the boss fell, the player's clock (ISO). */
  endedAt: string;
  flags: Flag[];
  continued: boolean;
  glow: boolean;
  replay?: boolean;
  act?: TierAct;
  /** Her build at a glance (board.ts buildAtAGlance): her skills by their game ids, the highest first, at most six. */
  build?: { id: string; name: string; level: number }[];
  /**
   * False once the run left every board's first 100 (storage revised 24 Oct): its summary stays, its hero is gone,
   * and GET /runs/<id> answers 410. Only a player's page lists such rows.
   */
  kept?: false;
  /** Why the run doesn't count on its tier's main board (HOR-3060, climb.ts WHYS): only on its unverified list. */
  why?: Why[];
  /** An online run whose replay hasn't agreed yet (HOR-7091): only on its board's list of runs being checked. */
  checking?: true;
}

/** GET /boards/<board>: `normal`, `nightmare`, `hell` or `tier-<N>`. */
export interface BoardResponse {
  board: string;
  /** Rows the board holds under the filter, before `limit`. */
  total: number;
  rows: BoardRow[];
  /**
   * A tier's unverified runs (HOR-3060): each player's best with each class whose chain doesn't earn the tier, fastest
   * first, at most 100, each with why. Never on the main rows; none on a difficulty's board.
   */
  unverified?: BoardRow[];
  /**
   * The online boards' (HOR-7091, online/src/boards.ts): runs that would place, each player's best with each class
   * faster than her ranked one, whose replay hasn't agreed yet. Never on the main rows until it has.
   */
  checking?: BoardRow[];
}

/** GET /tiers: the tiers with runs, for the tier picker. */
export interface TiersResponse {
  /** The highest tier with a run, 0 with none. */
  highest: number;
  tiers: {
    tier: number;
    runs: number;
    players: number;
    best: { time: number; name: string | null; class: LbClass };
    /** The classes with a run on the tier (HOR-8311), in CLASSES' order; absent from a server before it. */
    classes?: LbClass[];
  }[];
}

/**
 * The tier a class's Terror board opens on (HOR-8311): the highest where the class has a run, so picking the Necromancer
 * shows his deepest clears rather than an empty board 200 tiers past them. No class picked, or none of its runs found:
 * the highest tier with runs. A server before HOR-8311 sends no `classes`: then the highest tier whose best is the
 * class's, which always holds a run of it, though the class may have runs deeper. 0 with no runs at all.
 */
export function classTopTier(tiers: TiersResponse, cls: LbClass | null | undefined): number {
  if (!cls) return tiers.highest;
  const has = (t: TiersResponse['tiers'][number]) => (t.classes ? t.classes.includes(cls) : t.best.class === cls);
  return tiers.tiers.reduce((top, t) => (has(t) ? Math.max(top, t.tier) : top), 0) || tiers.highest;
}

/** GET /runs/<id>: the record as stored. `player` is the public id; the flags are the game's and the server's. */
export type StoredRun = Omit<RunRecord, 'player' | 'climb' | 'life'> & {
  player: string;
  receivedAt: string;
  notes: Note[];
  /** Why its tier doesn't count on the main board (HOR-3060); none for a run that counts. Its climb and life records aren't kept. */
  unverified?: Why[];
  /** An online run whose replay hasn't agreed yet (HOR-7091). */
  checking?: true;
};

/** GET /players/<id>: one player's runs, newest first. */
export interface PlayerResponse {
  player: string;
  runs: (BoardRow & { board: string })[];
  /**
   * Online (HOR-8155): her runs of The Siege that wrote a class's best, newest first, as its board's rows (`rank` 0: her
   * page ranks none), `checking` while its replay hasn't agreed. Absent from the old leaderboard's answer.
   */
  siege?: PlayerSiegeRun[];
}

/** A run of The Siege on a player's page (HOR-8155): its board's row, and whether its replay hasn't agreed yet. */
export interface PlayerSiegeRun extends SiegeRow {
  checking?: true;
}

/** One player a name search finds (HOR-4132, name.ts findPlayers). */
export interface FoundPlayer {
  /** Her public id, for GET /players/<id>. */
  player: string;
  /** Her name on her latest run. */
  name: string;
  /** The classes she sent runs with on this mode's boards, the most first. */
  classes: LbClass[];
  /** Her highest level. */
  level: number;
  runs: number;
  /** As her latest run's boss fell (ISO). */
  last: string;
}

/**
 * GET /players?name=<text>: the players with a name that holds the text, any case (HOR-4132), at most FIND_MOST: the
 * name itself first, then those that start with it, then the rest, each by her runs. Softcore's, or with `mode=hc`
 * Hardcore's.
 */
export interface FindResponse {
  name: string;
  players: FoundPlayer[];
}

/** One entry of a "most held" list. */
export interface ShareRow {
  id: string;
  name: string;
  runs: number;
  /** Of the class's runs (or all, for `overall`), 0-1. */
  share: number;
}

/** GET /stats: the statistics the website shows. `board=` narrows to one board, `flagged=hide` leaves flagged runs out. */
export interface StatsResponse {
  generatedAt: string;
  filter: { board: string | null; flagged: FlaggedFilter };
  totals: { runs: number; players: number; flagged: number };
  /** Runs on each board: `normal`, `nightmare`, `hell`, and `tiers` by tier. */
  boards: { normal: number; nightmare: number; hell: number; tiers: Record<string, number> };
  classes: {
    class: LbClass;
    runs: number;
    players: number;
    /** The furthest tier cleared, 0 with none. */
    highestTier: number;
    /** The median time on each board the class has runs on. */
    medianTime: Partial<Record<'normal' | 'nightmare' | 'hell', number>>;
    medianLevel: number;
  }[];
  /** Each class's most held skills, passives, builds (its skill set) and the most worn uniques. */
  skills: Partial<Record<LbClass, ShareRow[]>>;
  passives: Partial<Record<LbClass, ShareRow[]>>;
  builds: Partial<Record<LbClass, { skills: string[]; names: string[]; runs: number; share: number; highestTier: number }[]>>;
  items: { overall: (ShareRow & { base: string | null })[]; byClass: Partial<Record<LbClass, (ShareRow & { base: string | null })[]>> };
  /** Each class's mercenaries: the types hired, the most first (`id` the type, `name` the game's for it), and the runs with none. */
  mercs?: Partial<Record<LbClass, { types: ShareRow[]; none: number }>>;
  /**
   * Each class's skill modifiers (HOR-3048, board.ts modShares): every skill (or aura) with options that its runs hold,
   * the most held first, with every option's share of those runs and the runs with none on.
   */
  mods?: Partial<Record<LbClass, ModSkillStat[]>>;
  /** By day (UTC), oldest first: runs, and each class's runs, furthest tier and fastest time on each difficulty that day. */
  daily: {
    day: string;
    runs: number;
    classes: Partial<Record<LbClass, { runs: number; highestTier: number; best: Partial<Record<'normal' | 'nightmare' | 'hell', number>> }>>;
  }[];
}

/**
 * GET /top (`mode=hc` for Hardcore), the online boards' alone (HOR-8750, online/src/topUse.ts): what each class's top
 * players took into their best clear. A player's best clear with the class is her deepest tier, then her fastest there;
 * the class's top TOP_MOST by it, proven and shown to anyone. The same answer for every reader, signed in or not, kept
 * by the server and computed again every few minutes, never from the boards on a read.
 */
export interface TopResponse {
  mode: 'softcore' | 'hardcore';
  /** When it was computed (ISO), null before the server first has. */
  computed: string | null;
  /** The most players a class's summary takes (20). */
  most: number;
  classes: Partial<Record<LbClass, TopClass>>;
}

/** One class's top players and what they use. Every line's `runs` are indexes into `runs`. */
export interface TopClass {
  /** Each player's best clear, the best first: `most` of them, or all the class has when fewer. */
  runs: TopRun[];
  /** Her skills with a level, each with the evolutions (modifier options) on it, the most used first. */
  skills: TopSkill[];
  /** Her passives with a level, a Paladin's aura with its evolution, the most used first. */
  passives: TopSkill[];
  /** What she wore with a name (unique, set item, runeword), the most worn first. */
  items: TopItem[];
}

export interface TopRun {
  /** The run's id, for GET /runs/<id>. */
  id: string;
  /** Her public id, for GET /players/<id>. */
  player: string;
  name: string | null;
  tier: number;
  time: number;
  level: number;
}

/** A skill, a passive or an item, and the runs (indexes into the class's `runs`) that use it. */
export interface TopLine {
  id: string;
  /** In the game's words, as the run's record has it. */
  name: string;
  runs: number[];
}

export interface TopSkill extends TopLine {
  /** Its evolutions on, each with the runs that had it on, the most first; the line's other runs had none. */
  mods: TopLine[];
}

export interface TopItem extends TopLine {
  /** Its rarity: unique, set or runeword (pack.ts RARITY_OF). */
  r: 'u' | 's' | 'w';
}

/** The answer to a POST /runs. */
export type PostResponse =
  | {
      ok: true;
      id: string;
      flags: Flag[];
      /** The head its climb record made (HOR-3060): its fingerprint and the tier the chain holds, which trims the record. */
      climb?: { h: string; t: number };
      /** Why its tier doesn't count on the main board: on the unverified list. */
      unverified?: Why[];
      /** A Hardcore run's (HOR-3540): the place on her life record's line it confirms, which trims the record. */
      life?: LifeBase;
    }
  | { error: string };

/**
 * The medians a skill modifier's runs reach (HOR-3048): the clear time on each difficulty's board, in seconds, and the
 * Terror tier of its tier clears; each only from MOD_MIN_RUNS runs on it (board.ts), absent below.
 */
export type ModMedians = Partial<Record<'normal' | 'nightmare' | 'hell' | 'tier', number>>;

/** One option of a skill's in the statistics, or the runs with none on (`id` ''). Its name is rules.ts SKILL_MOD_NAMES'. */
export interface ModOptionStat {
  id: string;
  runs: number;
  /** Of the runs that hold the skill, 0-1. */
  share: number;
  /** Its runs on each board kind: `tier` the Terror tiers'. */
  boards: ModMedians;
  median: ModMedians;
  /** The same of the skill's other runs: its other options' and those with none. */
  others: ModMedians;
  /** An option picked by under MOD_RARE of the runs that hold the skill. */
  rare?: true;
  /** An option well behind the skill's other runs on a median both have: MOD_BEHIND slower, or that much lower a tier. */
  behind?: true;
}

export interface ModSkillStat {
  /** The skill's id (or the Paladin's aura's, a passive). */
  id: string;
  name: string;
  /** The class's runs that hold it. */
  runs: number;
  /** Every option, in the game's order; one no run picked has 0 runs. */
  options: ModOptionStat[];
  none: ModOptionStat;
}

// ---- Hardcore (HOR-3540, life.ts) ----

/**
 * The answer to Hardcore's posts that walk her life record (a check-in, a check-out, a clear, a death): the place on
 * her line it confirms, which trims her record (`life`), and why she doesn't rank, once she doesn't (`why`, for good).
 */
export interface LifeAnswer {
  ok: true;
  life: LifeBase;
  why?: LifeWhy;
}

/** A dead hero's key gets no ticket: 410, with where she fell, which the game lays in its save (graves come home). */
export interface DeadAnswer {
  error: 'dead';
  fell: LifeDeath & { level: number; xp: number };
}

/** POST /hc/heroes: the keys asked after that the service holds dead, each with where she fell. */
export interface HeroesResponse {
  dead: Record<string, LifeDeath & { level: number; xp: number }>;
}

/** One hero on the Hardcore ladder: by level and experience, then her deepest tier; the dead with where they fell. */
export interface LadderRow {
  rank: number;
  player: string;
  name: string | null;
  class: LbClass;
  level: number;
  xp: number;
  /** Her deepest Terror tier on Hardcore's boards, 0 with none. */
  deep: number;
  /** Where she fell, for the dead (D2's red). */
  dead?: LifeDeath;
  /** Why she isn't ranked (the unranked list only). */
  why?: LifeWhy;
  /**
   * Her level is past what the acts the service saw her play could give (HOR-3706, life.ts ladderNumbers): shown as she
   * said it and ranked, marked as possibly odd.
   */
  odd?: true;
  /** Her latest clear's run id (GET /runs/<id>), which opens her character screen (HOR-3541); none before her first. */
  run?: string;
  /**
   * Online (HOR-7484): a newer run of hers waits for its replay. Her level and experience are her latest proven run's
   * until it agrees.
   */
  checking?: true;
}

/** GET /hc/ladder?class=&living=1&limit=: the ranked heroes, living and dead, and the unranked apart with why. */
export interface LadderResponse {
  total: number;
  rows: LadderRow[];
  unranked: LadderRow[];
}

/**
 * A row of The Siege's board (HOR-8155, online alone: online/src/boards.ts siegeBoard): a player's best run with a class,
 * The Siege's or The Infernal Siege's, by the deepest tier it reached, then its kills, then its time survived.
 */
export interface SiegeRow {
  rank: number;
  id: string;
  player: string;
  name: string | null;
  class: LbClass;
  tier: number;
  kills: number;
  /** Seconds survived. */
  time: number;
  /** Her level as the run ended. */
  level: number;
  endedAt: string;
  /** The Infernal Siege's run. */
  infernal?: true;
}

/** GET /siege?mode=hc&class=&limit=&page= (HOR-8155): a page of The Siege's board, `total` the heroes ranked on it. */
export interface SiegeResponse {
  board: string;
  total: number;
  /** This page, from 1, and how many there are at `limit` a page. */
  page: number;
  pages: number;
  rows: SiegeRow[];
}
