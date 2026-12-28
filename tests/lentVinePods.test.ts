// HOR-3154 (and HOR-3218, HOR-3258, HOR-3390): Carrion Wind's Poison Creeper on another class's hero showed as a black
// square, with Pixi's "Cannot read properties of null (reading 'addressModeU')". The creeper wears the Druid's vine
// pods (druid.ts vineLook), which the class art bank keeps while a creeper stands by asking the class's `drawing`, but
// only the hero's own class's: with the ring taken off, an Amazon's bank let the pods go one by one as nothing showed
// each, the creeper still on the field, and its next mode drew a freed texture. Now the bank asks every class it lent.
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { minionsOf, spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import type { World } from '../src/game/types.ts';
import type { Art } from '../src/game/art.ts';
import { ClassArtBank } from '../src/game/classes/art.ts';
import { amazon } from '../src/game/classes/amazon.ts';
import { druid } from '../src/game/classes/druid.ts';

const PODS = ['vine beast walk 1', 'vine beast neutral', 'vine beast attack', 'vine beast death'];
const POD = { file: 'sprites/missiles/pod.png', directions: 1, framesPerDirection: 1, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8, fps: 25, classes: ['druid'] };

describe("a creeper the gear raised keeps its pods once the gear comes off (HOR-3154)", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("an Amazon's Carrion Wind creeper: its pods stay while it stands, then go", async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('missiles.json')) return { ok: true, json: async () => Object.fromEntries(PODS.map((name) => [name, POD])) };
      if (url.endsWith('.json')) return { ok: true, json: async () => ({}) };
      return { ok: true, body: null, blob: async () => new Blob([url]), headers: new Headers() };
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close() {} }));
    const art = { missiles: {}, summons: {}, projectiles: { default: Texture.EMPTY } } as unknown as Art;
    const bank = new ClassArtBank(art, { wantsMissile: () => false });
    await bank.start(amazon, []);
    // Carrion Wind worn: its Poison Creeper (the Druid's Plague Poppy) lends the pods.
    bank.borrow([[druid, 'plaguePoppy']], []);
    await vi.waitFor(() => {
      for (const pod of PODS) expect(art.missiles[pod]).toBeDefined();
    });

    const world = { time: 0, stage: new Container(), layer: new Container(), art, player: { x: 0, y: 0, radius: 10 } } as unknown as World;
    const def: MinionDef = { group: 'creeper', anims: null, life: 10, speed: 0, radius: 8, damage: 1, attackRate: 1, reach: 20 };
    const creeper = spawnMinion(world, def, 0, 0);
    // The ring taken off, the creeper it raised still out.
    bank.borrow([], []);
    await vi.waitFor(() => expect(bank.lentReady('plaguePoppy')).toBe(false));
    bank.keep([], world, 0);
    for (const pod of PODS) expect(art.missiles[pod]).toBeDefined();
    world.time += 30;
    bank.collect(world, true);
    for (const pod of PODS) expect(art.missiles[pod]).toBeDefined();

    // Once it's gone, so are they.
    creeper.dead = true;
    creeper.life = 0;
    updateMinions(world, 0.05);
    expect(minionsOf(world, 'creeper', true)).toHaveLength(0);
    bank.collect(world, true);
    for (const pod of PODS) expect(art.missiles[pod]).toBeUndefined();
  });
});
