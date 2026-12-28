// HOR-8196: an online tab never opened its camp. Two ways, neither the D2 menus the ticket first blamed (they loaded
// both times):
// - A browser a tool drives (navigator.webdriver, as Linux's headless Chrome reports it) kept the campfire, even
//   online: the chaos test's page sat on D2's main menu. An online page's way between runs is its camp, whatever drives
//   it and whatever its address says (HOR-8172).
// - One of the camp's pictures that never came (refused at every try) threw in readCamp, which loadCamp swallowed
//   with no word, kept for the page: the camp was gone for good and nothing said why. Now the failure is noted, said,
//   and the next way into the camp tries its art again; an extraction without the town (a 404) is still for good.
import { Sprite, Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { campChosen } from '../src/game/camp.ts';
import { diagnostics } from '../src/game/diagnostics.ts';

vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => ({}),
}));
const { campArtFailed, loadCamp } = await import('../src/game/campView.ts');

describe('an online page goes through its camp (HOR-8196)', () => {
  const q = (s: string) => new URLSearchParams(s);
  test('driven by a tool, its address asking the campfire or a run, it is still the camp', () => {
    expect(campChosen(q(''), true, true)).toBe(true);
    expect(campChosen(q('?campfire'), false, true)).toBe(true);
    expect(campChosen(q('?class=amazon'), true, true)).toBe(true);
  });
  test('an offline page is as before', () => {
    expect(campChosen(q(''), true, false)).toBe(false);
    expect(campChosen(q(''), false, false)).toBe(true);
  });
});

describe("the camp's art that fails to load (HOR-8196)", () => {
  afterEach(() => vi.unstubAllGlobals());

  test('is noted and said, and the next way into the camp tries again', async () => {
    diagnostics.log.clear();
    const fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetch);
    expect(await loadCamp()).toBeNull();
    expect(campArtFailed()).toMatch(/Failed to fetch/);
    expect(diagnostics.log.entries.some((entry) => entry.level === 'error' && /the camp's art/.test(entry.text))).toBe(true);
    // Back from a run: asked again, not the first failure kept.
    expect(await loadCamp()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("an extraction without the town isn't a failure: the campfire is that page's way", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    expect(await loadCamp()).toBeNull();
    expect(campArtFailed()).toBeNull();
  });
});
