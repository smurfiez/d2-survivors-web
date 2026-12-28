// HOR-4942 (the owner, 30 Oct: "i dont want a Terror's flat class multipliers"): Terror's class shares are gone. In a
// tier every class deals what it deals outside one, its hits, its poison's ticks, Open Wounds' bleed and Crushing Blow
// alike.
import { drawFrom } from './random.ts';
import { describe, expect, test, vi } from 'vitest';
import { castWorld, dummy, type Dummy } from './castWorld.ts';
import { poison, updateAfflictions } from '../src/game/afflictions.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { runTimers } from '../src/game/effects.ts';
import { strike, strikeStats } from '../src/game/strikes.ts';
import { tierRun } from '../src/game/terror.ts';
import type { ClassName } from '../src/game/classes/index.ts';

const CLASSES = ['amazon', 'paladin', 'barbarian', 'druid', 'sorceress', 'assassin', 'necromancer'] as const;
const taken = (e: Dummy) => e.hits.reduce((sum, h) => sum + h, 0);
const sum = (hits: number[]) => hits.reduce((a, b) => a + b, 0);

/** What a 1,000-point hit takes off a dummy in `cls`'s run, in a tier or not. */
function hit(cls: ClassName, tier: boolean) {
  const target = dummy(1e6, 0);
  const world = castWorld(cls, [target]);
  if (tier) world.terror = tierRun(1);
  damageEnemy(world, target, 1000);
  return taken(target);
}

/** What one Crushing Blow with no damage of its own takes off a dummy of 120,000 at 60,000 in `cls`'s run. */
function crushed(cls: ClassName, tier: boolean) {
  const target = dummy(120_000, 0);
  target.life = 60_000;
  target.hits.length = 0;
  const world = castWorld(cls, [target]);
  if (tier) world.terror = tierRun(1);
  strikeStats(world.player).crushingBlow = 1;
  world.element = 'physical';
  strike(world, target, 0);
  world.element = null;
  return 60_000 - target.life;
}

/** The hits `seconds` of 100 a second of poison make on a dummy of `life` in `cls`'s run, in a tier or not. */
function poisoned(cls: ClassName, tier: boolean, life = 1e6, seconds = 1) {
  const target = dummy(120, 0);
  target.life = life;
  target.hits.length = 0;
  const world = castWorld(cls, [target]);
  if (tier) world.terror = tierRun(1);
  poison(world, target, 100, 10);
  for (let t = 0; t < Math.round(seconds * 10); t++) {
    world.time += 0.1;
    updateAfflictions(world, 0.1);
  }
  return target.hits;
}

/** The hits one Open Wounds blow bleeds off a dummy of `life` for a level-20 `cls`, in a tier or not. */
function bled(cls: ClassName, tier: boolean, life = 1e9) {
  const target = dummy(120, 0);
  target.life = life;
  target.hits.length = 0;
  const world = castWorld(cls, [target]);
  world.player.level = 20;
  if (tier) world.terror = tierRun(1);
  strikeStats(world.player).openWounds = 1;
  world.element = 'physical';
  strike(world, target, 0);
  world.element = null;
  for (let t = 0; t <= 200; t++) {
    world.time = t / 10;
    runTimers(world);
  }
  return target.hits;
}

describe('no class deals more in a Terror tier (HOR-4942)', () => {
  test('a hit: the same in a tier as outside one, for every class', () => {
    for (const cls of CLASSES) expect(hit(cls, true), cls).toBeCloseTo(hit(cls, false), 6);
  });

  test('Crushing Blow: the same share of the life left, in a tier or not', () => {
    expect(crushed('amazon', true)).toBeGreaterThan(0);
    for (const cls of CLASSES) expect(crushed(cls, true), cls).toBeCloseTo(crushed('amazon', false), 6);
  });

  test("poison's ticks: 100 a second in a tier as outside one; its killing tick is a tick's, as outside one", () => {
    for (const cls of CLASSES) expect(sum(poisoned(cls, true)), cls).toBeCloseTo(100, 6);
    drawFrom(Math.random).mockReturnValue(0.999);
    const hits = poisoned('necromancer', true, 5, 0.1);
    vi.restoreAllMocks();
    expect(hits).toHaveLength(1);
    expect(hits[0]).toBeCloseTo(10, 6);
  });

  test("Open Wounds: the same bleed in a tier, and its killing tick takes the monster's life and no more", () => {
    const outside = sum(bled('necromancer', false));
    expect(outside).toBeGreaterThan(0);
    for (const cls of ['necromancer', 'assassin', 'barbarian', 'amazon'] as const) expect(sum(bled(cls, true)) / sum(bled(cls, false)), cls).toBeCloseTo(1, 6);
    const tick = bled('necromancer', true)[0];
    drawFrom(Math.random).mockReturnValue(0.999);
    const hits = bled('necromancer', true, tick * 0.5);
    vi.restoreAllMocks();
    expect(hits).toHaveLength(1);
    expect(hits[0]).toBeCloseTo(tick * 0.5, 6);
  });
});
