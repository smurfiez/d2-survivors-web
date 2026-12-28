// HOR-1341: a monster missile's own cold (missiles.txt EType cold, EMin/Emax) came at one a D2 point, where its fire,
// its lightning and a monster's own cold (monstats El1, bestiary.ts hitEffect) come at DAMAGE_PER_D2. Mephisto's skull
// (missiles.txt 1.14d mephisto: MinDamage 12-16, EType cold, EMin 12 / Emax 18, ELen 75, HitShift 8) chilled for 15
// beside its 42 physical. The rows are by hand.
import { afterEach, expect, test } from 'vitest';
import { DAMAGE_PER_D2, missileEffect, useMonsterData } from '../src/game/bestiary.ts';
import type { D2MonsterData } from '../src/game/catalog.ts';

afterEach(() => useMonsterData(null));

const data = () =>
  ({
    catalog: { acts: [], superUniques: {}, monsters: {}, sounds: {} },
    index: {},
    missiles: {
      mephisto: { pages: [], velocity: 24, range: 40, damage: [12, 16], element: 'cold', elementDamage: [12, 18], elementLength: 75, srcDamage: 0 },
      // The same D2 points of fire, for the comparison.
      fire: { pages: [], velocity: 24, range: 40, element: 'fire', elementDamage: [12, 18], srcDamage: 0 },
    },
  }) as unknown as D2MonsterData;

test("a missile's own cold is DAMAGE_PER_D2 a D2 point, as its fire and lightning are", () => {
  useMonsterData(data());
  expect(missileEffect('mephisto')).toEqual({ type: 'cold', damage: 15 * DAMAGE_PER_D2, duration: 3 });
  expect(missileEffect('mephisto')!.damage).toBe(missileEffect('fire')!.damage);
});
