// The Furnace of Pain's Pit Lords (HOR-6202, the owner, 4 Nov: "Ok to sorc fix on Furnace"): D2's megademon6 resists
// every element at 145 and physical at 50, past any curse or aura, and a quarter of the level's waves are them. A
// Sorceress of spells never hurt one. In the Furnace they resist as Act IV's own Pit Lord does (megademon2: fire
// alone), their life, damage and look their own; anywhere else (Uber Tristram's demon holes) they're D2's.
import { Container, Texture } from 'pixi.js';
import { afterEach, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { spawnEnemy } from '../src/game/enemies.ts';
import type { World } from '../src/game/types.ts';

afterEach(() => {
  useDifficulty('normal');
  useMonsterData(null);
});

/** A Pit Lord's monstats row, 1.14d by hand, its Hell resistances `resist`. */
const pitLord = (base: string, hp: [number, number], resist: Record<string, number>): CatalogMonster =>
  ({
    name: 'Pit Lord',
    base,
    type: 'megademon',
    token: 'DE',
    weaponClass: 'HTH',
    level: [30, 57, 84],
    ai: 'Megademon',
    flags: ['melee'],
    hp: [400, 500],
    damage: { A1: [20, 30] },
    exp: 5000,
    speed: [3, 3],
    group: [1, 1],
    size: 2,
    skills: [],
    missiles: {},
    minions: [],
    sprite: 'DE',
    nightmare: { hp: [3000, 3500], damage: { A1: [60, 90] }, exp: 20000 },
    hell: { hp, damage: { A1: [150, 225] }, exp: 129573, resist },
  }) as unknown as CatalogMonster;

const data = () =>
  ({
    catalog: {
      acts: [],
      superUniques: {},
      sounds: {},
      monsters: {
        megademon6: pitLord('megademon6', [24268, 30335], { physical: 50, magic: 145, fire: 145, lightning: 145, cold: 145, poison: 145 }),
        megademon2: pitLord('megademon2', [12499, 14880], { physical: 50, fire: 120, lightning: 75, cold: 50, poison: 75 }),
      },
    },
    index: { DE: { NU: 0, WL: 0, A1: 0, GH: 0, DT: 0 } },
    missiles: {},
  }) as unknown as D2MonsterData;

/** A Hell Terror tier's world at Terror 10, in `uber`'s level or a plain tier's Act IV. */
function tierWorld(uber?: 'furnace') {
  useMonsterData(data());
  useDifficulty('hell', true);
  const world = castWorld('sorceress', []);
  return Object.assign(world, {
    difficulty: 'hell',
    pastBaal: 2,
    time: 10,
    act: 3,
    terror: { tier: 10, level: 95, affixes: [], ...(uber && { uber }) },
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...world.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

test("in the Furnace a Pit Lord resists as Act IV's, immune to fire alone; a unique's mods raise those", () => {
  const world = tierWorld('furnace');
  const plain = spawnEnemy(world, 'megademon6', 0, 0);
  expect(plain.resists).toEqual({ physical: 50, fire: 120, lightning: 75, cold: 50, poison: 75 });
  // His life is his own row's, twice Act IV's Pit Lord's: only the resistances are taken.
  expect(plain.d2Life).toBeGreaterThan(24000);
  const unique = spawnEnemy(world, 'megademon6', 0, 0, { rank: 'boss', name: 'x', mods: ['cold'] });
  expect(unique.resists!.lightning).toBe(75);
  expect(unique.resists!.cold).toBeGreaterThan(50);
});

test("outside the Furnace the row is D2's own: immune to every element", () => {
  const world = tierWorld();
  const e = spawnEnemy(world, 'megademon6', 0, 0);
  expect(e.resists).toBeUndefined();
  expect(e.type.resists).toMatchObject({ magic: 145, fire: 145, lightning: 145, cold: 145, poison: 145 });
});
