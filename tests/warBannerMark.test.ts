// HOR-3480 (HOR-3459, HOR-3465, HOR-3467: one player's three reports): Battle Orders' War Banner gives its guard and life
// only within BANNER_REACH of where it was cast (barbarian.ts buffScale), and nothing showed where that was, so the buff
// read as vanishing when he moved or whirled away. D2 has no ground mark for Battle Orders (its art is an overlay on the
// hero), so the banner's reach is drawn as a plain ring on the floor round its spot while the buff holds.
import { Graphics } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { runTimers } from '../src/game/effects.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { BANNER_REACH } from '../src/game/classes/barbarian.ts';
import type { World } from '../src/game/types.ts';

function tick(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    world.time += 1 / 60;
    runTimers(world);
  }
}

/** The banner's ring on the floor, if it's drawn. */
const ring = (world: World) => world.layer.children.find((c): c is Graphics => c.label === 'war banner' && !c.destroyed && c.parent === world.layer) ?? null;

function barbarian(option: string | null) {
  const world = castWorld('barbarian', [dummy(120, 0)]);
  if (option) world.player.skillMods = { battleOrders: option };
  kitFor('barbarian')!.setUp!(world);
  return world;
}

describe("War Banner's reach on the floor (HOR-3480)", () => {
  test('a ring of its reach round where it was cast, staying there as he walks off, gone once the buff is', () => {
    const world = barbarian('warBanner');
    const { player } = world;
    const at = { x: player.x, y: player.y };
    castOnce(world, build({ battleOrders: 1 }), 'battleOrders', 0.2);
    const shown = ring(world);
    expect(shown).not.toBeNull();
    expect([shown!.x, shown!.y]).toEqual([at.x, at.y]);
    expect(shown!.width).toBeCloseTo(2 * BANNER_REACH, -1);
    player.x += 400;
    tick(world, 0.5);
    expect(ring(world)).toBe(shown);
    expect([shown!.x, shown!.y]).toEqual([at.x, at.y]);
    // Battle Orders runs out (13 s) unrenewed: the ring goes with it.
    tick(world, 14);
    expect(ring(world)).toBeNull();
  });

  test('none without the option', () => {
    const world = barbarian(null);
    castOnce(world, build({ battleOrders: 1 }), 'battleOrders', 0.2);
    expect(ring(world)).toBeNull();
  });
});
