// An act's scenery art (its lights and shrines) goes UNLOAD_DELAY seconds after the run moves on from it, once nothing
// left behind still draws it. Only the latest act's unload runs (HOR-522): Act V left within the delay, as Baal falls at
// once and the run goes on into the next difficulty's Act I, had its unload free Act I's art under its shrines.
import { Container, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { runTimers } from '../src/game/effects.ts';
import { Scenery, type SceneryAssets } from '../src/game/scenery.ts';
import type { World } from '../src/game/types.ts';
import type { WellArt } from '../src/game/wells.ts';

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Scenery whose acts 1, 2 and 5 have their art in, each one texture whose destroy is watched. */
function scenery() {
  const textures = new Map<number, { destroy: ReturnType<typeof vi.fn> }>();
  const acts = new Map<number, Promise<{ lights: []; shrines: []; textures: Texture[] } | null>>();
  const manifest: Record<string, { pages: string[]; lights: []; shrines: [] }> = {};
  for (const act of [1, 2, 5]) {
    const texture = { destroy: vi.fn() };
    textures.set(act, texture);
    acts.set(act, Promise.resolve({ lights: [], shrines: [], textures: [texture as unknown as Texture] }));
    manifest[act] = { pages: [`scenery/act${act}-0.png`], lights: [], shrines: [] };
  }
  const assets = { manifest: { gap: 0, acts: manifest, sets: {}, shrineTypes: {} }, sounds: {}, acts, sets: new Map(), ready: new Map() };
  const world = { act: 4, time: 0, timers: [], element: null, source: null } as unknown as World;
  return { scenery: new Scenery(assets as unknown as SceneryAssets), assets: assets as unknown as SceneryAssets, world, textures };
}

/** Moves the world's clock on to `time` and runs what's due. */
async function at(world: World, time: number) {
  world.time = time;
  runTimers(world);
  await tick();
}

describe("an act's scenery art going once the run has moved on", () => {
  test('Act V left at once for the next difficulty\'s Act I: its unload keeps the art of the act in play', async () => {
    const { scenery: s, assets, world, textures } = scenery();
    await s.setAct(world, null);
    await at(world, 2);
    // Baal falls 2 s into Act V; on into Nightmare's Act I.
    world.act = 0;
    await s.setAct(world, null);
    // Act V's unload is due now: Act I's lights and shrines are on the field, drawing its art.
    await at(world, 6.5);
    expect(textures.get(1)!.destroy).not.toHaveBeenCalled();
    expect(textures.get(2)!.destroy).not.toHaveBeenCalled();
    expect(assets.acts.has(1)).toBe(true);
    // Act I's own, UNLOAD_DELAY on from its coming: Act V's art goes, Act I's and the next act's stay.
    await at(world, 8.5);
    expect(textures.get(5)!.destroy).toHaveBeenCalled();
    expect(assets.acts.has(5)).toBe(false);
    expect(textures.get(1)!.destroy).not.toHaveBeenCalled();
    expect([...assets.acts.keys()].sort()).toEqual([1, 2]);
  });

  test('an act played past the delay frees the acts before it', async () => {
    const { scenery: s, assets, world, textures } = scenery();
    world.act = 0;
    await s.setAct(world, null);
    await at(world, 7);
    // Act I keeps its own art and the next act's, and lets Act V's go.
    expect(textures.get(5)!.destroy).toHaveBeenCalled();
    expect(textures.get(1)!.destroy).not.toHaveBeenCalled();
    expect(assets.acts.has(1) && assets.acts.has(2)).toBe(true);
  });

  test("CONTINUE into Act V: Act I's art landing after the run's reset doesn't stand in for Act V's (HOR-523)", async () => {
    const { scenery: s, assets, world, textures } = scenery();
    // Act I's art had been let go: the run's reset asks for it again, and it takes a while to come.
    let land!: (art: unknown) => void;
    (assets.acts as Map<number, Promise<unknown>>).set(1, new Promise((resolve) => (land = resolve)));
    world.act = 0;
    const reset = s.setAct(world, null);
    // CONTINUE puts the world in the saved act at once (resume.ts restoreRun), Act V's art already in.
    world.act = 4;
    await s.setAct(world, null);
    const actFive = (s as unknown as { art: unknown }).art;
    expect(actFive).not.toBeNull();
    land({ lights: [], shrines: [], textures: [textures.get(1)] });
    await reset;
    expect((s as unknown as { art: unknown }).art).toBe(actFive);
    // Act V's unload frees Act I's art: nothing of it is drawn.
    await at(world, 7);
    expect(textures.get(1)!.destroy).toHaveBeenCalled();
    expect(textures.get(5)!.destroy).not.toHaveBeenCalled();
  });
});

describe("an area's set art going once the run has moved on", () => {
  test('a well left behind in the last area holds its set till it goes (HOR-5051)', async () => {
    const { scenery: s, assets, world } = scenery();
    const look = () => ({ frames: [Texture.EMPTY], anchorX: 0.5, anchorY: 1, width: 102, height: 63, fps: 0, glow: null, light: null });
    const art: WellArt = { modes: { NU: look(), OP: look(), ON: look() }, block: 38, chance: 1 };
    const page = { destroy: vi.fn() };
    const jungle = { well: art, rooms: [], textures: [page as unknown as Texture] };
    (assets.sets as Map<string, Promise<unknown>>).set('jungle', Promise.resolve(jungle));
    (assets.ready as Map<string, unknown>).set('jungle', jungle);
    (assets.manifest.sets as Record<string, unknown>)['jungle'] = { pages: ['scenery/jungle-0.png'] };
    Object.assign(world, { layer: new Container() });
    // A jungle well stands behind her; she has walked on into the marsh.
    (s.wells as unknown as { add(w: World, a: WellArt, at: { x: number; y: number }): void }).add(world, art, { x: 900, y: 0 });
    const inner = s as unknown as { world: World; setName: string; scheduleUnload(w: World): void };
    inner.world = world;
    inner.setName = 'marsh';
    inner.scheduleUnload(world);
    await at(world, 7);
    expect(assets.ready.has('jungle')).toBe(true);
    expect(page.destroy).not.toHaveBeenCalled();
    // Once it's gone (she walked FORGET away), the jungle's pages go on the next look.
    s.wells.clear();
    await at(world, 14);
    expect(assets.ready.has('jungle')).toBe(false);
    expect(page.destroy).toHaveBeenCalled();
  });
});
