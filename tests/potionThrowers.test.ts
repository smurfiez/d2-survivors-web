// HOR-1143: a monster with no damage of its own (a Spear Cat, a Night Slinger, a Fetish Shaman) deals its missile's
// alone, and on Nightmare and Hell that's D2's missile at the level D2 fires it there, not its life's jump. D2 fires a
// MissA1 column's missile at difficultylevels.txt's MonsterSkillBonus + 1 (0, 3, 7: levels 1, 4, 8) and a skill's at
// monstats Sk1lvl + MonsterSkillBonus; its damage is missiles.txt's at that level: the base, then MinLevDam1-5 /
// MaxLevDam1-5 and MinELev1-5 / MaxELev1-5 a level over levels 2-8, 9-16, 17-22, 23-28 and 29 on, at HitShift.
// A Hell Spear Cat's potion burned for 109 times its Normal fire (its life's ratio), and one-shot a Paladin for 2,811.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { DAMAGE_PER_D2, MISSILE_LEVELS, missileEffect, monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { shotHit } from '../src/game/enemies.ts';

const thrower = (over: Partial<CatalogMonster>): CatalogMonster => ({
  name: 'Thrower',
  base: 'slinger5',
  type: 'pantherwoman',
  token: 'PW',
  weaponClass: '1HT',
  level: [15, 44, 76],
  ai: 'PantherJavelin',
  flags: ['ranged'],
  hp: [24, 42],
  damage: {},
  exp: 119,
  speed: [5, 10],
  group: [1, 3],
  size: 2,
  skills: [],
  missiles: {},
  minions: [],
  sprite: 'PW',
  // The extraction's monster-catalog.json: monstats minHP-maxHP (47-82%) and MinHP(N/H)-MaxHP(N/H) (55-85%) of
  // monlvl.txt's hit points at levels 15, 44 and 76. Hell's is 109 times Normal's.
  nightmare: { hp: [438, 677], damage: {}, exp: 4409 },
  hell: { hp: [2830, 4374], damage: {}, exp: 38964 },
  ...over,
});

// monstats.txt: Spear Cat (slinger5) MissA1 pantherpotorange, Night Slinger (slinger6) MissA1 pantherpotgreen, Fetish
// Shaman (fetishshaman2) Skill1 FetishInferno at Sk1lvl 8, none with A1MinD or an El1Type of its own.
const data = {
  catalog: {
    acts: [],
    superUniques: {},
    sounds: {},
    monsters: {
      slinger5: thrower({ missiles: { A1: 'pantherpotorange' } }),
      slinger6: thrower({ missiles: { A1: 'pantherpotgreen' } }),
      fetishshaman2: thrower({
        ai: 'FetishShaman',
        level: [22, 49, 80],
        hp: [55, 89],
        skills: [{ skill: 'FetishInferno', mode: 'A1', level: 8, missiles: ['fetishinferno1'] }],
        nightmare: { hp: [629, 1016], damage: {}, exp: 16083 },
        hell: { hp: [3644, 5887], damage: {}, exp: 115440 },
      }),
    },
  },
  index: { PW: { A1: {}, NU: {}, WL: {} } },
  // missiles.txt: MinDamage-MaxDamage, EType, EMin-Emax, ELen; SrcDamage blank (none of the monster's).
  missiles: {
    pantherpotorange: { velocity: 16, range: 128, element: 'fire', damage: [3, 5], elementDamage: [2, 5], srcDamage: 0 },
    pantherpotgreen: { velocity: 16, range: 128, element: 'pois', elementDamage: [9, 12], elementLength: 400, srcDamage: 0 },
    fetishinferno1: { velocity: 12, range: 30, element: 'fire', elementDamage: [2, 4], srcDamage: 0 },
  },
} as unknown as D2MonsterData;

/** What one shot of `id`'s deals on `difficulty`, continued past Baal (its might at a continued run's full share). */
function shot(id: string, difficulty: 'normal' | 'nightmare' | 'hell') {
  useMonsterData(data);
  useDifficulty(difficulty, true);
  const type = monsterType(id);
  const attack = type.ranged[0];
  return shotHit({ might: type.damageGain, boost: 1 }, attack, attack.damage);
}

