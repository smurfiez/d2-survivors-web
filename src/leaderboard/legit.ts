// What makes a run legit (HOR-2866, docs/reference/leaderboard.md#what-makes-a-run-legit): the rules the leaderboard
// service held every run to before it stored one, whatever the game says of it (the old service, retired 19 Dec 2026;
// online play's board record holds runs to them too, src/game/online/boardRecord.ts). A run that breaks one is refused whole and never stored, and
// so is a run that carries any flag (integrity.ts, the game's joined to the service's): the owner's call, 24 Oct, that
// no flagged run shows on the board. Each limit is the game's own rule (rules.ts, rolls.ts,
// held equal to the game's by the tests) or, for what the game doesn't bound, a measure of the stored runs and the
// balance harness's best with a wide margin: a legit player must never be refused. Pure, no game imports.
import { readNumber } from '../game/numberText.ts';
import { RARITY_OF, type PackedItem } from './pack.ts';
import { heldTempers, TEMPER_STEP, temperRefused } from './forge.ts';
import { ATTACK_DAMAGE_MOST, AURA_ADDS, gearAttackDamageMost, DRUID_ADDS, PALADIN_ADDS, POISON_FLAT_UNTIL, shownAttackDamage } from './attack.ts';
import { CHARSI_FIND_MOST, charsiFindPart, endlessRanksCost, endlessRanksFor, FIND_MARGIN, gearFindMost, goldByMost, GOLD_FIND_MOST, MAGIC_FIND_MOST, PART_SLACK, shownGoldFind } from './find.ts';
import { attributesAddUp, historyPoints, levelFits, mercFits, recordFlags, sentFlags, timeFits, unionFlags } from './integrity.ts';
import { killSeconds, type RunRecord } from './record.ts';
import { charsiGold } from './wares.ts';
import { CARRY_ONE, charmFault, rollProblem, type ItemTables } from './rolls.ts';
import { CHARM_CELLS, CHARM_HEIGHTS, CLASS_PASSIVES, CLASS_SKILLS, legitStatPoints, MAX_MOD_POINTS, MAX_RESIST, MAX_TREE_PICKS, TERROR_MAX_RESIST, SHARED_PASSIVES, SKILL_MOD_NAMES, SLOTS, TIER_FASTEST_WAVES, TIER_TIME_LIMIT, tierLifeScale, tierMonsterCount } from './rules.ts';

/** Why a run is refused, in the order the rules are checked. */
export const REASONS = ['build', 'debug', 'patched', 'edited', 'fields', 'level', 'time', 'points', 'attributes', 'skills', 'mods', 'modPoints', 'gear', 'merc', 'forged', 'numbers', 'attack', 'find', 'ranks', 'pace'] as const;
export type Reason = (typeof REASONS)[number];

/** Each reason in a player's words, for the docs, the clean-up's list and the website. */
export const REASON_TEXT: Record<Reason, string> = {
  build: 'Not from a released build of the game, one replaced more than 45 days ago, or a Terror run played on a build a newer balance release replaced',
  debug: 'Played with a play-changing page parameter, or a dev build',
  patched: "The desktop app's files changed (a mod)",
  edited: 'An imported save with numbers no play gives',
  fields: "The run's own fields don't agree",
  level: 'A level or experience no hero can have',
  time: 'Faster than the bosses come, or a Terror tier past its time limit',
  points: "More stat points than D2 gives at the hero's level",
  attributes: "Attributes that don't add up to the hero's points and Charsi's ranks",
  skills: "A skill or passive of another class, past its maximum level, or more than the hero's slots",
  mods: "A skill modifier that isn't one of its skill's options",
  modPoints: `More skill modifiers on than the ${MAX_MOD_POINTS} points a class holds`,
  gear: 'An item outside the rolls the game gives',
  merc: 'A mercenary no hire can be, or his gear outside its rolls',
  forged: "An item the game didn't make: an id it never writes, or more made in one millisecond than it ever makes",
  numbers: 'Character screen numbers no gear gives',
  attack: "Attack Damage on the character screen past what any hero reaches, or far past what the hero's own gear, auras and mercenary give",
  find: "Magic Find or Gold Find on the character screen past what Charsi's ranks and the hero's own gear and charms give",
  ranks: "Charsi's Magic Find and Gold Find ranks on the character screen past what all the gold play could have earned buys",
  pace: "More kills a minute or damage a second than any hero reaches, or a Terror tier's kills for far less damage than its monsters' life",
};

/** The first build with a leaderboard (HOR-2716): no earlier one sends runs. */
export const FIRST_BUILD = '20261024.1';
/**
 * The record version of the Terror waves' build (HOR-3067, record.ts RECORD_VERSION 5): a tier run sent as an older
 * version was played under the old tiers (six minutes and a boss), and the Terror boards start again with the waves
 * (HOR-3096), so the service refuses it as `build` (HOR-3098, the user, 25 Oct). No release step sets it: every build
 * from the waves on sends it, and an older build's queue can't.
 */
export const WAVES_RECORD = 5;
/**
 * The record version of the build that brings a Terror tier's time limit (HOR-3409, record.ts RECORD_VERSION 6): a tier
 * clear sent from it past TIER_TIME_LIMIT is a record the game didn't make, as it ends the run at the limit. A version 5
 * clear was played with no limit, so a long one stands.
 */
export const TIME_LIMIT_RECORD = 6;
/** A clear's time may pass TIER_TIME_LIMIT by this much (seconds): the frame the boss falls in may straddle it. */
const TIME_LIMIT_SLACK = 1;
/**
 * A build stays good this many days after the next one comes out: a run waits up to 30 days in the queue
 * (leaderboardSend.ts QUEUE_DAYS), and a desktop app may update late.
 */
