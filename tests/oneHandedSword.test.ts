// HOR-3610: a Barbarian with Coldsteel Eye (a Gothic Sword) and a shield read a two-handed sword's damage on the
// character screen. D2 lets him swing a two-handed sword in one hand beside a shield or a second weapon (weapons.txt
// 1or2handed), and then it deals its one-hand damage; alone in his hands, its two-hand damage.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { useItemStats } from '../src/game/itemStats.ts';
import { gearTotals, isTwoHanded, rollBase } from '../src/game/items.ts';
import { ITEM_STATS } from './fixtures.ts';

beforeEach(() => useItemStats(ITEM_STATS));
afterEach(() => useItemStats(null));

const sword = () => rollBase('Gothic Sword', 'normal', 1, 1);

test("a two-handed sword beside a shield deals its one-hand damage: its range and its base's Attack Damage", () => {
  // weapons.txt 1.14d, Gothic Sword: one hand 14-40 (an average of 27), two hands 39-60 (49.5).
  const alone = gearTotals({ weapon: sword() });
  expect([alone.weaponAverage, alone.weaponMax]).toEqual([49.5, 60]);
  expect(alone.attackDamage).toBe(Math.round(6 * Math.sqrt(49.5)));
  const shielded = gearTotals({ weapon: sword(), shield: rollBase('Buckler', 'normal', 1, 1) });
  expect([shielded.weaponAverage, shielded.weaponMax]).toEqual([27, 40]);
  expect(shielded.attackDamage).toBe(Math.round(6 * Math.sqrt(27)));
  // A second weapon in the other hand too, as D2's double-wielding Barbarian.
  const doubled = gearTotals({ weapon: sword(), shield: rollBase('Short Sword', 'normal', 1, 1) });
  expect(doubled.weaponAverage).toBe(27);
});

test('only a sword D2 lets him hold in one hand: a two-handed axe stays two-handed', () => {
  expect(isTwoHanded(sword(), 'barbarian')).toBe(false);
  const axe = gearTotals({ weapon: rollBase('Large Axe', 'normal', 1, 1), shield: rollBase('Buckler', 'normal', 1, 1) });
  // weapons.txt Large Axe: two hands 6-13.
  expect(axe.weaponAverage).toBe(9.5);
});
