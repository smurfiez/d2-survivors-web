// The service's side of verified climbs (HOR-3060, docs/design/2026-10-25-verified-climbs.md): each hero's chain heads
// and each player's furthest verified tier with each class, and the verdict on a run, whether its tier counts on the
// main board or goes on the board's unverified list with its reasons. Pure: the index (board.ts) holds a Chains, the
// store (server/leaderboardStore.ts) keeps it in its file, and the handler (server/leaderboard.ts) asks for verdicts.
//
//  - A record (climb.ts) that starts at one of the hero's heads carries on from it, the service's own tier, clock and
//    date. One that starts anywhere else (a new hero, a hero from before the chain, an old backup, a copy of another's
//    save, a record started again) is a claim, held to what the service already has for the player with her class:
//    her best head's tier or her furthest verified tier run, whichever is higher. So a fork never counts past what was
//    already proven.
//  - A run sent as a record before the Terror waves' (version 5, WALKED_FROM) walks nothing: its clears were the old
//    tiers', and the Terror boards and every chain start again with the waves (HOR-3096, HOR-3098). Its tier run is
//    refused (legit.ts `build`); a difficulty's run is taken as runs always were.
//  - Beside the chain, a tier run of this build is held to its class's band on the tiers around it, and its items to
//    where the save's heroes have been and to the run's date.
//  - Deaths in a tier (the owner's, 25 Oct: save scumming): each hero's chain counts the deaths it holds (`dm`), sent at
//    once (POST /deaths) or with the next run. A run whose chain holds fewer, and isn't part of the chain that held them
//    (a run made before the death, sent after it: `pre`), comes from a save restored from before a death: `restored`.
//    One the service never heard of (a death offline, the save restored before it went) can't be told.
import { clearsOf, clearsReach, endOf, passedBy, walk, type ChainState, type ClimbStep, type FoldSpan, type Passed, type ClimbRecord, type Walk, type Why, WHYS } from './climb.ts';
import type { PackedItem } from './pack.ts';
import { FINALE_ACT_NAME, killSeconds, type RunRecord } from './record.ts';
import { priceLevelMost, type LbClass } from './rules.ts';

/** Heads kept a hero, the most recently used first: a queue of runs made from one base all walk from it. */
export const HEADS_KEPT = 16;
/** A run past this many times its class's median pace or damage on the tiers around it is past the band. */
export const BAND_TIMES = 10;
/** The band is read only from this many of the class's verified runs. */
export const BAND_MIN_RUNS = 20;
/** The tiers around a run its band reads: this many each side, or a tenth of the tier if more. */
export const BAND_TIERS = 5;
/** An item's level past the save's clock in minutes by more than this (and a tenth): an item from before HOR-3051's price levels. */
export const ITEM_LEVEL_SLACK = 60;
/** An item's date (its id's) this long past its run's end still fits: the run carried over midnight or a day's clock change. */
export const ITEM_DATE_SLACK = 86_400;

/**
 * A head: the fingerprint a walk ended on, the tier the chain held there, its last clock and date, its deaths, and
 * whether the walk ended below the record's own clears (`f`, HOR-5485): a clear it didn't count held the chain there.
 */
export interface ChainHead {
  h: string;
  t: number;
  c: number;
  a: number;
  dn: number;
  f?: 1;
}

/**
 * The head a walk over `climb` made. One that ended below the record's own clears (climb.ts clearsReach) is held (`f`):
 * a clear on the way didn't count, and the tiers past it are the game's ladder alone.
 */
export function walkHead(walked: Walk, climb: Pick<ClimbRecord, 'fold' | 'steps'>): ChainHead {
  const { h, reach: t, c, a, dn } = walked.end;
  return { h, t, c, a, dn, ...(t < clearsReach(climb) && { f: 1 as const }) };
}

