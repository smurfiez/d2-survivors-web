// HOR-2857: D2 1.14d zeroes the Defense of every monster but a unique, a super unique and a boss under Ignore Target's
// Defense (champions too), and halves -% Target Defense on super uniques and act bosses alone (random uniques take it
// whole). Every blow lands here, so what they'd have landed besides comes as more damage (strikes.ts defenseBonus).
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { defenseBonus, strikeStats } from '../src/game/strikes.ts';
import type { Enemy } from '../src/game/types.ts';

const of = (rank: Enemy['rank'], randomUnique = false) => Object.assign(dummy(0, 0), { rank, ...(randomUnique && { randomUnique }) });

describe("Ignore Target's Defense and -% Target Defense by rank (HOR-2857)", () => {
  test("Ignore Target's Defense: normal monsters and champions, never a unique or an act boss", () => {
    const world = castWorld('barbarian', []);
    const s = { ...strikeStats(world.player), ignoreDefense: 1 };
    const normal = defenseBonus(world, of('normal'), s);
    expect(normal).toBeGreaterThan(1);
    expect(defenseBonus(world, of('champion'), s)).toBeCloseTo(normal, 10);
    expect(defenseBonus(world, of('boss'), s)).toBe(1);
    expect(defenseBonus(world, of('boss', true), s)).toBe(1);
    expect(defenseBonus(world, of('actBoss'), s)).toBe(1);
  });

  test('-% Target Defense: whole on a random unique, half on a super unique and an act boss', () => {
    const world = castWorld('barbarian', []);
    const s = { ...strikeStats(world.player), targetDefense: 0.5 };
    const whole = defenseBonus(world, of('normal'), s);
    const half = defenseBonus(world, of('normal'), { ...s, targetDefense: 0.25 });
    expect(defenseBonus(world, of('boss', true), s)).toBeCloseTo(whole, 10);
    expect(defenseBonus(world, of('boss'), s)).toBeCloseTo(half, 10);
    expect(defenseBonus(world, of('actBoss'), s)).toBeCloseTo(half, 10);
  });
});
