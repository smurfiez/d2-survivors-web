// A fallen body of a look the field has let go lies as a still of the one frame it shows (HOR-367): the same pixels
// copied off its atlas page, so its look's whole death (every direction's every frame) can go while it lies.
import { Container, Sprite } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { PackedSheet } from '../src/game/catalog.ts';
import { updateCorpses } from '../src/game/effects.ts';
import { packedPageBytes } from '../src/game/sprites.ts';
import type { Corpse, World } from '../src/game/types.ts';

vi.mock('../src/game/bestiary.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/bestiary.ts')>()),
  monsterData: () => ({ index: { fallen1: { DT: 1e6, WL: 1e6, DD: 1e3 } }, missiles: {} }),
}));

const { MonsterBank, emptyDemand } = await import('../src/game/monsterBank.ts');

/** Its death: two directions of three frames on one 16×16 page; the last of direction 1 is 3×5 at (10, 4). */
const death: PackedSheet = {
  pages: ['sprites/monsters/fallen1-DT-0.png'],
  directions: 2,
  framesPerDirection: 3,
  frameWidth: 8,
  frameHeight: 8,
  originX: 4,
  originY: 7,
  frames: [0, 0, 0, 4, 4, 1, 1, 0, 4, 0, 4, 4, 1, 1, 0, 8, 0, 4, 4, 1, 1, 0, 0, 8, 4, 4, 1, 1, 0, 4, 8, 4, 4, 1, 1, 0, 10, 4, 3, 5, 2, 1],
  fps: 10,
};
const walk: PackedSheet = { ...death, pages: ['sprites/monsters/fallen1-WL-0.png'], directions: 1, frames: death.frames.slice(0, 21) };
/** The body it leaves lying (DD, HOR-3018): one frame a direction, on a page of its own. */
const lying: PackedSheet = { ...death, pages: ['sprites/monsters/fallen1-DD-0.png'], framesPerDirection: 1, frames: [0, 0, 0, 4, 4, 1, 1, 0, 4, 0, 4, 4, 1, 1] };

class Bitmap {
  width: number;
  height: number;
  closed = false;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  close() {
    this.closed = true;
  }
}

function serve() {
  const files: Record<string, BlobPart> = {
    'fallen1.json': JSON.stringify({ DT: death, WL: walk, DD: lying }),
    'fallen1-DD-0.png': new Uint8Array([8, 8, 3]),
    'fallen1-DT-0.png': new Uint8Array([16, 16, 1]),
    'fallen1-WL-0.png': new Uint8Array([16, 16, 2]),
  };
  vi.stubGlobal('fetch', async (url: string) => {
    const name = Object.keys(files).find((key) => url.endsWith(key));
    return name ? new Response(new Blob([files[name]])) : new Response(null, { status: 404 });
  });
  vi.stubGlobal('ImageBitmap', Bitmap);
  const crops: unknown[][] = [];
  vi.stubGlobal('createImageBitmap', async (from: Blob | Bitmap, ...rect: number[]) => {
    if (from instanceof Bitmap) {
      crops.push([from, ...rect]);
      return new Bitmap(rect[2], rect[3]);
    }
    const [width, height] = new Uint8Array(await from.arrayBuffer());
    return new Bitmap(width, height);
  });
  return crops;
}

function world(corpse: Corpse) {
  const layer = new Container();
  layer.addChild(corpse.sprite);
  return { time: 1, act: 1, player: { x: 0, y: 0 }, view: { halfW: 400, halfH: 300 }, enemies: [], corpses: [corpse], hostiles: [], missiles: [], layer } as unknown as World;
}

