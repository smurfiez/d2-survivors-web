import { describe, expect, test } from 'vitest';
import { MAX_LEVEL } from '../src/game/config.ts';
import { expRatio, FRESH_HARD_LEAD, gainExperience, killExperience, LATE_FROM, LATE_STEP, xpForLevel } from '../src/game/experience.ts';
import { itemLevelAt } from '../src/game/items.ts';
import type { Enemy, EnemyRank, World } from '../src/game/types.ts';

/** gainExperience, with the levels it gained in order. */
function gain(level: number, xp: number, raw: number) {
  const levels: number[] = [];
  return { ...gainExperience(level, xp, raw, (l) => levels.push(l)), levels };
}

/** The curve before HOR-117's 10% a level past 25. */
const plainCurve = (level: number) => Math.round(5 + 4 * (level - 1) ** 1.35);

describe('xpForLevel', () => {
  test('the first levels are quick', () => {
    expect(xpForLevel(1)).toBe(5);
    expect(xpForLevel(2)).toBe(9);
  });

  test('unchanged through 25, then each level costs 10% more again', () => {
    for (let level = 1; level <= 25; level++) expect(xpForLevel(level)).toBe(plainCurve(level));
    for (let level = 26; level < MAX_LEVEL; level++) {
      const late = LATE_STEP ** Math.max(0, level - LATE_FROM + 1);
      expect(xpForLevel(level) / (5 + 4 * (level - 1) ** 1.35) / late).toBeCloseTo(1.1 ** (level - 25), 2);
    }
  });

  test('from 90 each level steps up 10% more again, compounding: x1.1 at 90, about x2.36 at 98 (HOR-951)', () => {
    const plain = (level: number) => (5 + 4 * (level - 1) ** 1.35) * 1.1 ** (level - 25);
    expect(xpForLevel(89) / plain(89)).toBeCloseTo(1, 3);
    expect(xpForLevel(90) / plain(90)).toBeCloseTo(1.1, 3);
    expect(xpForLevel(98) / plain(98)).toBeCloseTo(2.358, 2);
  });

  test('every level costs more than the last', () => {
    for (let level = 1; level < MAX_LEVEL; level++) expect(xpForLevel(level + 1)).toBeGreaterThan(xpForLevel(level));
  });
});

describe('expRatio', () => {
  test("whole below 70, then experience.txt's ExpRatio down to 5/1024 at 99", () => {
    expect(expRatio(1)).toBe(1);
    expect(expRatio(69)).toBe(1);
    expect(expRatio(70)).toBe(976 / 1024);
    expect(expRatio(85)).toBe(256 / 1024);
    expect(expRatio(86)).toBe(192 / 1024);
    expect(expRatio(99)).toBe(5 / 1024);
    expect(expRatio(120)).toBe(5 / 1024);
    for (let level = 69; level < 99; level++) expect(expRatio(level + 1)).toBeLessThan(expRatio(level));
  });
});

describe('gainExperience', () => {
  test('short of the next level, it fills the bar', () => {
    expect(gain(1, 0, 4)).toEqual({ level: 1, xp: 4, levels: [] });
    expect(gain(5, 3, 0)).toEqual({ level: 5, xp: 3, levels: [] });
  });

  test("a level's worth levels up, and the bar starts again from empty", () => {
    expect(gain(1, 0, 5)).toEqual({ level: 2, xp: 0, levels: [2] });
    expect(gain(1, 3, 2)).toEqual({ level: 2, xp: 0, levels: [2] });
  });

  test('a big gain levels up several times, each in turn, and keeps the rest', () => {
    expect(gain(1, 0, 5 + 9 + 3)).toEqual({ level: 3, xp: 3, levels: [2, 3] });
  });

  test('from level 70 every gain is cut by ExpRatio', () => {
    expect(gain(70, 0, 100).xp).toBeCloseTo((100 * 976) / 1024, 10);
    expect(gain(80, 0, 100).xp).toBeCloseTo((100 * 496) / 1024, 10);
  });

  test('a gain that crosses 70 is cut level by level: whole up to 70, cut past it', () => {
    const { level, xp } = gain(69, 0, xpForLevel(69) + 1024);
    expect(level).toBe(70);
    expect(xp).toBeCloseTo(976, 6);
  });

  test("past 70 each level's need takes its own ratio of the gain", () => {
    const raw = xpForLevel(70) / (976 / 1024) + xpForLevel(71) / (928 / 1024) + 10;
    const { level, xp, levels } = gain(70, 0, raw);
    expect(levels).toEqual([71, 72]);
    expect(level).toBe(72);
    expect(xp).toBeCloseTo((10 * 880) / 1024, 6);
  });

  test("D2's cap: level-ups stop at 99 and the bar stays full", () => {
    const { level, xp, levels } = gain(1, 0, 1e15);
    expect(level).toBe(MAX_LEVEL);
    expect(xp).toBe(xpForLevel(MAX_LEVEL));
    expect(levels).toEqual(Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 2));
    expect(gain(MAX_LEVEL, xpForLevel(MAX_LEVEL), 1e6)).toEqual({ level: MAX_LEVEL, xp: xpForLevel(MAX_LEVEL), levels: [] });
  });

  test('the last level up to 99 fills the bar too', () => {
    expect(gain(98, 0, 1e12)).toEqual({ level: MAX_LEVEL, xp: xpForLevel(MAX_LEVEL), levels: [MAX_LEVEL] });
  });
});

