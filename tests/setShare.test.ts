// HOR-3090: set items drop at about half the uniques' rate, at every source and stage. The set roll's Set column is
// SET_SHARE of the unique boost (items.ts qualityChances), where it was the boost itself and a drop was a set item 1.5-2
// times as often as a unique. Each source's odds are worked out exactly from the game's own chances, on bases its drops
// pick (rollItem with no unique, so its base stays), and one source is played out to check rollItem rolls by them.
// HOR-3105: a set roll that hits is any set item in reach (items.ts pickSetItem), never magic for want of one on its
// base, so the share went from 0.3 to 0.2 for the same rate.
import { simRandom } from '../src/game/simRandom.ts';
import { describe, expect, test } from 'vitest';
import { cowKingTreasure } from '../src/game/acts/cows.ts';
import { DROPS } from '../src/game/combat.ts';
import {
  actBossItemLevel,
  actBossTreasureLevel,
  baseCap,
  baseList,
  qualityChance,
  qualityChances,
  itemRatioOf,
  rollItem,
  runItemLevel,
  SET_SHARE,
  setPickOdds,
  tcQuality,
  diminishedMagicFind,
  MF_FACTOR,
  type DropOptions,
} from '../src/game/items.ts';
import { ENDGAME_UNIQUE } from '../src/game/pickups.ts';
import { THIEF_MAGIC_FIND } from '../src/game/thief.ts';
import { seedRandom } from './random.ts';

const BASES = new Map(baseList().map((b) => [b.name, b]));
const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
/** Odds a roll of `chance` hits (rand(chance) < 128). */
const odds = (chance: number) => (chance === Infinity ? 0 : Math.min(1, 128 / Math.max(1, chance)));

type Stage = 'hell' | 'terror';
/** Each source's drop as dropItem makes it, with its item (and treasure class) level at `stage`: from combat.ts DROPS, Game.ts's chests, thief.ts, acts/cows.ts. */
const SOURCES: Record<string, (stage: Stage, i: number) => DropOptions> = {
  horde: (stage) => ({ ...DROPS.horde, itemLevel: level(stage, 0) }),
  champion: (stage) => ({ ...DROPS.champion, itemLevel: level(stage, 2) }),
  superUnique: (stage) => ({ ...DROPS.superUnique, itemLevel: level(stage, 3) }),
  chest: (stage, i) => ({ ...(i % 2 ? DROPS.superUnique : DROPS.champion), source: 'chest', itemLevel: level(stage, 2) }),
  thief: (stage) => ({ ...DROPS.champion, magicFind: THIEF_MAGIC_FIND, itemLevel: level(stage, 2) }),
  actBossQuest: (stage, i) => ({ ...DROPS.actBossQuest, ...bossLevels(stage, i) }),
  actBoss: (stage, i) => ({ ...DROPS.actBoss, ...bossLevels(stage, i) }),
  cowKing: (stage) => ({ ...cowKingTreasure('hell').drop, ...(stage === 'terror' && { itemLevel: 95 }) }),
};
/** Hell's area levels over a run, or a Terror tier's (88 to 99), plus an elite's levels. */
const level = (stage: Stage, plus: number) => Math.min(99, (stage === 'terror' ? 88 + Math.floor(simRandom() * 12) : runItemLevel(simRandom() * 30, 'hell')) + plus);
const bossLevels = (stage: Stage, i: number) => {
  const act = i % 5;
  return stage === 'terror' ? { itemLevel: Math.max(actBossItemLevel(act, 'hell'), 95) } : { itemLevel: actBossItemLevel(act, 'hell'), treasureLevel: actBossTreasureLevel(act, 'hell') };
};

/**
 * A source's expected uniques and set items a drop at `stage` with Magic Find `mf`: the bases `n` of its drops pick, and
 * on each the odds rollQuality's unique and then set roll hit (a set roll with no set item in reach is magic).
 */
