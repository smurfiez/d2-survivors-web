// HOR-971: Act IV's Burning Souls one-shot heroes. A soul's bolt (missiles.txt willowisplightningbolt, SrcDamage 128)
// carries its monster's hit, which is all lightning (monstats El2 on SC). D2's +% damage (Extra Strong, Berserker, an
// aura's Might or Fanaticism: damagepercent) raises physical damage alone, so it adds nothing to the bolt; here it
// multiplied it, up to 3.7 times on a Hell unique's. The rows are D2 1.14d's monstats for the Burning Soul (Level 26 /
// 56 / 83; A1 6-26, 21-54, 42-108; SC lightning 2-11, 47-94, 188-282 at its level), by hand.
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { elementalMight, shotHit, spawnEnemy } from '../src/game/enemies.ts';
import type { Enemy, World } from '../src/game/types.ts';

afterEach(() => {
  useDifficulty('normal');
  useMonsterData(null);
});

const soul = {
  name: 'Burning Soul',
  base: 'willowisp1',
  type: 'willowisp',
  token: 'WW',
  weaponClass: 'HTH',
  level: [26, 56, 83],
  ai: 'WillOWisp',
  aip: [60, 85, 35, 0, 0, 0, 0, 0],
  drain: 0,
  flags: ['ranged', 'melee', 'flying', 'undead'],
  hp: [47, 91],
  damage: { A1: [6, 26] },
  elemental: [
    { mode: 'A1', type: 'mana', chance: 80, min: 2, max: 11, duration: 0 },
    { mode: 'SC', type: 'ltng', chance: 100, min: 2, max: 11, duration: 0 },
  ],
  exp: 392,
  resist: { physical: 60, lightning: 70 },
  speed: [15, 15],
  group: [3, 4],
  size: 2,
  skills: [],
  missiles: { SC: 'willowisplightningbolt' },
  minions: [],
  sound: null,
  uniqueSound: null,
  sprite: 'willowisp3',
  nightmare: {
    hp: [543, 1026],
    damage: { A1: [21, 54] },
    elemental: [{ mode: 'SC', type: 'ltng', chance: 100, min: 47, max: 94, duration: 0 }],
    exp: 11372,
    resist: { physical: 60, lightning: 85 },
    aip: [70, 85, 35, 0, 0, 0, 0, 0],
    drain: 0,
  },
  hell: {
    hp: [2678, 5059],
    damage: { A1: [42, 108] },
    elemental: [{ mode: 'SC', type: 'ltng', chance: 100, min: 188, max: 282, duration: 0 }],
    exp: 58172,
    resist: { physical: 80, lightning: 110 },
    aip: [70, 85, 35, 0, 0, 0, 0, 0],
    drain: 0,
  },
} as unknown as CatalogMonster;

function data(): D2MonsterData {
  return {
    catalog: { acts: [], superUniques: {}, monsters: { willowisp3: soul }, sounds: {} },
    index: { willowisp3: { NU: 0, WL: 0, A1: 0, SC: 0, GH: 0, DT: 0 } },
    missiles: { willowisplightningbolt: { pages: [], velocity: 32, range: 40, element: 'ltng', srcDamage: 128, links: ['lightninghit'] } },
  } as unknown as D2MonsterData;
}

