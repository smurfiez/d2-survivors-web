// HOR-8967: at a Terror run's end the REPLAY portal took a click only above it, on its label (a player's report and
// screenshot, 2 Dec: the end's pile's names printed across the portal's gate). A press on loot, its look or its name, is
// the loot's (HOR-8738), so two things on a gate took its clicks:
// - the pile's names, which stacked clear of the portals' labels (HOR-8682) but climbed over their gates: now the gates
//   are fixed boxes the names stack clear of too, as the labels are;
// - gear the LOOT FILTER hides and sells (HOR-6683), which isn't drawn but lies where it fell, never pulled to the pile,
//   its look's box still found by a click (pickups.ts floorItemAt): now it never takes a press on a portal's gate.
import { Container } from 'pixi.js';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { stackLabels, type LabelBox } from '../src/game/floorLabels.ts';
import { floorItemAt } from '../src/game/pickups.ts';
import type { Pickup, World } from '../src/game/types.ts';

// The labels as boxes of the text's own width: Node has no canvas to draw font16 on (exitPortalsReplay.test.ts).
vi.mock('../src/game/worldText.ts', () => ({
  worldTextScale: () => 1,
  worldLabel: (words: string, _color: string, maxWidth?: number) => {
    const label = new Container() as Container & { width: number; height: number };
    Object.defineProperty(label, 'width', { value: Math.min(words.length * 8, maxWidth ?? Infinity) });
    Object.defineProperty(label, 'height', { value: 16 });
    return label;
  },
}));

const { ExitPortalsView } = await import('../src/game/exitPortals.ts');

type Bare = Record<string, any>;
let Game: { prototype: object };

beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});
afterEach(() => vi.restoreAllMocks());

describe("the end's pile's names stack clear of the portals' gates (HOR-8967)", () => {
  /** A Terror tier's end round a hero at (0, 0) on a desktop's view, its three portals open (no art: their numbers). */
  function end() {
    const world = { time: 0, layer: new Container(), player: { x: 0, y: 0, radius: 12, stillFor: 1 }, view: { halfW: 400, halfH: 300 }, missiles: [], pickups: [], art: { missiles: {} } } as unknown as World;
    const view = new ExitPortalsView(world, [{ text: 'Terror 110 - Act II', color: 'white' }, { text: 'Replay Terror 109', color: 'white' }], { x: 0, y: 200 }, (p) => p);
    return { world, view };
  }

  test('every point a click takes a portal at, its gate, lies inside a box the names keep clear of', () => {
    const { world, view } = end();
    const inside = (x: number, y: number) => world.labelBlocks!.some((b) => Math.abs(x - b.x) <= b.width / 2 && y <= b.bottom && y >= b.bottom - b.height);
    for (const portal of view.portals)
      for (let dy = -110; dy <= 20; dy += 2) for (let dx = -40; dx <= 40; dx += 2) if (portal.under(portal.x + dx, portal.y + dy)) expect(inside(portal.x + dx, portal.y + dy)).toBe(true);
  });

  test("a name over the REPLAY portal's gate climbs clear of it, and a click on the gate is the portal's", () => {
    const { world, view } = end();
    const replay = view.portals[2];
    // Arcanna's Head lying just under the gate's foot: its name, alone, would print across the gate.
    const name: LabelBox = { x: replay.x, bottom: replay.y - 20, width: 112, height: 16 };
    const [bottom] = stackLabels([name], { across: 10, down: 2 }, world.labelBlocks!);
    for (let y = bottom - 16; y <= bottom; y++) for (let x = name.x - 56; x <= name.x + 56; x += 4) expect(replay.under(x, y)).toBe(false);
    expect(view.under(replay.x, replay.y - 40)).toBe(2);
  });
});