describe('a fallen body of a dropped look', () => {
  test('lies as a still of its last frame, and its look goes', async () => {
    const crops = serve();
    const bank = new MonsterBank({ missiles: {} } as never);
    const demand = emptyDemand();
    demand.looks.set('fallen1', new Set(['DT', 'WL']));
    bank.request(demand);
    await vi.waitFor(() => expect(bank.anims('fallen1')).not.toBeNull());
    const dt = bank.anims('fallen1')!.DT!;
    const page = dt.frames[1][2].source.resource as Bitmap;
    const corpse: Corpse = { anim: dt, direction: 1, time: 0, dead: false, floor: true, sprite: new Sprite(dt.frames[1][0]) };
    const w = world(corpse);

    // The field moves on while it falls: it keeps its death, and nothing is cut yet.
    bank.request(emptyDemand());
    bank.collect(w);
    expect(crops).toHaveLength(0);
    expect(corpse.anim).toBe(dt);
    expect(page.closed).toBe(false);

    // It has fallen: its last frame is copied off the page, the same rectangle in the same cell.
    corpse.sprite.texture = dt.frames[1][2];
    bank.collect(w);
    await vi.waitFor(() => expect(corpse.anim).not.toBe(dt));
    expect(crops).toEqual([[page, 10, 4, 3, 5]]);
    const still = corpse.anim;
    const frame = still.frames[1][2];
    expect(corpse.sprite.texture).toBe(frame);
    expect(still.frames.flat().every((f) => f === frame)).toBe(true);
    expect([still.directions, still.framesPerDirection, still.fps, still.anchorX, still.anchorY]).toEqual([2, 3, 10, 0.5, 7 / 8]);
    expect(frame.orig).toEqual(dt.frames[1][2].orig);
    expect(frame.trim).toEqual(dt.frames[1][2].trim);
    expect([frame.frame.x, frame.frame.y, frame.frame.width, frame.frame.height]).toEqual([0, 0, 3, 5]);

    // Nothing draws its death now: it goes, and the look with it.
    w.time = 2;
    bank.collect(w);
    await vi.waitFor(() => expect(page.closed).toBe(true));
    expect(packedPageBytes()).toBe(3 * 5 * 4);

    // Once the body is gone, so is its still.
    corpse.dead = true;
    corpse.sprite.destroy();
    w.time = 3;
    bank.collect(w);
    await vi.waitFor(() => expect(packedPageBytes()).toBe(0));
  });

  test('a body that will lie in DD keeps it while its death plays, then lies in it and lets its death go (HOR-3018)', async () => {
    serve();
    const bank = new MonsterBank({ missiles: {} } as never);
    const demand = emptyDemand();
    demand.looks.set('fallen1', new Set(['DT', 'WL', 'DD']));
    bank.request(demand);
    await vi.waitFor(() => expect(bank.anims('fallen1')?.DD).toBeDefined());
    const { DT: dt, DD: dd } = bank.anims('fallen1')!;
    const deathPage = dt!.frames[0][0].source.resource as Bitmap;
    const ddPage = dd!.frames[0][0].source.resource as Bitmap;
    const corpse: Corpse = { anim: dt!, lying: dd, direction: 1, time: 0, dead: false, floor: true, sprite: new Sprite(dt!.frames[1][0]) };
    const w = world(corpse);

    // The field moves on while it falls: the DD it will lie in stays with its death (the smoke gate caught a body
    // drawing a DD the bank had let go of).
    bank.request(emptyDemand());
    bank.collect(w);
    w.time = 2;
    bank.collect(w);
    await Promise.resolve();
    expect(ddPage.closed).toBe(false);

    // Its death has played: it lies in DD, which is its animation now, and its death goes.
    updateCorpses(w, 1);
    expect(corpse.anim).toBe(dd);
    expect(corpse.lying).toBeUndefined();
    expect(corpse.sprite.texture).toBe(dd!.frames[1][0]);
    w.time = 3;
    bank.collect(w);
    await vi.waitFor(() => expect(deathPage.closed).toBe(true));
    expect(corpse.sprite.destroyed).toBe(false);
  });

  test('a body of a look the field still wears keeps its death', async () => {
    const crops = serve();
    const bank = new MonsterBank({ missiles: {} } as never);
    const demand = emptyDemand();
    demand.looks.set('fallen1', new Set(['DT', 'WL']));
    bank.request(demand);
    await vi.waitFor(() => expect(bank.anims('fallen1')).not.toBeNull());
    const dt = bank.anims('fallen1')!.DT!;
    const corpse: Corpse = { anim: dt, direction: 0, time: 5, dead: false, floor: true, sprite: new Sprite(dt.frames[0][2]) };
    bank.collect(world(corpse));
    await Promise.resolve();
    expect(crops).toHaveLength(0);
    expect(corpse.anim).toBe(dt);
  });

});
