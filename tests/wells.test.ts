// Wells as D2's (HOR-4959): two uses, each half her life and mana back, poison, freezing and curses cured and her pets
// healed, counted only when it did something; a use back 30 seconds after the last; at most four an area, one for every
// eight of its rooms, 100 subtiles apart along both of the floor's axes.
import { Container, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { levelWell } from '../tools/extract-scenery.ts';
import { newPlayerAfflictions } from '../src/game/playerAfflictions.ts';
import type { World } from '../src/game/types.ts';
import { MAX_WELLS, REFILL, RESTORE, roomFor, spaced, toSubtiles, USES, Well, wellMode, Wells, type Drinker, type WellArt } from '../src/game/wells.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), play: vi.fn() }));

/** A hero at `life` of 100 with a 50-point pool at `mana`, a pet at `pet` of 40. */
function drinker(life: number, mana: number, pet = 40, afflicted = false): Drinker & { cured: boolean } {
  const d = {
    life,
    maxLife: 100,
    pools: [{ mana, max: 50 }],
    afflicted,
    cured: false,
    cure() {
      d.cured = true;
    },
    pets: [{ life: pet, maxLife: 40 }],
  };
  return d;
}

describe('a use (OperateFn 22)', () => {
  test('half her life and mana back, never past full; her afflictions cured; her pets healed to full', () => {
    const well = new Well(0, 0);
    const d = drinker(30, 10, 5, true);
    expect(well.use(0, d)).toBe(true);
    expect(RESTORE).toBe(0.5);
    expect(d.life).toBe(80);
    expect(d.pools[0].mana).toBe(35);
    expect(d.cured).toBe(true);
    expect(d.pets[0].life).toBe(40);
    const full = drinker(90, 45);
    new Well(0, 0).use(0, full);
    expect(full.life).toBe(100);
    expect(full.pools[0].mana).toBe(50);
  });

  test('one that does nothing spends nothing', () => {
    const well = new Well(0, 0);
    expect(well.use(0, drinker(100, 50))).toBe(false);
    expect(well.uses).toBe(USES);
  });

  test('two uses, its look stepping down full, half, dry; a use back 30 seconds after the last', () => {
    const well = new Well(0, 0);
    expect(well.mode).toBe('NU');
    well.use(0, drinker(10, 0));
    expect(well.mode).toBe('OP');
    well.use(5, drinker(10, 0));
    expect(well.mode).toBe('ON');
    expect(well.use(6, drinker(10, 0))).toBe(false);
    well.tick(5 + REFILL - 0.1);
    expect(well.uses).toBe(0);
    well.tick(5 + REFILL);
    expect(well.uses).toBe(1);
    well.tick(5 + REFILL * 2);
    expect(well.uses).toBe(2);
    expect([wellMode(2), wellMode(1), wellMode(0)]).toEqual(['NU', 'OP', 'ON']);
  });
});

describe('where they lie', () => {
  test("at most four an area, and one for every eight of its rooms (D2's first comes with its first room)", () => {
    expect(MAX_WELLS).toBe(4);
    expect(roomFor(0, 1)).toBe(true);
    expect(roomFor(1, 7)).toBe(false);
    expect(roomFor(1, 8)).toBe(true);
    expect(roomFor(2, 16)).toBe(true);
    expect(roomFor(4, 400)).toBe(false);
  });

  test('100 subtiles apart along both of the floor axes', () => {
    // 100 subtiles along +sx is (1600, 800) on the screen.
    const a = { x: 0, y: 0 };
    expect(toSubtiles(1600, 800)).toEqual({ sx: 100, sy: 0 });
    expect(spaced(1600, 800, [a])).toBe(false);
    // 100 along both: (0, 1600).
    expect(spaced(0, 1600, [a])).toBe(true);
    expect(spaced(0, 1590, [a])).toBe(false);
  });
});

describe("a level's well (objgroup.txt)", () => {
  const objects = [
    { Id: '130', Token: 'zw', Name: 'Well', OperateFn: '22' },
    { Id: '6', Token: 'L2', Name: 'chest', OperateFn: '4' },
  ];
  const group = (Offset: string, members: [string, number][]) => ({ Offset, ...Object.fromEntries(members.flatMap(([id, prob], k) => [[`ID${k}`, id], [`PROB${k}`, String(prob)]])) });

  test('its groups roll (ObjPrb + 1 in 100) times the wells share of them: the jungle 51 in 100, Kurast 34', () => {
    const groups = [group('31', [['130', 100]]), group('40', [['6', 100]])];
    expect(levelWell({ ObjGrp0: '31', ObjPrb0: '50', ObjGrp1: '40', ObjPrb1: '45' }, groups, objects)?.chance).toBeCloseTo(0.51);
    expect(levelWell({ ObjGrp0: '31', ObjPrb0: '33' }, groups, objects)?.chance).toBeCloseTo(0.34);
    expect(levelWell({ ObjGrp0: '40', ObjPrb0: '45' }, groups, objects)).toBeNull();
  });
});

describe('on the field', () => {
  const look = () => ({ frames: [new Texture()], anchorX: 0.5, anchorY: 1, width: 40, height: 60, fps: 0, glow: null, light: null });
  const art: WellArt = { modes: { NU: look(), OP: look(), ON: look() }, block: 38, chance: 1 };
  function world(): World {
    return {
      time: 0,
      enemies: [],
      layer: new Container(),
      afflictions: newPlayerAfflictions(),
      player: { x: 0, y: 0, radius: 10, life: 20, maxLife: 100, facingX: 0, facingY: 1 },
      view: { halfW: 640, halfH: 360 },
      merc: null,
    } as unknown as World;
  }

  test('laid off the screen as rooms come near, at D2s spacing and its cap; one drunk from as she walks into it', () => {
    const wells = new Wells(
      (x, y) => ({ x, y }),
      () => false,
    );
    const w = world();
    // She walks east till one stands near: none rose in view.
    for (let x = 0; wells.spots.length === 0 && x <= 40_000; x += 200) {
      w.player.x = x;
      wells.update(w, art, 'jungle', 1);
      for (const s of wells.spots) expect(Math.abs(s.x - w.player.x) > 640 || Math.abs(s.y - w.player.y) > 360).toBe(true);
    }
    // The first frame's view of the area takes in a room or eight: one or two.
    expect(wells.spots.length).toBeGreaterThan(0);
    const well = wells.spots[0];
    // On a long way on, the area lays no more than four, each 100 subtiles from the others along both axes.
    const far = new Wells(
      (x, y) => ({ x, y }),
      () => false,
    );
    const v = world();
    for (let i = 0; i <= 400; i++) {
      v.player.x = i * 300;
      v.player.y = i * 200;
      far.update(v, art, 'jungle', 1);
    }
    expect(far.laid.length).toBeGreaterThan(1);
    expect(far.laid.length).toBeLessThanOrEqual(MAX_WELLS);
    for (const a of far.laid) expect(spaced(a.x, a.y, far.laid.filter((b) => b !== a))).toBe(true);
    // A new area starts its count again: the last one's wells keep none of its away.
    const old = [...far.laid];
    far.update(v, art, 'kurast', 1);
    expect(far.laid.some((p) => old.includes(p))).toBe(false);
    // She walks into the one near her, hurt and poisoned.
    w.player.x = well.x;
    w.player.y = well.y;
    w.afflictions.poison = { dps: 5, left: 3 };
    wells.update(w, art, 'jungle', 1);
    expect(w.player.life).toBe(70);
    expect(w.afflictions.poison.left).toBe(0);
    expect(well.uses).toBe(USES - 1);
    // Pushed out of its floor circle, as from a blocking prop.
    expect(Math.hypot(w.player.x - well.x, (w.player.y - well.y) * 2)).toBeGreaterThanOrEqual(art.block + 10 - 1e-6);
  });
});
