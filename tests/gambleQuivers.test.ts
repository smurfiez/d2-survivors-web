// HOR-7242: the owner's call, 8 Nov ("Add quivers and bolts"): Gheed's gamble offers misc.txt's Arrows and Bolts
// (HOR-715's quivers) beside D2's gamble.txt, which lacks them. Each rolls at the gamble's own odds and item level, and
// is priced by the gamble's rule; nothing else in the gamble changes (no ethereal; the class helms came with HOR-8935).
import { describe, expect, test } from 'vitest';
import { seedRandom } from './random.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { ARROWS, BOLTS, baseCost, gamble, gambleChains, gambleOffer, gambleRefill, isGambleBase, isGambleSlot, type Item } from '../src/game/items.ts';
import { gamblePrice } from '../src/game/meta.ts';

const QUIVERS = [ARROWS, BOLTS];

/** Amazon offers at character level `clvl` until each quiver has come up: the offers' places filled with one. */
function gambleUntilQuivers(clvl: number): Map<string, Item> {
  const found = new Map<string, Item>();
  for (let tries = 0; found.size < QUIVERS.length && tries < 2000; tries++)
    for (const item of gambleOffer(60, clvl, 'amazon', 12)) if (QUIVERS.includes(item.base)) found.set(item.base, item);
  return found;
}

describe("the gamble's quivers (HOR-7242)", () => {
  test('an Amazon gambling long enough is offered Arrows and Bolts, plain and unidentified like any base', () => {
    seedRandom(1);
    for (const clvl of [1, 40, 99]) {
      const found = gambleUntilQuivers(clvl);
      expect([...found.keys()].sort(), `level ${clvl}`).toEqual([...QUIVERS].sort());
      for (const [name, item] of found) {
        expect(item.rarity).toBe('normal');
        expect(item.type).toBe('quiver');
        expect(item.gambleRoll!.from).toBe(name);
        expect(isGambleSlot(item), name).toBe(true);
      }
    }
  });

  test("a quiver never becomes exceptional or elite (it has none) and isn't on the chains' list", () => {
    seedRandom(2);
    const place = { id: 'x', base: ARROWS, type: 'quiver', rarity: 'normal', name: ARROWS, level: 60, mods: [], gambleRoll: { from: ARROWS, ilvl: 99 } } as Item;
    for (let i = 0; i < 500; i++) expect(gambleRefill(place, 99)!.base).toBe(ARROWS);
    for (const name of QUIVERS) expect(isGambleBase(name), name).toBe(true);
    expect(gambleChains().flat().some((name) => QUIVERS.includes(name))).toBe(false);
  });

  test("only a class whose weapon takes one is offered it: Arrows and Bolts for the Amazon, none for the others", () => {
    seedRandom(3);
    for (const { id: cls } of ROSTER) {
      if (cls === 'amazon') continue;
      for (let i = 0; i < 300; i++) for (const item of gambleOffer(60, 99, cls, 12)) expect(QUIVERS, `${cls}: ${item.base}`).not.toContain(item.base);
    }
  });

  test("a gambled quiver comes out at the gamble's odds: magic mostly, rare about 1 in 10, at the gamble's item level", () => {
    seedRandom(4);
    const found = gambleUntilQuivers(80);
    for (const [name, offered] of found) {
      const tally = new Map<string, number>();
      const n = 4000;
      for (let i = 0; i < n; i++) {
        const item = gamble(offered, offered.gambleRoll!.ilvl, 60, 'amazon');
        expect(item.base, name).toBe(name);
        expect(item.type).toBe('quiver');
        expect(item.ethereal ?? false).toBe(false);
        tally.set(item.rarity, (tally.get(item.rarity) ?? 0) + 1);
      }
      expect([...tally.keys()].every((rarity) => ['magic', 'rare', 'set', 'unique'].includes(rarity)), [...tally.keys()].join()).toBe(true);
      expect((tally.get('rare') ?? 0) / n).toBeCloseTo(0.1, 1);
      expect((tally.get('magic') ?? 0) / n).toBeGreaterThan(0.85);
    }
  });

  test("its price follows the gamble's rule: the base's cost raised with the gamble level", () => {
    seedRandom(5);
    for (const item of gambleUntilQuivers(60).values()) {
      expect(baseCost(item)).toBe(300);
      for (const clvl of [1, 40, 99]) expect(gamblePrice(item, clvl)).toBe(Math.round((300 * (1 + clvl / 40)) / 10) * 10);
    }
  });
});
