// HOR-3105: a set item drop picks any set item in reach, as a unique drop picks a unique (items.ts pickSetItem, the
// owner's call, 25 Oct), made on its own base. By setitems.txt rarity alone since HOR-3731: the elite bases counted as
// Hell's own and the class's own three times in four put Tal Rasha's Guardianship 20 times as often as her amulet.
// D2 keeps it to the base that dropped (HOR-174), which put an elite piece some 1,700 Hell runs away against 50 for an
// elite unique. `SET_CHASE=150000 npx vitest run tests/setPick.test.ts --silent=false` prints the chase table
// (tools/set-chase.ts) docs/balance/2026-10-25-set-pick.md keeps.
import { drawingFrom } from '../src/game/simRandom.ts';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { DROPS } from '../src/game/combat.ts';
import { baseCap, baseList, rollItem, rollMatches, setPickOdds, type Item, type PickOdds } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { ENDGAME_UNIQUE } from '../src/game/pickups.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { CLASSES, setChase, type Stage } from '../tools/set-chase.ts';
import { seedRandom } from './random.ts';

/** The real tables, for every set item's own row (tests/legitFuzz.test.ts's). */
const REAL_TABLES = 'public/d2/itemstats.json';

const PRINT = Number(process.env.SET_CHASE ?? 0);

/**
 * `run` with the game's draws seeded (mulberry32, as seedRandom) but not spied on: a spy keeps every call, and the table's
 * millions of draws run out of memory.
 */
function unrecorded<T>(seed: number, run: () => T): T {
  let state = seed >>> 0;
  const draw = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return drawingFrom(draw, run);
}

describe.skipIf(!PRINT)('the chase table (SET_CHASE)', () => {
  test('prints it', () => {
    const rules = (process.env.SET_RULES ?? 'base,any').split(',') as ('base' | 'any')[];
    for (const [stage, mf] of [['hell', 0], ['hell', 300], ['terror', 0]] as [Stage, number][]) {
      for (const rule of rules) {
        const chase = unrecorded(3105, () => setChase({ n: PRINT, stage, mf, rule }));
        const named = ["Tal Rasha's Guardianship", "Immortal King's Soul Cage", "Bul-Kathos' Tribal Guardian", "Sigon's Visor", "Tal Rasha's Lidless Eye"].map((name) => `${name} 1 in ${Math.round(chase.oneIn.get(name) ?? Infinity)}`);
        console.log(
          `${stage} MF ${mf} ${rule}: uniques ${(chase.uniqueRate * 100).toFixed(3)}%, sets ${(chase.setRate * 100).toFixed(3)}% (${(chase.setRate / chase.uniqueRate).toFixed(2)} a unique), classic ${(chase.classic * 100).toFixed(0)}%\n` +
            chase.tiers.map((t) => `  tier ${t.tier}: unique 1 in ${Math.round(t.unique)} (${t.uniques}), set 1 in ${Math.round(t.set)} (${t.sets}), ${(t.set / t.unique).toFixed(2)}x`).join('\n') +
            `\n  ${named.join(', ')}`,
        );
      }
    }
  }, 3_600_000);
});

const BASES = new Map(baseList().map((b) => [b.name, b]));
const odds = (picks: PickOdds[], name: string) => picks.find((p) => p.name === name)?.odds ?? 0;

