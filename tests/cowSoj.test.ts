// HOR-8322: the Secret Cow Level's extra chance at The Stone of Jordan (the owner, 19 Nov: "cow level in beta has +100
// MF, add also extra SOJ chance"). A unique that drops in a Cow tier is the Stone COW_TIER_SOJ times as often; no more
// uniques fall for it, so the online server's item counts and checks hold every drop as before.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SOJ } from '../src/game/clone.ts';
import { COW_TIER_SOJ } from '../src/game/config.ts';
import { dropFind } from '../src/game/dropFind.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { rollItem, uniquePickOdds, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { bringMerc, actAs } from '../src/game/merc.ts';
import { addedItemFault, onlineItemFault } from '../src/game/online/itemCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { newPlayer } from '../src/game/player.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import { castWorld } from './castWorld.ts';

const sojOdds = (ilvl: number, cls: 'amazon' | 'sorceress' | 'barbarian', boost?: number) => uniquePickOdds(ilvl, 99, cls, boost).find((o) => o.name === SOJ)!.odds;

describe("the Cow tier's Stone of Jordan", () => {
  test('the Stone is a unique the drops know, by the name the Clone reads', () => {
    expect(uniquePickOdds(99, 99).some((o) => o.name === SOJ && o.base === 'Ring')).toBe(true);
    expect(COW_TIER_SOJ).toBe(4);
  });

  test("a unique's pick is the Stone COW_TIER_SOJ times as often, every other's odds against the rest kept", () => {
    for (const ilvl of [70, 88, 99]) {
      for (const cls of ['amazon', 'sorceress', 'barbarian'] as const) {
        const plain = uniquePickOdds(ilvl, 99, cls);
        const cows = uniquePickOdds(ilvl, 99, cls, COW_TIER_SOJ);
        const ratio = sojOdds(ilvl, cls, COW_TIER_SOJ) / sojOdds(ilvl, cls);
        // The Stone is 1 in 650-1,150 uniques: times the boost, less the little it takes from the pool's total.
        expect(ratio).toBeGreaterThan(COW_TIER_SOJ * 0.98);
        expect(ratio).toBeLessThanOrEqual(COW_TIER_SOJ);
        expect(cows.reduce((sum, o) => sum + o.odds, 0)).toBeCloseTo(1, 9);
        // Every other unique gives up the same small share.
        for (const o of plain.filter((o) => o.name !== SOJ)) {
          const now = cows.find((c) => c.name === o.name)!.odds / o.odds;
          expect(now).toBeLessThan(1);
          expect(now).toBeGreaterThan(0.99);
        }
      }
    }
  });

  test('a drop in the Cow tier rolls with the boost, his kills too; not in Terror elsewhere, the plain Moo Moo Farm or Tristram', () => {
    const hero = newPlayer('paladin', {} as HeroView);
    const world = castWorld('paladin', [], hero);
    const rogue = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    const at = (place: { farm?: boolean; terror?: boolean; tristram?: boolean }) => {
      world.farm = place.farm ? ({} as typeof world.farm) : undefined;
      world.terror = place.terror ? ({ tier: 10 } as typeof world.terror) : undefined;
      world.tristram = place.tristram ? ({} as typeof world.tristram) : undefined;
      return [dropFind(world).sojBoost, actAs(world, rogue.player, () => dropFind(world)).sojBoost];
    };
    expect(at({ farm: true, terror: true })).toEqual([COW_TIER_SOJ, COW_TIER_SOJ]);
    expect(at({ terror: true })).toEqual([1, 1]);
    expect(at({ farm: true })).toEqual([1, 1]);
    expect(at({ farm: true, terror: true, tristram: true })).toEqual([1, 1]);
  });

  /** `n` unique drops at item level `ilvl` from seed `seed`, the Stone's weight times `boost`. */
  const uniques = (seed: number, n: number, boost: number, ilvl = 90) => {
    useSimRandom(new SimRandom(seed));
    return Array.from({ length: n }, () => rollItem(90, 400, { minRarity: 'magic', cls: 'sorceress', difficulty: 'hell', itemLevel: ilvl, uniqueBoost: 1e9, sojBoost: boost }));
  };

  test('no more uniques fall for it: the same draws make the same rarities, only which unique moves', () => {
    useSimRandom(new SimRandom(8322));
    const draw = (boost: number) => {
      useSimRandom(new SimRandom(8322));
      return Array.from({ length: 400 }, () => rollItem(90, 300, { minRarity: 'magic', cls: 'barbarian', difficulty: 'hell', itemLevel: 92, sojBoost: boost }).rarity);
    };
    const plain = draw(1);
    expect(draw(COW_TIER_SOJ)).toEqual(plain);
    expect(draw(50)).toEqual(plain);
  });

  test('rolled, the Stones come about COW_TIER_SOJ times as often among the uniques', () => {
    const count = (items: Item[]) => items.filter((item) => item.rarity === 'unique' && item.name === SOJ).length;
    const n = 6000;
    const plain = count(uniques(1, n, 1));
    const cows = count(uniques(1, n, COW_TIER_SOJ));
    const expected = sojOdds(90, 'sorceress');
    // About 7 in 6,000 plain, 28 with the boost: well apart at this seed and count.
    expect(plain).toBeLessThan(n * expected * 2.5);
    expect(cows).toBeGreaterThan(n * expected * COW_TIER_SOJ * 0.6);
    expect(cows).toBeLessThan(n * expected * COW_TIER_SOJ * 1.6);
  });

  // With the real tables (public/d2/itemstats.json) and the seeds on, as the server rolls and checks (onlineItemCheck.test.ts).
  test.skipIf(!existsSync('public/d2/itemstats.json'))("the online server's item check holds a Cow tier's Stone as any other, and still refuses one tampered with", () => {
    useItemStats(JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData);
    (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
    const start = Date.parse('2026-11-19T10:00:00Z');
    let tick = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => start + tick++);
    const soj = uniques(7, 6000, COW_TIER_SOJ, 85).find((item) => item.rarity === 'unique' && item.name === SOJ)!;
    expect(soj?.roll).toBeDefined();
    // The batch's check (serverRules.itemFault, online/src/runs.ts) and an item a run adds.
    expect(serverRules.itemFault(JSON.parse(JSON.stringify(soj)))).toBeNull();
    expect(onlineItemFault(JSON.parse(JSON.stringify(soj)))).toBeNull();
    expect(addedItemFault(JSON.parse(JSON.stringify(soj)))).toBeNull();
    // +3 to all skills where its seed rolls the Stone's +1.
    const inflated = { ...soj, stats: soj.stats!.map((s) => (s.stat === 'item_allskills' ? { ...s, value: 3 } : s)), mods: soj.mods.map((m) => (m.stat === 'allSkills' ? { ...m, value: 3 } : m)) };
    expect(serverRules.itemFault(JSON.parse(JSON.stringify(inflated)))).not.toBeNull();
  });
});

afterEach(() => {
  useItemStats(null);
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
  vi.restoreAllMocks();
});
