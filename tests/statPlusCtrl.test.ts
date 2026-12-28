// HOR-4931: after Akara's re-draft hands hundreds of points back, a split across stats took hundreds of clicks, the
// "+" spending one a click or (Shift) all of them. Ctrl-click now spends 5, or what's left; the pad's X on a "+" is that
// Ctrl-click. A Mac's browser takes Ctrl-click for a right-click: a contextmenu with Ctrl held and no click, which
// spends the 5 too, and only once should a browser send both.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { CTRL_POINTS, HOLD_MS, pointHints, statPlus } from '../src/game/character.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { newBuild, spendPoints } from '../src/game/upgrades.ts';

/** A "+" as the screen wires it, and what each press asked to spend. */
function plus() {
  const button = new EventTarget() as unknown as HTMLElement;
  const spent: number[] = [];
  statPlus(button, (count) => spent.push(count));
  const keys = { shiftKey: false, ctrlKey: false };
  const fire = (type: string, init: object = {}) => button.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), keys, init));
  const press = (pointerType = 'mouse') => fire('pointerdown', { pointerType });
  const lift = (pointerType = 'mouse') => fire('pointerup', { pointerType });
  return { spent, fire, press, lift };
}

describe('a stat\'s "+" (HOR-4931)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('a click spends one, Ctrl-click 5, Shift-click every point', () => {
    const p = plus();
    p.fire('click');
    p.fire('click', { ctrlKey: true });
    p.fire('click', { shiftKey: true });
    expect(p.spent).toEqual([1, CTRL_POINTS, Infinity]);
    expect(CTRL_POINTS).toBe(5);
  });

  test("a Mac's Ctrl-click, a contextmenu with Ctrl and no click, spends the 5", () => {
    const p = plus();
    p.press();
    p.fire('contextmenu', { ctrlKey: true });
    p.lift();
    expect(p.spent).toEqual([CTRL_POINTS]);
  });

  test('should the browser send the click besides its menu, the press spends 5 once, and the next Ctrl-click 5 again', () => {
    const p = plus();
    p.press();
    p.fire('contextmenu', { ctrlKey: true });
    p.lift();
    p.fire('click', { ctrlKey: true });
    expect(p.spent).toEqual([CTRL_POINTS]);
    p.press();
    p.lift();
    p.fire('click', { ctrlKey: true });
    expect(p.spent).toEqual([CTRL_POINTS, CTRL_POINTS]);
  });

  test("a right-click without Ctrl spends nothing, and the browser's menu stays shut", () => {
    const p = plus();
    p.press();
    expect(p.fire('contextmenu')).toBe(false);
    p.lift();
    expect(p.spent).toEqual([]);
  });

  test('a finger held on it still spends every point (HOR-3052), and a touch has no 5', () => {
    const p = plus();
    p.press('touch');
    vi.advanceTimersByTime(HOLD_MS);
    p.lift('touch');
    p.fire('click');
    expect(p.spent).toEqual([Infinity]);
  });

  // HOR-8085: "Shift-click or hold" sent a mouse player holding, which spends nothing with a mouse (the hold above is a
  // finger's). Each input is told what it does.
  test('its hover names what the input does: Ctrl and Shift with a mouse, the long press on a touch screen', () => {
    expect(pointHints(false)).toEqual(['Ctrl-click: 5 points', 'Shift-click: all points']);
    expect(pointHints(true)).toEqual(['Hold: all points']);
    const p = plus();
    p.press();
    vi.advanceTimersByTime(HOLD_MS);
    p.lift();
    expect(p.spent).toEqual([]);
  });
});

describe('5 points spent with fewer left (HOR-4931)', () => {
  test('spends what is left', () => {
    const kit = kitFor('barbarian')!;
    const build = newBuild(kit);
    const player = newPlayer('barbarian', {} as HeroView);
    build.unspent = 3;
    const was = build.attributes.strength;
    expect(spendPoints(build, player, 'strength', CTRL_POINTS)).toBe(3);
    expect(build.attributes.strength).toBe(was + 3);
    expect(build.unspent).toBeUndefined();
  });
});
