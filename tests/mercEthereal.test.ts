// A mercenary's ethereal weapon gains D2's share (HOR-8605, HOR-6568): his blow is his row's damage through the gear's
// Attack Damage, whose square root left an eth Infinity Thresher about +5% on him where D2's adds about +40% (his own
// damage beside the weapon's). items.ts etherealBlow puts D2's gain on his physical blow (Player.etherealBlow); a weapon that
// isn't ethereal, and the hero, are as they were.
import { beforeAll, describe as describeAll, expect, test } from 'vitest';
import { gearTotals, makeRuneword, type Item } from '../src/game/items.ts';
import { mercBlow, mercPlayer, mercStats } from '../src/game/merc.ts';
import { TEMPLATE } from '../src/game/hire.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { seedRandom } from './random.ts';
import { extracted, loadD2 } from './classArena.ts';

// Runewords roll their D2 stats from the extracted tables (Infinity's +255-325% Enhanced Damage).
beforeAll(() => {
  if (extracted) loadD2();
});
const describe = describeAll.skipIf(!extracted);

const LEVEL = 98;
const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;

/** `name` on `base`, normal and ethereal, every roll the same. */
function pair(name: string, base: string): [Item, Item] {
  seedRandom(7);
  const plain = makeRuneword(def(name), base, false, 99, 99);
  seedRandom(7);
  const eth = makeRuneword(def(name), base, true, 99, 99);
  return [plain, eth];
}

/** The Desert Mercenary's panel blow, its average, with `weapon`. */
function blow(weapon: Item) {
  const player = mercPlayer('desert', LEVEL, TEMPLATE.desert, { weapon }, 1);
  const [min, max] = mercBlow(player, 'desert', mercStats('desert', LEVEL));
  return { average: (min + max) / 2, player };
}

/** D2's gain from ethereal on his blow: his own damage beside the weapon's, the weapon's own Enhanced Damage on its base. */
function d2Gain(plain: Item, eth: Item) {
  const own = (mercStats('desert', LEVEL).damage[0] + mercStats('desert', LEVEL).damage[1]) / 2;
  const [p, e] = [gearTotals({ weapon: plain }), gearTotals({ weapon: eth })];
  const ed = 1 + (e.weaponEnhancedDamage ?? 0) / 100;
  const flat = ((e.minDamage ?? 0) + (e.maxDamage ?? 0)) / 2;
  return (own + e.weaponAverage * ed + flat) / (own + p.weaponAverage * ed + flat);
}

describe("a mercenary's ethereal weapon (HOR-8605)", () => {
  test('an eth Infinity Thresher raises his blow by D2’s share, not the square root’s', () => {
    const [plain, eth] = pair('Infinity', 'Thresher');
    const before = blow(plain).average;
    const after = blow(eth);
    const gain = after.average / before;
    expect(after.player.etherealBlow).toBeGreaterThan(1);
    expect(gain).toBeCloseTo(d2Gain(plain, eth), 1);
    expect(gain).toBeGreaterThan(1.35);
  });

  test('an eth Insight Giant Thresher too', () => {
    const [plain, eth] = pair('Insight', 'Giant Thresher');
    expect(blow(eth).average / blow(plain).average).toBeCloseTo(d2Gain(plain, eth), 1);
  });

  test('a weapon that is not ethereal leaves his blow as it was', () => {
    const [plain] = pair('Infinity', 'Thresher');
    expect(blow(plain).player.etherealBlow).toBeUndefined();
  });

  test('taking the ethereal weapon off takes the gain off', () => {
    const [, eth] = pair('Infinity', 'Thresher');
    const player = mercPlayer('desert', LEVEL, TEMPLATE.desert, { weapon: eth }, 1);
    expect(player.etherealBlow).toBeGreaterThan(1);
    const bare = mercPlayer('desert', LEVEL, TEMPLATE.desert, {}, 1);
    expect(bare.etherealBlow).toBeUndefined();
  });
});
