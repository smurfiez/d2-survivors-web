// HOR-489: the act's blacksmith stands by its portal: Charsi, Fara, Hratli, Halbu, Larzuk. Walking up opens her trade
// window (Game.ts openSmith), which sells her gear, her gamble and the stash, never Charsi's permanent ranks.
import { describe, expect, test } from 'vitest';
import { floorDistance, portalSpot, SMITH_STRIDES, smithSpot, STRIDE } from '../src/game/actPortal.ts';
import { farewell, greeting, inSmithReach, lootingHeld, onSmith, SMITH_LEAVE, SMITH_REACH, smithFor, SMITHS, SmithWalkUp, smithWares } from '../src/game/smith.ts';

describe('the smith per act', () => {
  test("each act's own: Charsi, Fara, Hratli, Halbu", () => {
    expect([0, 1, 2, 3].map((act) => smithFor(act))).toEqual(['charsi', 'fara', 'hratli', 'halbu']);
    expect([0, 1, 2, 3].map((act) => SMITHS[smithFor(act)!].name)).toEqual(['Charsi', 'Fara', 'Hratli', 'Halbu']);
  });

  test("Larzuk keeps Act V's town and stands by Baal's portal (HOR-3375)", () => {
    expect(SMITHS.larzuk).toEqual({ name: 'Larzuk', act: 4 });
    expect(smithFor(4)).toBe('larzuk');
  });

  test("none by the Secret Cow Level's way back", () => {
    expect(smithFor(0, true)).toBeNull();
  });

  test('each greets and takes her leave in her own voice', () => {
    expect(greeting('fara')).toBe('fara.greeting');
    expect(farewell('halbu')).toBe('halbu.farewell');
    // Charsi's are the keys her window always played.
    expect(greeting('charsi')).toBe('charsi.greeting');
    expect(farewell('charsi')).toBe('charsi.farewell');
  });
});

