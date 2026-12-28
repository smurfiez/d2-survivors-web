// HOR-271: Nightmare and Hell by D2's own levers: levels.txt's MonUMin/MonUMax (more champion packs, HOR-455's
// elitePacks.ts now: tests/elites.test.ts), super uniques' extra random mods, and difficultylevels.txt's StaticFieldMin.
import { describe, expect, test } from 'vitest';
import { ACT_LENGTH, ACTS, CHAMPION_EVERY } from '../src/game/acts/index.ts';
import { DIFFICULTY } from '../src/game/difficulty.ts';
import { superUniqueMods, withExtraMods } from '../src/game/stage.ts';
// After stage.ts, which loads the classes in their order.
import { staticFieldDamage } from '../src/game/classes/sorceress.ts';
import { seedRandom } from './random.ts';

describe("each act's champion packs with a chest", () => {
  test('one every 90 s on every difficulty, as the acts list them', () => {
    for (const act of ACTS) {
      const champions = act.events.filter((e) => e.type === 'champion');
      expect(champions.length).toBeLessThanOrEqual(ACT_LENGTH / CHAMPION_EVERY);
      for (const e of champions) expect(e.at % CHAMPION_EVERY).toBe(0);
    }
  });
});

describe('super uniques gain one random mod on Nightmare and two in Hell', () => {
  test('on top of their own, none twice', () => {
    seedRandom(271);
    const own = ['fire', 'fast'];
    expect(withExtraMods(own, 'normal')).toBe(own);
    for (let i = 0; i < 50; i++) {
      const nightmare = withExtraMods(own, 'nightmare');
      const hell = withExtraMods(own, 'hell');
      expect(nightmare.slice(0, 2)).toEqual(own);
      expect(nightmare).toHaveLength(3);
      expect(hell).toHaveLength(4);
      expect(new Set(hell).size).toBe(4);
    }
    expect(own).toEqual(['fire', 'fast']);
  });
});

describe('the Summoner, whom D2 places as his plain monster (HOR-2441)', () => {
  test('has no mods on any difficulty, while a super unique placed by its row gains its extra ones', () => {
    seedRandom(2441);
    const summoner = ACTS[1].events.find((e) => e.type === 'superUnique' && e.id === 'the-summoner');
    expect(summoner).toMatchObject({ plain: true });
    for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
      expect(superUniqueMods(summoner as { plain?: boolean; monster: string }, ['strong', 'fast'], difficulty)).toEqual([]);
    }
    expect(superUniqueMods({ monster: 'sandraider3' }, ['fire'], 'hell')).toHaveLength(3);
  });
});

describe("difficultylevels.txt's StaticFieldMin", () => {
  const monster = (life: number) => ({ life, maxLife: 1000 });

  test('Normal: its share of the life left, at least the minimum, down to 1 life (HOR-5308)', () => {
    expect(staticFieldDamage(monster(1000), 0.2, 5, 0)).toBe(200);
    expect(staticFieldDamage(monster(10), 0.2, 5, 0)).toBe(5);
    expect(staticFieldDamage(monster(3), 0.2, 5, 0)).toBe(2);
    expect(staticFieldDamage(monster(1), 0.2, 5, 0)).toBe(0);
  });

  test('Nightmare and Hell: never below a third and a half of its life', () => {
    expect(DIFFICULTY.nightmare.staticFieldMin).toBe(0.33);
    expect(DIFFICULTY.hell.staticFieldMin).toBe(0.5);
    expect(staticFieldDamage(monster(1000), 0.2, 5, 0.5)).toBe(200);
    expect(staticFieldDamage(monster(560), 0.2, 5, 0.5)).toBeCloseTo(60);
    expect(staticFieldDamage(monster(500), 0.2, 5, 0.5)).toBe(0);
    expect(staticFieldDamage(monster(300), 0.2, 5, 0.33)).toBe(0);
  });
});
