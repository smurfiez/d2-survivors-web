// HOR-9137: an Assassin who raised a Grizzly from Beast and an Iron Golem from Metalgrid on her swap weapon, then swapped
// back, kept their portraits, but the two weren't seen in play. What another class's gear raised fights on once the
// gear's off (HOR-7679), but the class art bank let its art go once the gear no longer lent it, the summon still out:
// in an online run (lockstep) a summon's look draws from the bank's art each frame (art.ts summonLook), so it drew
// blank frames for the rest of its life. The bank now keeps a summon's art while one stands that draws it.
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { minionsOf, spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import type { World } from '../src/game/types.ts';
import type { Art } from '../src/game/art.ts';
import { classManifest, ClassArtBank, summonLook } from '../src/game/classes/art.ts';
import { assassin } from '../src/game/classes/assassin.ts';
import { druid } from '../src/game/classes/druid.ts';
import { timeLockstep } from '../src/game/timings.ts';

const SHEET = { file: 'sprites/classes/grizzly.png', directions: 1, framesPerDirection: 1, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8 };
const UNITS = ['grizzly', 'direWolf', 'spiritWolf', 'raven'];
const CLASSES = Object.fromEntries(UNITS.map((unit) => [unit, { NU: { ...SHEET, file: `sprites/classes/${unit}.png` } }]));

describe("a summon another class's gear raised stays drawn once the gear comes off (HOR-9137)", () => {
  afterEach(() => {
    timeLockstep(false);
    vi.unstubAllGlobals();
  });

  test("an Assassin's Grizzly from Beast on her swap weapon, online: its art stays while it stands, then goes", async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const body = url.endsWith('classes.json') ? JSON.stringify(CLASSES) : url.endsWith('.json') ? '{}' : url;
      return { ok: true, body: null, blob: async () => new Blob([body]), json: async () => JSON.parse(body), headers: new Headers() };
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close() {} }));
    await classManifest();
    timeLockstep(true);
    const art = { missiles: {}, summons: {}, projectiles: { default: Texture.EMPTY } } as unknown as Art;
    const bank = new ClassArtBank(art, { wantsMissile: () => false });
    await bank.start(assassin, []);
    // Beast on the swap weapon: its Summon Grizzly lends the Druid's pack.
    bank.borrow([[druid, 'summonGrizzly']], []);
    await vi.waitFor(() => expect(art.summons.grizzly).toBeDefined());

    const world = { time: 0, stage: new Container(), layer: new Container(), art, player: { x: 0, y: 0, radius: 10 } } as unknown as World;
    const def: MinionDef = { group: 'grizzly', anims: summonLook(world, 'grizzly'), life: 10, speed: 0, radius: 8, damage: 1, attackRate: 1, reach: 20, sound: 'grizzly' };
    const grizzly = spawnMinion(world, def, 0, 0);
    const drawn = grizzly.def.anims!.NU!.frames[0][0];
    expect(drawn).not.toBe(Texture.EMPTY);

    // Swapped back to her main weapon, the Grizzly still out.
    bank.borrow([], []);
    await vi.waitFor(() => expect(bank.lentReady('summonGrizzly')).toBe(false));
    bank.keep([], world, 0);
    world.time += 30;
    bank.collect(world, true);
    expect(art.summons.grizzly).toBeDefined();
    expect(grizzly.def.anims!.NU!.frames[0][0]).toBe(drawn);

    // Once it's gone, so is its art.
    grizzly.dead = true;
    grizzly.life = 0;
    updateMinions(world, 0.05);
    expect(minionsOf(world, 'grizzly', true)).toHaveLength(0);
    bank.collect(world, true);
    expect(art.summons.grizzly).toBeUndefined();
  });
});