/** castWorld with what spawnEnemy reads (elites.test.ts's), on `difficulty`, continued past Baal or not. */
function spawnWorld(difficulty: World['difficulty'], continued: boolean) {
  const world = castWorld('sorceress', []);
  useDifficulty(difficulty, continued);
  return Object.assign(world, {
    difficulty,
    ...(continued && { pastBaal: difficulty === 'hell' ? 2 : 1 }),
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...world.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

/** The lightning a soul's bolt carries (enemies.ts fire), before her resistance. */
const bolt = (e: Enemy) => {
  const shot = shotHit(e, e.type.ranged[0], 0);
  expect(shot.damage).toBe(0);
  expect(shot.effect?.type).toBe('ltng');
  return shot.effect!.damage;
};

/** A unique with these mods whose aura (if it rolls one) is `aura`. */
function unique(world: World, mods: string[], aura?: string) {
  for (;;) {
    const e = spawnEnemy(world, 'willowisp3', 0, 0, { rank: 'boss', name: 'Gloom Fang the Hungry', mods });
    if (!aura || e.aura?.id === aura) return e;
  }
}

describe("a Burning Soul's bolt takes no +% damage (HOR-971)", () => {
  test('its bolt is all lightning, the D2 ratio of its Normal one: 36 times on Hell continued', () => {
    useMonsterData(data());
    useDifficulty('normal');
    const normal = monsterType('willowisp3').ranged[0];
    useDifficulty('hell', true);
    const hell = monsterType('willowisp3');
    expect(hell.ranged).toHaveLength(1);
    expect(hell.ranged[0]).toMatchObject({ mode: 'SC', missile: 'willowisplightningbolt', damage: 0 });
    // (188 + 282) / (2 + 11): D2's own jump, in full past Baal (CONTINUED_TAKEN.damage 1), its might carrying the
    // swing's part of it (damageGain).
    expect(normal.effect).toMatchObject({ type: 'ltng', damage: 6.5 * 3 });
    expect((hell.ranged[0].effect!.damage * hell.damageGain) / normal.effect!.damage).toBeCloseTo(470 / 13, 6);
  });

  test("Extra Strong and a Might aura raise a unique's and its minions' swings, never their bolts", () => {
    useMonsterData(data());
    const world = spawnWorld('hell', true);
    const plain = spawnEnemy(world, 'willowisp3', 0, 0);
    const bare = unique(world, []);
    const strong = unique(world, ['strong']);
    const mighty = unique(world, ['strong', 'aura'], 'might');
    // Its swing (D2's A1, physical) takes them: Extra Strong +100%, Might at level 14 (Hell's 83 + 3 over 6) +170%.
    expect(strong.might / bare.might).toBeCloseTo(2, 10);
    expect(mighty.might / bare.might).toBeCloseTo(3.7, 10);
    // Its bolt doesn't: a plain soul's, whatever it carries, the unique's own 1.25 being physical too (HOR-2834).
    // Before HOR-971, 2.5 and 4.6; before HOR-2834, 1.25.
    expect(bolt(bare) / bolt(plain)).toBeCloseTo(1, 10);
    expect(bolt(strong)).toBeCloseTo(bolt(bare), 10);
    expect(bolt(mighty)).toBeCloseTo(bolt(bare), 10);
    // Its minions stand in its Might: their swings 2.7 times a plain soul's, their bolts a plain soul's.
    const minion = spawnEnemy(world, 'willowisp3', 0, 0, { leader: mighty });
    expect(minion.might / plain.might).toBeCloseTo(2.7, 10);
    expect(bolt(minion)).toBeCloseTo(bolt(plain), 10);
  });

  test("a Berserker champion's bolt is a champion's, its swing 1.85 a champion's (HOR-1007)", () => {
    useMonsterData(data());
    const world = spawnWorld('nightmare', true);
    const champion = spawnEnemy(world, 'willowisp3', 0, 0, { rank: 'champion', mods: [] });
    const berserker = spawnEnemy(world, 'willowisp3', 0, 0, { rank: 'champion', mods: ['berserker'] });
    expect(berserker.might / champion.might).toBeCloseTo(1.85, 10);
    expect(bolt(berserker)).toBeCloseTo(bolt(champion), 10);
    // A champion's own 1.5 is physical alone (HOR-2834): its bolt is a plain soul's.
    expect(elementalMight(berserker)).toBeCloseTo(champion.might / 1.5, 10);
    const plain = spawnEnemy(world, 'willowisp3', 0, 0);
    expect(champion.might / plain.might).toBeCloseTo(1.5, 10);
    expect(bolt(champion)).toBeCloseTo(bolt(plain), 10);
  });

  test('a skill missile and a plain monster go by its might as before', () => {
    expect(elementalMight({ might: 3 })).toBe(3);
    expect(elementalMight({ might: 6, boost: 2 })).toBe(3);
    const attack = { mode: 'SC', damage: 10, missile: 'arrow', effect: { type: 'cold' as const, damage: 4, duration: 1 } };
    // An arrow carries the monster's blow through its whole might, its element without the +% damage.
    expect(shotHit({ might: 6, boost: 2 }, attack, 10)).toEqual({ damage: 60, effect: { type: 'cold', damage: 12, duration: 1 } });
  });
});
