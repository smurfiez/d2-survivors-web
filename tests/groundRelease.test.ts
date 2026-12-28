// The floor lets go of an area's tiles only once it has laid the next area's over them (HOR-522). The layout used to be
// forced by setting the last laid right column to -1: with the view's right column really at -1 the tiles weren't laid
// again, and the last area's atlas was freed under them (a frame failed to draw, then the tiles drew black).
import { Texture, type Sprite } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { Ground, type Floor, type Floors } from '../src/game/ground.ts';

/** One area's floor: a single tile, watched as it's destroyed. */
function floor(): Floor {
  const tile = new Texture();
  vi.spyOn(tile, 'destroy');
  return { textures: [tile], cumulative: [1], borders: new Map(), paths: null };
}

function ground() {
  const floors: Floors = { manifest: {}, loaded: new Map(), ready: new Map() };
  const areas = { 'blood-moor': floor(), 'rocky-waste': floor() };
  for (const [id, f] of Object.entries(areas)) {
    floors.manifest[id] = { file: `tiles/${id}.webp`, slots: [{ share: 1 }], tiles: [{ x: 0, y: 0, slot: 0, rarity: 1 }] };
    floors.loaded.set(id, Promise.resolve(f));
    floors.ready.set(id, f);
  }
  return { ground: new Ground(Texture.EMPTY, floors), areas };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Whether every tile on the floor shows one of `floor`'s textures (and some do). */
function shows(g: Ground, f: Floor) {
  const tiles = (g.view.children[1].children as unknown as Sprite[]).filter((s) => s.visible);
  return tiles.length > 0 && tiles.every((s) => f.textures.includes(s.texture));
}

describe("the floor's tiles between areas", () => {
  // 1280×720 with world (0, 0) 1480 px right of the screen's left edge: the view's right lattice column is -1.
  const origin = { x: 1480, y: 0 };
  const view = [origin, 1, 1280, 720] as const;

  test("a cut to the next act's area lays its tiles before the last area's go, wherever the camera is", async () => {
    const { ground: g, areas } = ground();
    await g.setArea('blood-moor');
    // The next act's first area loads ahead, as its act's end comes near.
    g.preload('rocky-waste');
    g.render(...view);
    expect(shows(g, areas['blood-moor'])).toBe(true);
    // Through the portal: the next act's first area, its tiles already in.
    await g.setArea('rocky-waste');
    g.render(...view);
    await tick();
    expect(shows(g, areas['rocky-waste'])).toBe(true);
    expect(areas['blood-moor'].textures[0].destroy).toHaveBeenCalled();
  });

  test('a blend that has closed in past the screen lays the next area before the last one goes', async () => {
    const { ground: g, areas } = ground();
    await g.setArea('blood-moor');
    g.preload('rocky-waste');
    g.render(...view);
    // The border closes in on the hero far off, then past the screen: the next area is the floor.
    g.blendTo('rocky-waste', { x: -1e5, y: 0, halfW: 640, halfH: 360, radius: 1e6 });
    g.render(...view);
    g.finishBlend();
    g.render(...view);
    await tick();
    expect(shows(g, areas['rocky-waste'])).toBe(true);
    expect(areas['blood-moor'].textures[0].destroy).toHaveBeenCalled();
  });
});
