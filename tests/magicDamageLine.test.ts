// HOR-2476: a magic or rare weapon's damage line ("One-Hand Damage: …") showed its base's numbers alone, so its +Maximum
// Damage, +Minimum Damage and Enhanced Damage seemed to do nothing (reported on rare weapons).
// D2's box raises the line by them, in blue, as a unique's already was (tests/uniqueDamageLine.test.ts). Only the box:
// a blow counts the same mods as before.
import { describe, expect, test } from 'vitest';
import { describeItem, gearTotals, type Item, type Mod } from '../src/game/items.ts';

const weapon = (base: string, mods: Mod[], rarity: Item['rarity'] = 'rare'): Item => ({ id: base, base, type: 'weapon', rarity, name: 'Bone Bite', level: 30, mods });
const damageLines = (item: Item, clvl = 1) => describeItem(item, 'barbarian', clvl).lines.filter((line) => line.text.includes('Hand Damage:'));

describe("a magic or rare weapon's damage line counts its damage mods (HOR-2476)", () => {
  test('a base with none reads as before, in white', () => {
    expect(damageLines(weapon('Short Sword', [], 'normal'))).toEqual([{ text: 'One-Hand Damage: 2 to 7', implicit: true, unusable: false }]);
  });

  test('+Maximum Damage and +Minimum Damage add to their ends, in blue', () => {
    const lines = damageLines(weapon('Short Sword', [{ stat: 'maxDamage', value: 10 }, { stat: 'minDamage', value: 3 }]));
    expect(lines).toEqual([{ text: 'One-Hand Damage: 5 to 17', implicit: false, unusable: false }]);
  });

  test('Enhanced Damage raises both ends first, then the flat mods add: both lines of a two-handed sword', () => {
    // 2-9 and 8-17 at +100%: 4-18 and 16-34, then +5 max.
    const lines = damageLines(weapon('Two-Handed Sword', [{ stat: 'enhancedDamage', value: 100 }, { stat: 'maxDamage', value: 5 }], 'magic'));
    expect(lines.map((line) => line.text)).toEqual(['One-Hand Damage: 4 to 23', 'Two-Hand Damage: 16 to 39']);
  });

  test('Maximum Damage a level at the hero\'s level, and the most always above the least', () => {
    // Gritty's 6 eighths a level: +7 at level 10.
    expect(damageLines(weapon('Short Sword', [{ stat: 'maxDamagePerLevel', value: 6 }], 'magic'), 10)[0].text).toBe('One-Hand Damage: 2 to 14');
    expect(damageLines(weapon('Short Sword', [{ stat: 'minDamage', value: 9 }], 'magic'))[0].text).toBe('One-Hand Damage: 11 to 12');
  });

  test('a blow counts the same as before: the box alone changed', () => {
    const item = weapon('Short Sword', [{ stat: 'maxDamage', value: 10 }]);
    expect(gearTotals({ weapon: item }).maxDamage).toBe(10);
  });
});
