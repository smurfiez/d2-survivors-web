// HOR-5052: a scattered kind's cluster lays several of its looks around a cell's middle (Tristram's graves, the rogue
// stakes). A kind left with one look (Act I's stamped wilds keep the graves' stone cross alone, extract-scenery.ts) is
// laid one piece at a time: clustered, its crosses stood one over another in the Cold Plains.
import { Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Scenery } from '../src/game/scenery.ts';

const prop = (width: number) => ({ frames: [Texture.WHITE], anchorX: 0.5, anchorY: 1, width, height: 150, fps: 0, glow: null, light: null });
const CROSS = prop(62);
const graves = (props: unknown[]) => ({
  seed: 5,
  density: 1,
  kinds: [{ name: 'graves', block: 0, flat: false, cluster: { count: [4, 7], radius: 110 }, props }],
  cumulative: [1],
  plan: null,
  rooms: [],
  textures: [],
});

beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

type Inner = { placements(set: unknown, cx: number, cy: number): { x: number; y: number; prop: unknown }[] };
const laid = (set: unknown) => {
  const inner = new Scenery(null) as unknown as Inner;
  const cells: { x: number; y: number; prop: unknown }[][] = [];
  for (let cx = 4; cx < 24; cx++) for (let cy = 4; cy < 24; cy++) cells.push(inner.placements(set, cx, cy));
  return cells.filter((c) => c.length > 0);
};

describe('a scattered kind with one look (HOR-5052)', () => {
  test('the stamped wilds\' stone cross: one a cell, never a clump of crosses', () => {
    const cells = laid(graves([CROSS]));
    expect(cells.length).toBeGreaterThan(50);
    for (const cell of cells) expect(cell).toHaveLength(1);
  });

  test("a kind with several looks still clusters, as Tristram's graves do", () => {
    const cells = laid(graves([CROSS, prop(40), prop(50)]));
    expect(cells.some((cell) => cell.length >= 4)).toBe(true);
  });
});
