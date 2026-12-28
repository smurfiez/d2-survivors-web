// HOR-3052 (and HOR-3432, HOR-3399): a stat's "+" spends every point with Shift-click, as D2R's does, but a touch screen
// has no Shift: after Akara's re-draft hands every point back, a touch player tapped "+" some 600 times. Now a long
// press spends them all, as the character screen's long press is its right-click; the press that did so adds nothing more.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HOLD_MS, holdForAll } from '../src/game/character.ts';

/** A "+" as the screen makes it: its own click spends one, Shift-click all. */
function plus() {
  const button = new EventTarget() as unknown as HTMLElement;
  const spent: ('one' | 'all')[] = [];
  holdForAll(button, () => spent.push('all'));
  button.addEventListener('click', (e) => spent.push((e as MouseEvent).shiftKey ? 'all' : 'one'));
  const press = (pointerType: string) => button.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType }));
  const lift = () => button.dispatchEvent(Object.assign(new Event('pointerup'), { pointerType: 'touch' }));
  const click = () => button.dispatchEvent(Object.assign(new Event('click'), { shiftKey: false }));
  return { spent, press, lift, click };
}

describe('a long press on a stat\'s "+" spends every point (HOR-3052)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('a finger held on it spends them all, and its lift adds no point besides', () => {
    const p = plus();
    p.press('touch');
    vi.advanceTimersByTime(HOLD_MS);
    expect(p.spent).toEqual(['all']);
    p.lift();
    p.click();
    expect(p.spent).toEqual(['all']);
  });

  test('a tap still spends one', () => {
    const p = plus();
    p.press('touch');
    vi.advanceTimersByTime(HOLD_MS / 3);
    p.lift();
    p.click();
    vi.advanceTimersByTime(HOLD_MS);
    expect(p.spent).toEqual(['one']);
  });

  test("a mouse held on it doesn't: its Shift-click does", () => {
    const p = plus();
    p.press('mouse');
    vi.advanceTimersByTime(HOLD_MS * 2);
    p.click();
    expect(p.spent).toEqual(['one']);
  });
});