describe('killExperience', () => {
  /** A kill of `xp` experience by a hero of `heroLevel`; `level` is the monster's monstats level. */
  function kill(heroLevel: number, monster: { level: number; rank?: EnemyRank; leader?: EnemyRank; xp?: number }, at: Partial<World> = {}) {
    const world = { act: 0, time: 0, difficulty: 'normal', ...at, player: { level: heroLevel } } as World;
    const enemy = {
      rank: monster.rank ?? 'normal',
      type: { level: monster.level },
      xp: monster.xp ?? 256,
      leader: monster.leader && { rank: monster.leader },
    } as Enemy;
    return killExperience(world, enemy);
  }

  // D2's own penalty with no lead (HOR-450): the hero's level against the monster's, 5 free levels, then the table.
  test("full experience up to 5 levels over, then Game.exe's 81/62/43/24/5%", () => {
    expect(kill(10, { level: 10 })).toBe(256);
    expect(kill(15, { level: 10 })).toBe(256);
    expect([16, 17, 18, 19, 20, 60].map((hero) => kill(hero, { level: 10 }))).toEqual([207, 159, 110, 61, 13, 13]);
  });

  test('champions count 2 levels higher, uniques and their minions 3', () => {
    expect(kill(17, { level: 10, rank: 'champion' })).toBe(256);
    expect(kill(18, { level: 10, rank: 'champion' })).toBe(207);
    expect(kill(18, { level: 10, rank: 'boss' })).toBe(256);
    expect(kill(19, { level: 10, rank: 'boss' })).toBe(207);
    expect(kill(19, { level: 10, leader: 'boss' })).toBe(207);
  });

  test("an act boss is at its own monster level, whatever the catalog's row says", () => {
    // Andariel's 12, Baal's 60.
    expect(kill(17, { level: 99, rank: 'actBoss' })).toBe(256);
    expect(kill(18, { level: 99, rank: 'actBoss' })).toBe(207);
    expect(kill(65, { level: 1, rank: 'actBoss' }, { act: 4 })).toBe(256);
    expect(kill(66, { level: 1, rank: 'actBoss' }, { act: 4 })).toBe(207);
  });

  test("for a monster without a level, it is the run's area level", () => {
    const area = itemLevelAt(10, 'normal');
    expect(kill(area + 5, { level: 0 }, { time: 600 })).toBe(256);
    expect(kill(area + 6, { level: 0 }, { time: 600 })).toBe(207);
  });

  // D2's cut for a monster above her (HOR-546, Game.exe 1.14 / D2MOO SUNITDMG_ComputeExperienceGain).
  test("under level 25: all of it up to 5 levels below the monster, then Game.exe's 88/68/36/15/2%", () => {
    expect(kill(5, { level: 10 })).toBe(256);
    expect([4, 3, 2, 1].map((hero) => kill(hero, { level: 10 }))).toEqual([225, 174, 92, 38]);
    expect(kill(14, { level: 24 })).toBe(5);
    expect(kill(1, { level: 40 })).toBe(5);
    expect(kill(24, { level: 29 })).toBe(256);
    expect(kill(24, { level: 30 })).toBe(225);
  });

  test('from level 25: her level over the monster\'s, from the first level below it', () => {
    expect(kill(25, { level: 25 })).toBe(256);
    expect(kill(25, { level: 26 })).toBeCloseTo((256 * 25) / 26, 9);
    // +5 and +6, no step between them.
    expect(kill(60, { level: 65 })).toBeCloseTo((256 * 60) / 65, 9);
    expect(kill(60, { level: 66 })).toBeCloseTo((256 * 60) / 66, 9);
    // Hell's Baal (99) to a level-80 hero; a level-98 hero's last level.
    expect(kill(80, { level: 1, rank: 'actBoss' }, { act: 4, difficulty: 'hell', pastBaal: 1 })).toBeCloseTo((256 * 80) / 99, 9);
    expect(kill(98, { level: 1, rank: 'actBoss' }, { act: 4, difficulty: 'hell', pastBaal: 1 })).toBeCloseTo((256 * 98) / 99, 9);
    expect(kill(99, { level: 1, rank: 'actBoss' }, { act: 4, difficulty: 'hell', pastBaal: 1 })).toBe(256);
  });

  test("it counts the elites' levels: a level-30 hero's unique of 30 stands at 33", () => {
    expect(kill(30, { level: 30, rank: 'boss' })).toBeCloseTo((256 * 30) / 33, 9);
    expect(kill(30, { level: 30, rank: 'champion' })).toBeCloseTo((256 * 30) / 32, 9);
  });

  test("a fresh Nightmare or Hell run's lead isn't a monster above her: its level-1 hero keeps her first kills", () => {
    // At 0:00 her monsters read Normal's area level 1 and the lead, 13: by their own, she's at their level.
    expect(kill(1, { level: 1 }, { difficulty: 'nightmare' })).toBe(256);
    expect(kill(1, { level: 1, rank: 'boss' }, { difficulty: 'hell' })).toBe(256);
    // Ten minutes in, Normal's area level, a level-10 hero 6 below its uniques' (+3): the table's first row.
    const area = itemLevelAt(10, 'normal');
    expect(kill(area + 3 - 6, { level: 1, rank: 'boss' }, { difficulty: 'nightmare', time: 600 })).toBe(225);
  });

  test('a fresh Nightmare or Hell run keeps its lead of FRESH_HARD_LEAD over the area level (HOR-483); Normal none', () => {
    const area = itemLevelAt(10, 'normal');
    expect(FRESH_HARD_LEAD).toBe(12);
    for (const difficulty of ['nightmare', 'hell'] as const) {
      expect(kill(area + FRESH_HARD_LEAD + 5, { level: 1 }, { difficulty, time: 600 })).toBe(256);
      expect(kill(area + FRESH_HARD_LEAD + 6, { level: 1 }, { difficulty, time: 600 })).toBe(207);
    }
    expect(kill(area + 6, { level: 0 }, { time: 600 })).toBe(207);
  });
});