/**
 * What a run's answer confirms of its head, which the game trims its record to (climb.ts confirm), or null for a held
 * head (HOR-5485). Trimmed to a held head, the record would lose the clears the chain didn't count, and every tier the
 * hero cleared past them would be `gap` for good: her chain could never reach them again, nor her furthest verified
 * tier (only a verified run raises it). Unconfirmed, the game keeps those clears and sends them with each run, walked
 * again from the base the service holds, so once what held them is put right (her chain or furthest tier given back, a
 * check fixed), her next run counts. A record that fails still fails: nothing about what counts changes.
 */
export const confirmation = (head: ChainHead): { h: string; t: number } | null => (head.f ? null : { h: head.h, t: head.t });

/**
 * A hero's chain: whose (her player's public id and class), her heads, the most deaths in tiers a chain of hers has
 * held (`dm`), and the steps the chains that brought them passed (`pre`, their marks, climb.ts `stepMark`, and `pf`,
 * the stretches their folds covered; before HOR-6816 `pre` held their fingerprints, still read): a run whose own clear
 * is one of them was made before.
 */
export interface HeroChain {
  player: string;
  cls: LbClass;
  heads: ChainHead[];
  dm: number;
  pre: string[];
  /** The stretches the folds of those chains covered (climb.ts `FoldSpan`, HOR-6816); none: absent. */
  pf?: FoldSpan[];
  /**
   * The latest date her records have shown (seconds, the device's: a run's end, a clear's); none: 0. An item made
   * while the device's clock ran ahead is dated then, and still fits once the clock is put right (itemsFit).
   */
  ad?: number;
}

/** The marks (or, from before HOR-6816, fingerprints) kept a hero along the chains that brought her deaths. */
export const PRE_KEPT = 128;
/** The folds' stretches kept a hero along them (HOR-6816). */
export const PF_KEPT = 16;

export const whyBits = (why: readonly Why[]) => why.reduce((n, w) => n | (1 << WHYS.indexOf(w)), 0);
export const whyList = (bits: number): Why[] => WHYS.filter((_, i) => bits & (1 << i));

/**
 * What a hero's chains and lives are kept in, by key (HOR-4117): a Map in memory (the index's), or the old
 * service's database (retired 19 Dec 2026), read and written as each call needs one. A value read is a copy: change it, then
 * set it back.
 */
export interface Keyed<V> {
  get(key: string): V | undefined;
  set(key: string, value: V): unknown;
  delete(key: string): unknown;
  clear(): void;
  readonly size: number;
  entries(): Iterable<[string, V]>;
}

export class Chains {
  private heroes: Keyed<HeroChain>;
  /** Each player's furthest verified tier with each class, by `player/class`. */
  private known: Keyed<number>;

  constructor(heroes: Keyed<HeroChain> = new Map(), known: Keyed<number> = new Map()) {
    this.heroes = heroes;
    this.known = known;
  }

  get size() {
    return this.heroes.size;
  }

  /** The player's furthest verified tier with `cls`: a run's, or a head's. */
  knownOf(player: string, cls: LbClass) {
    return this.known.get(`${player}/${cls}`) ?? 0;
  }

  /** A verified tier of the player's with `cls`; whether it raised what's known. */
  learn(player: string, cls: LbClass, tier: number) {
    const key = `${player}/${cls}`;
    if (tier <= (this.known.get(key) ?? 0)) return false;
    this.known.set(key, tier);
    return true;
  }

  chainOf(key: string) {
    return this.heroes.get(key) ?? null;
  }

