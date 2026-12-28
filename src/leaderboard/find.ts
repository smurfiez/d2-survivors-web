// Her character screen's Magic Find and Gold Find against what makes them (HOR-4487, docs/reference/leaderboard.md#what-makes-a-run-legit):
// the rows are Player.magicFind and Player.goldGain (heroStats.ts), which only Charsi's ranks (meta.ts POWER_UPS
// magicFind, goldFind: ten a rank, and his endless ranks past them, extraWorth) and her gear and charms (items.ts
// applyGear, gearLevelUp: gearTotals' magicFind and goldFind at her level, levelledTotals) ever write. A Terror tier's
// pay goes on the drop roll and the gold picked up (pickups.ts, upgrades.ts runPay), never on her. A game edited in
// memory (29 Oct: a Hardcore Sorceress at exactly 5000% and +999,900%) shows it there, as no ranks and gear can. This
// works out the most her gear's can be from what the record holds, the same sums gearTotals makes, each term at its
// largest; tests/leaderboardFind.test.ts holds it at or over the game's own for every unique, set item and runeword and
// its numbers equal to the game's. Pure, no game imports.
import { withJewels, type PackedItem, type PackedStat } from './pack.ts';
import type { ItemTables, UniqueProp } from './rolls.ts';
import { tierMonsterCount } from './rules.ts';

/** meta.ts POWER_UPS magicFind.maxRank and goldFind.maxRank: Charsi's ranks before his endless ones. */
export const CHARSI_FIND_RANKS = 10;
/** What a rank of Charsi's Magic Find gives (POWER_UPS magicFind.apply), and of his Gold Find (goldFind's, in %). */
export const FIND_A_RANK = 10;
/** meta.ts MAX_EXTRA_RANKS: the most ranks past the maximum a save holds. */
export const MAX_EXTRA_RANKS = 999;
/** meta.ts extraRankWorth: the kth rank past the maximum is worth this share of a rank over √k. */
const EXTRA_SHARE = 0.2;

/** What `n` of Charsi's ranks past the maximum are worth in all, in ranks (meta.ts extraWorth). */
export function extraWorth(n: number) {
  let worth = 0;
  for (let k = 1; k <= n; k++) worth += EXTRA_SHARE / Math.sqrt(k);
  return worth;
}

/** The most Magic Find (%) Charsi's ranks give, and Gold Find (+%): every rank and every endless one, about 223.5. */
export const CHARSI_FIND_MOST = FIND_A_RANK * (CHARSI_FIND_RANKS + extraWorth(MAX_EXTRA_RANKS));

/**
 * The most Magic Find (%) the sheet may show, whatever she wears: over twice the most any kit gives with all of
 * Charsi's ranks, 1,281% (every slot, both hands and the Charms window's cells at their best and the largest set's
 * bonuses at once, which no kit is: tests/leaderboardFind.test.ts), and 4.3 times the highest of the 51,490 legit runs
 * kept whole on 29 Oct, 705.5% (a Barbarian's, gear 582). A run past it is refused whatever its gear, even when the
 * service can't read the item tables. The edited Sorceress of 29 Oct showed 5000%.
 */
export const MAGIC_FIND_MOST = 3000;
/**
 * The most Gold Find (+%) the sheet may show, as MAGIC_FIND_MOST: the most any kit gives is +2,732%, the highest of the
 * legit runs +1,621% (gear 1,491); hers +9,900% and +999,900%.
 */
export const GOLD_FIND_MOST = 6000;
/**
 * How far past Charsi's most and her gear's the sheet may go: half again, at least 112 points. The game's sum is exact:
 * of the 51,490 legit runs kept whole on 29 Oct (6,777 players), none is past it by more than the row's rounding, and
 * many sit right on it (39 players hold all of Charsi's 999 endless ranks). So this is room for what the record can't
 * show or a later build adds, never for a legit sheet of now.
 */
export const FIND_MARGIN = 1.5;

/** The game's mods (a magic, rare or runeword's) and D2's stats (a unique's, set item's) for each, flat and a level. */
const FIND = {
  magicFind: { mod: 'magicFind', modPerLevel: 'magicFindPerLevel', stat: 'item_magicbonus', statPerLevel: 'item_find_magic_perlevel' },
  goldFind: { mod: 'goldFind', modPerLevel: 'goldFindPerLevel', stat: 'item_goldbonus', statPerLevel: 'item_find_gold_perlevel' },
} as const;
export type Find = keyof typeof FIND;

/** A per-level stat at `level`, D2's way: eighths a level, rounded down (items.ts perLevel). */
const perLevel = (eighths: number, level: number) => Math.floor((eighths * level) / 8);

