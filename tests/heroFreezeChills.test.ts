// HOR-8238: a monster's freeze stood the hero still ("Frozen", "You cannot move") for its length, and chilled for
// twice that. D2 1.14d never freezes a player: a freeze landing on a player puts only the cold state on (the chill),
// for the freeze's length, shortened by cold resistance with the difficulty's penalty, halved by Half Freeze Duration
// and stopped by Cannot Be Frozen, as a chill is. Only monsters are frozen. Diablo's Cold Touch reaches a player the
// same way: its skill sets a freeze length, so it chills too. The owner, 2 Dec: "should be same as D2".
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { afflict, afflictionTint, chillSlow, freezePlayer, updatePlayerAfflictions } from '../src/game/playerAfflictions.ts';

/** A hero on `difficulty`, as a run has her. */
function hero(difficulty: Difficulty = 'normal') {
  const world = castWorld('sorceress', []);
  world.difficulty = difficulty;
  return world;
}

describe("a monster's freeze only chills the hero, as D2's does (HOR-8238)", () => {
  test("the Summoner's Glacial Spike leaves her able to move, chilled for its freeze's length", () => {
    const world = hero();
    expect(afflict(world, { type: 'cold', damage: 10, duration: 0, freeze: 2 })).toBe(10);
    expect(world.afflictions.frozen).toBe(0);
    expect(world.afflictions.chill).toBe(2);
    expect(chillSlow(world)).toBeGreaterThan(0);
    expect(chillSlow(world)).toBe(chillSlow(chilledBy(2)));
    expect(afflictionTint(world)).toBe(afflictionTint(chilledBy(2)));
  });

  test("Diablo's Cold Touch chills her for its length and never stands her still", () => {
    const world = hero();
    freezePlayer(world, 1.5);
    expect(world.afflictions.frozen).toBe(0);
    expect(world.afflictions.chill).toBe(1.5);
    for (let t = 0; t < 1.4; t += 0.1) {
      updatePlayerAfflictions(world, 0.1);
      expect(chillSlow(world)).toBeGreaterThan(0);
    }
  });

  test('a longer chill already on her stays: the longest wins, as a chill does', () => {
    const world = hero();
    afflict(world, { type: 'cold', damage: 0, duration: 5 });
    freezePlayer(world, 2);
    expect(world.afflictions.chill).toBe(5);
  });

  test("its length is a chill's: her cold resistance with the difficulty's penalty, then Half Freeze Duration", () => {
    const resisted = hero();
    resisted.player.resist = { cold: 50 };
    freezePlayer(resisted, 2);
    expect(resisted.afflictions.chill).toBe(1);
    const hell = hero('hell');
    freezePlayer(hell, 2);
    expect(hell.afflictions.chill).toBe(4);
    const half = hero('hell');
    half.player.halfFreeze = 1;
    freezePlayer(half, 2);
    expect(half.afflictions.chill).toBe(2);
  });

  test('Cannot Be Frozen keeps it off her', () => {
    const world = hero();
    world.player.cannotBeFrozen = 1;
    freezePlayer(world, 2);
    afflict(world, { type: 'cold', damage: 10, duration: 0, freeze: 2 });
    expect([world.afflictions.frozen, world.afflictions.chill]).toEqual([0, 0]);
  });
});

/** A hero chilled by a plain cold hit of `seconds`. */
function chilledBy(seconds: number) {
  const world = hero();
  afflict(world, { type: 'cold', damage: 0, duration: seconds });
  return world;
}
