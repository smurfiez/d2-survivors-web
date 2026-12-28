// HOR-2625: the tap that opens Charsi's store is followed by the browser's own click on the ware drawn under the finger.
import { describe, expect, it } from 'vitest';
import { pressedHere } from '../src/game/tapGuard.ts';

const click = (detail: number) => ({ detail }) as MouseEvent;

describe('a click counts only where its press began', () => {
  it("ignores the click of a tap that pressed something else (the tap that opened her store)", () => {
    const ware = new EventTarget() as unknown as HTMLElement;
    expect(pressedHere(ware)(click(1))).toBe(false);
  });

  it('takes a tap or a click pressed on it, once', () => {
    const ware = new EventTarget() as unknown as HTMLElement;
    const mine = pressedHere(ware);
    ware.dispatchEvent(new Event('pointerdown'));
    expect(mine(click(1))).toBe(true);
    // The next click needs its own press: a later ghost click doesn't ride on this one.
    expect(mine(click(1))).toBe(false);
  });

  it("takes a click from no pointer (Enter on a focused button)", () => {
    const line = new EventTarget() as unknown as HTMLElement;
    expect(pressedHere(line)(click(0))).toBe(true);
  });
});