  /**
   * Where a record walks from: the hero's head it starts at (the service's own tier, clock and date), or its base as a
   * claim, its tier held to what the service has for the player with her class. A head holds at least her furthest
   * verified tier: a run restored after its head was made (the old service's re-check) raised that, not the head (HOR-3067's
   * review).
   */
  from(key: string, player: string, cls: LbClass, base: ClimbRecord['base']): ChainState & { claimed: boolean } {
    const chain = this.heroes.get(key);
    const own = chain && chain.player === player && chain.cls === cls ? chain : null;
    const head = own?.heads.find((x) => x.h === base.h);
    if (head) {
      // The head used, first: kept back where the chain is kept (a database's row is a copy).
      if (own!.heads[0] !== head) this.heroes.set(key, { ...own!, heads: [head, ...own!.heads.filter((x) => x !== head)] });
      return { reach: Math.max(head.t, this.knownOf(player, cls)), c: head.c, a: head.a, h: head.h, dn: head.dn, claimed: false };
    }
    // A claim holds the deaths she's known to have: one never counts against her. Its own deaths add only past the
    // latest date her records had shown (`seen`): the ones before are among those already (HOR-6515). Runs refused for
    // hours (HOR-6214), their deaths riding in each record, were stored late as claims, each counting them again, and
    // her own save, behind the count, was `restored` from then on.
    const cap = Math.max(this.knownOf(player, cls), ...(own?.heads.map((x) => x.t) ?? []));
    return { reach: Math.min(base.t, cap), c: base.c, a: base.a, h: base.h, dn: own?.dm ?? 0, ...(own?.ad && { seen: own.ad }), claimed: true };
  }

  /** The hero's own chain: one another player's record names isn't hers. */
  private own(key: string, player: string, cls: LbClass) {
    const chain = this.heroes.get(key);
    return chain && chain.player === player && chain.cls === cls ? chain : null;
  }

  /**
   * Whether a walk ending on `end` holds fewer deaths than her chain has, and isn't a part of the chain that held them:
   * its own clear (`own`) isn't one those passed (climb.ts `passedBy`), nor, as kept before HOR-6816, its fingerprint.
   */
  restored(key: string, player: string, cls: LbClass, end: Pick<ChainState, 'h' | 'dn'>, own?: ClimbStep) {
    const chain = this.own(key, player, cls);
    return !!chain && end.dn < chain.dm && !chain.pre.includes(end.h) && !(own && passedBy({ marks: chain.pre, folds: chain.pf ?? [] }, own));
  }

  /**
   * The head a run's walk ended on (`passed`: the steps it passed, climb.ts `Passed`), the hero's newest; with more deaths than she
   * had, they're hers now, and the chain that brought them. `seen` is the latest date the record showed (HeroChain.ad).
   * A hero another player's record names starts afresh as hers.
   */
  set(key: string, player: string, cls: LbClass, head: ChainHead, passed: Passed = { marks: [], folds: [] }, seen = 0) {
    const chain = this.own(key, player, cls);
    const heads = chain ? chain.heads.filter((x) => x.h !== head.h) : [];
    const dm = chain?.dm ?? 0;
    const more = head.dn > dm;
    const ad = Math.max(chain?.ad ?? 0, seen, head.a);
    const pf = more ? [...(chain?.pf ?? []), ...passed.folds].slice(-PF_KEPT) : (chain?.pf ?? []);
    this.heroes.set(key, { player, cls, heads: [head, ...heads].slice(0, HEADS_KEPT), dm: Math.max(dm, head.dn), pre: more ? [...(chain?.pre ?? []), ...passed.marks].slice(-PRE_KEPT) : (chain?.pre ?? []), ...(pf.length && { pf }), ...(ad && { ad }) });
    this.learn(player, cls, head.t);
  }

  /** A chain as the store's file had it. */
  put(key: string, chain: HeroChain) {
    this.heroes.set(key, { ...chain, heads: chain.heads.slice(0, HEADS_KEPT), pre: chain.pre.slice(-PRE_KEPT), ...(chain.pf && { pf: chain.pf.slice(-PF_KEPT) }) });
    for (const head of chain.heads) this.learn(chain.player, chain.cls, head.t);
  }

  /** The head a record ending on `h` made, if the hero still has it: for a run sent again. */
  headOf(key: string, h: string) {
    return this.heroes.get(key)?.heads.find((x) => x.h === h) ?? null;
  }

