// HOR-356: LoD's corner mini-map. Tab cycles the overlay, the corner map and off; the corner map is the same map at
// half the scale with D2's half-size cels (MaxiMapS.dc6), clipped to a box clear of the HUD and centred on the hero.
import { Graphics, Rectangle, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { Automap, CORNER_SCALE, cornerBox, type AutomapScene, type HudLayout, type Rect } from '../src/game/automap.ts';
import { AutomapArt, D2_MAP_SCALE, objectCelAt, tileCelAt, UNIT_SHIFT, type CelInfo } from '../src/game/automapD2.ts';
import type { World } from '../src/game/types.ts';

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, w: number, h: number) => a.x >= 0 && a.y >= 0 && a.x + a.w <= w && a.y + a.h <= h;

describe("the corner map's box keeps clear of the HUD", () => {
  test('on a wide screen: top right, under the gold, beside the widest notice', () => {
    // 1280 × 800 as the game lays it out (measured in Chrome): D2's frame 1067 wide in the middle.
    const hud: HudLayout = { portrait: false, frame: { x: 107, y: 0, w: 1067, h: 800 }, gold: { x: 1089, y: 11, w: 73, h: 23 }, touch: null };
    const box = cornerBox(1280, 800, hud);
    expect(inside(box, 1280, 800)).toBe(true);
    expect(overlaps(box, hud.gold!)).toBe(false);
    // The notices' column: 560 of D2's pixels wide at most, centred; the elite's bar is narrower, under the clock.
    const s = 1067 / 800;
    expect(overlaps(box, { x: 640 - 280 * s, y: 0, w: 560 * s, h: 800 })).toBe(false);
    // Above the life and experience lines (D2's 484 down).
    expect(box.y + box.h).toBeLessThanOrEqual(484 * s);
    expect(box.w / box.h).toBeCloseTo(4 / 3, 1);
    expect(box.w).toBeGreaterThan(200);
  });

});

test("the half-size cels hang half as far: a tile's on its tile, a symbol on its point", () => {
  const cel: CelInfo = { x: 0, y: 0, w: 8, h: 16, left: 0, top: -16 };
  const half = D2_MAP_SCALE * CORNER_SCALE;
  // Tile (2, 0)'s top corner is world (160, 40): (8, 2) at a twentieth.
  expect(tileCelAt(2, 0, cel, half)).toEqual({ x: 8, y: 2 - 16 });
  // An object at (200, 100): (10, 5), shifted half of BH's (+1, -3).
  expect(objectCelAt(200, 100, cel, half)).toEqual({ x: Math.round(10 + 0.5), y: Math.round(5 - 1.5) - 16 });
  // At the overlay's scale, as before.
  expect(objectCelAt(200, 100, cel)).toEqual({ x: 21, y: 7 - 16 });
});

/** Art with full cels 10-11 and their half-size twins; the plains' path tile draws them. */
function testArt() {
  const full: Record<string, CelInfo> = { 10: { x: 0, y: 0, w: 16, h: 32, left: 0, top: -32 }, 11: { x: 0, y: 0, w: 16, h: 32, left: 0, top: -32 } };
  const mini: Record<string, CelInfo> = { 10: { x: 0, y: 0, w: 8, h: 16, left: 0, top: -16 }, 11: { x: 0, y: 0, w: 8, h: 16, left: 0, top: -16 } };
  const art = new AutomapArt({
    pages: { 1: 'automap/act1.png' },
    cels: full,
    areas: { plains: { level: '1 Wilderness', tiles: [[10, 11]] } },
    rooms: {},
    symbols: { shrine: null, waypoint: null, portal: null, townPortal: null },
    mini: { pages: { 1: 'automap/act1-mini.png' }, cels: mini },
  });
  const textures = new Map<number, Texture>();
  for (const cel of [10, 11]) textures.set(cel, new Texture({ source: Texture.WHITE.source, frame: new Rectangle(0, 0, 1, 1) }));
  const asked: boolean[] = [];
  art.textures = (_act: number, _then?: () => void, small = false) => {
    asked.push(small);
    return textures;
  };
  return { art, asked };
}

const quads = (g: Graphics) => g.context.instructions.filter((i) => i.action === 'texture').map((i) => [(i.data as { dx: number }).dx, (i.data as { dy: number }).dy]);

test('the corner map: half the scale, clipped to its box, centred on the hero; the overlay again unclipped', () => {
  const hud: HudLayout = { portrait: false, frame: { x: 107, y: 0, w: 1067, h: 800 }, gold: { x: 1089, y: 11, w: 73, h: 23 }, touch: null };
  const map = new Automap(null, () => hud);
  const { art, asked } = testArt();
  map.useArt(art);
  const world = { act: 0, player: { x: 400, y: 200 }, view: { halfW: 480, halfH: 300 }, pickups: [], enemies: [] } as unknown as World;
  const scene: AutomapScene = { world, shrines: [], portals: [], floorAt: () => ({ area: 'plains', tile: 0, count: 1 }) };
  map.toggle();
  map.toggle();
  map.render(scene, 1280, 800, 4 / 3, true, 0);
  const box = cornerBox(1280, 800, hud);
  const [ground, hero, clip] = map.view.children as [Graphics, Graphics, Graphics];
  // Clipped to the box, the hero's cross in its middle, the hero's world point under it at half the overlay's scale.
  expect(ground.mask).toBe(clip);
  expect(clip.getLocalBounds()).toMatchObject({ x: box.x, y: box.y, width: box.w, height: box.h });
  expect(hero.position).toMatchObject({ x: Math.round(box.x + box.w / 2), y: Math.round(box.y + box.h / 2) });
  const zoom = (4 / 3) * D2_MAP_SCALE * CORNER_SCALE;
  expect(ground.position.x + 400 * zoom).toBeCloseTo(box.x + box.w / 2, 0);
  expect(ground.position.y + 200 * zoom).toBeCloseTo(box.y + box.h / 2, 0);
  // The half-size cels, at half the geometry, shifted half as far against the hero.
  expect(asked.at(-1)).toBe(true);
  const celLayer = ground.children[0];
  expect(celLayer.position).toMatchObject({ x: -UNIT_SHIFT.x * CORNER_SCALE, y: -UNIT_SHIFT.y * CORNER_SCALE });
  const drawn = (celLayer.children.slice(0, -1) as Graphics[]).flatMap(quads);
  expect(drawn.length).toBeGreaterThan(10);
  const at = tileCelAt(4, 1, { x: 0, y: 0, w: 8, h: 16, left: 0, top: -16 }, D2_MAP_SCALE * CORNER_SCALE);
  expect(drawn).toContainEqual([at.x, at.y]);
  // Tab again: off. Once more: the overlay, full size and unclipped.
  map.toggle();
  map.toggle();
  map.render(scene, 1280, 800, 4 / 3, true, 1000);
  expect(ground.mask ?? null).toBeNull();
  expect(hero.position).toMatchObject({ x: 640, y: 400 });
  expect(asked.at(-1)).toBe(false);
  expect(celLayer.position).toMatchObject({ x: -UNIT_SHIFT.x, y: -UNIT_SHIFT.y });
});
