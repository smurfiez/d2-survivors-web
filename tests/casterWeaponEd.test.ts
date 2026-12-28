// HOR-3074: a staff's, a wand's and an orb's Enhanced Damage is Attack Damage as any weapon's (items.ts gearTotals), for
// its attacks and never its spells, as D2's: spells and auras read combat.ts power, weapon skills attackPower. It was
// switched off on a caster's weapon and read grey, so Ribcracker's +296% did nothing where a Short Sword's +100% did.
import { drawFrom } from './random.ts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attackPower, power, spellPower } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { applyGear, describeItem, gearTotals, makeUnique, rollBase, type Item, type StatTotals } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { castWorld } from './castWorld.ts';
import { ITEM_STATS } from './fixtures.ts';

beforeEach(() => useItemStats(ITEM_STATS));
afterEach(() => {
  useItemStats(null);
  vi.restoreAllMocks();
});

/** Bane Ash (Short Staff) at its least roll: +50% Enhanced Damage. */
function baneAsh(): Item {
  drawFrom(Math.random).mockReturnValue(0);
  return makeUnique({ name: 'Bane Ash', base: 'Short Staff' }, 3, 7);
}
/** The same staff with its Enhanced Damage taken off. */
const withoutEd = (item: Item): Item => ({ ...item, mods: item.mods.filter((m) => m.stat !== 'enhancedDamage') });
function holding(cls: ClassName, weapon: Item) {
  const player = newPlayer(cls, {} as HeroView);
  applyGear(player, gearTotals({ weapon }), 1);
  return castWorld(cls, [], player);
}

describe("a caster's weapon's Enhanced Damage (HOR-3074)", () => {
  test("is 0.4× as much Attack Damage, as any weapon's, and its skill Damage stays", () => {
    const staff = baneAsh();
    expect(staff.mods).toContainEqual({ stat: 'enhancedDamage', value: 50 });
    const [t, bare] = [gearTotals({ weapon: staff }), gearTotals({ weapon: withoutEd(staff) })];
    // The Short Staff's own 1-5 is 6 × √3 = 10% Attack Damage, as any weapon's average makes it; its ED adds 20.
    expect(bare.attackDamage).toBe(10);
    expect(t.attackDamage - bare.attackDamage).toBeCloseTo(50 * 0.4, 9);
    expect(t.damage).toBe(bare.damage);
    expect(t.damage).toBeGreaterThan(0);
  });

  test.each(['sorceress', 'druid', 'barbarian'] as const)("raises a %s's attacks and none of the spells", (cls) => {
    const staff = baneAsh();
    const [world, bare] = [holding(cls, staff), holding(cls, withoutEd(staff))];
    for (const element of ['physical', 'fire', 'cold', 'lightning', 'poison', 'magic'] as const) {
      expect(power(world, element)).toBe(power(bare, element));
      expect(spellPower(world, element)).toBe(spellPower(bare, element));
      expect(attackPower(world, element) / attackPower(bare, element)).toBeCloseTo(world.player.weaponDamage / bare.player.weaponDamage, 9);
    }
    expect(world.player.weaponDamage).toBeGreaterThan(bare.player.weaponDamage);
  });

  test('its line reads as any property, not grey', () => {
    const box = describeItem(baneAsh(), 'sorceress', 1);
    expect(box.lines.find((l) => l.text === '+50% Enhanced Damage')?.inert).toBeUndefined();
  });
});

describe("a caster's weapon's own damage (HOR-3074, D2's rule)", () => {
  // weapons.txt 1.14d: the Archon Staff's two-hand damage is 83-99, an average of 91: 6 × √91 = 57% Attack Damage.
  const archon = () => rollBase('Archon Staff', 'normal', 1, 1);

  test("is Attack Damage as any weapon's, beside the Base Damage every skill takes", () => {
    const t = gearTotals({ weapon: archon() });
    expect(t.attackDamage).toBe(57);
    expect(t.damage).toBe(41);
  });

  test("raises a sorceress's attacks and none of her spells", () => {
    const t = gearTotals({ weapon: archon() });
    const hero = (totals: StatTotals) => {
      const player = newPlayer('sorceress', {} as HeroView);
      applyGear(player, totals, 1);
      return castWorld('sorceress', [], player);
    };
    const [world, bare] = [hero(t), hero({ ...t, attackDamage: 0 })];
    for (const element of ['physical', 'fire', 'cold', 'lightning', 'poison', 'magic'] as const) {
      expect(power(world, element)).toBe(power(bare, element));
      expect(spellPower(world, element)).toBe(spellPower(bare, element));
    }
    expect(attackPower(world, 'physical') / attackPower(bare, 'physical')).toBeCloseTo(1.57, 9);
  });

  test('its box reads it as a weapon\'s does, under its Base Damage', () => {
    const lines = describeItem(archon(), 'sorceress', 1).lines.map((l) => l.text);
    expect(lines).toContain('Attack Damage: +57%');
    expect(lines).toContain('Base Damage: +41%');
  });
});