describe('walking up to her', () => {
  test("D2's few subtiles off: in reach beside her, not from a stride or two away", () => {
    expect(inSmithReach(0, 0)).toBe(true);
    expect(inSmithReach(40, 0)).toBe(true);
    expect(inSmithReach(0, 30)).toBe(true);
    expect(inSmithReach(STRIDE * 16 * 2, 0)).toBe(false);
    expect(SMITH_REACH).toBeLessThan(SMITH_LEAVE);
  });

  test('her window opens once as the hero comes up, and again only after she has walked off and back', () => {
    const walk = new SmithWalkUp();
    expect(walk.step(400, 0)).toBe(false);
    expect(walk.step(30, 0)).toBe(true);
    // Closed beside her: she stays in the field.
    expect(walk.step(30, 0)).toBe(false);
    expect(walk.step(10, 0)).toBe(false);
    // Off and back.
    expect(walk.step(400, 0)).toBe(false);
    expect(walk.step(20, 0)).toBe(true);
  });

  test('a click or tap on her (or the pad) calls on her again, however near she stands', () => {
    const walk = new SmithWalkUp();
    expect(walk.step(10, 0)).toBe(true);
    expect(walk.step(10, 0)).toBe(false);
    walk.call();
    expect(walk.step(10, 0)).toBe(true);
  });

  // HOR-5758: loot lies at her feet at an act's end, and walking in to it with SHOW ITEMS held opened her window.
  test('walking up with SHOW ITEMS held leaves her window shut until it is let go in reach; a click still calls on her', () => {
    const walk = new SmithWalkUp();
    expect(walk.step(400, 0, true)).toBe(false);
    expect(walk.step(30, 0, true)).toBe(false);
    expect(walk.step(10, 0, true)).toBe(false);
    // Let go beside her: it opens then.
    expect(walk.step(10, 0, false)).toBe(true);
    expect(walk.step(10, 0, false)).toBe(false);
    // Off and back with it held: shut again, and a click on her opens it however it's held.
    expect(walk.step(400, 0, true)).toBe(false);
    expect(walk.step(20, 0, true)).toBe(false);
    walk.call();
    expect(walk.step(20, 0, true)).toBe(true);
  });

  test('a click on loot lying over her is for the loot, and SHOW ITEMS held still keeps her window shut', () => {
    const walk = new SmithWalkUp();
    walk.click(true, true);
    expect(walk.step(10, 0, true)).toBe(false);
    // A click on her herself calls on her.
    walk.click(true, false);
    expect(walk.step(10, 0, true)).toBe(true);
  });

  test('a call on her that the hero turned from (steered off, or clicked elsewhere) no longer opens her window with SHOW ITEMS held', () => {
    for (const turn of [(walk: SmithWalkUp) => walk.drop(), (walk: SmithWalkUp) => walk.click(false, false)]) {
      const walk = new SmithWalkUp();
      walk.click(true, false);
      expect(walk.step(400, 0, true)).toBe(false);
      turn(walk);
      expect(walk.step(20, 0, true)).toBe(false);
      expect(walk.step(20, 0, false)).toBe(true);
    }
  });

  test('only SHOW ITEMS held stops a walk-up: Options\' always-on SHOW ITEMS never counts', () => {
    expect(lootingHeld({ altHeld: true, padItems: false })).toBe(true);
    expect(lootingHeld({ altHeld: false, padItems: true })).toBe(true);
    expect(lootingHeld({ altHeld: false, padItems: false })).toBe(false);
  });

  test("the pad's A goes to her while she's the nearer, then to the portal once her window has opened (HOR-1077)", () => {
    const walk = new SmithWalkUp();
    expect(walk.padCalls(200, 400)).toBe(true);
    expect(walk.padCalls(400, 200)).toBe(false);
    // Up to her, her window, closed beside her: A takes the portal though she's the nearer.
    expect(walk.step(20, 0)).toBe(true);
    expect(walk.padCalls(1, 300)).toBe(false);
    expect(walk.step(30, 0)).toBe(false);
    expect(walk.padCalls(2, 300)).toBe(false);
    // Walked off and back towards her: she's called on again.
    expect(walk.step(400, 0)).toBe(false);
    expect(walk.padCalls(10, 300)).toBe(true);
  });
});

describe("her window's wares", () => {
  test("Charsi's permanent ranks are never on sale mid-run, at any smith", () => {
    for (const id of Object.keys(SMITHS) as (keyof typeof SMITHS)[]) expect(smithWares(id).ranks).toBe(false);
  });

  test('her gear, her gamble and the stash, at every smith', () => {
    for (const id of Object.keys(SMITHS) as (keyof typeof SMITHS)[]) expect(smithWares(id)).toMatchObject({ gear: true, gamble: true, stash: true });
  });

  test("Imbue is Charsi's own, D2's quest reward from her", () => {
    expect(smithWares('charsi').imbue).toBe(true);
    expect(smithWares('fara').imbue).toBe(false);
    expect(smithWares('halbu').imbue).toBe(false);
  });
});

describe('beside the portal, not on it (HOR-1046)', () => {
  test('she stands 4 strides from it: a click meant for her lands clear of the portal', () => {
    expect(SMITH_STRIDES).toBe(4);
    const view = { x: 0, y: 0, halfW: 400, halfH: 300 };
    const fell = { x: 120, y: 40 };
    const portal = portalSpot(fell, [], view);
    const smith = smithSpot(portal, fell, [], view);
    expect(floorDistance(smith.x - portal.x, smith.y - portal.y) / STRIDE).toBeCloseTo(4, 5);
  });

  test('the pointer lights her over the same body a click calls her from', () => {
    expect(onSmith(0, -40)).toBe(true);
    expect(onSmith(19, 0)).toBe(true);
    expect(onSmith(0, -81)).toBe(false);
    expect(onSmith(21, -40)).toBe(false);
    expect(onSmith(0, 9)).toBe(false);
  });
});
