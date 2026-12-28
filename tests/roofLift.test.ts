// HOR-1311: under a building's roof the hero stayed mostly hidden, a faded roof over a faded wall (HOR-1258) leaving a
// fifth of her. D2 lifts the building's whole roof while she's inside and puts it back as she leaves: a preset room's
// (scenery.ts) and the camp's tents and huts (campView.ts) alike. Walls keep their fade.
import { readFileSync } from 'node:fs';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { CampGrid } from '../src/game/camp.ts';
import { cellOf, liftedRoofs, roofBuildings } from '../src/game/roofs.ts';
import type { World } from '../src/game/types.ts';

vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => ({}),
}));
const { CampView } = await import('../src/game/campView.ts');

/** Cell (u, v)'s centre in the world. */
const at = (u: number, v: number) => ({ x: (u - v) * 80, y: (u + v) * 40 });

describe('roofs.ts', () => {
  test("a world point's cell, by the isometric grid a roof piece's centre is on", () => {
    expect(cellOf(0, 0)).toEqual({ u: 0, v: 0 });
    expect(cellOf(at(3, 5).x, at(3, 5).y)).toEqual({ u: 3, v: 5 });
    // Anywhere within its diamond.
    expect(cellOf(at(3, 5).x + 70, at(3, 5).y)).toEqual({ u: 3, v: 5 });
    expect(cellOf(at(3, 5).x, at(3, 5).y - 35)).toEqual({ u: 3, v: 5 });
  });

  test('roof pieces that touch are one building; apart, two', () => {
    const roofs = [at(0, 0), at(1, 0), at(1, 1), at(5, 5), at(6, 6)];
    const b = roofBuildings(roofs);
    expect(b[0]).toBe(b[1]);
    expect(b[1]).toBe(b[2]);
    expect(b[3]).toBe(b[4]);
    expect(b[0]).not.toBe(b[3]);
  });

  test("the building she's inside is lifted, whole; none while she's out", () => {
    const roofs = [at(0, 0), at(1, 0), at(5, 5)].map((p, i) => ({ ...p, building: i < 2 ? 'cottage' : 'hut' }));
    expect([...liftedRoofs(roofs, at(1, 0), (r) => r.building)]).toEqual(['cottage']);
    expect([...liftedRoofs(roofs, { x: at(0, 0).x + 30, y: at(0, 0).y + 10 }, (r) => r.building)]).toEqual(['cottage']);
    expect(liftedRoofs(roofs, at(3, 0), (r) => r.building).size).toBe(0);
  });
});

test("the camp's tent roof goes while she's inside, and is back as she leaves", () => {
  const frame = new Texture({ source: Texture.WHITE.source, frame: new Rectangle(0, 0, 1, 1) });
  const look = { frames: [frame], anchorX: 0.5, anchorY: 1, fps: 0, glow: null };
  const size = 20;
  const map: CampGrid = { width: size, height: size, blocked: new Uint8Array(Math.ceil((size * 5) ** 2 / 8)) };
  const piece = (layer: string, u: number, v: number) => ({ sheet: 0, layer, ...at(u, v) });
  const art = {
    manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [], blocked: '', objects: [], npcs: [], pieces: [piece('roof', 4, 4), piece('roof', 5, 4), piece('wall', 4, 6), piece('roof', 12, 12)] },
    map,
    grid: map,
    looks: [look],
    npcs: new Map(),
    animals: new Map(),
    cain: null,
  };
  const layer = new Container();
  const view = new CampView(art as never, { layer } as unknown as World);
  const roofs = layer.children.filter((s) => s instanceof Sprite && s.zIndex === s.y + 160) as Sprite[];
  expect(roofs).toHaveLength(3);
  const shown = () => roofs.map((r) => r.visible);
  view.update(at(8, 8), 0, null);
  expect(shown()).toEqual([true, true, true]);
  view.update(at(5, 4), 0, null);
  expect(shown()).toEqual([false, false, true]);
  view.update(at(8, 8), 0, null);
  expect(shown()).toEqual([true, true, true]);
});

test("the scenery lifts a preset room's roof by the room it's laid as", () => {
  const scenery = new TextDecoder().decode(readFileSync('src/game/scenery.ts'));
  expect(scenery).toContain("return { ...at, kind: ROOM_STANDING, prop, z: at.y + ROOF_LIFT, roof: `${site.room}@${site.tx},${site.ty}` };");
  expect(scenery).toContain('const lifted = liftedRoofs(this.standing, player, (p) => p.roof);');
  expect(scenery).toContain('p.sprite.alpha = p.lifted ? 0 : (p.alpha ?? 1) * p.shown * p.see;');
});
