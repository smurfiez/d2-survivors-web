// The loot ladder (HOR-220): what drops on each difficulty and act, from each source, and what it's worth. Each source
// rolls exactly as the game does (combat.ts DROPS and kill, pickups.ts dropItem, meta.ts rollStock, gambleLevel and
// gambleOn), so tests/lootLadder.test.ts can hold the game to "each difficulty's drops beat the one below's", and
// `LOOT_LADDER=2000 npx vitest run tests/lootLadder.test.ts --silent=false` prints the tables
// docs/items/2026-10-15-difficulty-loot.md keeps, 2,000 items a cell (with itemstats.json under public/d2, uniques roll
// their D2 properties; without, only their base's).
// Its own draws (a drop's second, an act boss's treasure class, a ware picked) are the game's generator's, as the
// rolls' are, so a test's seedRandom fixes the whole ladder (HOR-9283).
import { ACT_LENGTH, ACTS } from '../src/game/acts/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { classSkillStat, SKILL_PAGES, treeStat } from '../src/game/classes/trees.ts';
import { DROPS } from '../src/game/combat.ts';
import { DIFFICULTIES } from '../src/game/difficulty.ts';
import { ELITE_LEVELS } from '../src/game/experience.ts';
import {
  actBossItemLevel,
  actBossTreasureLevel,
  affixLevel,
  baseList,
  dropItemLevel,
  gamble,
  gambleOffer,
  gearTotals,
  levelledTotals,
  priceLevel,
  rollBase,
  rollItem,
  runItemLevel,
  type BaseTier,
  type Difficulty,
  type Item,
  type ItemRarity,
  type ItemType,
  type StatTotals,
} from '../src/game/items.ts';
import { rollStock } from '../src/game/meta.ts';
import { MAX_ITEM_LEVEL } from '../src/game/pickups.ts';
import { simRandom } from '../src/game/simRandom.ts';

export const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
/** Where items come from: the horde, champions, super uniques, act bosses, Charsi's gamble and her stock. Chests hold none. */
export const SOURCES = ['plain', 'champion', 'superUnique', 'actBoss', 'gamble', 'charsi'] as const;
export type Source = (typeof SOURCES)[number];
/**
 * The ladder's rows: each slot, circlets with the other helms. HOR-258 kept them apart while a circlet dropped only where
 * one was among the head kind's two highest bases in reach, so the head row's worth went with that window; since
 * HOR-311 they are a kind of their own at D2's rarity (items.ts pickBase), about 2 heads in a hundred in every act.
 */
export type LadderSlot = ItemType;
export const SLOTS: LadderSlot[] = ['weapon', 'head', 'body', 'shield', 'gloves', 'belt', 'boots', 'ring', 'amulet'];

const BASES = new Map(baseList().map((b) => [b.name, b]));
export const tierOf = (item: Item): BaseTier => BASES.get(item.base)!.tier;

export interface Drop {
  item: Item;
  ilvl: number;
}

/** The rarities from the lowest (items.ts's order). */
const RARITIES: ItemRarity[] = ['normal', 'magic', 'rare', 'set', 'unique'];

/**
 * One item from `source` in act `act` (0 to 4) of a run on `difficulty`, found by `cls`, as the game rolls it: monsters'
 * at a random moment of the act, an act boss's either of its two drops, Charsi's stock and gamble as rolled after a run
 * whose best time ended with this act. A kill's is at least `floor` (magic, as every drop: pickups.ts dropItem).
 */
