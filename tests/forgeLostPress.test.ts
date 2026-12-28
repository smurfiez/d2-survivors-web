// HOR-9560: a player tempered, got a line they didn't want, and double-clicked Undo (its press, then its Confirm), and
// the Confirm often did nothing: the next temper took the line they meant to keep, 500+ essences lost each time. The
// anvil's controls are drawn anew on each redraw (Temper's guard ending half a second after its answer, the server's
// answers online), and a click whose press went down on the old Undo and came up on the new one reached neither. Its
// release on the new control of the same service now presses it once; a click the old control still holds is its own.
import { describe, expect, test } from 'vitest';
import { D2Store } from '../src/game/d2screens.ts';

type Pointer = (phase: 'down' | 'up', target: unknown, button: number) => void;
const forgePointer = (D2Store.prototype as unknown as { forgePointer: Pointer }).forgePointer;

/** A control as the panel draws it: its service, whether it's still on the page. */
function control(act: string) {
  const node = { dataset: { act }, isConnected: true, closest: () => node };
  return node;
}

/** The store's window as forgePointer reads it, drawn once with `controls`; `redraw` draws them anew. */
function stand() {
  const presses: string[] = [];
  const acts = ['temper', 'temper', 'undo', 'clean', 'hellforge', 'upgrade'];
  const store = {
    forgeControls: [] as ReturnType<typeof control>[],
    forgePresses: Object.fromEntries(acts.map((act) => [act, () => presses.push(act)])),
    forgeDown: null,
    hud: { hideHover() {} },
  };
  const redraw = () => {
    for (const old of store.forgeControls) old.isConnected = false;
    store.forgeControls = acts.map(control);
    return (act: string) => store.forgeControls[acts.lastIndexOf(act)];
  };
  const pointer = (phase: 'down' | 'up', target: unknown, button = 0) => forgePointer.call(store, phase, target, button);
  return { presses, redraw, pointer };
}

describe("a press on the Forge's controls outlives the anvil drawn again under it (HOR-9560)", () => {
  test("Undo's Confirm pressed as the anvil is drawn again undoes", () => {
    const { presses, redraw, pointer } = stand();
    const before = redraw();
    pointer('down', before('undo'));
    // Temper's guard ends, or the server's answer comes in: the anvil is drawn anew under the pointer.
    const after = redraw();
    pointer('up', after('undo'));
    expect(presses).toEqual(['undo']);
  });

  test('a click its control still holds is the browser\'s alone: pressed once, never twice', () => {
    const { presses, redraw, pointer } = stand();
    const now = redraw();
    pointer('down', now('undo'));
    pointer('up', now('undo'));
    expect(presses).toEqual([]);
  });

  test('released on another service, off the controls, with another button, or pressed off them: nothing', () => {
    const { presses, redraw, pointer } = stand();
    let at = redraw();
    pointer('down', at('undo'));
    at = redraw();
    pointer('up', at('clean'));
    pointer('down', at('undo'));
    at = redraw();
    pointer('up', { closest: () => null });
    pointer('down', at('undo'), 2);
    at = redraw();
    pointer('up', at('undo'), 2);
    // Pressed off every control, dragged onto Undo after a redraw: no press went down on it.
    pointer('down', { closest: () => null });
    at = redraw();
    pointer('up', at('undo'));
    expect(presses).toEqual([]);
  });

  test('one press, one try: a second release finds nothing waiting', () => {
    const { presses, redraw, pointer } = stand();
    pointer('down', redraw()('temper'));
    const after = redraw();
    pointer('up', after('temper'));
    pointer('up', after('temper'));
    expect(presses).toEqual(['temper']);
  });
});
