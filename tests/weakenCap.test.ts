// Weaken past 27 levels took more than all of a monster's blows (HOR-3357, a report of 26 Oct): its cut grew 3% a level with no end, and gear's +skills, Cain's Books
// and the tree picks all raise a curse's level. Its cut now stops at WEAKEN_MOST (75%, from level 20), and every cut
// on a monster's blows together stops at D2's floor (BLUNT_FLOOR: D2 1.14d holds a unit's damage% at −90 at most).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, SKILLS } from './castWorld.ts';
import { BLUNT_FLOOR } from '../src/game/afflictions.ts';
import { hurtPlayer } from '../src/game/combat.ts';
import { runTimers } from '../src/game/effects.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { WEAKEN_MOST, weakenShare } from '../src/game/classes/necromancer.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;

/** Plays `seconds` of the Necromancer's kit and the Barbarian's upkeep (effects.ts timers): curses and taunts run out. */
function wait(world: World, seconds: number) {
  const update = kitFor('necromancer')!.update!;
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    update(world, DT);
    runTimers(world);
  }
}

/**
 * A Necromancer's Weaken at 8 cast as the game casts it (skills.ts updateSkills: a curse at its card level and every
 * +skill on it), with `gear` +all skills, `books` levels to his curses' tree (Cain's Books and the tree picks alike)
 * and `own` +Weaken: what's left of a monster's blows.
 */
function weakenedAt(gear: number, books: number, own = 0) {
  const e = dummy(80, 0);
  const world = castWorld('necromancer', [e]);
  world.player.allSkills += gear;
  world.player.treeSkills[SKILLS.weaken.tree - 1] += books;
  if (own) world.player.skillLevels = { weaken: own };
  expect(castOnce(world, build({ weaken: 8 }), 'weaken', 0.1)).toBe(true);
  return e.might;
}

describe('Weaken never takes all of a monster\'s blows (HOR-3357)', () => {
  test('its cut grows 3% a level from 20%, gear\'s and the trees\' levels too, and stops at 75%', () => {
    expect(weakenShare(1)).toBeCloseTo(0.2, 9);
    expect(weakenShare(8)).toBeCloseTo(0.41, 9);
    expect(weakenShare(10)).toBeCloseTo(0.47, 9);
    expect(weakenShare(19)).toBeCloseTo(0.74, 9);
    for (const l of [20, 28, 30, 40, 99]) expect(weakenShare(l)).toBe(WEAKEN_MOST);
    // Cast: card 8 and +2 (10), +12 (20), +22 (30), +32 (40), from gear, Cain's Books and the tree picks, and +Weaken (D2's
    // levels, HOR-5884: +5 is 2 of its 8).
    expect(weakenedAt(2, 0)).toBeCloseTo(0.53, 9);
    expect(weakenedAt(7, 3, 5)).toBeCloseTo(0.25, 9);
    expect(weakenedAt(12, 7, 3)).toBeCloseTo(0.25, 9);
    expect(weakenedAt(20, 9, 3)).toBeCloseTo(0.25, 9);
  });

  test("Weaken, Decrepify and Taunt together leave a monster an eighth of its blows (Decrepify at D2 1.14d's half, HOR-8038), and all of them once they lift", () => {
    const e = dummy(80, 0);
    // A Barbarian with Weaken and Decrepify lent by gear (the Necromancer's kit casts them, gearSkills.ts).
    const world = castWorld('barbarian', [e]);
    world.grid.insert(e);
    expect(SKILLS.weaken.cast(world, 40)).toBe(true);
    expect(SKILLS.decrepify.cast(world, 1)).toBe(true);
    expect(e.might).toBeCloseTo(0.25 * 0.5, 9);
    expect(SKILLS.taunt.cast(world, 40)).toBe(true);
    expect(e.might).toBeCloseTo(BLUNT_FLOOR, 9);
    expect(e.damage).toBeGreaterThanOrEqual(0);
    // A blow on her still hurts.
    const life = world.player.life;
    expect(hurtPlayer(world, 100 * e.might)).toBe(true);
    expect(world.player.life).toBeLessThan(life);
    // Each lifts on its own clock; the monster's blows come back whole.
    wait(world, 120);
    expect(e.might).toBeCloseTo(1, 9);
  });

  test("Taunt's own cut stops at D2's floor, past 27 levels too", () => {
    const e = dummy(80, 0);
    const world = castWorld('barbarian', [e]);
    world.grid.insert(e);
    expect(SKILLS.taunt.cast(world, 40)).toBe(true);
    expect(e.might).toBeCloseTo(BLUNT_FLOOR, 9);
    wait(world, 60);
    expect(e.might).toBeCloseTo(1, 9);
  });
});
