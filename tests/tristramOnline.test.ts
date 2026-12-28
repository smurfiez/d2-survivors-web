// Tristram's map in an online run (HOR-8071): laid from tristram.json's numbers whatever its pictures do, as the
// scenery's are (scenery.ts SceneryAssets.lockstep). The travel into it waited for its art 30 s at most of real time,
// and a page that was late or failed left it on Act I's grass: no walls, the hero not at its way in, no map picked (a
// draw of the run's numbers). The replay always lays it, so a player's honest run (16 Nov) parted from its
// replay at Tristram's first checkpoint; with the map not laid the replay agreed on every act.
import { Sprite, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { SimRandom } from '../src/game/simRandom.ts';
import type { World } from '../src/game/types.ts';

// A label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
/** Each page's load, as the test has it go: in, failed, or never. */
let page: () => Promise<Texture> = () => Promise.resolve(Texture.WHITE);
vi.mock('../src/game/ground.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/ground.ts')>()),
  loadPage: () => page(),
  unloadPages: () => Promise.resolve(),
}));
const { loadTristram, tristramForTravel, TristramView, unloadTristram } = await import('../src/game/tristramView.ts');

/** A 4-cell map, open but for a wall along its top row, its way in at its middle: two files, so a visit picks one. */
const sheet = { page: 0, x: 0, y: 0, frameWidth: 160, frameHeight: 80, frames: 2, columns: 2, originX: 80, originY: 40, fps: 10 };
const map = (file: string) => {
  const w = 4 * 5;
  const blocked = new Uint8Array(Math.ceil((w * w) / 8));
  for (let sx = 0; sx < w; sx++) blocked[sx >> 3] |= 1 << (sx & 7);
  return {
    file,
    width: 4,
    height: 4,
    pieces: [{ layer: 'wall', x: 0, y: 40, sheet: 0 }],
    blocked: Buffer.from(blocked).toString('base64'),
    objects: [{ kind: 'fire', x: 80, y: 80, sheet: 0 }],
    gibbet: { x: 40, y: 120 },
    entry: { x: 0, y: 160 },
  };
};
const MANIFEST = { gap: 0, pages: ['tristram/page0.png'], sheets: [sheet], maps: [map('a.ds1'), map('b.ds1')] };

beforeEach(() => {
  unloadTristram();
  page = () => Promise.resolve(Texture.WHITE);
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(MANIFEST)));
});

/** A world round a hero, for the map to be laid in. */
function world(): World {
  return { player: { x: 1234, y: -567 }, layer: { addChild: () => undefined } } as unknown as World;
}

/** What of a laid map plays: the file picked, its walls, the hero's way in, its gibbet, and the run's numbers after. */
function played(art: NonNullable<Awaited<ReturnType<typeof loadTristram>>>) {
  const random = new SimRandom(7);
  const view = new TristramView(art, world(), () => random.next());
  const probe = [view.arrival.x, view.arrival.y - 70, view.arrival.x + 400];
  return { file: view.file, arrival: view.arrival, gibbet: view.gibbet, blocked: probe.map((y) => view.walls.blocked(view.arrival.x, y)), next: random.state };
}

describe("Tristram's map in an online run (HOR-8071)", () => {
  test('is laid the same whatever its pages do: in, failed, or still on their way past the travel limit', async () => {
    const laid = await tristramForTravel(true, 50);
    expect(laid).not.toBeNull();
    const whole = played(laid!);
    for (const go of [() => Promise.reject(new Error('404')), () => new Promise<Texture>(() => undefined)]) {
      unloadTristram();
      page = go;
      const art = await tristramForTravel(true, 50);
      expect(art).not.toBeNull();
      expect(played(art!)).toEqual(whole);
    }
  });

  test('its pictures come in under the map laid before them', async () => {
    let land: (t: Texture) => void = () => undefined;
    page = () => new Promise<Texture>((resolve) => (land = resolve));
    const art = (await tristramForTravel(true, 50))!;
    expect(art.looks[0].frames[0]).toBe(Texture.EMPTY);
    const layer: Sprite[] = [];
    const w = { player: { x: 0, y: 0 }, layer: { addChild: (...s: Sprite[]) => void layer.push(...s) } } as unknown as World;
    const view = new TristramView(art, w, () => 0);
    expect(view.file).toBe('a.ds1');
    land(Texture.WHITE);
    await art.ready;
    await Promise.resolve();
    expect(art.looks[0].frames[0]).not.toBe(Texture.EMPTY);
    const drawn = layer.filter((s) => s instanceof Sprite && !s.destroyed);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((s) => s.texture !== Texture.EMPTY)).toBe(true);
  });

  test('offline it still waits for its pictures, and a page that fails leaves Act I’s grass, as before', async () => {
    expect(await tristramForTravel(false, 50)).not.toBeNull();
    unloadTristram();
    page = () => Promise.reject(new Error('404'));
    expect(await tristramForTravel(false, 50)).toBeNull();
    unloadTristram();
    page = () => new Promise<Texture>(() => undefined);
    expect(await tristramForTravel(false, 50)).toBeNull();
  });

  test('no map where tristram.json has none (an extraction from before HOR-2032), online or not', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    expect(await tristramForTravel(true, 50)).toBeNull();
    unloadTristram();
    expect(await tristramForTravel(false, 50)).toBeNull();
  });
});
