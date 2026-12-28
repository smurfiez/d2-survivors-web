// HOR-3782, HOR-4331: the act's red portal took the hero the moment she stepped into it, so a step or a tap meant for
// the floor's loot beside it ended the act and left the finds behind. Now, as D2's portal is clicked, it takes her only
// once called (a click or tap on it, the pad's interact) or after she has stood in it PORTAL_DWELL (actPortal.ts).
// HOR-4616: keys players stood on the gate above its foot and nothing came. Now anywhere on the gate counts, and only
// time standing still in it fills it, so a walk across the whole gate takes no one however slow.
// HOR-4924: walking up to a smith who stands up the screen from the portal stopped her feet on its gate, and standing on
// after Esc closed the smith's window took her through a second later. Now the close leaves her where she stands.
import { Container, Texture, TextureSource } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { heldEntry, PORTAL_BACKSTOP, PORTAL_DELAY, PORTAL_DWELL, PORTAL_OPENING, portalEntry, portalSpot, portalStep, smithSpot, type PortalEntry } from '../src/game/actPortal.ts';
import { Portal } from '../src/game/portal.ts';
import { SmithWalkUp } from '../src/game/smith.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;
const fresh = (): PortalEntry => ({ called: false, stood: 0 });

/** A frame: in it and standing still, in it and walking, or out of it. */
type Frame = boolean | 'walking';

/** Frames (true: standing still in it) till she goes through, or null if she never does. */
function walk(entry: PortalEntry, frames: readonly Frame[]) {
  for (let i = 0; i < frames.length; i++) if (portalEntry(entry, frames[i] !== false, frames[i] === true, DT)) return i;
  return null;
}

describe('into the portal (portalEntry)', () => {
  test('a step through it takes no one: she walks across it in a third of a second', () => {
    const across = [...Array(20).fill(true), ...Array(120).fill(false)];
    expect(walk(fresh(), across)).toBeNull();
  });

  test('walking in it adds nothing, however long: a slow walk up the whole gate takes no one (HOR-4616)', () => {
    const entry = fresh();
    expect(walk(entry, [...Array(Math.round((3 * PORTAL_DWELL) / DT)).fill('walking'), ...Array(30).fill(false)])).toBeNull();
    expect(entry.stood).toBe(0);
  });

  test('a key let go in it, she stands and goes after PORTAL_DWELL; walking on in it holds the fill (HOR-4616)', () => {
    const half = Math.round(PORTAL_DWELL / 2 / DT);
    const entry = fresh();
    const at = walk(entry, [...Array(20).fill('walking'), ...Array(half).fill(true), ...Array(10).fill('walking'), ...Array(200).fill(true)])!;
    expect((at - 30) * DT).toBeCloseTo(PORTAL_DWELL - DT, 1);
  });

  test('stepping in and out again and again never adds up to going through', () => {
    const entry = fresh();
    const dither = Array.from({ length: 600 }, (_, i) => i % 50 < 45);
    expect(walk(entry, dither)).toBeNull();
    expect(entry.stood).toBe(0);
  });

  test('standing in it takes her after PORTAL_DWELL, its fill rising meanwhile', () => {
    const entry = fresh();
    const at = walk(entry, Array(200).fill(true))!;
    expect(at * DT).toBeCloseTo(PORTAL_DWELL - DT, 1);
    const half = fresh();
    walk(half, Array(Math.round(PORTAL_DWELL / 2 / DT)).fill(true));
    expect(half.stood / PORTAL_DWELL).toBeCloseTo(0.5, 1);
  });

  test('called (a click or tap on it, the pad’s interact), she goes through the moment she reaches it', () => {
    const entry = { ...fresh(), called: true };
    expect(walk(entry, [false, false, false, 'walking'])).toBe(3);
  });

  test('called or not, never from outside it', () => {
    expect(walk({ called: true, stood: 0 }, Array(600).fill(false))).toBeNull();
  });
});

describe('the wait (portalStep) counts her in only once she goes through', () => {
  test('before it takes anyone, through or not, she waits', () => {
    expect(portalStep(PORTAL_DELAY, null, true).kind).toBe('open');
    expect(portalStep(PORTAL_DELAY + 1, PORTAL_OPENING / 2, true).kind).toBe('wait');
  });

  test('through it, she travels; in it but not through, she waits', () => {
    expect(portalStep(PORTAL_DELAY + 3, PORTAL_OPENING + 1, true)).toEqual({ kind: 'travel', walked: true });
    expect(portalStep(PORTAL_DELAY + 3, PORTAL_OPENING + 1, false).kind).toBe('wait');
  });

  test('the backstop still takes her', () => {
    expect(portalStep(PORTAL_BACKSTOP + 10, PORTAL_BACKSTOP, false)).toEqual({ kind: 'travel', walked: false });
  });
});

/** A run's world round a hero at (0, 0), its portal art not loaded (a plain oval 70 units tall stands in). */
function runWorld(): World {
  return {
    time: 0,
    layer: new Container(),
    player: { x: 0, y: 0, radius: 12, stillFor: 0 },
    view: { halfW: 400, halfH: 300 },
    missiles: [],
    art: { missiles: {} },
  } as unknown as World;
}

