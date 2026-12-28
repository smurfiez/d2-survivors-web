import { describe, expect, test } from 'vitest';
import { hitShare } from '../src/game/difficulty.ts';
import { meetHerLevel } from '../src/game/enemies.ts';
import { eliteLevels, killExperience, metLevel, monsterLevel, NORMAL_LEAD, TERROR_ZONE } from '../src/game/experience.ts';
import { monLvl } from '../src/game/monlvl.ts';
import type { Enemy, EnemyRank, World } from '../src/game/types.ts';

// HOR-456: act bosses and super uniques meet the hero's level, D2R 2.5's Terror Zone rule for uniques.

describe('metLevel', () => {
  test("max(its own level, the hero's + 5), the + 5 capped at 48, 74 and 99", () => {
    expect(TERROR_ZONE.lead).toBe(5);
    // Andariel (12) meets a level-19 hero at 24; one of level 5 at her own 12.
    expect(metLevel(12, 19, 'normal')).toBe(24);
    expect(metLevel(12, 5, 'normal')).toBe(12);
    // Diablo (40) meets a level-50 hero at Normal's cap, 48.
    expect(metLevel(40, 50, 'normal')).toBe(48);
    // Normal's Baal is above the cap: 60 whatever her level.
    expect(metLevel(60, 59, 'normal')).toBe(60);
    expect(metLevel(60, 90, 'normal')).toBe(60);
    expect(metLevel(49, 80, 'nightmare')).toBe(74);
    expect(metLevel(75, 99, 'hell')).toBe(99);
  });
});

/** A world on `difficulty` with a hero of `heroLevel`, in act `act` (0 Andariel's). */
const world = (heroLevel: number, at: Partial<World> = {}) => ({ act: 0, time: 0, difficulty: 'normal', ...at, player: { level: heroLevel } }) as World;

/** A boss of monstats `level` with 1,000 life, might 1 and 100 experience. */
function boss(rank: EnemyRank, level: number) {
  return {
    rank,
    type: { level, hardLevel: level, damageGain: 1 },
    life: 1000,
    maxLife: 1000,
    might: 1,
    damage: 10,
    xp: 100,
    leader: null,
  } as unknown as Enemy;
}

describe('meetHerLevel', () => {
  test("on a fresh Normal run an act boss keeps its own level, as on live (phase-2's re-scope)", () => {
    // Andariel, level 12, against a level-19 hero.
    const e = boss('actBoss', 12);
    const w = world(19);
    meetHerLevel(w, e);
    expect([e.lift, e.maxLife, e.xp, e.might]).toEqual([undefined, 1000, 100, 1]);
    expect(monsterLevel(w, e)).toBe(12);
  });

  test('its monster level, and with it her experience and its drops, go by the level it meets her at', () => {
    // A super unique of monstats level 9, a unique's 12, against a level-19 hero on Normal: 19.
    const e = boss('boss', 9);
    const w = world(19);
    meetHerLevel(w, e);
    expect(e.lift).toBe(7);
    expect(monsterLevel(w, e)).toBe(19);
    expect(eliteLevels(e)).toBe(3 + 7);
    expect(e.maxLife).toBeCloseTo((1000 * monLvl('normal', 'hp', 19)) / monLvl('normal', 'hp', 12), 6);
    expect(e.xp).toBeCloseTo((100 * monLvl('normal', 'xp', 19)) / monLvl('normal', 'xp', 12), 6);
    // At its level, she takes it all.
    expect(killExperience(w, e)).toBe(e.xp);
  });

  test("a boss she hasn't outlevelled, or one above the cap, keeps its own", () => {
    const andariel = boss('actBoss', 12);
    meetHerLevel(world(7), andariel);
    expect([andariel.lift, andariel.maxLife, andariel.xp, andariel.might]).toEqual([undefined, 1000, 100, 1]);
    const baal = boss('actBoss', 60);
    meetHerLevel(world(70, { act: 4 }), baal);
    expect([baal.lift, baal.maxLife]).toEqual([undefined, 1000]);
  });

  test("a super unique rises from its own level, the monster's + 3, and its hit's share follows that level", () => {
    // Blood Raven: monstats level 10, a unique's 13; against a level-15 hero on Normal, 15.
    const e = boss('boss', 10);
    meetHerLevel(world(15), e);
    expect(e.lift).toBe(2);
    expect(eliteLevels(e)).toBe(3 + 2);
    expect(e.maxLife).toBeCloseTo((1000 * monLvl('normal', 'hp', 15)) / monLvl('normal', 'hp', 13), 6);
    expect(e.might).toBeCloseTo(((monLvl('normal', 'damage', 15) / monLvl('normal', 'damage', 13)) * hitShare('normal', false, 12)) / hitShare('normal', false, 10), 6);
  });

  test("Normal's bosses meet her level itself; Terror Zones' +5 is Nightmare's and Hell's (phase-2's re-scope)", () => {
    expect(NORMAL_LEAD).toBe(0);
    expect(metLevel(12, 19, 'normal', NORMAL_LEAD)).toBe(19);
    expect(metLevel(12, 19, 'normal')).toBe(24);
  });

  test('a stand-in with no D2 level keeps its own', () => {
    const e = boss('actBoss', 0);
    meetHerLevel(world(40), e);
    expect([e.lift, e.maxLife]).toEqual([undefined, 1000]);
  });

  test("in a run continued past Baal, it rises on the difficulty's own levels", () => {
    // Nightmare's Andariel is level 49; a level-70 hero meets her at Nightmare's cap, 74.
    const e = { ...boss('actBoss', 12), type: { level: 12, hardLevel: 49, damageGain: 1 } } as unknown as Enemy;
    meetHerLevel(world(70, { difficulty: 'nightmare', pastBaal: 1 }), e);
    expect(e.lift).toBe(74 - 49);
    expect(e.maxLife).toBeCloseTo((1000 * monLvl('nightmare', 'hp', 74)) / monLvl('nightmare', 'hp', 49), 6);
  });
});