/** A D2 stat's share of `find`, a negative one taken as none. */
function statShare(find: Find, stat: string, raw: number, level: number) {
  const value = Math.max(0, raw);
  if (stat === FIND[find].stat) return value;
  if (stat === FIND[find].statPerLevel) return perLevel(value, level);
  return 0;
}

/** A table property's share at its most: every stat it sets at its `max`. */
const propsShare = (find: Find, props: readonly UniqueProp[], level: number) =>
  props.reduce((sum, p) => sum + p.stats.reduce((s, { stat }) => s + statShare(find, stat, p.max, level), 0), 0);

/** The most one set's own bonuses (sets.txt's partial and full, worn whole) give: the record doesn't name the set. */
function setsMost(find: Find, sets: NonNullable<ItemTables['sets']>, level: number) {
  let most = 0;
  for (const set of Object.values(sets)) most = Math.max(most, set.partial.reduce((sum, place) => sum + propsShare(find, place, level), 0) + propsShare(find, set.full, level));
  return most;
}

/**
 * The most `find` her gear and charms give at her level (gearTotals, levelledTotals), or null when it can't be told (a
 * set item worn and no sets' table): each mod and stat as it is, a set item's green bonuses every one, and the largest
 * set's own bonuses.
 */
export function gearFindMost(find: Find, items: readonly PackedItem[], level: number, tables: ItemTables | null): number | null {
  let sum = 0;
  let sets = false;
  // Each item's jewels with it (HOR-4663): an Emerald's or of Prosperity's Magic Find, of Avarice's Gold Find.
  for (const item of withJewels(items)) {
    for (const [stat, raw] of item.m ?? []) {
      if (stat === FIND[find].mod) sum += Math.max(0, raw);
      else if (stat === FIND[find].modPerLevel) sum += perLevel(Math.max(0, raw), level);
    }
    for (const [stat, value] of [...(item.s ?? []), ...(item.g ?? []).flat()] as PackedStat[]) sum += statShare(find, stat, value, level);
    if (item.r === 's') sets = true;
  }
  if (sets) {
    if (!tables?.sets) return null;
    sum += setsMost(find, tables.sets, level);
  }
  return sum;
}

/** Her character screen's Gold Find row: "+999,900%" → 999900, "-5%" → -5; null when it's none. */
export function shownGoldFind(stats: readonly { label: string; value: string }[]): number | null {
  const m = /([+-]?\d+(?:\.\d+)?)%/.exec(stats.find((s) => s.label === 'Gold Find')?.value.replace(/,/g, '') ?? '');
  return m ? Number(m[1]) : null;
}

// HOR-4631: the gold Charsi's ranks cost against what play could have paid by the run's end. The sheet less the
// gear's most is Charsi's part at its least, so the endless ranks it takes and their price are their least too.

/** meta.ts POWER_UPS magicFind.baseCost and goldFind.baseCost: a ware's first rank's price. */
export const CHARSI_BASE_COST: Record<Find, number> = { magicFind: 150, goldFind: 100 };
/** meta.ts COST_GROWTH: rank r + 1 costs baseCost (r + 1)^this. */
const COST_GROWTH = 1.5;
/** meta.ts EXTRA_COST_STEP: the kth rank past the maximum costs the last rank's price times (1 + k / this)². */
const EXTRA_COST_STEP = 4;
/** meta.ts powerUpCost: rank `rank + 1`'s price. */
const rankCost = (find: Find, rank: number) => Math.round((CHARSI_BASE_COST[find] * Math.pow(rank + 1, COST_GROWTH)) / 10) * 10;
/** meta.ts extraRankCost: the kth rank past the maximum's price. */
export const extraRankCost = (find: Find, k: number) => Math.round((rankCost(find, CHARSI_FIND_RANKS - 1) * (1 + k / EXTRA_COST_STEP) ** 2) / 10) * 10;

/**
 * The most gold play pays an hour to tier 90 (GOLD_MEASURED_TIER): the balance harness's best is 72,000 from sales (Hell,
 * HOR-3051, docs/balance/2026-10-25-price-level.md; Terror tiers 10-90 40,000-45,000) with small gold piles beside them,
 * so this is over ten times it, played without a break. Deeper, goldAnHourMost.
 */
export const GOLD_AN_HOUR_MOST = 1_000_000;
/** The first release's day (the changelog's first entry): no save holds gold from before it. */
export const FIRST_RELEASE_AT = Date.parse('2026-10-15T00:00:00Z');

// HOR-5676: a Terror clear pays more gold the deeper it is, so GOLD_AN_HOUR_MOST grows past GOLD_MEASURED_TIER as a
// clear's gold does. A clear's gold is its piles, times Gold Find and the tier's gold, and its drops sold to Charsi, which
// come more often (terrorAffixes.ts tierPay items) and sell for more (items.ts priceLevel) a tier. The sales grow
// fastest: a clear at tier 190 pays about 2.9 times tier 90's, at tier 300 about 6.2 times.

