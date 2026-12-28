// The character screen's Weapon Damage (HOR-8649): under D2's recipe (HOR-6337) a weapon skill strikes with the
// weapon's D2 damage, which the screen now shows as D2's does. Its Attack Damage row showed a number those skills no
// longer strike with, so players read an ethereal base and +Minimum/Maximum Damage as worthless: an ethereal Fury that
// hits half again as hard read +124% to +133%.
import { beforeAll, describe as describeAll, expect, test } from 'vitest';
import { extracted, heroOf, loadD2 } from './classArena.ts';
import { castWorld } from './castWorld.ts';
import { heroStats, type StatView } from '../src/game/heroStats.ts';
import { physicalPool } from '../src/game/combat.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { startingWeaponDamage, type EquipSlot, type Item, type Mod } from '../src/game/items.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import { weaponDamageRange, weaponHit } from '../src/game/weaponRecipe.ts';
import { characterSheet } from '../src/landing/lbHero.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Player } from '../src/game/types.ts';

// The bases' damage is D2's tables (public/d2): none in a cloud checkout, so these skip there (HOR-8183).
beforeAll(() => {
  if (extracted) loadD2();
});
const describe = describeAll.skipIf(!extracted);

const item = (base: string, type: Item['type'], mods: Mod[] = [], more: Partial<Item> = {}): Item => ({ id: `${base}-${mods.length}-${more.ethereal ? 'e' : 'n'}`, base, type, rarity: 'magic', name: base, level: 1, mods, ...more });
/** A runeword on `base`, ethereal or not, with `mods`: what isEthereal reads is its rarity and its flag. */
const runeword = (base: string, mods: Mod[], ethereal = false) => item(base, 'weapon', mods, { rarity: 'runeword', name: 'Fury', ...(ethereal && { ethereal: true as const }) });
const hero = (cls: ClassName, equipped: Partial<Record<EquipSlot, Item>>) => heroOf(cls, 90, [], {}, equipped);
const rows = (p: Player): StatView[] => heroStats(p, { attributes: CLASS_ATTRIBUTES[p.cls], start: CLASS_ATTRIBUTES[p.cls], gear: [], gold: 0 });
const row = (p: Player, label: string) => rows(p).find((r) => r.label === label);
const ED = (value: number): Mod => ({ stat: 'enhancedDamage', value });

