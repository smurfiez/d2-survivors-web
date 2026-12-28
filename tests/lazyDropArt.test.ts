// The gear's drop animations are decoded when something of them drops, not at boot (HOR-1303): on a report's device every
// base's and unique's, decoded as the game loaded, held 173 MB of bitmaps all run. A drop tumbles on a stand-in until
// its sheet is decoded and lands when it always did; the sheet goes once nothing on the floor shows it, a few kept.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { dropLook, KEEP_SHEETS, loadItemArt, sheetDecoder, type ItemArt } from '../src/game/itemArt.ts';
import { layItem, updatePickups } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Anim, SheetInfo } from '../src/game/sprites.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// The floor pickups and the objects are decoded up front, as before: counted here.
const loadAnim = vi.hoisted(() => vi.fn());
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/game/sprites.ts')>()), loadAnim }));
// A floor label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: () => new Sprite(Texture.WHITE),
}));

const DT = 1 / 60;
const tick = () => new Promise((r) => setTimeout(r, 0));
const FRAMES = 17;

const sheet = (file: string): SheetInfo & { restTop: number } => ({ file, directions: 1, framesPerDirection: FRAMES, frameWidth: 20, frameHeight: 100, originX: 10, originY: 90, restTop: -8 });

const frames = (n: number) => [Array.from({ length: n }, () => new Texture({ source: Texture.WHITE.source }))];

/** Decodes as the game would, but each sheet waits for `finish` and its frees are counted. */
function decoder() {
  const pending = new Map<string, () => void>();
  const freed: string[] = [];
  const decoded: string[] = [];
  vi.spyOn(sheetDecoder, 'decode').mockImplementation(
    (info) =>
      new Promise((resolve) => {
        decoded.push(info.file);
        pending.set(info.file, () => {
          const anim: Anim = { frames: frames(info.framesPerDirection), directions: 1, framesPerDirection: info.framesPerDirection, anchorX: 0.5, anchorY: 0.9 };
          resolve({ anim, free: () => freed.push(info.file) });
        });
      }),
  );
  // Its file comes first (fetched at boot, here at the drop): the decode is asked for a few ticks after the drop.
  const finish = async (file: string) => {
    for (let i = 0; i < 20 && !pending.has(file); i++) await tick();
    pending.get(file)!();
    pending.delete(file);
    await tick();
  };
  return { decoded, freed, finish };
}

/** Gear art as dropLook sees it: every base a sheet still to decode. */
function lazyArt(bases: string[]): ItemArt {
  const flippies = Object.fromEntries(bases.map((base) => [base, { sheet: sheet(`items/${base}.png`), restTop: -8 }]));
  return { icons: {}, uniqueIcons: {}, flippies, uniqueFlippies: {}, pickups: {}, pickupIcons: {}, gems: [], objects: {} };
}