/**
 * A Terror clear's gold, as the game pays it. Each number is the game's or measured, held to the game's by
 * tests/leaderboardFind.test.ts, but two the bank can't date, which stay at what the game paid before HOR-5676, the
 * higher: the tier's gold past `rampTier` at `pastRamp`'s +2% a tier (the game's is +1%), and the price level rising
 * `pricePerTier` a tier past tier 100 (the game's stops there, items.ts TERROR_PRICE_TOP). Gold earned at the old prices
 * is still in banks, so the allowance never falls below what it was.
 */
export const CLEAR_GOLD = {
  /** terrorAffixes.ts PAY_PER_TIER.gold (%) to RAMP_TIER, and PAY_PAST_RAMP.gold as it was before HOR-5676. */
  perTier: 3,
  rampTier: 40,
  pastRamp: 2,
  /** Its gold piles before Gold Find and the tier's gold: the live build's tier-25 clears (check-4fb58299), 4.8 a kill over about 4,700 kills. */
  piles: 23_000,
  /** The Gold Find (1 + its share) the piles are taken at: Charsi's ten ranks and none from gear, where the sales weigh most and grow the allowance most. */
  goldGain: 2,
  /** Its drops at no tier: the same clears dropped 66 at tier 25, which pays +50% items. */
  drops: 44,
  /** terrorAffixes.ts PAY_PER_TIER.items (%): more drops a tier. */
  dropsPerTier: 2,
  /** items.ts priceLevel's Terror tier: TERROR_PRICE_FROM and TERROR_PRICE_PER_TIER a tier, with no TERROR_PRICE_TOP here. */
  priceFrom: 105,
  pricePerTier: 8,
  /** items.ts sellPrice: two gold a price level, over its rarity's (the same clears' drops, 40 on average). */
  pricePerLevel: 2,
  rarityPrice: 40,
  /** Charsi's five Sell Price ranks (meta.ts CHARSI_SELL, 10% a rank). */
  sellShare: 1.5,
} as const;

/** The tier GOLD_AN_HOUR_MOST covers: the harness measured gold to it (HOR-3051). */
export const GOLD_MEASURED_TIER = 90;
/**
 * The deepest tier the allowance grows to (HOR-5676): over twice the deepest any class had cleared on 31 Oct (220), so a
 * record claiming tier 9999 buys no allowance an edited save's ranks fit in.
 */
export const GOLD_TIER_MOST = 500;

/** What a Terror clear of `tier` pays in gold (CLEAR_GOLD): its piles and its drops sold, as many more as its count past tier 100 (HOR-8136). */
export function clearGold(tier: number) {
  const c = CLEAR_GOLD;
  const tierGold = (c.perTier * Math.min(tier, c.rampTier) + c.pastRamp * Math.max(0, tier - c.rampTier)) / 100;
  // Past tier 100 a tier holds more monsters (HOR-8136), each a kill's piles and drops: as many more of both.
  const count = tierMonsterCount(tier) / tierMonsterCount(tier, false);
  const piles = c.piles * count * (c.goldGain + tierGold);
  const drops = c.drops * count * (1 + (c.dropsPerTier * tier) / 100);
  const price = c.rarityPrice + c.pricePerLevel * (c.priceFrom + c.pricePerTier * tier);
  return piles + drops * price * c.sellShare;
}

/**
 * What the game itself paid a tier past its ramp in gold, and the tier its drops' price level stops at
 * (terrorAffixes.ts PAY_PAST_RAMP.gold, items.ts TERROR_PRICE_TOP): CLEAR_GOLD keeps the higher numbers of before
 * HOR-5676 for its allowance, this the game's, for the gold a boss pays (pitGold). tests/pitPay.test.ts holds them to the game's.
 */
export const PAID = { pastRamp: 1, priceTop: 100 } as const;

/**
 * A Terror clear's gold as the game paid it before HOR-8179, at CLEAR_GOLD's Gold Find (Charsi's ten ranks): its piles,
 * its drops sold, and the tier's gold (+%, over 1) the piles were picked up at.
 */
export function clearGoldPaid(tier: number) {
  const c = CLEAR_GOLD;
  const t = Math.max(0, tier);
  const tierGold = (c.perTier * Math.min(t, c.rampTier) + PAID.pastRamp * Math.max(0, t - c.rampTier)) / 100;
  const count = tierMonsterCount(t) / tierMonsterCount(t, false);
  const piles = c.piles * count * (c.goldGain + tierGold);
  const drops = c.drops * count * (1 + (c.dropsPerTier * t) / 100);
  const price = c.rarityPrice + c.pricePerLevel * (c.priceFrom + c.pricePerTier * Math.min(t, PAID.priceTop));
  return { piles, sales: drops * price * c.sellShare, tierGold };
}

