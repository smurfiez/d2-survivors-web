// A click that began somewhere else doesn't count (HOR-2625). On a phone the tap that opens Charsi's store (or Gheed's,
// or a camp person's menu) is followed by the browser's own click at the same spot, and that click lands on the ware
// or line the window just drew under the finger: gold went on a rank the player never chose. A click counts on an
// element only if its press began on it, or it came from no pointer at all (detail 0: Enter on a focused button).
// The pad's cursor presses before it clicks (padFocus.ts click), so its clicks count.

/** Marks `element`'s presses; the returned check says whether a click on it is one the player made there. */
export function pressedHere(element: HTMLElement): (e: MouseEvent) => boolean {
  let pressed = false;
  element.addEventListener('pointerdown', () => (pressed = true));
  return (e) => {
    const here = pressed || e.detail === 0;
    pressed = false;
    return here;
  };
}