function makeWorld(items: ItemArt) {
  return {
    difficulty: 'normal',
    time: 0,
    act: 0,
    player: newPlayer('sorceress', {} as HeroView),
    pickups: [],
    gemCount: 0,
    events: [],
    carry: () => true,
    layer: new Container(),
    art: { gems: [], pickups: { item: new Texture({ source: Texture.WHITE.source }) }, items, anims: {}, missiles: {} },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

let ids = 0;
const gear = (base: string) => ({ id: `lazy${ids++}`, base, type: 'sword', rarity: 'magic', name: `${base} of Test`, level: 3, mods: [] }) as unknown as Item;

/** Plays the floor for `seconds`, the hero standing far off. */
function play(world: World, seconds: number) {
  world.player.x = 5000;
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    updatePickups(world, DT);
  }
}

describe("the gear's drop animations decode as they drop (HOR-1303)", () => {
  test('the game loads with none of them decoded, their files fetched; the floor pickups and the objects decode up front', async () => {
    const manifest = {
      bases: { Cap: { inv: [], flippy: sheet('items/flpcap.png') }, 'Short Sword': { inv: [], flippy: sheet('items/flpssd.png') } },
      uniques: { Gull: { inv: [], flippy: sheet('items/flpgull.png') } },
      pickups: { gold: { inv: [], flippy: sheet('items/flpgld.png') } },
      gems: [],
      objects: { barrel: { NU: sheet('items/barrel-NU.png') } },
    };
    const fetched: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return url.includes('items.json') ? new Response(JSON.stringify(manifest)) : new Response(new Blob([new Uint8Array(8)]));
    });
    loadAnim.mockImplementation(async (info: SheetInfo) => ({ frames: frames(info.framesPerDirection), directions: 1, framesPerDirection: info.framesPerDirection, anchorX: 0.5, anchorY: 0.9 }));
    const decode = vi.spyOn(sheetDecoder, 'decode');
    const art = (await loadItemArt('items.json'))!;
    expect(loadAnim.mock.calls.map(([info]) => (info as SheetInfo).file).sort()).toEqual(['items/barrel-NU.png', 'items/flpgld.png']);
    expect(decode).not.toHaveBeenCalled();
    expect(art.flippies.Cap).toEqual({ sheet: expect.objectContaining({ file: 'items/flpcap.png' }), restTop: -8 });
    expect('anim' in art.uniqueFlippies.Gull).toBe(false);
    expect(art.pickups.gold?.anim.framesPerDirection).toBe(FRAMES);
    for (const file of ['flpcap', 'flpssd', 'flpgull']) expect(fetched.some((url) => url.includes(file))).toBe(true);
  });

  test('a drop tumbles on a stand-in while its sheet decodes, then shows the frame it reached, and lands when it always did', async () => {
    vi.stubGlobal('fetch', async () => new Response(new Blob([new Uint8Array(8)])));
    const { decoded, finish } = decoder();
    const world = makeWorld(lazyArt(['Tumbler']));
    layItem(world, gear('Tumbler'), 0, 0);
    const [p] = world.pickups;
    for (let i = 0; i < 20 && !decoded.length; i++) await tick();
    expect(decoded).toEqual(['items/Tumbler.png']);
    // The sheet's anchor from the start; nothing drawn yet.
    expect(p.sprite.anchor.y).toBeCloseTo(0.9);
    expect(p.sprite.texture).toBe(Texture.EMPTY);
    play(world, 0.1);
    expect(p.sprite.texture).toBe(Texture.EMPTY);
    await finish('items/Tumbler.png');
    play(world, DT);
    // The frame it has reached at 25 frames a second (0.1 s in: the third).
    expect(p.flippy!.anim.frames[0].indexOf(p.sprite.texture)).toBe(Math.floor(world.time * 25));
    expect(Math.floor(world.time * 25)).toBeGreaterThanOrEqual(2);
    // It lands after its 17 frames, as a decoded one does, and lies on its last.
    while (p.flippy) play(world, DT);
    expect(world.time).toBeCloseTo(FRAMES / 25, 1);
    expect(p.sprite.texture).not.toBe(Texture.EMPTY);
  });

  test('a sheet decoded before the item lands is drawn at once; one that decodes after it lands shows its last frame', async () => {
    vi.stubGlobal('fetch', async () => new Response(new Blob([new Uint8Array(8)])));
    const { decoded, finish } = decoder();
    const world = makeWorld(lazyArt(['Slow', 'Twice']));
    layItem(world, gear('Slow'), 0, 0);
    play(world, 1);
    const slow = world.pickups[0];
    expect(slow.flippy).toBeNull();
    await finish('items/Slow.png');
    expect(slow.sprite.texture).not.toBe(Texture.EMPTY);
    expect(slow.sprite.texture.source).toBe(Texture.WHITE.source);

    // The same base twice: one decode, the second drop drawn from its first frame.
    layItem(world, gear('Twice'), 10, 0);
    await finish('items/Twice.png');
    layItem(world, gear('Twice'), 20, 0);
    expect(decoded.filter((f) => f === 'items/Twice.png')).toHaveLength(1);
    expect(world.pickups[2].sprite.texture).not.toBe(Texture.EMPTY);
  });

  test('a sheet stays while an item on the floor shows it, and goes once none does, the latest few kept', async () => {
    vi.stubGlobal('fetch', async () => new Response(new Blob([new Uint8Array(8)])));
    const { freed, finish } = decoder();
    const bases = Array.from({ length: KEEP_SHEETS + 4 }, (_, i) => `Kept${i}`);
    const world = makeWorld(lazyArt(['Lying', ...bases]));
    layItem(world, gear('Lying'), 0, 0);
    await finish('items/Lying.png');
    for (const base of bases) {
      layItem(world, gear(base), 10, 0);
      await finish(`items/${base}.png`);
    }
    play(world, 3);
    // All of them on the floor: none let go.
    expect(freed).toEqual([]);
    // Taken, all but the first: the oldest go, the latest KEEP_SHEETS stay, and the one still lying stays.
    for (const p of world.pickups.slice(1)) {
      p.dead = true;
      p.sprite.destroy();
    }
    play(world, 3);
    expect(freed.sort()).toEqual(['items/Kept0.png', 'items/Kept1.png', 'items/Kept2.png', 'items/Kept3.png']);
    // Dropped again, a sheet let go is decoded again.
    const look = dropLook(world.art.items, gear('Kept0'));
    expect(look?.coming).not.toBeNull();
  });

  test('in a browser the file is a loaded image, cut at the drop: the item is drawn from its first frame, decoded as the GPU takes it', async () => {
    const image = { width: 340, height: 100 } as HTMLImageElement;
    const load = vi.spyOn(sheetDecoder, 'load').mockResolvedValue(image);
    const cut = vi.spyOn(sheetDecoder, 'cut').mockImplementation((info) => ({
      anim: { frames: frames(info.framesPerDirection), directions: 1, framesPerDirection: info.framesPerDirection, anchorX: 0.5, anchorY: 0.9 },
      free: () => {},
    }));
    const decode = vi.spyOn(sheetDecoder, 'decode');
    const manifest = { bases: { Axe: { inv: [], flippy: sheet('items/flpaxe.png') } }, uniques: {}, pickups: {}, gems: [], objects: {} };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(manifest)));
    const art = (await loadItemArt('items.json'))!;
    expect(load).toHaveBeenCalledWith(expect.stringContaining('items/flpaxe.png'));
    expect(cut).not.toHaveBeenCalled();
    const world = makeWorld(art);
    layItem(world, gear('Axe'), 0, 0);
    const [p] = world.pickups;
    expect(cut).toHaveBeenCalledWith(expect.objectContaining({ file: 'items/flpaxe.png' }), image);
    expect(decode).not.toHaveBeenCalled();
    expect(p.sprite.texture).toBe(p.flippy!.anim.frames[0][0]);
    expect(p.sprite.texture).not.toBe(Texture.EMPTY);
  });

  test("a sheet that won't decode leaves the placeholder, in the item's colour", async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    const world = makeWorld(lazyArt(['Missing']));
    layItem(world, gear('Missing'), 0, 0);
    const [p] = world.pickups;
    await tick();
    await tick();
    expect(p.sprite.texture).toBe(world.art.pickups.item);
    expect(p.sprite.tint).not.toBe(0xffffff);
    play(world, 1);
    expect(p.flippy).toBeNull();
    expect(p.sprite.texture).toBe(world.art.pickups.item);
  });
});
