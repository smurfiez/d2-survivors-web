// HOR-9193 (the owner, 6 Dec, for Krampus's Hide): a hireling's gear Lower Resist curses every monster within D2's reach
// of the one he strikes, as D2 1.14d's curse does (skills.txt Lower Resist aurarangecalc ln12, Param1 7 subtiles and
// Param2 1 more a level; srvdofunc 30 curses every unit within it of the target). It cursed the one struck alone.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { lowerResistD2, lowerResistRadius } from '../src/game/classes/necromancer.ts';
import { resistance } from '../src/game/combat.ts';
import { rollProcs } from '../src/game/gearHooks.ts';
import { castMercProcs } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { makeKrampusHide, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { actAs, bringMerc } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Enemy } from '../src/game/types.ts';

/** A D2 subtile across the floor, in world units. */
const SUBTILE = 16 * Math.SQRT2;

/** A Sorceress whose `type` hireling wears `worn`, and monsters at `xs` along a line; he strikes the first. */
function strike(type: 'desert' | 'frostGrump', worn: Partial<Record<Item['type'], Item>>, xs: number[]) {
  const hero = newPlayer('sorceress', {} as HeroView);
  hero.level = 60;
  const monsters = xs.map((x) => dummy(x, 0));
  const world = castWorld('sorceress', monsters, hero);
  for (const e of monsters) world.grid.insert(e);
  const merc = bringMerc(world, { type, name: 0, worn, onDeath: () => {} })!;
  merc.body.standing = true;
  actAs(world, merc.player, () => {
    rollProcs(world, 'hit', monsters[0]);
    castMercProcs(world);
  });
  return { world, monsters };
}

const tables = (() => {
  try {
    return JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData;
  } catch {
    return null;
  }
})();

const lowered = (e: Enemy) => e.lowered?.resist?.by.fire ?? 0;

describe("a hireling's gear Lower Resist, an area as D2's", () => {
  test("D2's reach: 7 subtiles at level 1 and one more a level; at the Hide's 15, 21 subtiles and -60%", () => {
    expect(lowerResistRadius(1)).toBeCloseTo(7 * SUBTILE, 9);
    expect(lowerResistRadius(7)).toBeCloseTo(13 * SUBTILE, 9);
    expect(lowerResistRadius(15)).toBeCloseTo(21 * SUBTILE, 9);
    expect(Math.round(lowerResistRadius(15))).toBe(475);
    expect(lowerResistD2(15)).toBe(60);
  });

  test('curses every monster within its reach of the one struck, and none beyond it', () => {
    const weapon: Item = { id: 'w', base: 'Thresher', type: 'weapon', rarity: 'unique', name: 'Test', level: 75, mods: [{ stat: 'proc:hit:lowerResist:15', value: 100 }] };
    const { world, monsters } = strike('desert', { weapon }, [0, 200, 460, 520]);
    expect(monsters.map(lowered)).toEqual([60, 60, 60, 0]);
    expect(resistance(world, monsters[2], 'cold')).toBeLessThan(resistance(world, monsters[3], 'cold'));
  });

  test('a lower level reaches less far: Medusa\'s Gaze\'s 7 curses within 13 subtiles', () => {
    const weapon: Item = { id: 'w', base: 'Thresher', type: 'weapon', rarity: 'unique', name: 'Test', level: 75, mods: [{ stat: 'proc:hit:lowerResist:7', value: 100 }] };
    const { monsters } = strike('desert', { weapon }, [0, 13 * SUBTILE - 20, 13 * SUBTILE + 30]);
    expect(monsters.map(lowered)).toEqual([lowerResistD2(7), lowerResistD2(7), 0]);
  });
});

describe.skipIf(!tables)("Krampus's Hide on the game's tables", () => {
  const seeds = globalThis as { d2sItemSeeds?: boolean };
  beforeAll(() => useItemStats(tables));
  beforeEach(() => {
    seeds.d2sItemSeeds = true;
  });
  afterAll(() => useItemStats(null));

  test("the Frost Grump in Krampus's Hide curses the pack around the one he strikes, when its 15% rolls", () => {
    const hide = makeKrampusHide();
    for (let tries = 0; tries < 200; tries++) {
      const { monsters } = strike('frostGrump', { body: hide }, [0, 150, 300]);
      if (lowered(monsters[0]) === 0) continue;
      expect(monsters.map(lowered)).toEqual([60, 60, 60]);
      return;
    }
    throw new Error("the Hide's Lower Resist never rolled in 200 strikes");
  });
});
