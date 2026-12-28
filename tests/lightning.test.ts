// Monster elemental damage and lightning casters as D2 deals them (HOR-203): monstats' El1-El3 are percentages of
// monlvl's damage at the monster's level, all three taking El1's numbers; a shot carries only its mode's own damage;
// Zakarum priests cast their lightning on cast? × ltng? of their thinks.
import { describe, expect, test } from 'vitest';
import { modeDamage, monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData, MonsterMissileInfo } from '../src/game/catalog.ts';
import { elementalOf } from '../tools/monster-elements.ts';

/** monlvl.txt's L-DM at the levels these monsters stand at (Normal, Nightmare, Hell). */
const monlvl = (dm: number, dmN = dm, dmH = dm) => ({ 'L-DM': String(dm), 'L-DM(N)': String(dmN), 'L-DM(H)': String(dmH) });

describe("monstats' elemental damage (extract-monsters.ts elementalOf)", () => {
  test("is a percentage of monlvl's L-DM, as a swing's is: a Misshapen's orb is 3-4 lightning at its level 5", () => {
    const misshapen = { El1Mode: 'A2', El1Type: 'ltng', El1Pct: '100', El1MinD: '75', El1MaxD: '110' };
    expect(elementalOf(misshapen, monlvl(4), 0)).toEqual([{ mode: 'A2', type: 'ltng', chance: 100, min: 3, max: 4, duration: 0 }]);
    // The Afflicted's at level 12 (L-DM 8): 6-8.
    expect(elementalOf(misshapen, monlvl(8), 0)[0]).toMatchObject({ min: 6, max: 8 });
  });

  test("El2 and El3 take El1's numbers, as D2Game asks for them (flags 0x40 + i): a Gloam's bolt is 1-8 at level 21", () => {
    const gloam = {
      El1Mode: 'A1',
      El1Type: 'mana',
      El1Pct: '40',
      El1MinD: '14',
      El1MaxD: '64',
      El2Mode: 'SC',
      El2Type: 'ltng',
      El2Pct: '100',
      El2MinD: '5',
      El2MaxD: '120',
    };
    expect(elementalOf(gloam, monlvl(14), 0)).toEqual([
      { mode: 'A1', type: 'mana', chance: 40, min: 1, max: 8, duration: 0 },
      { mode: 'SC', type: 'ltng', chance: 100, min: 1, max: 8, duration: 0 },
    ]);
  });

  test("a blank chance never applies: the Tainted's bite comes only on Nightmare and Hell, with their orb's numbers", () => {
    const tainted = {
      El1Mode: 'A2',
      El1Type: 'ltng',
      El1Pct: '100',
      El1MinD: '75',
      El1MaxD: '110',
      'El1Pct(N)': '100',
      'El1MinD(N)': '140',
      'El1MaxD(N)': '180',
      El2Mode: 'A1',
      El2Type: 'ltng',
      'El2Pct(N)': '15',
    };
    expect(elementalOf(tainted, monlvl(4, 31), 0)).toHaveLength(1);
    // Nightmare's Misshapen at level 37 (L-DM(N) 31): orb and bite alike 43-55.
    expect(elementalOf(tainted, monlvl(4, 31), 1)).toEqual([
      { mode: 'A2', type: 'ltng', chance: 100, min: 43, max: 55, duration: 0 },
      { mode: 'A1', type: 'ltng', chance: 15, min: 43, max: 55, duration: 0 },
    ]);
  });

  test("poison is 10 times its numbers a frame, in 256ths, for twice El1Dur: Radament's 23-34 a second for 80 s", () => {
    const radament = { El1Mode: 'A1', El1Type: 'pois', El1Pct: '25', El1MinD: '181', El1MaxD: '272', El1Dur: '1000' };
    const [poison] = elementalOf(radament, monlvl(13), 0);
    expect(poison).toEqual({ mode: 'A1', type: 'pois', chance: 25, min: 230, max: 350, duration: 2000 });
    expect((poison.min / 256) * 25).toBeCloseTo(22.5, 1);
    expect(poison.duration / 25).toBe(80);
  });
});

describe("a shot's own damage (bestiary.ts modeDamage)", () => {
  test("A2 is A2's, S1 and SC are S1's, the rest A1's; a mode without its column deals none", () => {
    const damage: Record<string, [number, number]> = { A1: [3, 4], S1: [7, 9] };
    expect(modeDamage(damage, 'A1')).toEqual([3, 4]);
    expect(modeDamage(damage, 'S3')).toEqual([3, 4]);
    expect(modeDamage(damage, 'SC')).toEqual([7, 9]);
    expect(modeDamage(damage, 'S1')).toEqual([7, 9]);
    expect(modeDamage(damage, 'A2')).toEqual([0, 0]);
    expect(modeDamage({ A1: [5, 21] }, 'SC')).toEqual([0, 0]);
  });
});

