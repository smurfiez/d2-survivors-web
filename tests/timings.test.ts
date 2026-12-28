// Monsters' timings from the extraction (HOR-1650, src/game/timings.ts), and the lockstep run that never waits on this
// machine's art (monsterBank.ts artIn, kept): what plays never depends on which art a machine has loaded.
import { afterEach, describe, expect, test } from 'vitest';
import { artIn, kept } from '../src/game/monsterBank.ts';
import { hasMode, haveTimings, readTimings, timedAnim, timeLockstep, timingOf, useTimings } from '../src/game/timings.ts';
import type { World } from '../src/game/types.ts';

const TIMINGS = { version: 1, looks: { fallen1: { A1: { framesPerDirection: 12, fps: 25, events: { 6: 1 } }, WL: { framesPerDirection: 12, fps: 25 } } } };

afterEach(() => {
  useTimings(null);
  timeLockstep(false);
});

describe('the timings (timings.ts)', () => {
  test("a look's mode, its frames, rate and events; no such mode, or no look, is none", () => {
    useTimings(TIMINGS);
    expect(haveTimings()).toBe(true);
    expect(timingOf('fallen1', 'A1')).toEqual({ framesPerDirection: 12, fps: 25, events: { 6: 1 } });
    expect(timingOf('fallen1', 'S1')).toBeNull();
    expect(hasMode('fallen1', 'S1')).toBe(false);
    expect(hasMode('fallen1', 'WL')).toBe(true);
    // A look the file doesn't know: the art it wears decides, as before.
    expect(hasMode('zombie1', 'A1')).toBeUndefined();
    expect(timingOf(null, 'A1')).toBeNull();
  });

  test('without the file (an older extraction) there are none, and a file of another version is none', () => {
    useTimings(null);
    expect(haveTimings()).toBe(false);
    expect(timingOf('fallen1', 'A1')).toBeNull();
    expect(readTimings({ version: 2, looks: {} })).toBeNull();
    expect(readTimings('x')).toBeNull();
  });
});

describe('a lockstep run never waits on the bank (monsterBank.ts)', () => {
  const world = (lockstep: boolean, loaded: string[]) =>
    ({ monsters: { lockstep, anims: (look: string) => (loaded.includes(look) ? {} : null), wants: (look: string) => loaded.includes(look) } }) as unknown as World;

  test('solo: a monster comes once its look is in, and is kept while the field asks for it', () => {
    expect(artIn(world(false, ['fallen1']), 'fallen1')).toBe(true);
    expect(artIn(world(false, []), 'fallen1')).toBe(false);
    expect(kept(world(false, []), 'fallen1')).toBe(false);
    expect(artIn(world(false, []), undefined)).toBe(true);
  });

  test("lockstep: every look counts as in and kept, whatever this machine's bank holds", () => {
    expect(artIn(world(true, []), 'fallen1')).toBe(true);
    expect(kept(world(true, []), 'fallen1')).toBe(true);
  });
});

describe("the animation a monster plays a mode by (timedAnim): the bank's own whenever it's in", () => {
  const sheet = (framesPerDirection: number, events?: Record<number, number>) => ({ frames: [[1, 2, 3]], directions: 1, framesPerDirection, anchorX: 0.5, anchorY: 1, fps: 25, ...(events && { events }) });
  const bare = () => sheet(1);

  test("the look's own sheet, the very object, in and out of lockstep: the bank keeps and lets go of what plays", () => {
    useTimings(TIMINGS);
    const own = sheet(12, { 6: 1 });
    expect(timedAnim('fallen1', 'A1', own, {}, bare)).toBe(own);
    timeLockstep(true);
    expect(timedAnim('fallen1', 'A1', own, {}, bare)).toBe(own);
  });

  test("out of lockstep, main's: the art it wears, a stand-in's too, and no art means the mode isn't played", () => {
    useTimings(TIMINGS);
    const standIn = sheet(8);
    expect(timedAnim('fallen1', 'A1', standIn, {}, bare)).toBe(standIn);
    expect(timedAnim('fallen1', 'A1', undefined, {}, bare)).toBeUndefined();
  });

  test("in lockstep, a stand-in's or no art plays by the look's timings, made once", () => {
    useTimings(TIMINGS);
    timeLockstep(true);
    const key = {};
    const timed = timedAnim('fallen1', 'A1', undefined, key, bare)!;
    expect([timed.framesPerDirection, timed.fps, timed.events]).toEqual([12, 25, { 6: 1 }]);
    expect(timedAnim('fallen1', 'A1', undefined, key, bare)).toBe(timed);
    expect(timedAnim('fallen1', 'A1', sheet(8), key, bare)!.framesPerDirection).toBe(12);
    expect(timedAnim('fallen1', 'S1', sheet(8), key, bare)).toBeUndefined();
  });
});
