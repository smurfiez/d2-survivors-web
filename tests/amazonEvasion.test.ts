// Which of the Amazon's Dodge, Avoid and Evade rolls for a hit (HOR-1268): D2's skill text gives Dodge and Avoid "when
// attacking or standing still" and Evade "when walking or running", and its code rolls Evade only in the walk and run
// modes. She attacks on the run here, so an attack or cast playing over the run counts as attacking.
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { evader } from '../src/game/classes/amazon.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { runTimers } from '../src/game/effects.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;

/** Plays the Amazon's world a few frames, `step` moving her each frame (0: she stands). */
function play(world: World, step: number) {
  const { update } = kitFor('amazon')!;
  for (let i = 0; i < 5; i++) {
    world.player.x += step;
    update?.(world, DT);
    world.time += DT;
    runTimers(world);
  }
  return world;
}

const attacking = { mode: 'A1', time: 0, duration: 0.36, cast: true } as const;

describe("Dodge, Avoid and Evade by D2's modes (HOR-1268)", () => {
  test('standing still: Dodge a blow, Avoid a missile', () => {
    const w = play(castWorld('amazon', []), 0);
    expect([evader(w, false), evader(w, true)]).toEqual(['dodge', 'avoid']);
  });

  test('on the move between attacks: Evade either', () => {
    const w = play(castWorld('amazon', []), 2);
    expect([evader(w, false), evader(w, true)]).toEqual(['evade', 'evade']);
  });

  test('attacking on the move: Dodge a blow, Avoid a missile, as "when attacking"', () => {
    const w = play(castWorld('amazon', []), 2);
    w.player.action = { ...attacking };
    expect([evader(w, false), evader(w, true)]).toEqual(['dodge', 'avoid']);
  });

  test("her flinch or sidestep on the move isn't an attack: still Evade", () => {
    const w = play(castWorld('amazon', []), 2);
    w.player.action = { mode: 'GH', time: 0, duration: 0.2 };
    expect(evader(w, true)).toBe('evade');
    w.player.action = { mode: 'S1', time: 0, duration: 0.3 };
    expect(evader(w, false)).toBe('evade');
  });

  test("the cards say D2's states", () => {
    const passives = kitFor('amazon')!.passives as Record<'dodge' | 'avoid' | 'evade', { at: (level: number) => string }>;
    expect(passives.dodge.at(1)).toMatch(/when attacking or standing still\.$/);
    expect(passives.avoid.at(1)).toMatch(/when attacking or standing still\.$/);
    expect(passives.evade.at(1)).toMatch(/when walking or running\.$/);
  });
});
