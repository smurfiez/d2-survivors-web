// A preset room's art is let go only once none of its pieces is on the field (HOR-523). When a blend reached a plot
// whose next room was still loading, the plot kept the last set's room on screen, unmarked as near: ROOM_KEEP later
// dropFarRooms freed that room's art under its pieces, and once the blend finished the set's own unload did the same.
// Pixi failed a frame on them ("Cannot read properties of null (reading 'addressModeU')") and drew them as black boxes.
import { Container, Sprite, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { runTimers } from '../src/game/effects.ts';
import { Scenery, type SceneryAssets } from '../src/game/scenery.ts';
import type { World } from '../src/game/types.ts';

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A set whose every plot holds its one room (a wall piece); `loaded` false leaves the room loading for good. */
function set(seed: number, loaded: boolean) {
  const texture = new Texture();
  vi.spyOn(texture, 'destroy');
  const prop = { frames: [texture], anchorX: 0.5, anchorY: 1, width: 80, height: 80, fps: 0, glow: null, light: null };
  const def = { width: 4, height: 4, weight: 1, pages: [`scenery/room${seed}.png`], pieces: [] };
  const room = {
    def,
    pieces: loaded ? [{ layer: 'wall', x: 0, y: 0, prop }] : null,
    textures: loaded ? [texture] : [],
    loading: loaded ? null : new Promise<void>(() => {}),
    dropped: false,
    used: 0,
  };
  const art = { seed, density: 0, kinds: [], cumulative: [], plan: { chance: 1, seed, rooms: [def] }, rooms: [room], textures: [] };
  return { art, texture };
}

function scenery() {
  const a = set(11, true);
  const b = set(29, false);
  const manifest = { gap: 0, acts: {}, sets: { a: { pages: ['scenery/a.png'] }, b: { pages: ['scenery/b.png'] } }, shrineTypes: {} };
  const assets = {
    manifest,
    sounds: {},
    acts: new Map(),
    sets: new Map([
      ['a', Promise.resolve(a.art)],
      ['b', Promise.resolve(b.art)],
    ]),
    ready: new Map([
      ['a', a.art],
      ['b', b.art],
    ]),
  } as unknown as SceneryAssets;
  // Far from the run's start (no room lies there), in the middle of plot (2, 2).
  const world = {
    act: 0,
    time: 0,
    timers: [],
    element: null,
    source: null,
    enemies: [],
    corpses: [],
    player: { x: 0, y: 4000, radius: 10, facingX: 0, facingY: 1 },
    view: { halfW: 640, halfH: 360 },
    layer: new Container(),
  } as unknown as World;
  return { scenery: new Scenery(assets), assets, world, a, b };
}

/** Whether a sprite on the field draws `texture`. */
const drawn = (world: World, texture: Texture) => world.layer.children.some((c) => c instanceof Sprite && !c.destroyed && c.texture === texture);

/** Plays a frame at world time `time` (its timers run), the hero moved by `dx`. */
async function at(s: Scenery, world: World, time: number, dx = 0) {
  world.time = time;
  world.player.x += dx;
  runTimers(world);
  s.update(world, 0.016);
  await tick();
}

/** Every cell anywhere lies past this border: the next set's ground throughout. */
const everywhere = { x: 0, y: 4000, halfW: 0, halfH: 0, radius: -1e6 };

describe("a preset room's art while a blend brings the next set's in", () => {
  test("the last set's room stays while the plot still shows it, the next set's room still loading", async () => {
    const { scenery: s, world, a } = scenery();
    await s.setAct(world, 'a');
    await at(s, world, 0);
    expect(drawn(world, a.texture)).toBe(true);
    // The border reaches the plot: its next room is still loading, so the last one's pieces stay.
    s.preload('b');
    s.blendTo('b', everywhere);
    await at(s, world, 1);
    // Well past ROOM_KEEP, the hero having moved (the layout runs again, and with it dropFarRooms).
    await at(s, world, 20, 160);
    expect(drawn(world, a.texture)).toBe(true);
    expect(a.texture.destroy).not.toHaveBeenCalled();
  });

  test("the blend done, the last set's unload waits for its room to leave the field, then frees it", async () => {
    const { scenery: s, assets, world, a } = scenery();
    await s.setAct(world, 'a');
    await at(s, world, 0);
    s.preload('b');
    s.blendTo('b', everywhere);
    await at(s, world, 1);
    s.finishBlend();
    // UNLOAD_DELAY on: set a isn't kept any more, but its room still stands where b's hasn't come.
    await at(s, world, 8);
    expect(drawn(world, a.texture)).toBe(true);
    expect(a.texture.destroy).not.toHaveBeenCalled();
    expect(assets.sets.has('a')).toBe(true);
    // The hero walks far off: the plot leaves the window and its pieces go, then the set and its room do.
    await at(s, world, 9, 20_000);
    expect(drawn(world, a.texture)).toBe(false);
    await at(s, world, 16);
    expect(assets.sets.has('a')).toBe(false);
    expect(a.texture.destroy).toHaveBeenCalled();
  });
});
