// The automap marks only the shrines still to be used (HOR-967): a used one stood marked, and in the Cow Level, which
// keeps the act it was entered from, the act's shrines carried in, their marks leading nowhere.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Scenery, type SceneryAssets } from '../src/game/scenery.ts';
import type { World } from '../src/game/types.ts';

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

type Placed = { x: number; y: number; mode: 'NU' | 'OP' | 'ON' };
const destroyed = { destroyed: true, destroy() {} };
const shrine = (x: number, mode: Placed['mode']) => ({ x, y: 0, mode, sprite: destroyed, glow: destroyed, label: destroyed });

function scenery() {
  const assets = { manifest: { gap: 0, acts: {}, sets: {}, shrineTypes: {} }, sounds: {}, acts: new Map(), sets: new Map(), ready: new Map() };
  const world = { act: 0, time: 0, timers: [], element: null, source: null } as unknown as World;
  const s = new Scenery(assets as unknown as SceneryAssets);
  const placed = () => (s.shrines as unknown as { shrines: Placed[] }).shrines;
  return { s, world, place: (...p: Placed[]) => placed().push(...p), placed };
}

describe('the shrines the automap marks', () => {
  test('a used shrine, opening or spent, is marked no more', () => {
    const { s, place } = scenery();
    place(shrine(1, 'NU') as Placed, shrine(2, 'OP') as Placed, shrine(3, 'ON') as Placed);
    expect(s.shrines.standing.map((p) => p.x)).toEqual([1]);
  });

  test("the act's shrines go as the hero walks into the Moo Moo Farm, and the farm's as she walks out", async () => {
    const { s, world, place, placed } = scenery();
    await s.setAct(world, null);
    place(shrine(1, 'NU') as Placed);
    // Into the farm: world.act stays the act it was entered from (Director.enterFarm).
    world.farm = true;
    await s.setAct(world, null);
    expect(placed()).toEqual([]);
    expect(s.shrines.standing).toEqual([]);
    place(shrine(2, 'NU') as Placed);
    delete world.farm;
    await s.setAct(world, null);
    expect(placed()).toEqual([]);
  });

  test('another area of the same act keeps its shrines', async () => {
    const { s, world, place } = scenery();
    await s.setAct(world, null);
    place(shrine(1, 'NU') as Placed);
    await s.setAct(world, null);
    expect(s.shrines.standing.map((p) => p.x)).toEqual([1]);
  });
});
