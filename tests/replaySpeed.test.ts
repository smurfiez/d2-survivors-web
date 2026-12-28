// HOR-7535: a replay's page leaves out what only the live page needs, and a replay process keeps no page it has played.
// What each cut is and why it can't move what plays: docs/reference/replay.md, "The cost of one replay". Every kept job's
// replay before and after them, the same at every tick in every field: tools/replay/bench.ts --trace --against.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { installEnv, step } from '../tools/harness/headless/env.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("a page's document in Node (env.ts)", () => {
  test('holds nothing of the page before it, and is of no element class, as every page after the first had it', () => {
    installEnv({ root: process.cwd(), url: 'http://localhost/' });
    const g = globalThis as any;
    const first = { HTMLElement: g.HTMLElement, body: g.document.body };
    installEnv({ root: process.cwd(), url: 'http://localhost/' });
    const body = g.document.body;
    // The body took the last page's element class, whose scope held that page's window and every listener on it: a
    // replay process kept each page it played, the whole game, about 35 MB a page.
    expect(Object.getPrototypeOf(body)).not.toBe(first.HTMLElement.prototype);
    expect(Object.getPrototypeOf(body).constructor).not.toBe(first.HTMLElement);
    expect(Object.getPrototypeOf(body)).toBe(Object.getPrototypeOf(first.body));
    for (const el of [body, g.document.head, g.document.documentElement]) {
      expect(el instanceof g.HTMLElement).toBe(false);
      expect(el instanceof first.HTMLElement).toBe(false);
    }
    // What the page makes after it's installed is of its classes, as before.
    expect(g.document.createElement('div') instanceof g.HTMLElement).toBe(true);
    expect(g.document.createElement('canvas') instanceof g.HTMLCanvasElement).toBe(true);
  });
});

describe("a replay's page", () => {
  test('is told the game data\'s hash, and hashes nothing', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    const { dataHash, knownDataHash } = await import('../src/game/dataHash.ts');
    knownDataHash('0123456789abcdef');
    expect(await dataHash()).toBe('0123456789abcdef');
    expect(fetched).not.toHaveBeenCalled();
  });

  test('silenced, takes no sounds: none listed, fetched or heard', async () => {
    installEnv({ root: process.cwd(), url: 'http://localhost/' });
    // The class list's one read of warlock.json (HOR-4429), as the game's modules load: a manifest, not a sound.
    await import('../src/game/classes/warlockInstalled.ts');
    const fetched = vi.spyOn(globalThis, 'fetch');
    const audio = await import('../src/game/audio.ts');
    const { worldSounds } = await import('../src/game/worldSounds.ts');
    audio.silence();
    const sounds = { 'mon.fallen.init': { volume: 1, variants: [{ file: 'sounds/fallen.ogg' }], loops: true }, 'drop.ring': { volume: 1, variants: [{ file: 'sounds/ring.ogg' }] } };
    audio.initAudio({ sounds, music: {}, drops: { ring: { sound: 'drop.ring', frame: 12 } } } as any);
    audio.addAudio({ sounds, music: {} } as any);
    expect(audio.isSilent()).toBe(true);
    expect(audio.soundKeys('')).toEqual([]);
    audio.loadSounds(() => true);
    audio.streamSounds(['mon.']);
    audio.loadItemSounds();
    expect(fetched).not.toHaveBeenCalled();
    // The world's own sounds aren't timed: it never reads the world (its monsters, her summons) to roll or hold one.
    const world = {
      time: 1,
      player: { x: 0, y: 0 },
      get enemies(): never {
        throw new Error('read the monsters');
      },
    } as any;
    expect(() => worldSounds.update(world, [{ x: 0, y: 0, loop: 'fire' }])).not.toThrow();
  });

  test('a page that plays sound is as it was', async () => {
    const audio = await import('../src/game/audio.ts');
    audio.initAudio({ sounds: { 'drop.ring': { volume: 1, variants: [{ file: 'sounds/ring.ogg' }] } }, music: {}, drops: {} } as any);
    expect(audio.isSilent()).toBe(false);
    expect(audio.soundKeys('drop.')).toEqual(['drop.ring']);
  });

  test("stops reading the pad: no frame of its own on the page's clock", async () => {
    installEnv({ root: process.cwd(), url: 'http://localhost/' });
    const { PadControl } = await import('../src/game/padControl.ts');
    const input = { pad: { x: 0, y: 0 }, padItems: false } as any;
    const pad = new PadControl({ input, playing: () => true, interact: () => {}, pickSkill: () => {}, rest: () => {} });
    pad.start();
    // With no pad it reads nothing and writes what the input holds anyway.
    for (let i = 0; i < 3; i++) expect(await step()).toBe(true);
    expect(input.pad).toEqual({ x: 0, y: 0 });
    expect(input.padItems).toBe(false);
    pad.stop();
    expect(await step()).toBe(false);
  });
});