  /** Every hero's chain and every player's furthest tier, for the store's compaction. */
  chains() {
    return [...this.heroes.entries()];
  }

  knowns() {
    return [...this.known.entries()].map(([key, tier]) => {
      const cut = key.lastIndexOf('/');
      return { player: key.slice(0, cut), cls: key.slice(cut + 1) as LbClass, tier };
    });
  }

  /** Every chain and furthest tier goes: the Terror boards wiped (HOR-3096), every climb starts again. */
  clear() {
    this.heroes.clear();
    this.known.clear();
  }

  /** The players' chains and tiers go (a removal on request, once none of their runs is left). */
  forget(players: Set<string>) {
    for (const [key, chain] of [...this.heroes.entries()]) if (players.has(chain.player)) this.heroes.delete(key);
    for (const [key] of [...this.known.entries()]) if (players.has(key.slice(0, key.lastIndexOf('/')))) this.known.delete(key);
  }
}

/** A class's band on the tiers around a run: the median damage a second and kills a minute of its verified runs there. */
export type Band = { damage: number; kills: number } | null;

/** A run's damage a second and kills a minute (record.ts killSeconds), each over a minute or more, or 0 where it can't tell. */
export function paceOf(record: Pick<RunRecord, 'pace' | 'board' | 'time'>) {
  const p = record.pace;
  const seconds = p ? killSeconds(record, p) : 0;
  return {
    damage: p && p.damageSeconds >= 60 ? p.damage / p.damageSeconds : 0,
    kills: p && seconds >= 60 ? (p.kills / seconds) * 60 : 0,
  };
}

/** When an item was made, from its id's end (items.ts newId: Date.now in base 36, 8 characters), in seconds; or null. */
export function itemDate(id: string): number | null {
  if (id.length < 9 || id.length > 16) return null;
  const ms = parseInt(id.slice(-8), 36);
  // newId's dates: from 2025 to 2059, past which Date.now takes a ninth character.
  return Number.isFinite(ms) && ms >= Date.UTC(2025, 0, 1) && ms < 36 ** 8 ? Math.floor(ms / 1000) : null;
}

/**
 * The latest date an item of `record` can have been made (seconds): the run's end, the dates its climb record shows,
 * the latest its hero's records showed before (`seen`, HeroChain.ad) or the service's own clock (`now`, ms), whichever
 * is latest. Item dates are the device's (its Date.now), so a clock days off moves them and the run's end alike; one
 * that ran ahead and was put right dated its items then (HOR-3067's review), and one set back ends the run before them.
 */
export function itemsLatest(record: Pick<RunRecord, 'endedAt'>, climb: Partial<Pick<ClimbRecord, 'base' | 'fold' | 'steps'>> | undefined, seen: number, now: number) {
  const dates = [Date.parse(record.endedAt) / 1000, now / 1000, seen, climb?.base?.a ?? 0, climb?.fold?.b ?? 0, ...(climb?.steps ?? []).map((s) => s.a)];
  return Math.max(...dates.filter(Number.isFinite));
}

/**
 * Whether a run's worn items, her charms and her mercenary's fit the save: their levels where its heroes have been (a
 * tier past the furthest the save cleared, where a hero fought and fell, HOR-3051's price levels; or an older item's
 * the save's clock in minutes), and none made more than a day after `latest` (itemsLatest; by default the run's end).
 * A desktop player's 5 days ahead was held to the service's clock and marked so (the owner, 25 Oct).
 *
 * Never an item older than anything: the stash's, another hero's and one from before the chain all are, and the save's
 * `since` is no birth: 20261025.1 stamped an existing save as it first loaded (a player's tier 89, 25 Oct).
 */
