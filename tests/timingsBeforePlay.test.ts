// HOR-8381: in a lockstep run (an online one, and its replay) the hero's flinch, block, kick and modes are her class's
// gear manifest's (gear.ts playTimings), and until gear.json and gear/<class>.json came in the page played on its look's
// numbers instead. The run now holds still before its first tick until her class's gear has settled (in, or never
// coming), as it holds for the act's first monsters (Game.ts actHeld), and never again after.
import { afterEach, describe, expect, test, vi } from 'vitest';

const CLASS_GEAR = {
  token: 'SO',
  loadouts: [{ weaponClass: '1HS', layers: { RH: 'WND' } }],
  anims: Object.fromEntries(['1HS-NU', '1HS-SC', 'HTH-NU', 'HTH-KK', 'HTH-GH', 'HTH-BL'].map((key) => [key, { directions: 8, frames: 12, layers: [], order: '' }])),
  sheets: {},
};
const GEAR = { classes: ['sorceress'], palette: Buffer.alloc(768).toString('base64'), colors: [], colorMaps: {}, items: {}, uniques: {}, affixes: {} };

/** A fresh gear.ts, its manifests fetched through `answer` (a response, or a promise held open until released). */
async function freshGear(answer: (url: string) => Promise<Response>) {
  vi.resetModules();
  vi.stubGlobal('fetch', (url: unknown) => answer(String(url)));
  return import('../src/game/classes/gear.ts');
}

const flush = () => new Promise((done) => setTimeout(done, 0));

afterEach(() => vi.unstubAllGlobals());

describe("a lockstep run holds before its first tick until the hero's gear timings are in (HOR-8381)", () => {
  test('held while her class gear loads, played once it is in, with her timings', async () => {
    let release!: () => void;
    const held = new Promise<void>((done) => (release = done));
    const gear = await freshGear(async (url) => {
      await held;
      return new Response(JSON.stringify(url.includes('gear/sorceress') ? CLASS_GEAR : GEAR));
    });
    const { kitFor } = await import('../src/game/classes/index.ts');
    expect(gear.holdsPlay(true, 'sorceress')).toBe(true);
    expect(gear.playTimings(kitFor('sorceress')!, {})).toBeNull();
    release();
    for (let i = 0; i < 10 && gear.holdsPlay(true, 'sorceress'); i++) await flush();
    expect(gear.holdsPlay(true, 'sorceress')).toBe(false);
    expect(gear.playTimings(kitFor('sorceress')!, {})?.GH).toBe(12);
  });

  test('never held offline', async () => {
    const gear = await freshGear(() => new Promise<Response>(() => {}));
    expect(gear.holdsPlay(false, 'sorceress')).toBe(false);
  });

  test("a class gear.json doesn't list, or a manifest that fails, never holds the run for good", async () => {
    const none = await freshGear(async () => new Response(JSON.stringify(GEAR)));
    none.holdsPlay(true, 'necromancer');
    for (let i = 0; i < 10 && none.holdsPlay(true, 'necromancer'); i++) await flush();
    expect(none.holdsPlay(true, 'necromancer')).toBe(false);

    const missing = await freshGear(async () => new Response('', { status: 404 }));
    missing.holdsPlay(true, 'sorceress');
    for (let i = 0; i < 10 && missing.holdsPlay(true, 'sorceress'); i++) await flush();
    expect(missing.holdsPlay(true, 'sorceress')).toBe(false);

    // A request that keeps failing gives up after its tries (sprites.ts fetchBlob), and the run plays on.
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const failed = await freshGear(async () => {
        throw new Error('offline');
      });
      expect(failed.holdsPlay(true, 'sorceress')).toBe(true);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(failed.holdsPlay(true, 'sorceress')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test('once settled, a later request of the same gear (a new look) never holds again', async () => {
    let calls = 0;
    const gear = await freshGear(async (url) => {
      calls++;
      if (calls > 2) return new Promise<Response>(() => {});
      return new Response(JSON.stringify(url.includes('gear/sorceress') ? CLASS_GEAR : GEAR));
    });
    gear.holdsPlay(true, 'sorceress');
    for (let i = 0; i < 10 && gear.holdsPlay(true, 'sorceress'); i++) await flush();
    expect(gear.holdsPlay(true, 'sorceress')).toBe(false);
    void gear.hasGear('sorceress');
    expect(gear.holdsPlay(true, 'sorceress')).toBe(false);
  });
});
