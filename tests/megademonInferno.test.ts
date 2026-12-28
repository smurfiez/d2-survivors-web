// HOR-1415: a Nightmare hero at full life died in 0.3 s to an Extra Strong unique's Venom Lords' Inferno, each flame
// 66 physical + 53 fire, twice a plain Venom Lord's 33 + 25. D2's Inferno flame (missiles.txt 1.14d megademoninferno:
// no Skill, SrcDamage 0, EType fire, EMin 3 / Emax 6, 3 and 4 more a level, HitShift 8) is all fire, and D2's +% damage
// (Extra Strong, a Might aura: damagepercent) raises physical damage alone (HOR-971). The rows are D2 1.14d's monstats
// for the Venom Lord (megademon3: Level 30 / 57 / 84; A1 10-18, 47-75, 94-150; Skill1 MegademonInferno, S1, Sk1lvl 8), by
// hand.
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { DAMAGE_PER_D2, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { breathFlame, elementalMight, spawnEnemy } from '../src/game/enemies.ts';
import type { World } from '../src/game/types.ts';

afterEach(() => {
  useDifficulty('normal');
  useMonsterData(null);
});

const venomLord = {
  name: 'Venom Lord',
  base: 'megademon1',
  type: 'megademon',
  token: 'DM',
  weaponClass: 'HTH',
  level: [30, 57, 84],
  ai: 'Megademon',
  aip: [60, 50, 80, 70, 70, 75, 0, 0],
  drain: 100,
  flags: ['demon'],
  hp: [255, 305],
  damage: { A1: [10, 18] },
  exp: 1001,
  resist: { fire: 70, poison: 70 },
  speed: [10, 16],
  group: [2, 3],
  size: 3,
  skills: [{ skill: 'MegademonInferno', mode: 'S1', level: 8, missiles: ['megademoninferno'] }],
  missiles: {},
  minions: [],
  sound: null,
  uniqueSound: null,
  sprite: 'megademon3',
  nightmare: { hp: [2606, 3102], damage: { A1: [47, 75] }, exp: 13057, resist: { fire: 80, poison: 100 }, aip: [75, 60, 95, 70, 70, 60, 0, 0], drain: 85 },
  hell: { hp: [12740, 15167], damage: { A1: [94, 150] }, exp: 64786, resist: { fire: 130 }, aip: [90, 65, 97, 70, 70, 45, 0, 0], drain: 66 },
} as unknown as CatalogMonster;

function data(): D2MonsterData {
  return {
    catalog: { acts: [], superUniques: {}, monsters: { megademon3: venomLord }, sounds: {} },
    index: { megademon3: { NU: 0, WL: 0, A1: 0, S1: 0, GH: 0, DT: 0 } },
    missiles: { megademoninferno: { pages: [], velocity: 12, range: 30, element: 'fire', elementDamage: [3, 6], srcDamage: 0 } },
  } as unknown as D2MonsterData;
}

function spawnWorld(difficulty: World['difficulty']) {
  const world = castWorld('barbarian', []);
  useMonsterData(data());
  useDifficulty(difficulty);
  return Object.assign(world, {
    difficulty,
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...world.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

describe("a Venom Lord's Inferno is all fire and takes no +% damage, as D2's (HOR-1415)", () => {
  test('a flame is a quarter of its swing plus the missile’s 3-6, all of it fire, through its might', () => {
    const world = spawnWorld('normal');
    const e = spawnEnemy(world, 'megademon3', 0, 0);
    const flame = breathFlame(e)!;
    expect(flame.type).toBe('fire');
    // (10 + 18) / 2 a swing, a quarter of it, and the missile's own (3 + 6) / 2, each a D2 point DAMAGE_PER_D2 here.
    expect(flame.damage).toBeCloseTo((14 * 0.25 + 4.5) * DAMAGE_PER_D2 * e.might, 10);
  });

  test("an Extra Strong unique's minions breathe a plain Venom Lord's, though their swings are twice it", () => {
    const world = spawnWorld('nightmare');
    const plain = spawnEnemy(world, 'megademon3', 0, 0);
    const leader = spawnEnemy(world, 'megademon3', 0, 0, { rank: 'boss', name: 'Dire Touch the Wraith', mods: ['strong'] });
    const minion = spawnEnemy(world, 'megademon3', 0, 0, { leader, mods: ['strong'] });
    expect(minion.might / plain.might).toBeCloseTo(2, 10);
    expect(breathFlame(minion)!.damage).toBeCloseTo(breathFlame(plain)!.damage, 10);
    expect(breathFlame(leader)!.damage).toBeCloseTo((breathFlame(plain)!.damage * elementalMight(leader)) / plain.might, 10);
  });
});