export function roll(source: Source, difficulty: Difficulty, act: number, cls: ClassName, floor: ItemRarity = 'magic'): Drop {
  const actTime = simRandom() * ACT_LENGTH;
  const ilvl = dropItemLevel(act, actTime, difficulty);
  // Priced where it drops, as pickups.ts dropItem prices it (items.ts priceLevel, HOR-3051).
  const level = priceLevel(difficulty, ilvl);
  const drop = { minRarity: floor, cls, difficulty, itemLevel: ilvl };
  // The source's options over the drop's, but never below `floor` (a kill's own is magic: combat.ts DROPS, HOR-993).
  const floored = <T extends { minRarity?: ItemRarity }>(options: T): T => ({ ...options, minRarity: RARITIES.indexOf(options.minRarity ?? 'normal') < RARITIES.indexOf(floor) ? floor : options.minRarity });
  // An elite's at its D2 monster level, as pickups.ts dropItem rolls it (HOR-262).
  const elite = (levels: number) => {
    const itemLevel = Math.min(MAX_ITEM_LEVEL, ilvl + levels);
    return { drop: { ...drop, itemLevel }, ilvl: itemLevel };
  };
  // The act's last minute: its boss fight, and a best time that ended there (not the next act's first area).
  const end = ((act + 1) * ACT_LENGTH) / 60 - 0.5;
  switch (source) {
    case 'plain':
      return { item: rollItem(level, 0, floored({ ...drop, ...DROPS.horde })), ilvl };
    case 'champion': {
      const at = elite(ELITE_LEVELS.champion);
      return { item: rollItem(priceLevel(difficulty, at.ilvl), 0, floored({ ...at.drop, ...DROPS.champion })), ilvl: at.ilvl };
    }
    case 'superUnique': {
      const at = elite(ELITE_LEVELS.unique);
      return { item: rollItem(priceLevel(difficulty, at.ilvl), 0, floored({ ...at.drop, ...DROPS.superUnique })), ilvl: at.ilvl };
    }
    case 'actBoss': {
      const itemLevel = actBossItemLevel(act, difficulty);
      const options = floored({ ...drop, ...(simRandom() < 0.5 ? DROPS.actBossQuest : DROPS.actBoss), itemLevel, treasureLevel: actBossTreasureLevel(act, difficulty) });
      return { item: rollItem(priceLevel(difficulty, itemLevel), 0, options), ilvl: itemLevel };
    }
    case 'gamble': {
      const clvl = runItemLevel(end, difficulty);
      const dropLevel = (i: number) => priceLevel(difficulty, i);
      const offer = gambleOffer(dropLevel(clvl), clvl, cls, 12);
      const offered = offer[Math.floor(simRandom() * offer.length)];
      // At the item level its window decided as it filled, its upgrade with it (HOR-5561), as meta.ts gambleOn.
      const i = offered.gambleRoll!.ilvl;
      return { item: gamble(offered, i, dropLevel(i), cls), ilvl: i };
    }
    case 'charsi': {
      const stock = rollStock(cls, end, difficulty);
      return { item: stock[Math.floor(simRandom() * stock.length)], ilvl: runItemLevel(end, difficulty) };
    }
  }
}

/**
 * About how many items each source gives in an act of a run that fells what comes (combat.ts): the horde one every
 * NORMAL_ITEM_GAP (180 s) at most, so two; a champion pack (2 or 3, a third of them dropping) every 90 s, so about
 * 0.8 a pack; a super unique half the time; an act boss two. What a "drop of the act" is, in the ladder's mixes.
 */
export function actMix(act: number): Partial<Record<Source, number>> {
  const events = ACTS[act].events;
  const packs = events.filter((e) => e.type === 'champion').length;
  const supers = events.filter((e) => e.type === 'superUnique' || e.type === 'unique').length;
  return { plain: 2, champion: packs * (2.5 / 3), superUnique: supers * 0.5, actBoss: 2 };
}