/** A D2 [min, max] in survivor points. */
const points = ([min, max]: [number, number]) => [min * DAMAGE_PER_D2, max * DAMAGE_PER_D2] as const;
const within = (value: number, [min, max]: readonly [number, number]) => {
  expect(value).toBeGreaterThanOrEqual(min - 1e-9);
  expect(value).toBeLessThanOrEqual(max + 1e-9);
};

afterAll(() => {
  useMonsterData(null);
  useDifficulty('normal');
});

describe("a thrower with no damage of its own deals D2's missile at D2's missile level (HOR-1143)", () => {
  test("a Spear Cat's fire potion: 3-5 and fire 2-5 on Normal (level 1)", () => {
    const { damage, effect } = shot('slinger5', 'normal');
    within(damage, points([3, 5]));
    expect(effect).toMatchObject({ type: 'fire' });
    within(effect!.damage, points([2, 5]));
  });

  test("on Hell it's missiles.txt's at level 8: 3 + 7×5 to 5 + 7×5, fire 2 + 7×7 to 5 + 7×7, not its life's 109 times", () => {
    const { damage, effect } = shot('slinger5', 'hell');
    // MinLevDam1 5, MaxLevDam1 5: 38-40. MinELev1 7, MaxELev1 7: fire 51-54.
    within(damage, points([38, 40]));
    within(effect!.damage, points([51, 54]));
  });

  test("on Nightmare at level 4: 18-20 and fire 23-26", () => {
    const { damage, effect } = shot('slinger5', 'nightmare');
    within(damage, points([18, 20]));
    within(effect!.damage, points([23, 26]));
  });

  test("a Night Slinger's poison potion on Hell: 9-12 and 6 a level, at HitShift 1 (128ths a frame), 25 frames a second", () => {
    const { effect } = shot('slinger6', 'hell');
    expect(effect).toMatchObject({ type: 'pois' });
    // 51-54 at level 8, in 128ths a frame: 10.0-10.5 a second.
    within(effect!.damage, points([(51 / 128) * 25, (54 / 128) * 25]));
  });

  test("a Fetish Shaman's Inferno on Hell at its skill's level 8 + 7: fire 2 + 14×4 to 4 + 14×4", () => {
    const { effect } = shot('fetishshaman2', 'hell');
    expect(effect).toMatchObject({ type: 'fire' });
    within(effect!.damage, points([58, 60]));
  });
});

// With the extracted catalog (public/d2; CI has none): every monster with no damage of its own whose shot deals
// something has its missile's rise in MISSILE_LEVELS, and the base the extraction gives is the one the rise is on.
const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = ['monster-catalog.json', 'monsters.json', 'monster-missiles.json'].every((f) => existsSync(`${D2}${f}`));

describe.skipIf(!extracted)("the extracted throwers (HOR-1143)", () => {
  test('every monster with no damage of its own that deals a missile has its rise, on the extracted base', () => {
    const read = (file: string) => JSON.parse(readFileSync(`${D2}${file}`, 'utf8'));
    const real: D2MonsterData = { catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') };
    useMonsterData(real);
    useDifficulty('hell', true);
    const throwers: string[] = [];
    for (const [id, m] of Object.entries(real.catalog.monsters)) {
      const own = Object.values(m.damage).some(([min, max]) => min + max > 0) || (m.elemental ?? []).some((e) => e.min + e.max > 0);
      if (own) continue;
      for (const attack of monsterType(id).ranged) {
        if (!missileEffect(attack.missile!) && !attack.ownDamage) continue;
        throwers.push(id);
        expect(MISSILE_LEVELS[attack.missile!], `${id}'s ${attack.missile}`).toBeDefined();
      }
    }
    expect(throwers).toEqual(expect.arrayContaining(['slinger5', 'slinger6', 'fetishshaman2']));
    expect(real.missiles.pantherpotorange).toMatchObject({ damage: [3, 5], elementDamage: [2, 5] });
    expect(real.missiles.pantherpotgreen).toMatchObject({ elementDamage: [9, 12] });
    expect(real.missiles.fetishinferno1).toMatchObject({ elementDamage: [2, 4] });
  });
});
