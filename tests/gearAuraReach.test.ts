// HOR-5196: an item's aura that strikes reaches D2's radius at the item's D2 level (skills.txt aurarangecalc ln12:
// Conviction 20 subtiles, Holy Fire, Holy Freeze and Holy Shock 6 +1 a level), whoever wears it, the mercenary too.
// Infinity's Conviction on him reached 180, under half of D2's 452, so a ranged hero's never touched what she shot. The
// Paladin's own Conviction reaches D2's too (HOR-5220).
import { describe, expect, test } from 'vitest';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item, Mod } from '../src/game/items.ts';
import { bringMerc, updateMerc, type Worn } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';
import { runTimers } from '../src/game/effects.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { strikeRadius, wearAuras } from '../src/game/classes/paladin.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { castWorld, dummy } from './castWorld.ts';

const SUBTILE = 16 * Math.SQRT2;
const item = (base: string, type: Item['type'], mods: Mod[]): Item => ({ id: base, base, type, rarity: 'magic', name: base, level: 1, mods });
/** Infinity's "Level 12 Conviction Aura When Equipped". */
const infinity = item('Thresher', 'weapon', [{ stat: 'aura:conviction', value: 12 }]);

function frames(world: World, seconds: number, still?: { attackIn: number }) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    if (still) still.attackIn = 99;
    updateMerc(world, 1 / 60);
    world.time += 1 / 60;
    runTimers(world);
  }
}

function place(world: World, x: number, y: number): Enemy {
  const e = dummy(x, y);
  world.enemies.push(e);
  world.grid.insert(e);
  return e;
}

const convicted = (e: Enemy) => (e.lowered?.aura?.by.fire ?? 0) > 0;

describe("an item's striking aura reaches D2's radius (HOR-5196)", () => {
  test("skills.txt's: Conviction 20 subtiles at any level, Holy Fire 6 +1 a level", () => {
    expect(strikeRadius('conviction', 12)).toBeCloseTo(20 * SUBTILE);
    expect(strikeRadius('holyFire', 14)).toBeCloseTo(19 * SUBTILE);
    expect(strikeRadius('holyShock', 15)).toBeCloseTo(20 * SUBTILE);
    expect(strikeRadius('might', 12)).toBe(0);
  });

  test("Infinity on the mercenary convicts a monster 400 from him, not one past D2's 452", () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 80;
    const world = castWorld('amazon', [], hero);
    const merc = bringMerc(world, { type: 'desert', name: 0, picks: ['jab', 'prayer'], worn: { weapon: infinity } as Worn, onDeath: () => {} })!;
    frames(world, 0.1, merc);
    const near = place(world, merc.player.x + 400, merc.player.y);
    const far = place(world, merc.player.x - 520, merc.player.y);
    frames(world, 0.05, merc);
    expect(convicted(near)).toBe(true);
    expect(convicted(far)).toBe(false);
  });

  test('on the hero herself, an Amazon: the same reach round her', () => {
    const world = castWorld('amazon');
    wearAuras(world, { conviction: 3 }, { conviction: 12 });
    const near = place(world, world.player.x + 400, world.player.y);
    frames(world, 0.05);
    expect(convicted(near)).toBe(true);
  });

  test("the Paladin's own Conviction reaches D2's 20 subtiles too (HOR-5220), not past them", () => {
    const world = castWorld('paladin');
    syncPassives(world.player, { conviction: 5 });
    // His upkeep starts with a skill cast or an aura from elsewhere: a Might on his gear, which strikes nothing.
    wearAuras(world, { might: 1 }, { might: 4 });
    const near = place(world, world.player.x + 400, world.player.y);
    const far = place(world, world.player.x + 520, world.player.y);
    frames(world, 0.05);
    expect(convicted(near)).toBe(true);
    expect(convicted(far)).toBe(false);
  });
});