export const RECENT_DAYS = 45;
/**
 * Stat points past D2's for her level (d2StatPointsAtClear) a hero's save may hold (src/game/saveCheck.ts): one kept
 * from before the chest cap (HOR-1487, 21 Oct) carries what chests gave her then, which no hero gains since; the most
 * on the board of 24 Oct was 7,175 past, at tier 110, about twice over. Her save isn't edited, but her runs carry the
 * `points` flag, and the leaderboard refuses them (the owner, 24 Oct) until Akara's restart.
 */
export const PRE_CAP_POINTS = 15_000;
/**
 * The most kills a minute a Terror tier's run may have: the balance harness's best climb (an Amazon's, 1,251 a minute
 * over tiers 1-17, tools/harness/reports/baseline/push-20261023.1.json) three times over. A tier's monsters
 * (terrorWaves.ts tierMonsters, 5,200 at tier 400) can't fall faster than its waves come (FASTEST_WAVES, 99 s): about
 * 3,200 a minute at most.
 */
export const KILLS_A_MINUTE = 4000;
/**
 * And past it, by the tier's count (HOR-8136): past tier 100 a tier holds more monsters (rules.ts tierMonsterCount, 8,361
 * at tier 700), and a run riding the waves' hold kills them as fast as they come: its count over FASTEST_WAVES, a
 * minute. KILLS_COUNT_MARGIN times that holds a tier's elites and minions on top of its count (a clear kills 1.1-1.25
 * times it) and a hero faster than the bots: 4,000 to about tier 125, 7,601 at 700.
 */
export const KILLS_COUNT_MARGIN = 1.5;
/** The most kills a minute a run of Terror tier `tier` may have: KILLS_A_MINUTE, or its count's (HOR-8136). */
export const killsAMinuteMost = (tier: number) => Math.max(KILLS_A_MINUTE, Math.ceil((KILLS_COUNT_MARGIN * tierMonsterCount(tier) * 60) / TIER_FASTEST_WAVES));
/**
 * The most kills a minute a Normal, Nightmare or Hell run may have (HOR-5849): no waves hold a difficulty's, as the
 * Director tops its field up to its floor 8 monsters a frame (stage.ts TOP_UP_PER_FRAME), so a hero in endgame gear (one
 * Akara restarted at 99 keeps hers) kills as fast as she can. The stored Normal clears' highest of 1-2 Nov is 3,967 (a
 * Sorceress's at level 99), three times over; KILLS_A_MINUTE refused restarted heroes past it.
 */
export const DIFFICULTY_KILLS_A_MINUTE = 12_000;
/**
 * The most damage a second her character screen (its Damage row) or the run's meter may show: the stored runs' highest
 * of 24 Oct whose gear is within its rolls is 28 million (a Paladin's), ten times over. Past tier 31 a Terror tier's
 * climbs with its monsters' life (damageASecondMost, HOR-4054).
 */
export const DAMAGE_A_SECOND = 300_000_000;
/**
 * The most damage a second for each tier 1 monster's life a Terror tier's monsters have (HOR-4054): a clear deals its
 * monsters' life, which climbs by rules.ts tierLifeScale (52 times tier 1's at 131, 441 times at 400, the tier curve's
 * past tier 266, HOR-8337), so the flat
 * DAMAGE_A_SECOND would refuse fast legit clears somewhere past tier 150-200. The live runs' highest of 28 Oct by their
 * tier's life is 4.46 million (an Amazon's tier 13 in 113 s; the 800 fastest clears of every tier, 1 to 131: 2.83 million
 * past tier 90, a Paladin's tier 100 at 95 million a second), ten times over: 300 million to tier 31, then 1.5 billion
 * at 100, 2.3 billion at 131, 7.2 billion at 250, 19.8 billion at 400 (the tier curve's life past tier 266, HOR-8337:
 * it follows the monsters' life, never loosens against it). No cap here parts an edited weapon from a fast
 * legit clear (HOR-4306): the meter counts the life a hit takes, never the overkill, so an edited ×10^12 weapon of 29 Oct
 * dealt its tiers' life in about 112 s, at most 6.97 million by its tier's life, where the legit runs' highest that day
 * was 4.77 million (a Sorceress's tier 22 in 113 s). Her screen's Attack Damage tells it (`attack`).
 */
export const DAMAGE_A_LIFE_SECOND = 45_000_000;
/** A pace is read only over this many seconds: a few seconds' kills say nothing. */
const PACE_SECONDS = 60;
/**
 * The least damage a kill on Terror tier 1 may cost (HOR-3906), climbing with the tier's monsters' life (rules.ts
 * tierLifeScale): 8,151 at tier 10, 42,740 at 50, 117,936 at 100, 374,861 at 200 (the tier curve past 266, HOR-8337). The meter counts the life a hit
 * took, never the overkill (damageMeter.ts meterDealt): hers, her summons', her mercenary's, Crushing Blow's and Static
 * Field's alike, so a kill costs at least its monster's whole life. It's a fifth of tier 1's least, 17,889 (Act II's
 * Itchies, with their act's balance), so a run with many kills the meter never saw (a Frenzied Ice Spawn's own blast)
 * still passes; and about a twelfth of the live runs' 5th percentile of 27 Oct (44,000 at tier 1's life, at every
 * tier), at least 8 times under it in every band of tiers. A game edited so its monsters have almost no life while its
 * waves stay whole cleared tiers 51 to 219 at 1,000-7,000 a kill (27 Oct): 6 times under it at the least.
 */
export const DAMAGE_A_KILL = 3500;
/**
 * The floor is read only from this many kills: a tier's clear has about 2,500 at the least (terrorWaves.ts
 * tierMonsters), and an edited game's waves as many.
 */
export const FLOOR_KILLS = 1000;

/**
 * The most damage a second at Terror tier `tier`, 0 for none (a difficulty's run): DAMAGE_A_LIFE_SECOND by its
 * monsters' life, never under DAMAGE_A_SECOND (HOR-4054).
 */