describe('lightning casters in play', () => {
  const missile = (o: Partial<MonsterMissileInfo>): MonsterMissileInfo =>
    ({ pages: [], directions: 1, framesPerDirection: 1, frameWidth: 1, frameHeight: 1, originX: 0, originY: 0, frames: [], fps: 25, blend: 'normal', velocity: 30, range: 25, ...o }) as MonsterMissileInfo;
  const base: CatalogMonster = {
    name: 'Misshapen',
    base: 'bighead1',
    type: 'bighead',
    token: 'BH',
    weaponClass: 'HTH',
    level: [5, 37, 69],
    ai: 'Bighead',
    aip: [80, 40, 0, 60, 0, 0, 0, 0],
    flags: ['ranged'],
    hp: [10, 21],
    damage: { A1: [3, 4] },
    elemental: [{ mode: 'A2', type: 'ltng', chance: 100, min: 3, max: 4, duration: 0 }],
    exp: 56,
    speed: [5, 5],
    group: [1, 2],
    size: 3,
    skills: [],
    missiles: { A2: 'bighead3' },
    minions: [],
    sprite: 'bighead3',
  };
  const gloam: CatalogMonster = {
    ...base,
    name: 'Gloam',
    level: [21, 50, 80],
    ai: 'WillOWisp',
    aip: [40, 70, 50, 0, 0, 0, 0, 0],
    damage: { A1: [5, 21] },
    elemental: [
      { mode: 'A1', type: 'mana', chance: 40, min: 1, max: 8, duration: 0 },
      { mode: 'SC', type: 'ltng', chance: 100, min: 1, max: 8, duration: 0 },
    ],
    missiles: { SC: 'willowisplightningbolt' },
    sprite: 'willowisp1',
  };
  const priest = (name: string, aip: number[]): CatalogMonster => ({
    ...base,
    name,
    level: [22, 50, 80],
    ai: 'ZakarumPriest',
    aip,
    damage: { A1: [10, 22] },
    elemental: [],
    skills: [{ skill: 'ZakarumLightning', mode: 'S1', level: 1, missiles: ['monsterlight'] }],
    missiles: {},
    sprite: 'cantor1',
  });
  const data: D2MonsterData = {
    catalog: {
      acts: [],
      superUniques: {},
      monsters: {
        bighead3: base,
        willowisp1: gloam,
        cantor1: priest('Sexton', [25, 5, 50, 25, 120, 36, 0, 0]),
        cantor3: priest('Heirophant', [35, 8, 60, 35, 120, 36, 0, 0]),
      },
      sounds: {},
    },
    index: { bighead3: { A1: 1, A2: 1 }, willowisp1: { A1: 1, SC: 1 }, cantor1: { A1: 1, S1: 1 } },
    missiles: {
      bighead3: missile({ velocity: 14, range: 40, element: 'ltng', srcDamage: 128 }),
      willowisplightningbolt: missile({ velocity: 32, range: 40, element: 'ltng', srcDamage: 128 }),
      monsterlight: missile({ element: 'ltng', elementDamage: [15, 30], srcDamage: 0 }),
    },
  };

  test("a Misshapen's orb and a Gloam's bolt are all lightning, at D2's numbers survivor-scaled", () => {
    useMonsterData(data);
    useDifficulty('normal');
    const [orb] = monsterType('bighead3').ranged;
    expect(orb.damage).toBe(0);
    // 3-4, three times over (bestiary.ts DAMAGE_PER_D2): 10.5, where its 3-4 claw and a capped 75-110 made 42.
    expect(orb.effect).toEqual({ type: 'ltng', damage: 10.5, duration: 0 });
    const [bolt] = monsterType('willowisp1').ranged;
    expect(bolt.damage).toBe(0);
    expect(bolt.effect).toEqual({ type: 'ltng', damage: 13.5, duration: 0 });
  });

  test('Zakarum priests loose their lightning on cast? × ltng? of their thinks', () => {
    useMonsterData(data);
    useDifficulty('normal');
    expect(monsterType('cantor1').shotOdds).toEqual({ hurt: 0, healthy: 0.125, wounded: 0.125 });
    expect(monsterType('cantor3').shotOdds?.healthy).toBeCloseTo(0.21, 10);
    // The bolt is its missile's own 15-30 lightning, none of the priest's swing.
    const [lightning] = monsterType('cantor1').ranged;
    expect(lightning).toMatchObject({ missile: 'monsterlight', ownDamage: 0, effect: { type: 'ltng', damage: 67.5 } });
  });
});

describe("Act IV's Venom Lords", () => {
  test('come on at their walk, as the Megademon AI only walks; a monster that runs walks at its Velocity and chases at its Run (HOR-211, HOR-458)', () => {
    const lord: CatalogMonster = {
      name: 'Venom Lord',
      base: 'megademon1',
      type: 'megademon',
      token: 'DM',
      weaponClass: 'HTH',
      level: [30, 57, 84],
      ai: 'Megademon',
      aip: [60, 50, 80, 70, 70, 75, 0, 0],
      flags: ['demon'],
      hp: [255, 305],
      damage: { A1: [10, 18] },
      exp: 1001,
      speed: [10, 16],
      group: [2, 3],
      size: 3,
      skills: [],
      missiles: {},
      minions: [],
      sprite: null,
    };
    useMonsterData({
      catalog: { acts: [], superUniques: {}, monsters: { megademon3: lord, fingermage1: { ...lord, name: 'Storm Caster', ai: 'FingerMage' }, zealot3: { ...lord, name: 'Zealot', ai: 'ZakarumZealot' } }, sounds: {} },
      index: {},
      missiles: {},
    });
    useDifficulty('normal');
    // bestiary.ts: 20 px a second and 14 more a point of velocity.
    expect(monsterType('megademon3').speed).toBe(160);
    // Storm Casters walk up too (HOR-211); Zealots run at her on their run? rolls (HOR-458).
    expect(monsterType('fingermage1').speed).toBe(160);
    expect(monsterType('fingermage1').chaseSpeed).toBe(160);
    expect(monsterType('zealot3').speed).toBe(160);
    expect(monsterType('zealot3').chaseSpeed).toBe(244);
  });
});
