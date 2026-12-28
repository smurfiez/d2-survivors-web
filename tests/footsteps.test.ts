// HOR-4950: the hero's footsteps as D2 1.14d plays a player's: her class's set on the ground under her (her floor tile's
// DT1 material, else her area's soundenviron Material 1), two a run cycle, the first after a pause softer.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CLASS_STEPS, FIRST_STEP, groundOf, HeroSteps, stepKey, stepsBetween, tileGround } from '../src/game/footsteps.ts';

describe('the ground', () => {
  test("a tile's material in D2's order of asking", () => {
    expect(tileGround(0x20)).toBe('dirt');
    expect(tileGround(0x08)).toBe('istone');
    expect(tileGround(0x10)).toBe('ostone');
    expect(tileGround(0x40)).toBe('sand');
    expect(tileGround(0x80)).toBe('wood');
    expect(tileGround(0x400)).toBe('snow');
    // Dirt is asked first, snow last.
    expect(tileGround(0x400 | 0x20)).toBe('dirt');
    expect(tileGround(0x2)).toBeNull();
  });

  test("else the area's Material 1, else dirt", () => {
    expect(groundOf(0x400, 1)).toBe('snow');
    expect(groundOf(undefined, 2)).toBe('istone');
    expect(groundOf(0x2, 4)).toBe('sand');
    expect(groundOf(undefined, 6)).toBe('wood');
    expect(groundOf(undefined, undefined)).toBe('dirt');
  });

  test("each class's set, as Game.exe gives it", () => {
    expect(CLASS_STEPS.barbarian).toBe('heavy');
    expect(CLASS_STEPS.amazon).toBe('medium');
    expect(CLASS_STEPS.paladin).toBe('medium');
    expect(CLASS_STEPS.sorceress).toBe('light');
    expect(stepKey('heavy', 'snow')).toBe('step.heavy.snow');
  });
});

describe('the steps', () => {
  test('two a run cycle, on its first frame and its half', () => {
    expect(stepsBetween(0, 3.9, 8)).toBe(0);
    expect(stepsBetween(3.9, 4, 8)).toBe(1);
    expect(stepsBetween(4, 7.9, 8)).toBe(0);
    expect(stepsBetween(7.9, 8.1, 8)).toBe(1);
    expect(stepsBetween(0.5, 16.5, 8)).toBe(4);
  });

  test('the first after a pause plays at 160 of 255, the rest at full', () => {
    const steps = new HeroSteps();
    const volumes: (number | null)[] = [];
    // Eight frames a cycle at 16 frames a second: a step every quarter second.
    for (let t = 0; t <= 2; t += 1 / 64) volumes.push(steps.tread(t * 16, 8, t));
    const heard = volumes.filter((v) => v !== null);
    expect(heard.length).toBe(8);
    expect(heard[0]).toBeCloseTo(FIRST_STEP);
    expect(heard.slice(1).every((v) => v === 1)).toBe(true);
    // She stands two seconds, then runs on.
    steps.stop();
    const after: (number | null)[] = [];
    for (let t = 4; t <= 5; t += 1 / 64) after.push(steps.tread((t - 4) * 16 + 0.25, 8, t));
    expect(after.find((v) => v !== null)).toBeCloseTo(FIRST_STEP);
  });
});

// The extraction's own grounds, where this checkout has them.
const TILES = 'public/d2/tiles.json';
const tiles = existsSync(TILES) ? JSON.parse(readFileSync(TILES, 'utf8')) : null;
const materials = (area: string): number[] => (tiles?.areas?.[area] ?? tiles?.[area])?.tiles.map((t: { material?: number }) => t.material ?? 0) ?? [];

test.skipIf(!materials('frigid-highlands').some(Boolean))('Act V’s snowfields are snow underfoot, the desert sand', () => {
  expect(materials('frigid-highlands').filter((m) => tileGround(m) === 'snow').length).toBeGreaterThan(10);
  expect(materials('desert').every((m) => tileGround(m) === 'sand')).toBe(true);
});