export const damageASecondMost = (tier: number) => (tier > 0 ? Math.max(DAMAGE_A_SECOND, DAMAGE_A_LIFE_SECOND * tierLifeScale(tier)) : DAMAGE_A_SECOND);

/** The least damage a kill on tier `tier` may cost (DAMAGE_A_KILL, HOR-3906). */
export const damageAKillFloor = (tier: number) => DAMAGE_A_KILL * tierLifeScale(tier);

/**
 * `pace`, too little (HOR-3906): a Terror tier's run whose `damage` over `kills` is under its floor, from FLOOR_KILLS
 * kills. Every tier run's, Softcore's and Hardcore's, a replay's and the Cow tier's (whose herd has more life) alike.
 */
export const tooLittleDamage = (tier: number, damage: number, kills: number) => kills >= FLOOR_KILLS && damage < kills * damageAKillFloor(tier);

/**
 * An item id as the game writes it (items.ts newId, HOR-3370): up to 8 base-36 characters of a random number, then
 * Date.now in base 36, 8 characters from 2025 to 2059. A save editor's ids were 16-20 hex characters before a date, or
 * words ("barb90_weapon", "edit..."): 15 of 1,609 stored runs on 26 Oct, from 5 players, and no other.
 */
export const ITEM_ID_SHAPE = /^[0-9a-z]{0,8}[0-9a-z]{8}$/;
/**
 * An item id as the online server's actions write it (HOR-7088, saveActions.ts onlineId): the action's seed in base 36,
 * its place in the action in 2 characters, then the stamp's millisecond in 8. A seed from 36^6 on (nearly half the
 * uint32 seeds the server gives) takes 7 characters, "1" and 6 more, which makes the id 17, one past ITEM_ID_SHAPE
 * (HOR-7090); the rest are 16, which ITEM_ID_SHAPE holds. tests/onlineItemCheck.test.ts holds it to onlineId.
 */
export const ONLINE_ITEM_ID_SHAPE = /^1[0-9a-z]{16}$/;
/**
 * The most charms one millisecond may have made (HOR-3370): a charm only drops, about one a Hell run, so two from one
 * kill is already rare; of 1,609 stored runs on 26 Oct none had two, and a forged hero had ten.
 */
export const CHARMS_A_MILLISECOND = 2;
/**
 * The most items of any kind one millisecond may have made (HOR-3370): Charsi's stock is the most the game rolls at
 * once (meta.ts STOCK_SIZE, 6); of 1,609 stored runs on 26 Oct none had more than two.
 */
export const ITEMS_A_MILLISECOND = 7;

/**
 * How long after a balance release goes live a Terror run played on an older build still counts (HOR-3851): the run
 * under way as it went live, and a clock a little off. A run played before it counts whenever it's sent (the queue).
 */
export const TERROR_GRACE_MS = 2 * 3_600_000;

/** A released build as the service knows it: its id, the day it came out, and its whole build line when it has it. */
export interface Release {
  id: string;
  /** YYYY-MM-DD. */
  date: string;
  /** When it was released, an ISO time (the changelog's `at`, HOR-3851); a release from before has its day alone. */
  at?: string;
  /** It made heroes weaker (the changelog's `balance`): Terror runs from older builds played after it stop counting. */
  balance?: boolean;
  /** The build line its page carries, "20261024.1 ·09cabb71" (its release's build.json). */
  line?: string;
}

/** What the rules need besides the record. */
export interface LegitContext {
  /** The released builds, newest first; null when the service doesn't know them (its build isn't checked). */
  releases: Release[] | null;
  /** itemstats.json's uniques and bases; null when the service can't read it (a unique's rolls aren't checked). */
  tables: ItemTables | null;
  now: number;
  /** The local setup's dev and seed runs (LB_ACCEPT_DEV): their build and `debug` aren't held against them. */
  acceptDev: boolean;
  /** The record version the run was sent as (validateRecord gives every record back as RECORD_VERSION); unset, its own. */
  sent?: number;
  /** The online server's board (boardRecord.ts, HOR-7090): the record read against its own save (forgedProblem's `online`). */
  online?: boolean;
}