describe('the pick (pickSetItem)', () => {
  test('any set item whose lvl the item level reaches, on a base the treasure class reaches, the odds summing to 1', () => {
    expect(setPickOdds(2, baseCap(2))).toEqual([]);
    expect(setPickOdds(3, 99).map((p) => p.name).sort()).toEqual(['Arctic Binding', 'Arctic Furs', 'Arctic Horn', 'Arctic Mitts']);
    // Item level 3's treasure class reaches the Quilted Armor alone of their bases.
    expect(setPickOdds(3, baseCap(3)).map((p) => p.name)).toEqual(['Arctic Furs']);
    for (const ilvl of [10, 30, 60, 85, 99]) {
      for (const cls of [undefined, 'sorceress', 'barbarian'] as const) {
        const picks = setPickOdds(ilvl, baseCap(ilvl), cls);
        expect(picks.reduce((sum, p) => sum + p.odds, 0)).toBeCloseTo(1, 9);
        for (const p of picks) {
          expect(p.lvl).toBeLessThanOrEqual(ilvl);
          expect(BASES.get(p.base)!.qlvl).toBeLessThanOrEqual(baseCap(ilvl));
        }
        expect(picks.length).toBe(SET_ITEMS.filter((s) => s.lvl <= ilvl && BASES.get(s.base)!.qlvl <= baseCap(ilvl)).length);
      }
    }
    // An elite base waits for a treasure class that reaches it: Tal Rasha's Guardianship's lvl is 26, its Lacquered Plate Hell's.
    expect(odds(setPickOdds(30, baseCap(30)), "Tal Rasha's Guardianship")).toBe(0);
    expect(odds(setPickOdds(85, baseCap(85)), "Tal Rasha's Guardianship")).toBeGreaterThan(0);
  });

  test('the same odds for every class (HOR-3731): no class finds its own pieces more often', () => {
    const at85 = (cls?: ClassName) => setPickOdds(85, baseCap(85), cls);
    expect(at85('sorceress')).toEqual(at85());
    expect(at85('barbarian')).toEqual(at85());
  });

  test("by setitems.txt rarity alone against the others on its base, whatever its base's level (HOR-3731)", () => {
    // Civerb's Icon (7) and Tal Rasha's Adjudication (1) are both amulets.
    const at85 = setPickOdds(85, baseCap(85));
    expect(odds(at85, "Civerb's Icon") / odds(at85, "Tal Rasha's Adjudication")).toBeCloseTo(7, 9);
    // Sigon's Visor (lvl 9 on a Great Helm) and Tal Rasha's Guardianship (on an elite base), each alone on its base.
    expect(odds(at85, "Sigon's Visor") / odds(at85, "Tal Rasha's Guardianship")).toBeCloseTo(1, 9);
    // Tal Rasha's chest no more often than her helm (it was 20 times her amulet in Hell).
    expect(odds(at85, "Tal Rasha's Guardianship")).toBeCloseTo(odds(at85, "Tal Rasha's Horadric Crest"), 9);
  });

  test.skipIf(!existsSync(REAL_TABLES))("a drop's set item is made on its own base, whatever base dropped, and its seed rolls it again", () => {
    useItemStats(JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData);
    (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
    try {
      seedRandom(3105);
      const found: Item[] = [];
      for (let i = 0; i < 6000; i++) {
        const item = rollItem(60, 300, { ...DROPS.champion, cls: CLASSES[i % 7], difficulty: 'hell', itemLevel: 85, uniqueBoost: DROPS.champion.uniqueBoost * ENDGAME_UNIQUE.hell });
        if (item.rarity === 'set') found.push(item);
      }
      expect(found.length).toBeGreaterThan(50);
      for (const item of found) {
        expect(SET_ITEMS.find((s) => s.name === item.name)!.base).toBe(item.base);
        expect([item.name, rollMatches(item)]).toEqual([item.name, true]);
      }
      // Elite pieces among them, which D2's own rule finds hardly ever.
      expect(found.some((item) => BASES.get(item.base)!.tier === 2)).toBe(true);
      expect(new Set(found.map((item) => item.name)).size).toBeGreaterThan(30);
    } finally {
      useItemStats(null);
    }
  });
});

describe('the chase (tools/set-chase.ts)', () => {
  // Rarity alone (HOR-3731) puts the elite tier's median piece about 2.7 times an elite unique's drops in Hell, where the
  // elite bases' lift had it at 0.9; D2's own odds would put it at 50 (docs/balance/2026-10-29-set-piece-odds.md).
  test("a set piece of each base tier within 3x a unique's, at HOR-3090's rate; under two thirds of the sets on a normal base", () => {
    const chase = unrecorded(3105, () => setChase({ n: 2000 }));
    expect(chase.setRate / chase.uniqueRate).toBeGreaterThan(0.4);
    expect(chase.setRate / chase.uniqueRate).toBeLessThan(0.6);
    for (const tier of chase.tiers) {
      expect(tier.set / tier.unique, `tier ${tier.tier}`).toBeLessThan(3);
      expect(tier.set / tier.unique, `tier ${tier.tier}`).toBeGreaterThan(0.4);
    }
    expect(chase.classic).toBeLessThan(0.7);
  }, 60_000);
});