function expected(source: string, stage: Stage, mf: number, n = 1500) {
  seedRandom(3090);
  let [unique, set] = [0, 0];
  for (let i = 0; i < n; i++) {
    const drop = SOURCES[source](stage, i);
    const options = { ...drop, cls: CLASSES[i % 7], difficulty: 'hell' as const, uniqueBoost: (drop.uniqueBoost ?? 1) * ENDGAME_UNIQUE[stage] };
    const magicFind = mf + (drop.magicFind ?? 0);
    const base = BASES.get(rollItem(60, magicFind, { ...options, uniqueBoost: 0 }).base)!;
    const chances = qualityChances(base, options.itemLevel!, magicFind, options);
    const u = odds(chances.unique);
    unique += u;
    // Any set item in reach (pickSetItem, HOR-3105), whatever the base; with none, magic.
    if (setPickOdds(options.itemLevel!, baseCap(options.treasureLevel ?? options.itemLevel!), options.cls).length > 0) set += (1 - u) * odds(chances.set);
  }
  return { unique: unique / n, set: set / n };
}

describe('the set share (SET_SHARE)', () => {
  test("is a share of the unique boost in the treasure class's terms: the set roll's odds times SET_SHARE", () => {
    expect(SET_SHARE).toBeGreaterThan(0.15);
    expect(SET_SHARE).toBeLessThan(0.5);
    for (const base of ['Shako', 'Lacquered Plate', 'Ring', 'Sash'].map((name) => BASES.get(name)!)) {
      for (const [boost, mf] of [[1.5, 0], [6.9, 300], [12, 0]]) {
        const row = itemRatioOf(base);
        const d2 = odds(qualityChance(row.set, 85, base.qlvl, diminishedMagicFind(mf, MF_FACTOR.set), tcQuality(boost)));
        const ours = odds(qualityChances(base, 85, mf, { uniqueBoost: boost }).set);
        expect(ours / d2, `${base.name} ×${boost} MF ${mf}`).toBeCloseTo(SET_SHARE, 1);
      }
    }
    // The unique, rare and magic rolls are D2's as before.
    const shako = BASES.get('Shako')!;
    const row = itemRatioOf(shako);
    const chances = qualityChances(shako, 85, 300, { uniqueBoost: 1.5, rareBoost: 3 });
    expect(chances.unique).toBe(qualityChance(row.unique, 85, shako.qlvl, diminishedMagicFind(300, MF_FACTOR.unique), tcQuality(1.5)));
    expect(chances.rare).toBe(qualityChance(row.rare, 85, shako.qlvl, diminishedMagicFind(300, MF_FACTOR.rare), tcQuality(3)));
    expect(chances.magic).toBe(qualityChance(row.magic, 85, shako.qlvl, 300));
    // No unique, no set: Charsi's stock.
    expect(qualityChances(shako, 85, 300, { uniqueBoost: 0 })).toMatchObject({ unique: Infinity, set: Infinity });
  });

  for (const stage of ['hell', 'terror'] as const) {
    for (const mf of [0, 300]) {
      test(`${stage} at ${mf}% Magic Find: every source drops about half as many set items as uniques`, () => {
        for (const source of Object.keys(SOURCES)) {
          const { unique, set } = expected(source, stage, mf);
          // An act boss's quest drop is a unique so often (a column of 995) that its set roll comes less: 0.3-0.45.
          const [low, high] = source.startsWith('actBoss') ? [0.25, 0.55] : [0.38, 0.7];
          expect(set / unique, `${source}: ${(unique * 100).toFixed(2)}% uniques, ${(set * 100).toFixed(2)}% sets`).toBeGreaterThan(low);
          expect(set / unique, source).toBeLessThan(high);
        }
      });
    }
  }

  test("rollItem rolls by those odds: a Hell champion's drops at 300% Magic Find, unique first, then set", () => {
    seedRandom(174);
    const counts = { unique: 0, runeword: 0, set: 0, rare: 0, magic: 0, normal: 0, crafted: 0 };
    const n = 12000;
    for (let i = 0; i < n; i++) {
      const item = rollItem(60, 300, { ...DROPS.champion, cls: CLASSES[i % 7], difficulty: 'hell', itemLevel: runItemLevel((i % 30) + 0.5, 'hell') + 2, uniqueBoost: DROPS.champion.uniqueBoost * ENDGAME_UNIQUE.hell });
      counts[item.rarity]++;
    }
    const { unique, set } = expected('champion', 'hell', 300, 3000);
    expect(counts.unique / n).toBeCloseTo(unique, 2);
    expect(counts.set / n).toBeCloseTo(set, 2);
    expect(counts.set / counts.unique).toBeGreaterThan(0.38);
    expect(counts.set / counts.unique).toBeLessThan(0.7);
  });
});
