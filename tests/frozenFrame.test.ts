// HOR-3004: a frozen cow kept walking in place. D2 stops a frozen monster's animation where it froze, tinted blue; the
// Sorceress's freezes held its frame (sorceress.ts holdFrozen), but the Amazon's Ice Arrow and Freezing Arrow
// (amazon.ts holdFrozen) and gear's Freezes Target (afflictions.ts, a Buriza-Do Kyanon's) held only its place, so every
// monster they froze, cows or not, kept its walk going. Now each holds the frame it froze on, as D2's does.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { freeze, isFrozen, updateAfflictions } from '../src/game/afflictions.ts';

const DT = 1 / 60;

describe('a frozen monster stands on the frame it froze on (HOR-3004)', () => {
  test("the Amazon's Ice Arrow: frozen, its frame holds while the game would walk it on; thawed, it goes on", () => {
    const e = dummy(90, 0);
    const world = castWorld('amazon', [e]);
    let held = 0;
    let before = NaN;
    // updateEnemies, which castFor doesn't run, steps every monster's frame on; the class's update runs after it, and
    // a frame it put back to where it stood before the step is one held.
    castFor(world, build({ iceArrow: 1 }), 3, () => {
      if (e.animTime === before) held++;
      before = e.animTime;
      e.animTime += DT;
    });
    // It froze for a good part of the three seconds (Normal's Ice Arrow holds a monster about two).
    expect(held * DT).toBeGreaterThan(0.5);
  });

  test("gear's Freezes Target holds its frame too, and lets it go as it thaws", () => {
    const e = dummy(90, 0);
    const world = castWorld('amazon', [e]);
    e.animTime = 5;
    freeze(world, e, 1);
    for (let t = 0; t < 0.9; t += DT) {
      e.animTime += DT;
      updateAfflictions(world, DT);
      world.time += DT;
    }
    expect(isFrozen(world, e)).toBe(true);
    expect(e.animTime).toBe(5);
    for (let t = 0; t < 0.5; t += DT) {
      e.animTime += DT;
      updateAfflictions(world, DT);
      world.time += DT;
    }
    expect(isFrozen(world, e)).toBe(false);
    expect(e.animTime).toBeGreaterThan(5.2);
  });
});