// What each point of a gear total is worth, in tenths of a level-up pick (upgrades.ts): a Dexterity pick (+3% Attack
// Damage, +1% crit) is 10, so a point of Attack Damage or damage 2.5 and a Strength, Dexterity or Energy point (a fifth
// of a pick) 2; a Vitality pick's +20 life 10, so a life 0.5 and a point of Damage Reduction 1.5 (about what 3 life is
// to a mid-run hero); a Replenish Life pick (+1 a second) 10; a Faster Cast Rate pick (8% quicker) 10, so 1.2 a point;
// a Faster Run/Walk pick (+10%) 10; a +1 to a tree pick 10, so +1 to the class's skills or all skills 30; a resistance
// point 0.5, an elemental mastery's 2, Deadly Strike 2, a percent of Attack Rating 0.16 (its crit), Magic Find 0.2.
// HOR-313's armour rows: a point of Magic Damage Reduced 0.5 (a few points off the odd magic hit), of thorns 0.05 (a
// point or two back on a melee hit, against monsters' hundreds of life), of Light Radius 0.2, a percent of Faster
// Block Rate or Poison Length Reduced 0.05; life and mana a level, in eighths, at a mid-run hero's level 30: 30 / 8
// life (1.9) and 30 / 8 mana as Faster Cast Rate (itemStats.ts MANA_POOL: 1.1). HOR-365's other per-level stats
// count as their flat stats at that level 30 (LADDER_LEVEL, items.ts levelledTotals): Arkaine's Valor's Vitality,
// Buriza-Do Kyanon's Maximum Damage as Attack Damage, and the rest.
// The balance harness's --equip (tools/harness/gear.ts) weighs the gear its hero wears by the same, but for the stats
// builds pick gear for (+skills, Faster Cast Rate, life, leech, Crushing Blow), which it weighs by what they do in play
// (gear.ts ROLE, HOR-962).
export const WEIGHTS: Partial<Record<keyof StatTotals, number>> = {
  attackDamage: 2.5,
  damage: 2.5,
  damageReduction: 1.5,
  life: 0.5,
  regen: 10,
  fcr: 1.2,
  frw: 1,
  pickup: 0.25,
  magicFind: 0.2,
  goldFind: 0.1,
  strength: 2,
  dexterity: 2,
  energy: 2,
  vitality: 3,
  allSkills: 30,
  fireSkills: 10,
  coldSkills: 10,
  lightningSkills: 10,
  fireResist: 0.5,
  coldResist: 0.5,
  lightningResist: 0.5,
  poisonResist: 0.5,
  fireMastery: 2,
  coldMastery: 2,
  lightningMastery: 2,
  poisonMastery: 2,
  deadlyStrike: 2,
  attackRating: 0.16,
  crushingBlow: 1,
  openWounds: 1,
  lifeLeech: 2,
  block: 0.5,
  magicReduced: 0.5,
  thorns: 0.05,
  lightRadius: 0.2,
  fasterBlock: 0.05,
  poisonLength: 0.05,
  lifePerLevel: 1.9,
  manaPerLevel: 1.1,
};

/** The mid-run hero's level the per-level stats are worth at (WEIGHTS). */
export const LADDER_LEVEL = 30;

let reference: Item | null = null;

/**
 * What gear totals (gearTotals) are worth to `cls`, by WEIGHTS: +1 to one of its trees 10, to its class's skills 30, a
 * single skill 5, an oskill's levels 5 each, all it gives (HOR-4792). Another class's +tree and +class skills
 * count nothing; the stats in `leaveOut` count nothing either (the harness leaves attack-only stats out for a caster:
 * tools/harness/gear.ts).
 */
export function worth(gear: Partial<Record<string, number>>, cls: ClassName, leaveOut: readonly string[] = []): number {
  const totals = levelledTotals(gear as StatTotals, LADDER_LEVEL) as Partial<Record<string, number>>;
  const value = (stat: string) => (leaveOut.includes(stat) ? 0 : Number(totals[stat]) || 0);
  let score = 0;
  for (const [stat, weight] of Object.entries(WEIGHTS)) score += value(stat) * weight!;
  for (const page of SKILL_PAGES) score += value(treeStat(cls, page)) * 10;
  score += value(classSkillStat(cls)) * 30;
  for (const stat of Object.keys(totals)) {
    if (stat.startsWith('skill:')) score += value(stat) * 5;
    else if (stat.startsWith('oskill:')) score += value(stat) * 5;
  }
  return score;
}

