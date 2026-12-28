// HOR-8671: the mouse wheel over the open stash steps through its tabs, down to the next, up to the one before, without
// wrapping. One notch steps once; a spun wheel or a touchpad's swipe steps at most every WHEEL_EVERY and each WHEEL_STEP
// further, so it never runs through every tab; a sideways scroll and a pinch step none.
import { describe, expect, test } from 'vitest';
import { STASH_PAGES } from '../src/game/itemGrid.ts';
import { stepTab, wheelStep, WHEEL_EVERY, WHEEL_PAUSE, WHEEL_START, WHEEL_STEP, type WheelState } from '../src/game/stashWheel.ts';

const notch = (deltaY: number, more: Partial<WheelEvent> = {}) => ({ deltaX: 0, deltaY, deltaMode: 0, ctrlKey: false, ...more });

/** The steps a run of wheel events makes, each `[deltaY, ms]`, from the wheel at rest. */
function steps(events: [number, number][], more: Partial<WheelEvent> = {}) {
  let state: WheelState = WHEEL_START;
  return events.map(([dy, at]) => {
    const r = wheelStep(state, notch(dy, more), at);
    state = r.state;
    return r.step;
  });
}

describe('the wheel over the stash (stashWheel.ts)', () => {
  test('a notch steps once, down to the next tab and up to the one before', () => {
    expect(steps([[100, 1000]])).toEqual([1]);
    expect(steps([[-100, 1000]])).toEqual([-1]);
    // Notches apart by more than a pause each step.
    expect(steps([[100, 1000], [100, 1000 + WHEEL_PAUSE + 1], [-100, 1000 + 2 * (WHEEL_PAUSE + 1)]])).toEqual([1, 1, -1]);
  });

  test('a touchpad swipe of many small events steps once at first, then once a further WHEEL_STEP and WHEEL_EVERY on', () => {
    const swipe: [number, number][] = Array.from({ length: 30 }, (_, i) => [10, 1000 + i * 8]);
    const made = steps(swipe);
    expect(made[0]).toBe(1);
    // 30 events of 10 px over 232 ms: the first, then one more once 120 px and 150 ms have passed.
    expect(made.filter((s) => s !== 0)).toHaveLength(2);
    expect(30 * 10).toBeLessThan(3 * WHEEL_STEP);
    expect(29 * 8).toBeLessThan(2 * WHEEL_EVERY);
  });

  test('lines and pages count as pixels: a Firefox notch of 3 lines steps', () => {
    expect(steps([[3, 1000]], { deltaMode: 1 })).toEqual([1]);
    const lines = steps([[3, 1000], [3, 1000 + WHEEL_EVERY]], { deltaMode: 1 });
    expect(lines).toEqual([1, 1]);
  });

  test('a sideways scroll, a pinch (Ctrl) and no turn step none', () => {
    expect(steps([[10, 1000]], { deltaX: 40 })).toEqual([0]);
    expect(steps([[100, 1000]], { ctrlKey: true })).toEqual([0]);
    expect(steps([[0, 1000]])).toEqual([0]);
  });

  test('turned back within a turn, the count starts again the other way', () => {
    // 60 down, then 80 and 50 up: 130 up since it turned, a step back (counted together, it would be 70 up and none).
    expect(steps([[100, 1000], [60, 1050], [-80, 1100], [-50, 1180]])).toEqual([1, 0, 0, -1]);
  });

  test("the tabs in the stash's order, personal to the Uniques tab, never past either end", () => {
    expect(STASH_PAGES[0]).toBe('personal');
    expect(STASH_PAGES.at(-1)).toBe('uniques');
    expect(stepTab('personal', 1)).toBe(STASH_PAGES[1]);
    expect(stepTab(STASH_PAGES[1], -1)).toBe('personal');
    expect(stepTab('personal', -1)).toBeNull();
    expect(stepTab('uniques', 1)).toBeNull();
    expect(stepTab(STASH_PAGES.at(-2)!, 1)).toBe('uniques');
    expect(stepTab('personal', 0)).toBeNull();
  });
});