/** A build id's order: 20261024.1 → [20261024, 1]. */
function buildOrder(id: string): [number, number] | null {
  const m = /^(\d{8})\.(\d{1,3})$/.exec(id);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

const before = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

/** The build id a build line starts with: "20261024.1 ·09cabb71" → 20261024.1. */
export const buildIdOf = (line: string) => line.trim().split(/[\s·]/)[0];

/**
 * `build`: a release (its id among the releases, its whole line its release's when that's known), no older than the
 * leaderboard, and the current one or replaced less than RECENT_DAYS days ago.
 */
export function buildFits(line: string, releases: readonly Release[], now: number) {
  const id = buildIdOf(line);
  const order = buildOrder(id);
  const first = buildOrder(FIRST_BUILD)!;
  if (!order || before(order, first)) return false;
  const at = releases.findIndex((r) => r.id === id);
  if (at < 0) return false;
  const release = releases[at];
  // A trailing "+" is a release's own commit packaged with a tracked file changed (vite.config.ts): 20261103.2's
  // desktop installers were (HOR-6178), and the line is the game's word anyway.
  if (release.line !== undefined && release.line.replace(/\s+/g, '') !== line.replace(/\s+/g, '').replace(/\+$/, '')) return false;
  if (at === 0) return true;
  const replaced = Date.parse(`${releases[at - 1].date}T00:00:00Z`);
  return Number.isFinite(replaced) && now - replaced <= RECENT_DAYS * 86_400_000;
}

/** Whether build line or id `line` is an older build than id `than` (the clean-up's --terror-before, HOR-3861). */
export function olderBuild(line: string, than: string) {
  const a = buildOrder(buildIdOf(line));
  const b = buildOrder(than);
  return !!a && !!b && before(a, b);
}

/** When a release went live: its moment, or for one from before `at`, its day's end (the later: none refused early). */
export const liveAt = (r: Release) => (r.at ? Date.parse(r.at) : Date.parse(`${r.date}T00:00:00Z`) + 86_400_000);

/**
 * The build the Softcore Terror boards take runs from (the owner, 1 Nov, the class balance pass, HOR-4942: "only show
 * 20261101.1 or higher"; 5 Nov, 20261105.3's Forge: "only from 05.3 or more"): a Softcore Terror run from an older
 * build is refused, whenever it was played or sent.
 * The wipe took the boards empty; without this, runs played on the old balance inside TERROR_GRACE_MS, and queued ones
 * sent days later, came back onto them. Hardcore's boards weren't wiped and keep the grace. It holds once the releases
 * know that build (the live changelog does).
 */
export const SOFTCORE_TERROR_FROM = '20261105.3';

/**
 * `build`, for a Terror run, Softcore's or Hardcore's (HOR-3851, the owner, 27 Oct): no balance release newer than its
 * build had been live for TERROR_GRACE_MS when it ended. An open tab kept the old balance for a day after the nerfs
 * and climbed the tiers on it. By the run's end, not its arrival: a queued run played before still counts, and the
 * clean-up judges a stored run as it came. A Softcore one also from SOFTCORE_TERROR_FROM on. A build the releases
 * don't know is buildFits's.
 */
export function terrorBuildFits(record: Pick<RunRecord, 'board' | 'build' | 'endedAt' | 'mode'>, releases: readonly Release[]) {
  if (record.board.kind !== 'tier') return true;
  const order = buildOrder(buildIdOf(record.build));
  const fresh = releases.some((r) => r.id === SOFTCORE_TERROR_FROM);
  if (fresh && record.mode !== 'hc' && order && before(order, buildOrder(SOFTCORE_TERROR_FROM)!)) return false;
  const at = releases.findIndex((r) => r.id === buildIdOf(record.build));
  if (at <= 0) return true;
  const ended = Date.parse(record.endedAt);
  if (!Number.isFinite(ended)) return false;
  return releases.slice(0, at).every((r) => !r.balance || ended <= liveAt(r) + TERROR_GRACE_MS);
}

/** Whether a build line is newer than the leaderboard's first build, which every later one sends its pace from. */
const sendsPace = (line: string) => {
  const order = buildOrder(buildIdOf(line));
  return !!order && before(buildOrder(FIRST_BUILD)!, order);
};

/**
 * `time`, past the limit: a tier clear sent from the time limit's build (TIME_LIMIT_RECORD) whose time is past
 * TIER_TIME_LIMIT. The game ends such a run as a death at the limit (tierClock.ts). Held as a run comes in, by the
 * version it was sent as (`sent`, LegitContext.sent), never on a stored run: one read back is this version's whatever
 * it was sent as, and the old service's clean-up would have taken a long version 5 clear off.
 */
export function pastTimeLimit(record: Pick<RunRecord, 'board' | 'time'>, sent: number | undefined) {
  return record.board.kind === 'tier' && sent !== undefined && sent >= TIME_LIMIT_RECORD && record.time > TIER_TIME_LIMIT + TIME_LIMIT_SLACK;
}

/** `fields`: a tier's run has its act; the pace's seconds hold the run's time and the meter's. */
function fieldsAgree(record: RunRecord) {
  if (record.board.kind === 'tier' && record.act === undefined) return false;
  const pace = record.pace;
  if (pace && (pace.seconds + 1 < record.time || pace.damageSeconds > pace.seconds + 1)) return false;
  return true;
}

/** `points`: her stat points within D2's for her level and POINTS_GRACE's 20 (integrity.ts overPoints, its `points` flag). */
const pointsFit = (record: RunRecord) => historyPoints(record.hero.points) <= legitStatPoints(record.hero.level);

/** `skills`: her slots' worth at most, each hers and within its maximum level, none twice; her tree picks within theirs. */
function skillsAreHers(hero: RunRecord['hero']) {
  const own = CLASS_SKILLS[hero.class];
  const passives = { ...SHARED_PASSIVES, ...CLASS_PASSIVES[hero.class] };
  const ids = hero.skills.map((s) => s.id);
  const passiveIds = hero.passives.map((p) => p.id);
  return (
    hero.skills.length <= hero.slots &&
    hero.passives.length <= hero.slots &&
    new Set(ids).size === ids.length &&
    new Set(passiveIds).size === passiveIds.length &&
    hero.skills.every((s) => Object.hasOwn(own, s.id) && s.level <= own[s.id]) &&
    hero.passives.every((p) => Object.hasOwn(passives, p.id) && p.level <= passives[p.id]) &&
    hero.trees.every((t) => t <= MAX_TREE_PICKS)
  );
}

/**
 * `mods` (HOR-3048): a skill's or passive's modifier that isn't one of its own options (rules.ts SKILL_MOD_NAMES, the
 * game's SKILL_MODS), as `<skill>: <option>`, or null.
 */
function modProblem(hero: RunRecord['hero']) {
  for (const s of [...hero.skills, ...hero.passives]) {
    if (s.mod === undefined) continue;
    const options = Object.hasOwn(SKILL_MOD_NAMES, s.id) ? SKILL_MOD_NAMES[s.id] : null;
    if (!options || !Object.hasOwn(options, s.mod)) return `${s.id}: ${s.mod}`;
  }
  return null;
}

/** `modPoints` (HOR-3048): a point an option turned on, no more than a class holds (skillModSave.ts MAX_MOD_POINTS). */
const modPointsFit = (hero: RunRecord['hero']) => [...hero.skills, ...hero.passives].filter((s) => s.mod !== undefined).length <= MAX_MOD_POINTS;

/** The first of a set of worn items whose numbers are none the game rolls, as `<slot>: <why>`, or null. */
function gearProblem(gear: RunRecord['hero']['gear'], tables: ItemTables | null) {
  for (const g of gear) {
    const why = rollProblem(g.item, tables) ?? temperProblem(g.item);
    if (why) return `${g.slot}: ${why}`;
  }
  return null;
}

/**
 * Tempers on an item Temper refuses (HOR-7005, the owner, 6 Nov: "blue items with temper are not possible to be generated
 * since 20261105.3, so those items should not be allowed anymore"): a magic one holding any (forge.ts temperRefused,
 * HOR-6743), whatever the service's record of it says. 20261105.3's Forge reset every such item at its next look.
 */
export const temperProblem = (item: PackedItem) =>
  temperRefused(RARITY_OF[item.r]) && heldTempers(item.f) > 0 ? `${item.n}: tempers on a magic item` : null;

/**
 * Why her Charms window (HOR-1367) holds what no play gives, as `charms: <why>`, or null: a charm outside its base's
 * rolls (rolls.ts charmFault), two that overlap or one past the grid's edge, or a second of a CARRY_ONE unique (D2's carry1).
 */
function charmsProblem(charms: RunRecord['hero']['charms'], tables: ItemTables | null) {
  if (!charms) return null;
  const used = new Set<string>();
  const ones = new Set<string>();
  for (const { at: [x, y], item } of charms) {
    const why = charmFault(item, tables)?.why ?? temperProblem(item);
    if (why) return `charms: ${why}`;
    const height = CHARM_HEIGHTS[item.b];
    if (y + height > CHARM_CELLS.rows) return 'charms: one past the grid';
    for (let row = y; row < y + height; row++) {
      if (used.has(`${x},${row}`)) return 'charms: two on one cell';
      used.add(`${x},${row}`);
    }
    if (item.r === 'u' && CARRY_ONE.includes(item.n)) {
      if (ones.has(item.n)) return `charms: two of ${item.n}`;
      ones.add(item.n);
    }
  }
  return null;
}

/**
 * When the game made an item, in ms, from its id's end (items.ts newId); null for an id it never writes. `online`: the
 * online server's ids too (ONLINE_ITEM_ID_SHAPE).
 */
export function idMillis(id: string, online = false): number | null {
  if (!ITEM_ID_SHAPE.test(id) && !(online && ONLINE_ITEM_ID_SHAPE.test(id))) return null;
  const ms = parseInt(id.slice(-8), 36);
  return ms >= Date.UTC(2025, 0, 1) ? ms : null;
}

/**
 * `forged` (HOR-3370): an item of hers, her charms or her mercenary's the game didn't make, as `<where>: <why>`, or
 * null: an id it never writes, more charms made in one millisecond than CHARMS_A_MILLISECOND, or more items than
 * ITEMS_A_MILLISECOND. The rolls can't tell: an editor writes them within their limits. `online` (HOR-7090): a record
 * the online server reads against its own save (boardRecord.ts), whose ids are its actions' too (ONLINE_ITEM_ID_SHAPE),
 * and whose items one action makes many of at one stamp (a fresh save's first look at Charsi: her 6 wares, Akara's 6
 * and her gamble's 12), so the millisecond counts say nothing there.
 */
export function forgedProblem(record: Pick<RunRecord, 'hero' | 'merc'>, online = false) {
  const items = [
    ...record.hero.gear.map((g) => ({ where: g.slot, item: g.item })),
    ...(record.hero.swap ?? []).map((g) => ({ where: `swap ${g.slot}`, item: g.item })),
    ...(record.hero.charms ?? []).map((c) => ({ where: 'charms', item: c.item })),
    ...(record.merc?.gear ?? []).map((g) => ({ where: `merc ${g.slot}`, item: g.item })),
  ];
  const all = new Map<number, number>();
  const charms = new Map<number, number>();
  for (const { where, item } of items) {
    const ms = idMillis(item.i, online);
    if (ms === null) return `${where}: an id the game never writes`;
    if (online) continue;
    all.set(ms, (all.get(ms) ?? 0) + 1);
    if (item.t === 'charm') charms.set(ms, (charms.get(ms) ?? 0) + 1);
  }
  const most = (counts: Map<number, number>) => Math.max(0, ...counts.values());
  if (most(charms) > CHARMS_A_MILLISECOND) return `charms: ${most(charms)} made in one millisecond`;
  if (most(all) > ITEMS_A_MILLISECOND) return `${most(all)} items made in one millisecond`;
  return null;
}

/**
 * Her character screen's Damage row as a number: "73.5k" → 73,500, "6505k" → 6,505,000, "12.6B" and "4.2T" since
 * HOR-9160 (numberText.ts readNumber); null when it's no number.
 */
export function shownDamage(stats: RunRecord['hero']['stats']) {
  const value = stats.find((s) => s.label === 'Damage')?.value;
  return value === undefined ? null : readNumber(value);
}

/**
 * `numbers`: no resistance past the hard cap (a Terror tier run's, Terror's); her screen's damage a second within the most at the deepest tier the
 * record shows (damageASecondMost): the run's, or her save's furthest (ClimbRecord.deep), as her screen shows the hero
 * she is, and one from deep in the tiers replays an early tier or a difficulty.
 */
/**
 * How much the Forge's tempers on her gear may raise her screen's damage a second (HOR-6256): 1 + TEMPER_STEP of every
 * temper her worn items, her set put away and her charms hold, as a temper adds TEMPER_STEP of a line's roll (40% since
 * HOR-7514, a fifth before), or a level to a skill line: +100 to All Skills raised a level-20 Fire Bolt's shown damage
 * about 16 times (5 Nov), a hundred tempers on a 300% Enhanced Damage line about 31 times now, and this is 41 times at
 * a hundred. The tempers are the service's own
 * (`forged`), so no edited save carries them.
 */
export function temperedDamageScale(hero: Pick<RunRecord['hero'], 'gear' | 'swap' | 'charms'>) {
  const items = [...hero.gear, ...(hero.swap ?? []), ...(hero.charms ?? [])].map((g) => g.item);
  return 1 + items.reduce((sum, item) => sum + heldTempers(item.f), 0) * TEMPER_STEP;
}

function numbersFit(record: Pick<RunRecord, 'hero' | 'board' | 'climb'>) {
  const n = record.hero.numbers;
  // A Terror tier run's screen shows Terror's hard cap (HOR-5902); every other run's D2's.
  // Her screen shows a resistance whole (heroStats.ts), so Terror's 97.5 shows, and is sent, as 98 (HOR-6214).
  const most = Math.round(record.board.kind === 'tier' ? TERROR_MAX_RESIST : MAX_RESIST);
  if ([n.fireResist, n.coldResist, n.lightningResist, n.poisonResist].some((r) => r > most)) return false;
  const damage = shownDamage(record.hero.stats);
  const deepest = Math.max(record.board.kind === 'tier' ? record.board.tier : 0, record.climb?.deep ?? 0);
  return damage === null || damage <= damageASecondMost(deepest) * temperedDamageScale(record.hero);
}

/**
 * `attack` (HOR-4306): her character screen's Attack Damage, either hand's, within ATTACK_DAMAGE_MOST, and within the
 * most her gear and charms give (attack.ts gearAttackDamageMost) times what the record doesn't show of it, as
 * `<shown> past <most>`, or null: a Paladin's holy auras (PALADIN_ADDS); a Druid's Fire Claws (DRUID_ADDS); an aura on her or her mercenary's gear, an Iron
 * Wolf's Enchant, her gear's Enchant (a proc or charge of it, HOR-4025: Lava Gout's) or a desert hire's Holy Freeze
 * (AURA_ADDS). Every other hero's is her gear's alone. A set item with no
 * sets' table (an extraction older than HOR-174) leaves the gear's part unchecked, as the rolls are.
 */
/** skills.txt's Id of Enchant, whose fire a proc or charge of it puts on her attacks (HOR-4025). */
const ENCHANT = 52;
/** D2's stats that cast a skill from an item: its procs and its charges (their param the skill's Id). */
const SKILL_CASTS = new Set(['item_skillonhit', 'item_skillonattack', 'item_skillongethit', 'item_skillonkill', 'item_skillondeath', 'item_skillonlevelup', 'item_charged_skill']);

/** What the items' Forge tempers add to a gear sum (HOR-6256): the sum with them less the sum without, never below 0. */
function temperedExtra(sum: (items: PackedItem[]) => number | null, items: readonly PackedItem[]): number {
  if (!items.some((item) => item.f?.t)) return 0;
  const bare = items.map(({ f: _f, ...item }) => item);
  return Math.max(0, (sum([...items]) ?? 0) - (sum(bare) ?? 0));
}

export function attackProblem(record: Pick<RunRecord, 'hero' | 'merc' | 'build'>, tables: ItemTables | null): string | null {
  const shown = shownAttackDamage(record.hero.stats);
  if (shown === null) return null;
  const pct = (v: number) => `+${Math.round(v).toLocaleString('en')}%`;
  const items = [...record.hero.gear.map((g) => g.item), ...(record.hero.charms ?? []).map((c) => c.item)];
  // Its items' Forge tempers (HOR-6256) raise the flat ceiling by what they add, at the most anything multiplies it.
  const tempered = temperedExtra((list) => gearAttackDamageMost(list, record.hero.level, null), items) * PALADIN_ADDS;
  if (shown > ATTACK_DAMAGE_MOST + tempered) return `${pct(shown)} past ${pct(ATTACK_DAMAGE_MOST + tempered)}`;
  const gear = gearAttackDamageMost(items, record.hero.level, tables, olderBuild(record.build, POISON_FLAT_UNTIL));
  if (gear === null) return null;
  const merc = record.merc;
  const aura = [...record.hero.gear, ...(merc?.gear ?? [])].some((g) => g.item.s?.some(([stat]) => stat === 'item_aura'));
  const enchant = record.hero.gear.some((g) => g.item.s?.some(([stat, , skill]) => SKILL_CASTS.has(stat) && skill === ENCHANT));
  const adds = record.hero.class === 'paladin' ? PALADIN_ADDS : record.hero.class === 'druid' ? DRUID_ADDS : aura || enchant || merc?.type === 'ironWolf' || merc?.picks.some((p) => p.id === 'holyFreeze') ? AURA_ADDS : 1;
  // The row is rounded to a whole percent.
  const most = ((1 + gear / 100) * adds - 1) * 100 + 1;
  return shown > most ? `${pct(shown)} past the gear's ${pct(most)}` : null;
}

/**
 * `find` (HOR-4487): her character screen's Magic Find (`numbers.magicFind`) and Gold Find (its row) each within its
 * ceiling (find.ts MAGIC_FIND_MOST, GOLD_FIND_MOST), and within Charsi's most (CHARSI_FIND_MOST) plus the most her gear
 * and charms give (gearFindMost), half again (FIND_MARGIN), as `<row> <shown> past <most>`, or null. Nothing else
 * writes either row. A set item with no sets' table leaves the gear's part unchecked, as `attack`'s.
 */
export function findProblem(record: Pick<RunRecord, 'hero'>, tables: ItemTables | null): string | null {
  const items = [...record.hero.gear.map((g) => g.item), ...(record.hero.charms ?? []).map((c) => c.item)];
  const rows = [
    { find: 'magicFind', label: 'Magic Find', shown: record.hero.numbers.magicFind, ceiling: MAGIC_FIND_MOST, sign: '' },
    { find: 'goldFind', label: 'Gold Find', shown: shownGoldFind(record.hero.stats), ceiling: GOLD_FIND_MOST, sign: '+' },
  ] as const;
  for (const { find, label, shown, ceiling, sign } of rows) {
    if (shown === null) continue;
    const pct = (v: number) => `${sign}${Math.round(v).toLocaleString('en')}%`;
    // As `attack`'s, the flat ceiling raised by what the items' tempers add (HOR-6256).
    const flat = ceiling + FIND_MARGIN * temperedExtra((list) => gearFindMost(find, list, record.hero.level, null), items);
    if (shown > flat) return `${label} ${pct(shown)} past ${pct(flat)}`;
    const gear = gearFindMost(find, items, record.hero.level, tables);
    if (gear === null) continue;
    const most = FIND_MARGIN * (CHARSI_FIND_MOST + gear);
    if (shown > most) return `${label} ${pct(shown)} past the ranks' and gear's ${pct(most)}`;
  }
  return null;
}

/** The sheet's two find rows, the record's items that make them, and Charsi's ranks of each as the record names them. */
function findRows(record: Pick<RunRecord, 'hero'>) {
  const items = [...record.hero.gear.map((g) => g.item), ...(record.hero.charms ?? []).map((c) => c.item)];
  const ranks = record.hero.findRanks;
  const rows = [
    { find: 'magicFind', label: 'Magic Find', shown: record.hero.numbers.magicFind, ranks: ranks?.magicFind },
    { find: 'goldFind', label: 'Gold Find', shown: shownGoldFind(record.hero.stats), ranks: ranks?.goldFind },
  ] as const;
  return { items, rows };
}

/**
 * `ranks` (HOR-4631, HOR-5357): the gold Charsi's ranks cost past what any save can have earned by the run's end
 * (find.ts goldByMost; a time past `now` counts as `now`), as `<ranks>: <gold> past <most>`, or null. A save that has
 * gone deep earns more an hour (HOR-5676): its deepest tier is the run's or its climb record's, whichever is deeper. Only bought ranks
 * raise them, and their price climbs as the square: an edited save code made legit again by a re-draft keeps its ranks
 * (meta.ts legitAgain), and 66 saves on 29 Oct held 336 million to 165 billion gold's worth.
 * - A record naming every ware's ranks (`charsiRanks`, HOR-5357) is priced on them all, each at the game's price
 *   (wares.ts charsiGold): the pierces, Damage Reduced and the rest never show on her screen.
 * - One naming only the find ranks (`findRanks`, HOR-4797) is priced on those, as named: they're the save's count. A
 *   record held to the lower of them and the screen's reading let an edited save's 999 of each through (once, in October),
 *   the reading being the sheet less her gear's most, his part at its least.
 * - One naming neither is read off her character screen, each row less her gear's most (endlessRanksFor), and a row
 *   whose gear can't be told is left out.
 */
export function ranksProblem(record: Pick<RunRecord, 'hero' | 'endedAt' | 'board' | 'climb'>, tables: ItemTables | null, now: number): string | null {
  const most = goldMost(record, now);
  const named = record.hero.charsiRanks;
  if (named) {
    const gold = charsiGold(named);
    const held = Object.entries(named).flatMap(([id, r]) => (r && r[1] > 0 ? [`${id} ${r[0]} + ${r[1]}`] : []));
    return gold > most ? `${held.join(', ') || 'whole ranks'}: ${gold$(gold)} gold past ${gold$(most)}` : null;
  }
  const { items, rows } = findRows(record);
  let gold = 0;
  const held: string[] = [];
  for (const { find, label, shown, ranks } of rows) {
    let n: number;
    if (ranks) n = ranks[1];
    else {
      const gear = shown === null ? null : gearFindMost(find, items, record.hero.level, tables);
      if (shown === null || gear === null) continue;
      n = endlessRanksFor(shown - gear);
    }
    gold += endlessRanksCost(find, n);
    if (n > 0) held.push(`${label} 10 + ${n}`);
  }
  return gold > most ? `${held.join(', ')}: ${gold$(gold)} gold past ${gold$(most)}` : null;
}

/**
 * How far past goldByMost Charsi's ranks may cost before a run is refused (the owner, 1 Nov): twice it. The guard on the
 * database of 1 Nov found heavy buyers 2% to 70% past it (155 Magic Find and 44 Gold Find ranks past the maximum, 408
 * million gold against 396), where an edited save's ranks run to tens of billions.
 */
export const RANKS_GOLD_SLACK = 2;
/**
 * What Charsi's ranks may cost by `record`'s end: RANKS_GOLD_SLACK times what any save as deep as it can have earned
 * (find.ts goldByMost), a time past `now` counting as `now`.
 */
function goldMost(record: Pick<RunRecord, 'endedAt' | 'board' | 'climb'>, now: number) {
  const ended = Date.parse(record.endedAt);
  return RANKS_GOLD_SLACK * goldByMost(Number.isFinite(ended) ? Math.min(ended, now) : now, deepestTier(record));
}
/** The deepest Terror tier `record` shows (HOR-5676): its own board's, or its climb record's furthest (climb.ts ClimbRecord.deep). */
const deepestTier = (record: Pick<RunRecord, 'board' | 'climb'>) => Math.max(record.board.kind === 'tier' ? record.board.tier : 0, record.climb?.deep ?? 0);
const gold$ = (v: number) => Math.round(v).toLocaleString('en');

/**
 * A character screen showing more Magic Find or Gold Find than the record's Charsi ranks (`findRanks`) and its gear's
 * most give (HOR-4797), as `<row> <shown> past <most> (ranks <whole> + <extra>, gear <most>)`, or null; none for a record
 * without the ranks or a row whose gear can't be told. Logged, never refused: it tells whether a legit sheet ever runs
 * past its own record, which the inferred `ranks` of the records before would have read as bought ranks.
 */
export function findPastRanks(record: Pick<RunRecord, 'hero'>, tables: ItemTables | null): string | null {
  const { items, rows } = findRows(record);
  const past: string[] = [];
  for (const { find, label, shown, ranks } of rows) {
    if (!ranks || shown === null) continue;
    const gear = gearFindMost(find, items, record.hero.level, tables);
    if (gear === null) continue;
    const most = charsiFindPart(ranks) + gear + PART_SLACK;
    if (shown > most) past.push(`${label} ${shown} past ${Math.round(most * 10) / 10} (ranks ${ranks[0]} + ${ranks[1]}, gear ${gear})`);
  }
  return past.length ? past.join('; ') : null;
}

/**
 * A refusal as the service logs it (HOR-4797): its reasons, then `ranks`' own words, so a near miss tells itself from an
 * edited save's 999 ranks in the log alone. Never the player's.
 */
export function refusalLine(record: RunRecord, ctx: LegitContext, reasons: readonly Reason[]) {
  const ranks = reasons.includes('ranks') ? ranksProblem(record, ctx.tables, ctx.now) : null;
  return `${reasons.join('+')}${ranks ? `; ranks: ${ranks}` : ''}`;
}

/**
 * `pace`: kills a minute (over record.ts killSeconds: a tier's over its time, HOR-4168) and damage a second within
 * theirs, and a tier's damage a kill at least its floor (tooLittleDamage, HOR-3906), each read over a minute or more;
 * sent by every build after the first.
 */
function paceFits(record: RunRecord) {
  const pace = record.pace;
  if (!pace) return !sendsPace(record.build);
  const seconds = killSeconds(record, pace);
  const killsMost = record.board.kind === 'tier' ? killsAMinuteMost(record.board.tier) : DIFFICULTY_KILLS_A_MINUTE;
  if (seconds >= PACE_SECONDS && (pace.kills * 60) / seconds > killsMost) return false;
  if (pace.damageSeconds < PACE_SECONDS) return true;
  if (pace.damage / pace.damageSeconds > damageASecondMost(record.board.kind === 'tier' ? record.board.tier : 0)) return false;
  return record.board.kind !== 'tier' || !tooLittleDamage(record.board.tier, pace.damage, pace.kills);
}

/** One rule a run broke: its reason, and for gear a few fixed words on which item and why (never the player's). */
export interface Breach {
  reason: Reason;
  detail?: string;
}

/**
 * Every rule `record` breaks, then every flag it carries that no rule named (detail `flagged`): none for a legit run.
 * The game's `gear` flag is also an item its own reader refuses; since HOR-2879 a long Terror climb's items read back.
 */
export function breaches(record: RunRecord, ctx: LegitContext): Breach[] {
  const out: Breach[] = [];
  const add = (reason: Reason, detail?: string) => out.push(detail ? { reason, detail } : { reason });
  // A tier run from before the waves (WAVES_RECORD) is an older build's, whatever its build line says.
  const beforeWaves = record.board.kind === 'tier' && (ctx.sent ?? record.v) < WAVES_RECORD;
  const built = !ctx.releases || (buildFits(record.build, ctx.releases, ctx.now) && terrorBuildFits(record, ctx.releases));
  if ((!ctx.acceptDev && !built) || beforeWaves) add('build');
  if (!ctx.acceptDev && record.notes.includes('debug')) add('debug');
  if (record.notes.includes('patched')) add('patched');
  if (record.notes.includes('edited')) add('edited');
  if (!fieldsAgree(record)) add('fields');
  if (!levelFits(record.hero)) add('level');
  if (!timeFits(record) || pastTimeLimit(record, ctx.sent)) add('time');
  if (!pointsFit(record)) add('points');
  if (!attributesAddUp(record.hero)) add('attributes');
  if (!skillsAreHers(record.hero)) add('skills');
  const mod = modProblem(record.hero);
  if (mod) add('mods', mod);
  if (!modPointsFit(record.hero)) add('modPoints');
  const slots = record.hero.gear.map((g) => g.slot);
  // Her weapon set put away too (HOR-5670): its items within their rolls, as the worn ones.
  const gear = gearProblem(record.hero.gear, ctx.tables) ?? gearProblem(record.hero.swap ?? [], ctx.tables) ?? charmsProblem(record.hero.charms, ctx.tables);
  if (gear || new Set(slots).size !== slots.length || !slots.every((s) => (SLOTS as readonly string[]).includes(s))) add('gear', gear ?? undefined);
  const mercGear = record.merc ? gearProblem(record.merc.gear, ctx.tables) : null;
  if (mercGear || !mercFits(record)) add('merc', mercGear ?? undefined);
  const forged = forgedProblem(record, !!ctx.online);
  if (forged) add('forged', forged);
  if (!numbersFit(record)) add('numbers');
  const attack = attackProblem(record, ctx.tables);
  if (attack) add('attack', attack);
  const find = findProblem(record, ctx.tables);
  if (find) add('find', find);
  const ranks = ranksProblem(record, ctx.tables, ctx.now);
  if (ranks) add('ranks', ranks);
  if (!paceFits(record)) add('pace');
  for (const flag of unionFlags(sentFlags(record), recordFlags(record))) if (!out.some((b) => b.reason === flag)) add(flag, 'flagged');
  return out;
}

/** The reasons alone, each once. */
export const refusals = (record: RunRecord, ctx: LegitContext): Reason[] => [...new Set(breaches(record, ctx).map((b) => b.reason))];

/**
 * Whether a run refused for `reasons` is one no later service takes (HOR-5781): a Terror run refused for `build` alone,
 * its build a release, but older than its boards (SOFTCORE_TERROR_FROM, a balance release past TERROR_GRACE_MS, a record
 * from before the waves). The service answers it 410, which the game drops at once (leaderboardSend.ts), where a 422
 * keeps it queued for two days and eight tries: the runs queued before 1 Nov's wipe were sent again ahead of every new
 * clear, and a player's new runs waited for days behind them.
 */
export function goneForGood(record: RunRecord, ctx: LegitContext, reasons: readonly Reason[]) {
  if (reasons.length !== 1 || reasons[0] !== 'build' || record.board.kind !== 'tier') return false;
  if ((ctx.sent ?? record.v) < WAVES_RECORD) return true;
  return !!ctx.releases && buildFits(record.build, ctx.releases, ctx.now) && !terrorBuildFits(record, ctx.releases);
}