describe('gear HIDE AND SELL leaves undrawn never takes a portal’s press (HOR-8967)', () => {
  /** A boot lying at (x, y): its look 28 × 28 over its foot, as gear's are; HIDE AND SELL's not drawn and unnamed. */
  function boots(x: number, y: number, loot?: 'hidesell' | 'hide'): Pickup {
    const sprite = { width: 28, height: 28, anchor: { x: 0.5, y: 1 }, visible: loot !== 'hidesell' };
    const label = { x, y: y - 30, width: 90, height: 16, visible: !loot };
    const item = { id: `b${x}`, name: 'Shadow Dancer', rarity: 'unique', base: 'uhb', type: 'boots' };
    return { kind: 'item', x, y, value: 0, magnet: false, dead: false, dropped: false, discarded: false, item, sprite, label, labelY: label.y, ...(loot && { loot }) } as unknown as Pickup;
  }

  /** A portal's gate as portal.ts has it: 46 × 90, its foot at (23, 85). */
  const gateAt = (x: number, y: number) => ({ x, y, under: (px: number, py: number) => px >= x - 23 && px <= x + 23 && py >= y - 85 && py <= y + 5 });

  /** A bare Game at a level's end, its one portal (index 1, a red one) at (0, 0), the floor `pickups`. */
  function atEnd(pickups: Pickup[]) {
    const game = Object.create(Game.prototype) as Bare;
    const gate = gateAt(0, 0);
    const exits = { under: (x: number, y: number) => (gate.under(x, y) ? 1 : -1), arm: vi.fn() };
    Object.assign(game, {
      stateNow: 'playing',
      world: { pickups, player: { x: 0, y: 200 } } as unknown as World,
      clearing: { exits },
      scenery: { shrines: { indexAt: () => -1 } },
      search: null,
      redPortals: () => [],
    });
    return { game, exits };
  }

  /** A press at (x, y) as the page's turn has it: hit-tested against the floor (pressHit), as sampleIntent does. */
  const press = (game: Bare, x: number, y: number) => ({ press: { x, y }, move: { x: 0, y: 0 }, hit: game.pressHit({ x, y }, false) });

  test('the cause: a click on the gate finds the undrawn boots lying there', () => {
    const world = { pickups: [boots(0, -10, 'hidesell')] } as unknown as World;
    expect(floorItemAt(world, 0, -20, false)).toBe(world.pickups[0]);
  });

  test("an end's portal: the press on its gate arms it, and the second goes through, over undrawn gear", () => {
    const { game, exits } = atEnd([boots(0, -10, 'hidesell'), boots(10, -5, 'hidesell')]);
    const command = vi.spyOn(game, 'command').mockReturnValue(undefined);
    expect(game.pressExit(press(game, 0, -20))).toBe(false);
    expect(exits.arm).toHaveBeenLastCalledWith(1, 'Click again to enter');
    expect(game.pressExit(press(game, 5, -15))).toBe(true);
    expect(command).toHaveBeenCalledWith('exitPortal', 1);
  });

  test("an act's red portal: the press on its gate is the portal's, over undrawn gear", () => {
    const { game } = atEnd([boots(0, -10, 'hidesell')]);
    game.redPortals = () => [gateAt(0, 0)];
    expect(game.pressHit({ x: 0, y: -20 }, false)).toEqual({ portal: 0 });
  });

  test('gear drawn on a gate still takes the press (HOR-8738)', () => {
    for (const loot of [undefined] as const) {
      const { game, exits } = atEnd([boots(0, -10, loot)]);
      const turn = press(game, 0, -20);
      expect(turn.hit).toEqual({ item: 0 });
      expect(game.pressExit(turn)).toBe(false);
      expect(exits.arm).toHaveBeenLastCalledWith(null, '');
      expect(turn.press).toEqual({ x: 0, y: -20 });
    }
  });

  test('HIDDEN’s look on a gate never takes the press (HOR-9428): no click picks it up, so the press is the portal’s', () => {
    const { game, exits } = atEnd([boots(0, -10, 'hide')]);
    expect(game.pressHit({ x: 0, y: -20 }, false)).toEqual({ none: true });
    expect(game.pressExit(press(game, 0, -20))).toBe(false);
    expect(exits.arm).toHaveBeenLastCalledWith(1, 'Click again to enter');
  });

  test('off the portals a click where undrawn gear lies still finds it (HOR-6683)', () => {
    const { game } = atEnd([boots(300, 0, 'hidesell')]);
    game.redPortals = () => [gateAt(0, 0)];
    expect(game.pressHit({ x: 300, y: -10 }, false)).toEqual({ item: 0 });
  });

  // HOR-8967 reopened (HOR-9260, 8 Dec), played on the PC at a Terror 18 tier's end: the arming press dropped its hold for
  // its own turn alone, so the turns after it, the button still down, walked the hero to the gate, the camera following.
  // A second click where the first was then landed past the gate: the portal let go, and the hero walked off past it.
  test('the press that arms a portal walks the hero nowhere while it’s held; let go, the next press goes through', () => {
    const { game, exits } = atEnd([]);
    const command = vi.spyOn(game, 'command').mockReturnValue(undefined);
    const gate = { x: 0, y: -40 };
    const first = { press: gate, hold: gate, move: { x: 0, y: 0 }, hit: { none: true } };
    expect(game.pressExit(first)).toBe(false);
    expect(exits.arm).toHaveBeenLastCalledWith(1, 'Click again to enter');
    expect(first.hold).toBeUndefined();
    // The button still down: its turns carry no hold, so the hero stays put and the gate stays under the cursor.
    for (let tick = 0; tick < 6; tick++) {
      const held: Record<string, unknown> = { hold: gate, move: { x: 0, y: 0 } };
      expect(game.pressExit(held)).toBe(false);
      expect(held.hold).toBeUndefined();
    }
    expect(exits.arm).toHaveBeenLastCalledWith(1, 'Click again to enter');
    // Let go, then the second click where the first was: through.
    expect(game.pressExit({ move: { x: 0, y: 0 } })).toBe(false);
    expect(game.pressExit({ press: gate, hold: gate, move: { x: 0, y: 0 }, hit: { none: true } })).toBe(true);
    expect(command).toHaveBeenCalledWith('exitPortal', 1);
  });

  // The other half (played on the PC, 8 Dec): a landed item's sprite is its drop animation's last frame, as tall as the
  // whole tumble (a Wyrm's Amulet 35 × 165, its foot at the bottom), its look a small piece at the foot. Its box reached
  // 163 over where it lay: one lying under the REPLAY portal took 130 of the 264 points of its gate, the gate's lower
  // half, and only a click on the gate's top or its label, above it, took the portal.
  /** An amulet lying at (x, y) as the game lays it: its sprite the drop's frame, its name over its look (`restTop`). */
  function amulet(x: number, y: number, restTop = -24): Pickup {
    const sprite = { width: 35, height: 165, anchor: { x: 0.5428571428571428, y: 0.9878787878787879 }, visible: true };
    const item = { id: `a${x}`, name: "Wyrm's Amulet", rarity: 'magic', base: 'amu', type: 'amulet' };
    const labelY = y + restTop - 2;
    // Its name stacked clear of the gate (HOR-8967's first half): far from it, out of these clicks' way.
    const label = { x, y: -400, width: 120, height: 17, visible: true };
    return { kind: 'item', x, y, value: 0, magnet: false, dead: false, dropped: false, discarded: false, item, sprite, label, labelY } as unknown as Pickup;
  }

  test("a landed item's look is the piece at its foot, not its drop's whole frame: the gate over it is the portal's", () => {
    const { game, exits } = atEnd([amulet(-6, 117)]);
    const command = vi.spyOn(game, 'command').mockReturnValue(undefined);
    const world = game.world as World;
    // The gate's lower half, 40 over its foot: the portal's.
    expect(floorItemAt(world, 0, -40, false)).toBeNull();
    expect(floorItemAt(world, 0, 0, false)).toBeNull();
    expect(game.pressExit(press(game, 0, -40))).toBe(false);
    expect(exits.arm).toHaveBeenLastCalledWith(1, 'Click again to enter');
    expect(game.pressExit(press(game, 0, -40))).toBe(true);
    expect(command).toHaveBeenCalledWith('exitPortal', 1);
    // Its look, where it lies, is still the item's.
    expect(floorItemAt(world, -6, 105, false)).toBe(world.pickups[0]);
    expect(floorItemAt(world, -6, 117 - 24, false)).toBe(world.pickups[0]);
  });

  test('let go, a hold walks the hero again: only the arming press’s own hold is dropped', () => {
    const { game } = atEnd([]);
    game.pressExit({ press: { x: 0, y: -40 }, hold: { x: 0, y: -40 }, move: { x: 0, y: 0 }, hit: { none: true } });
    game.pressExit({ move: { x: 0, y: 0 } });
    // A press off the portals, held: the hero walks by it, and the portal let go.
    const walk: Record<string, unknown> = { press: { x: 300, y: 0 }, hold: { x: 300, y: 0 }, move: { x: 0, y: 0 }, hit: { none: true } };
    expect(game.pressExit(walk)).toBe(false);
    expect(walk.hold).toEqual({ x: 300, y: 0 });
    const held: Record<string, unknown> = { hold: { x: 300, y: 0 }, move: { x: 0, y: 0 } };
    game.pressExit(held);
    expect(held.hold).toEqual({ x: 300, y: 0 });
  });
});