/**
 * What a tier's affixes made of its gold piles, at 3 or more over none (terrorAffixes.ts tierPay `drops`: D2's NoDrop at
 * /players 7 over /players 1, (1 - 0.15) / (1 - 0.625)): CLEAR_GOLD's clears, at tier 25, held 5 affixes, as every tier
 * from 12 does.
 */
export const PILES_AFFIXES = (1 - 0.15) / (1 - 0.625);

/**
 * The Pit's chest pays this share of the clear's gold piles (the owner, 17 Nov: "Yes, a quarter"; the endgame economy,
 * docs/balance/2026-11-17-endgame-economy.md): the whole made the Pit pay gold as fast as The Siege, gold's farm.
 */
export const PIT_GOLD_SHARE = 1 / 4;

/**
 * The gold pile a Terror tier's boss drops as he falls (HOR-8179, the Pit: no gold before him), before her Gold Find
 * and the tier's gold, which she picks it up at (pickups.ts collect), in a tier whose affixes pay `drops` of its gold
 * piles (terrorAffixes.ts tierPay): PIT_GOLD_SHARE of the clear's piles as the game paid them (clearGoldPaid), by its
 * affixes. The clear's drops sold aren't in it: there are none to sell.
 */
export function pitPile(tier: number, drops = PILES_AFFIXES) {
  const paid = clearGoldPaid(tier);
  const piles = (paid.piles / (CLEAR_GOLD.goldGain + paid.tierGold)) * (drops / PILES_AFFIXES);
  return Math.round(piles * PIT_GOLD_SHARE);
}

/**
 * The boss's pile before Gold Find in a tier of 3 affixes or more (pitPile): picked up at Charsi's ten ranks of Gold
 * Find and none from gear it's a quarter of the clear's piles at those ranks.
 */
export const pitGold = (tier: number) => pitPile(tier);

/**
 * The most gold play pays an hour for a save whose deepest tier is `tier` (0 for none): GOLD_AN_HOUR_MOST to
 * GOLD_MEASURED_TIER, and past it as much more as a clear there pays (clearGold), up to GOLD_TIER_MOST's.
 */
export const goldAnHourMost = (tier: number) =>
  GOLD_AN_HOUR_MOST * Math.max(1, clearGold(Math.min(Math.max(0, tier), GOLD_TIER_MOST)) / clearGold(GOLD_MEASURED_TIER));

/** The most gold a save whose deepest tier is `tier` can have earned by `at` (ms): goldAnHourMost every hour since FIRST_RELEASE_AT. */
export const goldByMost = (at: number, tier = 0) => (goldAnHourMost(tier) * Math.max(0, at - FIRST_RELEASE_AT)) / 3_600_000;
/** What the sheet's rounding may add to Charsi's part, a point either row (Magic Find to a tenth, Gold Find to a whole). */
export const PART_SLACK = 1;

/** Each count of ranks past the maximum's worth in ranks, and each ware's price for that many, 0 to MAX_EXTRA_RANKS. */
let ladder: { worth: number[]; cost: Record<Find, number[]> } | null = null;
function rankLadder() {
  if (ladder) return ladder;
  const worth = [0];
  const cost: Record<Find, number[]> = { magicFind: [0], goldFind: [0] };
  for (let k = 1; k <= MAX_EXTRA_RANKS; k++) {
    worth.push(worth[k - 1] + EXTRA_SHARE / Math.sqrt(k));
    for (const find of ['magicFind', 'goldFind'] as const) cost[find].push(cost[find][k - 1] + extraRankCost(find, k));
  }
  return (ladder = { worth, cost });
}

/** The fewest of Charsi's ranks past the maximum that make a part of `part` (%) of the sheet, 0 within his 10 ranks. */
export function endlessRanksFor(part: number) {
  const { worth } = rankLadder();
  const want = part - PART_SLACK;
  for (let n = 0; n <= MAX_EXTRA_RANKS; n++) if (FIND_A_RANK * (CHARSI_FIND_RANKS + worth[n]) >= want) return n;
  return MAX_EXTRA_RANKS;
}

/** What `n` of Charsi's ranks of `find` past the maximum cost in all. */
export const endlessRanksCost = (find: Find, n: number) => rankLadder().cost[find][Math.max(0, Math.min(MAX_EXTRA_RANKS, n))];

/**
 * What Charsi's ranks of a find ware give the sheet (%), as a record names them (record.ts FindRanks, HOR-4797): ten a
 * rank to his maximum, then his endless ones' worth (meta.ts effectiveRank).
 */
export const charsiFindPart = ([whole, extra]: readonly [number, number]) => FIND_A_RANK * (whole + rankLadder().worth[Math.max(0, Math.min(MAX_EXTRA_RANKS, extra))]);