export function itemsFit(record: RunRecord, climb: Pick<ClimbRecord, 'top' | 'deep'>, latest = Date.parse(record.endedAt) / 1000) {
  const until = latest + ITEM_DATE_SLACK;
  const most = Math.max(priceLevelMost(climb.deep + 1), (climb.top / 60) * 1.1 + ITEM_LEVEL_SLACK);
  // Her weapon set put away (HOR-5670) is held to the tier too, as her worn gear.
  const items: PackedItem[] = [...record.hero.gear.map((g) => g.item), ...(record.hero.swap ?? []).map((g) => g.item), ...(record.hero.charms ?? []).map((c) => c.item), ...(record.merc?.gear ?? []).map((g) => g.item)];
  return items.every((item) => {
    if (item.l > most) return false;
    const made = itemDate(item.i);
    return made === null || made <= until;
  });
}

/** What the service makes of a run's chain: its reasons (none: it counts), and the hero's new head with its key. */
export interface Verdict {
  why: Why[];
  head: { key: string; head: ChainHead; passed: Passed; seen: number } | null;
}

/**
 * The record version whose climb is walked: the Terror waves' (legit.ts WAVES_RECORD, HOR-3098). An older record's
 * clears were the old tiers', and no chain or furthest tier takes them after the wipe (HOR-3096).
 */
export const WALKED_FROM = 5;

/**
 * The verdict on `record` from `player` (her public id), its hero's chain heads in `chains`, and the class's band on
 * the tiers around it, at the service's clock `now` (ms). Only a tier run of the waves' records (WALKED_FROM) can fail
 * it; a difficulty's run walks too, to keep the hero's head. `key` is the record's hero's (climb.ts heroKey), null
 * without a record.
 */
export function verdict(record: RunRecord, key: string | null, player: string, chains: Chains, band: Band, now = Date.parse(record.endedAt)): Verdict {
  const tier = record.board.kind === 'tier' ? record.board.tier : 0;
  const climb = record.climb;
  if (record.v < WALKED_FROM) return { why: [], head: null };
  if (!climb || !key) return { why: tier ? ['chain'] : [], head: null };
  const cls = record.hero.class;
  const mine = chains.chainOf(key);
  const seen = mine && mine.player === player && mine.cls === cls ? (mine.ad ?? 0) : 0;
  const from = chains.from(key, player, cls, climb.base);
  // An Uber Tristram clear's own step has no tier's time (HOR-6643).
  const walked = walk(from, climb, { finale: record.act === FINALE_ACT_NAME });
  const ended = Math.floor(Date.parse(record.endedAt) / 1000);
  const head = { key, head: walkHead(walked, climb), passed: walked.passed, seen: Number.isFinite(ended) ? ended : 0 };
  if (!tier) return { why: [], head };
  const why = new Set<Why>();
  const own = climb.steps.at(-1);
  if (chains.restored(key, player, cls, walked.end, own)) why.add('restored');
  if (!own || own.t !== tier || !walked.last) why.add('chain');
  // Her own clear's problems, and what held the chain below it (an earlier clear that failed): a fingerprint changed
  // anywhere is the record's.
  else if (walked.last.size) for (const w of walked.why) why.add(w);
  if (walked.why.has('hash')) why.add('hash');
  if (band) {
    const pace = paceOf(record);
    if ((band.damage > 0 && pace.damage > band.damage * BAND_TIMES) || (band.kills > 0 && pace.kills > band.kills * BAND_TIMES)) why.add('band');
  }
  if (!itemsFit(record, climb, itemsLatest(record, climb, seen, now))) why.add('items');
  return { why: WHYS.filter((w) => why.has(w)), head };
}

/**
 * The head a record sent again ends on, and its tier if the hero still has it: the answer that trims it in the game.
 * None for a held head (`confirmation`).
 */
export function confirmationOf(record: RunRecord, key: string | null, chains: Chains): { h: string; t: number } | null {
  if (!record.climb || !key) return null;
  const head = chains.headOf(key, endOf(record.climb));
  return head && confirmation(head);
}

/** How many clears a run's record covers from its base: what its confirmation trims. */
export const throughOf = (climb: ClimbRecord) => climb.base.n + clearsOf(climb);
