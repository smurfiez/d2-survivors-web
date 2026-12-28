import { afterEach, describe, expect, test } from 'vitest';
import { ACT_LENGTH } from '../src/game/acts/index.ts';
import { monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { actBossHitShare, CONTINUED_BOSS, CONTINUED_TAKEN, continuedRun, TAKEN, takenShares } from '../src/game/difficulty.ts';
import { experienceLevel, FRESH_HARD_LEAD, killExperience, monsterLevel } from '../src/game/experience.ts';
import { actBossItemLevel, itemLevelAt } from '../src/game/items.ts';
import type { Enemy, EnemyRank, World } from '../src/game/types.ts';

// The pacing review's rules (HOR-394, HOR-383): a continued run's monsters take D2's jump in fuller shares.

// A hand-written catalog row: D2's (N)/(H) numbers at 24× and 58× the life (Andariel's ratios), 16× and 81× the hit,
// 1,000× and 10,000× the experience.
const monster: CatalogMonster = {
  name: 'Test Brute',
  base: 'brute',
  type: 'brute',
  token: 'BR',
  weaponClass: 'HTH',
  level: [10, 40, 70],
  ai: 'Zombie',
  flags: [],
  hp: [90, 110],
  damage: { A1: [8, 12] },
  exp: 180,
  speed: [5, 8],
  group: [2, 3],
  size: 2,
  skills: [],
  missiles: {},
  minions: [],
  sprite: null,
  nightmare: { hp: [2160, 2640], damage: { A1: [128, 192] }, exp: 180_000 },
  hell: { hp: [5220, 6380], damage: { A1: [648, 972] }, exp: 1_800_000 },
};
const data: D2MonsterData = { catalog: { acts: [], superUniques: {}, monsters: { brute1: monster }, sounds: {} }, index: {}, missiles: {} };

afterEach(() => useDifficulty('normal'));

describe('takenShares', () => {
  test("a fresh run takes TAKEN's shares, a continued one CONTINUED_TAKEN's: D2's hit and experience in full", () => {
    expect(takenShares('nightmare', false)).toEqual({ life: TAKEN.life.nightmare, damage: TAKEN.damage.nightmare, xp: TAKEN.xp.nightmare });
    expect(takenShares('hell', false)).toEqual({ life: TAKEN.life.hell, damage: TAKEN.damage.hell, xp: TAKEN.xp.hell });
    expect(takenShares('nightmare', true)).toEqual({ life: CONTINUED_TAKEN.life.nightmare, damage: CONTINUED_TAKEN.damage, xp: 1 });
    expect(takenShares('hell', true)).toEqual({ life: CONTINUED_TAKEN.life.hell, damage: CONTINUED_TAKEN.damage, xp: 1 });
    expect(CONTINUED_TAKEN.life.nightmare).toBe(1);
    expect(CONTINUED_TAKEN.life.hell).toBeGreaterThan(TAKEN.life.hell);
  });

  test('a run is continued once it has gone past Baal', () => {
    expect(continuedRun({})).toBe(false);
    expect(continuedRun({ pastBaal: 0 })).toBe(false);
    expect(continuedRun({ pastBaal: 1 })).toBe(true);
  });
});

describe("the bestiary's types by the run's shares", () => {
  test('a continued Nightmare monster has its D2 life and experience jump in full, CONTINUED_TAKEN.damage of its hit\'s', () => {
    useMonsterData(data);
    useDifficulty('nightmare', true);
    const type = monsterType('brute1');
    expect(type.lifeGain).toBeCloseTo(24, 6);
    expect(type.damageGain).toBeCloseTo(16 ** CONTINUED_TAKEN.damage, 6);
    expect(type.xp).toBe(10 * 1000);
    // Hell's life at its share.
    useDifficulty('hell', true);
    expect(monsterType('brute1').lifeGain).toBeCloseTo(58 ** CONTINUED_TAKEN.life.hell, 6);
  });

  test("a fresh run's types after a continued one's are TAKEN's again, and Normal's never change", () => {
    useMonsterData(data);
    useDifficulty('hell', true);
    useDifficulty('hell');
    expect(monsterType('brute1').lifeGain).toBeCloseTo(58 ** TAKEN.life.hell, 10);
    useDifficulty('normal', true);
    expect(monsterType('brute1').lifeGain).toBe(1);
  });
});

describe("a continued act boss's hit", () => {
  test("is D2's share of a hero of its own level's life, in full", () => {
    // Its might is damageGain × the share (enemies.ts). Fresh, the hero meets it at its Normal level and its damageGain
    // is D2's ratio to TAKEN's power; continued, at its level on the difficulty, with D2's ratio itself.
    const ratio = 6.5;
    const fresh = ratio ** TAKEN.damage.nightmare * actBossHitShare(12, 49, ratio ** TAKEN.damage.nightmare);
    const continued = ratio * actBossHitShare(49, 49, ratio, 1);
    // Both are D2's share; the continued hero is a level-49 one, with that much more life to take it from.
    expect(continued / fresh).toBeCloseTo(actBossHitShare(49, 49) / actBossHitShare(12, 49), 10);
    expect(continued).toBeGreaterThan(fresh);
  });
});

describe('experienceLevel', () => {
  const world = (at: Partial<World>) => ({ act: 0, time: 0, actStart: 0, difficulty: 'nightmare', player: { level: 70 }, ...at }) as World;
  const enemy = (rank: EnemyRank = 'normal') => ({ rank, type: { level: 5 }, xp: 256 }) as Enemy;

  test("a fresh Nightmare or Hell run's is monsterLevel's, Normal's area level at the run's minute, and its lead (HOR-483)", () => {
    const w = world({ time: 600 });
    expect(experienceLevel(w, enemy())).toBe(monsterLevel(w, enemy()) + FRESH_HARD_LEAD);
    expect(experienceLevel({ ...w, difficulty: 'hell' }, enemy())).toBe(itemLevelAt(10, 'normal') + FRESH_HARD_LEAD);
    expect(experienceLevel(w, enemy('actBoss'))).toBe(monsterLevel(w, enemy('actBoss')) + FRESH_HARD_LEAD);
  });

  test("Normal's is monsterLevel's, with no lead", () => {
    const w = world({ time: 600, difficulty: 'normal' });
    expect(experienceLevel(w, enemy())).toBe(monsterLevel(w, enemy()));
    expect(experienceLevel(w, enemy('champion'))).toBe(monsterLevel(w, enemy('champion')));
  });

  test("a continued run's is the difficulty's own area level, by its acts' clocks", () => {
    // Nightmare's Act III, two minutes in, an hour into the run.
    const w = world({ pastBaal: 1, act: 2, actStart: 3600, time: 3720 });
    expect(experienceLevel(w, enemy())).toBe(itemLevelAt((2 * ACT_LENGTH + 120) / 60, 'nightmare'));
    expect(experienceLevel(w, enemy('champion'))).toBe(experienceLevel(w, enemy()) + 2);
    expect(experienceLevel(w, enemy('actBoss'))).toBe(actBossItemLevel(2, 'nightmare'));
    expect(experienceLevel({ ...w, difficulty: 'hell' }, enemy())).toBe(itemLevelAt((2 * ACT_LENGTH + 120) / 60, 'hell'));
  });

  test('a continued hero keeps her experience where D2 would', () => {
    // Level 50 in Nightmare's Act I (area 36): 14 over, 5%. In its Act V (area 61 a minute in), below her monsters:
    // D2's 50/61 of it (HOR-546).
    const hero = { player: { level: 50 } } as Partial<World>;
    const opening = world({ pastBaal: 1, act: 0, time: 3600, actStart: 3600, ...hero });
    const late = world({ pastBaal: 1, act: 4, time: 3600 + 4 * ACT_LENGTH + 60, actStart: 3600 + 4 * ACT_LENGTH, ...hero });
    expect(killExperience(opening, enemy())).toBe(13);
    expect(killExperience(late, enemy())).toBeCloseTo((256 * 50) / 61, 9);
  });
});

describe("a continued run's act bosses", () => {
  test('come tougher and wait longer before their doom, its ebb as long', () => {
    expect(CONTINUED_BOSS.life).toBeGreaterThan(1);
    expect(CONTINUED_BOSS.grace).toBeGreaterThan(0);
  });
});
