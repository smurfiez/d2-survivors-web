// HOR-8664: every class's Lure draws by Grim Ward's law (classes/lure.ts): its reach and time grow with the skill's
// level (gear's +skills in), never with the tier, and a skill cast often raises one at a time. Mind Blast's Compel
// draws the pack to the hero, as Hurricane's Eye Wall does, and stuns none (HOR-8994); Blade Fury's Return goes through
// every monster both ways, as Lacerator's axes do.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { lureAt, lureReach, lureTime } from '../src/game/classes/lure.ts';

const away = (e: Dummy, x: number, y: number) => Math.hypot(e.x - x, e.y - y);

describe("every class's Lure, by Grim Ward's law (HOR-8664)", () => {
  test("its reach and time: Grim Ward's 110 + 6 a level, drawn from half again as far; 0.7 of 5 s + 0.5 s a level", () => {
    expect(lureReach(1)).toBe(165);
    expect(lureReach(80)).toBe(876);
    expect(lureTime(1)).toBeCloseTo(3.5, 9);
    expect(lureTime(80)).toBeCloseTo(31.15, 9);
  });

  test('it draws a monster in reach toward its spot, and one out of reach stays', () => {
    const near = dummy(150, 0);
    const far = dummy(400, 0);
    const world = castWorld('necromancer', [near, far]);
    lureAt(world, { x: 0, y: 0 }, lureReach(1), 2);
    castOnce(world, build({}), 'raiseSkeleton', 2.2);
    expect(near.x).toBeLessThan(150);
    expect(far.x).toBe(400);
  });

  test("a skill's own Lure stands one at a time: none is raised while the last stands", () => {
    const world = castWorld('necromancer', [dummy(150, 0)]);
    expect(lureAt(world, { x: 0, y: 0 }, 100, 3, undefined, 'mindBlast')).toBe(true);
    expect(lureAt(world, { x: 50, y: 0 }, 100, 3, undefined, 'mindBlast')).toBe(false);
    expect(lureAt(world, { x: 50, y: 0 }, 100, 3, undefined, 'blizzard')).toBe(true);
  });

  test("Mind Blast's Compel draws the pack in to the hero and stuns none (HOR-8994)", () => {
    const pack = [dummy(140, 0), dummy(150, 20), dummy(150, -20)];
    const world = castWorld('assassin', pack);
    world.player.skillMods = { mindBlast: 'compel' };
    castOnce(world, build({ mindBlast: 1 }), 'mindBlast', 2);
    // A stunned monster stands where it was struck (assassin.ts stun), so the pack the blast struck, drawn in to her, is
    // one it didn't stun.
    for (const e of pack) expect(away(e, 0, 0)).toBeLessThan(100);
  });

  // HOR-8994: the blast lands on the middle of the nearest eight within 450, Grim Ward's totem on the nearest eight
  // within 200. With a few monsters round the hero and a pack farther out, the blast's middle fell between them, and a
  // Lure there gathered its pile away from her (players: of little use).
  test("Mind Blast's Compel gathers a pack at the hero as Grim Ward's Lure gathers one at the Barbarian", () => {
    const field = () => [
      ...[[140, 0], [-140, 0], [0, 140], [0, -140]].map(([x, y]) => dummy(x, y)),
      ...[[310, -20], [310, 20], [330, 0], [330, -40], [330, 40], [350, -20], [350, 20], [370, 0]].map(([x, y]) => dummy(x, y)),
    ];
    const atHero = (enemies: Dummy[]) => enemies.filter((e) => away(e, 0, 0) < 60).length;
    const ward = field();
    const barbarian = castWorld('barbarian', ward);
    barbarian.player.skillMods = { grimWard: 'lure' };
    castOnce(barbarian, build({ grimWard: 1 }), 'grimWard', lureTime(1) + 0.5);
    const blast = field();
    const assassin = castWorld('assassin', blast);
    assassin.player.skillMods = { mindBlast: 'compel' };
    castOnce(assassin, build({ mindBlast: 1 }), 'mindBlast', lureTime(1) + 0.5);
    // Both at level 1: 165 reach for 3.5 s. Grim Ward's draws the four round him onto his totem at his feet.
    expect(atHero(ward)).toBe(4);
    expect(atHero(blast)).toBeGreaterThanOrEqual(atHero(ward));
  });

  test("Blade Fury's Return goes through every monster of a line both ways, as Lacerator's axes do", () => {
    const line = Array.from({ length: 10 }, (_, i) => dummy(40 + i * 12, 0, 10));
    const world = castWorld('assassin', line);
    world.player.skillMods = { bladeFury: 'return' };
    castOnce(world, build({ bladeFury: 1 }), 'bladeFury', 2);
    // Six blades, each through all ten out and back: far past the old four blades through three each way (24).
    expect(line.reduce((n, e) => n + e.hits.length, 0)).toBeGreaterThan(60);
  });
});