describe('Weapon Damage on the character screen (HOR-8649)', () => {
  test("D2's screen: the weapon's ends raised by its own Enhanced Damage, +Minimum/Maximum added, times the pool", () => {
    // A Berserker Axe, weapons.txt 24-71, +200% Enhanced Damage, and a ring of +10 Minimum and +20 Maximum Damage.
    const p = hero('barbarian', {
      weapon: item('Berserker Axe', 'weapon', [ED(200)]),
      ring1: item('Ring', 'ring', [
        { stat: 'minDamage', value: 10 },
        { stat: 'maxDamage', value: 20 },
      ]),
    });
    const pool = physicalPool(p);
    expect(weaponDamageRange(p).right).toEqual([Math.floor((24 * 3 + 10) * pool), Math.floor((71 * 3 + 20) * pool)]);
    expect(row(p, 'Weapon Damage')?.value).toBe(`${Math.floor((24 * 3 + 10) * pool)}-${Math.floor((71 * 3 + 20) * pool)}`);
  });

  test('Enhanced Damage worn off the weapon goes in the percentage, as D2 adds it', () => {
    const onWeapon = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [ED(100)]) });
    const onHelm = hero('barbarian', { weapon: item('Berserker Axe', 'weapon'), head: item('Cap', 'head', [ED(100)]) });
    const pool = physicalPool(onWeapon);
    expect(weaponDamageRange(onWeapon).right).toEqual([Math.floor(48 * pool), Math.floor(142 * pool)]);
    expect(weaponDamageRange(onHelm).right).toEqual([Math.floor(24 * (pool + 1)), Math.floor(71 * (pool + 1))]);
  });

  test("an ethereal base shows the hit's half again, where Attack Damage barely moved", () => {
    const mods = [ED(250)];
    const normal = hero('assassin', { weapon: runeword('Suwayyah', mods) });
    const eth = hero('assassin', { weapon: runeword('Suwayyah', mods, true) });
    const avg = (p: Player) => row(p, 'Weapon Damage')!.num!;
    // weapons.txt's Suwayyah is 39-52; ethereal's 58-78 (3/2, rounded down).
    expect(avg(eth) / avg(normal)).toBeCloseTo((58 + 78) / (39 + 52), 2);
    expect(weaponHit(castWorld('assassin', undefined, eth), { percent: 0 }) / weaponHit(castWorld('assassin', undefined, normal), { percent: 0 })).toBeCloseTo((58 + 78) / (39 + 52), 6);
  });

  test("its average is a weapon skill's hit with no +% of its own, in D2's points", () => {
    const p = hero('paladin', { weapon: item('Phase Blade', 'weapon', [ED(150), { stat: 'maxDamage', value: 15 }]) });
    const [min, max] = weaponDamageRange(p).right;
    const hit = weaponHit(castWorld('paladin', undefined, p), { percent: 0 });
    // The ends are rounded down, as D2's screen shows them: within a point of the hit's average.
    expect(Math.abs(hit / LIFE_PER_HP - (min + max) / 2)).toBeLessThanOrEqual(1);
  });

  test("with no weapon, the class's starting weapon's, as D2's recipe strikes with it", () => {
    const p = hero('barbarian', {});
    const [min, max] = startingWeaponDamage('barbarian');
    const pool = physicalPool(p);
    expect(weaponDamageRange(p).right).toEqual([Math.floor(min * pool), Math.floor(max * pool)]);
  });

  test('a weapon in each hand shows both, the right then the left', () => {
    const p = hero('assassin', { weapon: item('Suwayyah', 'weapon', [ED(100)]), shield: item('Suwayyah', 'weapon') });
    const { right, left } = weaponDamageRange(p);
    expect(left).toBeDefined();
    expect(row(p, 'Weapon Damage')?.value).toBe(`${right[0]}-${right[1]} / ${left![0]}-${left![1]}`);
  });

  test("Attack Damage stays, its hover saying what it still raises; Enhanced Damage's hint says D2's rule", () => {
    const p = hero('assassin', { weapon: item('Suwayyah', 'weapon', [ED(100)]) });
    expect(row(p, 'Attack Damage')).toBeDefined();
    expect(row(p, 'Attack Damage')!.hint!.join(' ')).toContain('Weapon Damage');
    const sheet = heroStats(p, { attributes: CLASS_ATTRIBUTES.assassin, start: CLASS_ATTRIBUTES.assassin, gear: [{ label: 'Enhanced Damage', value: '+100%' }], gold: 0 });
    expect(sheet.find((r) => r.label === 'Enhanced Damage')!.hint!.join(' ')).toContain("weapon's own damage");
  });

  test('a class outside the recipe keeps Attack Damage alone, and its old hints', () => {
    const p = hero('sorceress', { weapon: item('Short Staff', 'weapon') });
    expect(row(p, 'Weapon Damage')).toBeUndefined();
    const sheet = heroStats(p, { attributes: CLASS_ATTRIBUTES.sorceress, start: CLASS_ATTRIBUTES.sorceress, gear: [{ label: 'Enhanced Damage', value: '+100%' }], gold: 0 });
    expect(sheet.find((r) => r.label === 'Enhanced Damage')!.hint).toEqual(['Adds 0.4% Attack Damage a percent']);
  });
});

test("the leaderboard's screen puts a record's Weapon Damage in Attack Damage's box, its Attack Damage in the list", () => {
  const { boxes, rest } = characterSheet([
    { label: 'Weapon Damage', value: '120-360' },
    { label: 'Attack Damage', value: '+124%' },
  ]);
  expect(boxes.filter((b) => b.kind === 'value').map((b) => b.text)).toEqual(['120-360']);
  expect(rest).toEqual([{ label: 'Attack Damage', value: '+124%' }]);
  // A record from before it keeps Attack Damage in the box.
  expect(characterSheet([{ label: 'Attack Damage', value: '+124%' }]).boxes.some((b) => b.text === '+124%')).toBe(true);
});
