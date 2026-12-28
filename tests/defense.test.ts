// HOR-5089: a monster's blow lands by its attack rating against the hero's Defense and both levels, as D2 1.14d's hit
// check rolls it (defense.ts), and Defense is its own stat, no longer Damage Reduced: the owner's call of 1 Nov.
import { describe, expect, test } from 'vitest';
import { build, castWorld, dummy } from './castWorld.ts';
import { barbarian, ironSkinDefense } from '../src/game/classes/barbarian.ts';
import { asReduced, DEFENSE_ROLLS, HIT_LEVEL_CAP, HIT_PLAYERS_CAP, heroDefense, hitChance, monsterAttackRating, monsterHitChance } from '../src/game/defense.ts';
import { D2_MAX_PLAYERS, playersDamage } from '../src/game/difficulty.ts';
import { tierRun } from '../src/game/terror.ts';
import { heroNumbers } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { describeItem, gearReduced, type Item } from '../src/game/items.ts';
import { monLvl } from '../src/game/monlvl.ts';
import { newPlayer } from '../src/game/player.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';

describe("D2's chance to hit (HOR-5089)", () => {
  test("on, the owner's call of 1 Nov: Defense is its own stat, no longer Damage Reduced", () => {
    expect(DEFENSE_ROLLS).toBe(true);
    expect(asReduced(12.5)).toBe(0);
    // Gear's 40 points of Damage Reduction, 25 of them its Defense's: 15 stay, its "Damage Reduced by N%" and the like.
    expect(gearReduced({ damageReduction: 40, defenseReduction: 25 })).toBe(15);
    // A mercenary is never rolled against, so his gear's Defense stays Damage Reduced, all 40.
    expect(gearReduced({ damageReduction: 40, defenseReduction: 25 }, false)).toBe(40);
  });

  test('a monster rolls to hit her by her Defense; her mercenary and her summons it hits every time', () => {
    const world = castWorld('paladin', []);
    const e = dummy(60, 0);
    world.enemies.push(e);
    world.player.defense = 1e7;
    expect(monsterHitChance(world, e)).toBe(0.05);
    world.player.defense = 0;
    world.player.dexterity = 0;
    expect(monsterHitChance(world, e)).toBe(0.95);
    world.player.hireling = true as never;
    expect(monsterHitChance(world, e)).toBe(1);
  });

  test("Iron Skin raises her Defense and leaves her Damage Reduced as it was", () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const reduced = p.damageReduced ?? 0;
    barbarian.passives.ironSkin.apply!(p, 5, 0);
    expect(p.damageReduced ?? 0).toBe(reduced);
    expect(p.defensePercent).toBe(ironSkinDefense(5));
  });

  test("an armour's box shows D2's Defense, its base raised by its Enhanced Defense", () => {
    const armour = { id: 'x', base: 'Quilted Armor', type: 'body', rarity: 'magic', name: 'Quilted Armor', level: 1, defense: 22, mods: [{ stat: 'damageReduction', value: 5, implicit: true }, { stat: 'enhancedDefense', value: 100 }] } as unknown as Item;
    const lines = describeItem(armour).lines.map((l) => l.text);
    expect(lines).toContain('Defense: 44');
    expect(lines.some((l) => l.startsWith('Base Damage Reduction'))).toBe(false);
  });

  test("the character screen shows her Defense in its own box, Damage Reduced in its hover's company", () => {
    const p = newPlayer('paladin', {} as HeroView);
    p.defense = 1000;
    const start = CLASS_ATTRIBUTES.paladin;
    const stats = heroNumbers(p, build({}), { attributes: start, start, gear: [], gold: 0 }).stats;
    expect(stats.find((s) => s.label === 'Defense')?.num).toBe(heroDefense(p));
    expect(stats.some((s) => s.label === 'Damage Reduced')).toBe(true);
  });

  test("a monster rolls as D2's tables end, at level 99 and /players 8, however deep the Terror tier", () => {
    expect(HIT_LEVEL_CAP).toBe(99);
    expect(HIT_PLAYERS_CAP).toBe(D2_MAX_PLAYERS);
    const world = castWorld('barbarian', []);
    const e = dummy(60, 0);
    world.enemies.push(e);
    world.difficulty = 'hell';
    world.pastBaal = 2;
    world.player.level = 99;
    // A level-99 hero with 6,500 Defense, about D2's 8-player Hell attack rating: the same chance on tier 20 as on 294.
    world.player.defense = 6500;
    world.player.dexterity = 0;
    const at = (tier: number) => {
      world.terror = tierRun(tier);
      return { rating: monsterAttackRating(world, e), chance: monsterHitChance(world, e) };
    };
    const shallow = at(20);
    const deep = at(294);
    expect(deep.rating).toBeCloseTo(monLvl('hell', 'th', 99) * 1.15 * playersDamage('hell', 8), 6);
    expect(deep).toEqual(shallow);
    // 100 × 6,513 / 13,013 = 50, at even levels: half of them.
    expect(deep.chance).toBe(0.5);
  });

  test('attack rating against Defense, weighed by both levels, whole percent', () => {
    // Even levels: AR / (AR + Defense).
    expect(hitChance(1000, 1000, 50, 50)).toBe(0.5);
    expect(hitChance(3000, 1000, 50, 50)).toBe(0.75);
    // A monster 50 levels over her hits 2 × 150 / 250 = 1.2 times as often.
    expect(hitChance(1000, 1000, 150, 100)).toBe(0.6);
    // Floored as D2's integer math is: 100 × 1000 / 3000 = 33, × 2 × 60 / 110 = 36.
    expect(hitChance(1000, 2000, 60, 50)).toBe(0.36);
  });

  test('never under 5% nor over 95%', () => {
    expect(hitChance(10, 100_000, 1, 99)).toBe(0.05);
    expect(hitChance(100_000, 10, 99, 1)).toBe(0.95);
    expect(hitChance(500, 0, 50, 50)).toBe(0.95);
  });

  test("her Defense: armour's and a quarter of her Dexterity, raised by her skills' +% Defense", () => {
    expect(heroDefense({})).toBe(0);
    expect(heroDefense({ defense: 1000, dexterity: 103 })).toBe(1025);
    // Iron Skin's 30% +10 a level at 8 and Shout's 100% +10 at 8: +250%.
    expect(heroDefense({ defense: 1000, dexterity: 100, defensePercent: 250 })).toBe(3587);
  });

  test("monlvl.txt's L-TH by difficulty, past 109 by its mean step", () => {
    expect(monLvl('normal', 'th', 1)).toBe(8);
    expect(monLvl('hell', 'th', 99)).toBe(3940);
    expect(monLvl('hell', 'th', 109)).toBe(4320);
    // A tier-100 monster, level 185: 38 a level past 109.
    expect(monLvl('hell', 'th', 185)).toBe(4320 + 38 * 76);
  });
});