describe('where she stands in it (Portal, HOR-4616)', () => {
  test('anywhere on its gate as drawn, not only at its foot: keys players stopped higher up', () => {
    const world = runWorld();
    const portal = new Portal(world, 0, 150);
    const at = (dx: number, dy: number) => (Object.assign(world.player, { x: portal.x + dx, y: portal.y + dy }), portal.reached(world));
    expect(at(0, 0)).toBe(true);
    expect(at(0, -60)).toBe(true);
    expect(at(10, -45)).toBe(true);
    expect(at(0, -110)).toBe(false);
    expect(at(60, -40)).toBe(false);
  });

  test('stood still high on its gate, she goes through after PORTAL_DWELL', () => {
    const world = runWorld();
    const portal = new Portal(world, 0, 150);
    Object.assign(world.player, { x: portal.x, y: portal.y - 55, stillFor: 1 });
    let frames = 0;
    while (!portal.through(world, DT) && frames < 600) frames++;
    expect(frames * DT).toBeCloseTo(PORTAL_DWELL - DT, 1);
  });

  test('walked in and out again uncalled, it was missed: Game says once how to go through', () => {
    const world = runWorld();
    const portal = new Portal(world, 0, 150);
    for (const y of [100, 140, 150, 160, 200]) {
      Object.assign(world.player, { x: portal.x, y });
      portal.through(world, DT);
    }
    expect(portal.missed).toBe(true);
    const called = new Portal(world, 0, 150);
    called.entry.called = true;
    for (const y of [100, 200]) {
      Object.assign(world.player, { x: called.x, y });
      called.through(world, DT);
    }
    expect(called.missed).toBe(false);
  });
});

/** The gate as extracted (scenery.json's redportal): 46 by 90, its foot 85 down. */
function gateArt() {
  const frame = new Texture({ source: new TextureSource({ width: 46, height: 90 }) });
  return { redportal: { frames: [[frame]], anchorX: 23 / 46, anchorY: 85 / 90, blend: 'normal' } };
}

describe("the smith's window closed by the portal (HOR-4924)", () => {
  /**
   * The act's end as Game.ts lays it: Andariel fell at (0, 0) with her loot to her left and the hero by it, so the portal
   * opens to her right and the smith stands up the screen from it. The hero comes back from the portal's side and walks
   * up to the smith, as a click on her does; her window opens as she comes within reach.
   */
  function walkedUp() {
    const world = runWorld();
    (world.art as { missiles: unknown }).missiles = gateArt();
    const loot = [
      { x: -40, y: 0 },
      { x: -28, y: 12 },
    ];
    const sight = { x: 0, y: 0, halfW: 400, halfH: 300 };
    const spot = portalSpot({ x: 0, y: 0 }, loot, sight);
    const portal = new Portal(world, spot.x, spot.y);
    const smith = smithSpot(portal, { x: 0, y: 0 }, loot, sight);
    expect(smith.y).toBeLessThan(portal.y - 90);
    const walkUp = new SmithWalkUp();
    const { player } = world;
    Object.assign(player, { x: portal.x, y: portal.y + 60, stillFor: 0 });
    for (let i = 0; i < 600 && !walkUp.step(player.x - smith.x, player.y - smith.y); i++) {
      const d = Math.hypot(smith.x - player.x, smith.y - player.y);
      player.x += ((smith.x - player.x) / d) * 3;
      player.y += ((smith.y - player.y) / d) * 3;
      portal.through(world, DT);
    }
    return { world, portal };
  }

  test("her window opens with her feet on the portal's gate", () => {
    const { world, portal } = walkedUp();
    expect(portal.reached(world)).toBe(true);
  });

  test('closed, she stands where it found her: the portal takes no one however long she stands', () => {
    const { world, portal } = walkedUp();
    heldEntry(portal.entry);
    world.player.stillFor = 1;
    for (let i = 0; i < 10 / DT; i++) expect(portal.through(world, DT)).toBe(false);
    expect(portal.entry.stood).toBe(0);
  });

  test('a call to the portal before her window is taken back as it closes', () => {
    const { world, portal } = walkedUp();
    portal.entry.called = true;
    heldEntry(portal.entry);
    world.player.stillFor = 1;
    expect(portal.through(world, DT)).toBe(false);
  });

  test('she goes in as before once she has moved: a step and a stop on the gate, or a click on it', () => {
    const { world, portal } = walkedUp();
    heldEntry(portal.entry);
    world.player.stillFor = 0;
    world.player.x += 4;
    expect(portal.through(world, DT)).toBe(false);
    world.player.stillFor = 1;
    let frames = 0;
    while (!portal.through(world, DT) && frames < 600) frames++;
    expect(frames * DT).toBeCloseTo(PORTAL_DWELL - DT, 1);
    const clicked = walkedUp();
    heldEntry(clicked.portal.entry);
    clicked.portal.entry.called = true;
    clicked.world.player.stillFor = 1;
    expect(clicked.portal.through(clicked.world, DT)).toBe(true);
  });
});