/**
 * What `item` is worth to `cls`, by what gearTotals makes of it (so a weapon's D2 damage, Enhanced Damage and added
 * damage as Attack Damage, attack speed and mana leech as Faster Cast Rate, as in play) weighted as above: a weapon
 * alone, anything else beside a plain Broad Sword, less the sword's own. Another class's skills count nothing.
 */
export function itemScore(item: Item, cls: ClassName): number {
  reference ??= rollBase('Broad Sword', 'normal', 0, 1);
  const slot = item.type === 'ring' ? 'ring1' : item.type;
  const totals = gearTotals(item.type === 'weapon' ? { weapon: item } : { weapon: reference, [slot]: item }) as Record<string, number>;
  const without = (item.type === 'weapon' ? {} : gearTotals({ weapon: reference })) as Record<string, number>;
  return worth(totals, cls) - worth(without, cls);
}

/** A difficulty's act from one source, `n` items: their mean item level, affix level, base qlvl and tier, rarity, worth. */
export interface Cell {
  difficulty: Difficulty;
  act: number;
  source: Source;
  n: number;
  ilvl: number;
  alvl: number;
  /** Weapons' and armour's mean qlvl and share of normal, exceptional and elite bases. */
  qlvl: number;
  tiers: [number, number, number];
  rarity: Record<string, number>;
  /** Mean worth (itemScore) by `${slot}/${rarity}`. */
  scores: Record<string, { n: number; mean: number }>;
}

/**
 * `n` items a cell of each source, act and difficulty, kills' at least `floor` (roll): 'rare' to weigh every base a
 * kill drops as a rare, where D2's quality roll makes some bases rare more often than others (items.ts rollQuality).
 */
export function measure(n: number, difficulties: readonly Difficulty[] = DIFFICULTIES, sources: readonly Source[] = SOURCES, acts = [0, 1, 2, 3, 4], floor: ItemRarity = 'magic'): Cell[] {
  const cells: Cell[] = [];
  for (const difficulty of difficulties) {
    for (const act of acts) {
      for (const source of sources) {
        const cell: Cell = { difficulty, act, source, n, ilvl: 0, alvl: 0, qlvl: 0, tiers: [0, 0, 0], rarity: {}, scores: {} };
        let gear = 0;
        for (let i = 0; i < n; i++) {
          const cls = CLASSES[i % CLASSES.length];
          const { item, ilvl } = roll(source, difficulty, act, cls, floor);
          const base = BASES.get(item.base)!;
          cell.ilvl += ilvl / n;
          cell.alvl += affixLevel(base, ilvl) / n;
          cell.rarity[item.rarity] = (cell.rarity[item.rarity] ?? 0) + 1 / n;
          if (item.type !== 'ring' && item.type !== 'amulet') {
            gear++;
            cell.qlvl += base.qlvl;
            cell.tiers[base.tier]++;
          }
          const s = (cell.scores[`${item.type}/${item.rarity}`] ??= { n: 0, mean: 0 });
          s.n++;
          s.mean += (itemScore(item, cls) - s.mean) / s.n;
        }
        cell.qlvl /= gear || 1;
        cell.tiers = cell.tiers.map((t) => t / (gear || 1)) as Cell['tiers'];
        cells.push(cell);
      }
    }
  }
  return cells;
}

/**
 * The mean worth of a `slot` item of `rarity` among an act's drops (actMix's sources, each weighted by its share of the
 * act's items and its own share of that slot and rarity), from `cells`; null if none of them dropped one.
 */
export function mixScore(cells: Cell[], difficulty: Difficulty, act: number, slot: LadderSlot, rarity: string): number | null {
  let sum = 0;
  let weight = 0;
  for (const [source, items] of Object.entries(actMix(act))) {
    const cell = cells.find((c) => c.difficulty === difficulty && c.act === act && c.source === source);
    const s = cell?.scores[`${slot}/${rarity}`];
    if (!cell || !s) continue;
    const w = items! * (s.n / cell.n);
    sum += s.mean * w;
    weight += w;
  }
  return weight > 0 ? sum / weight : null;
}
