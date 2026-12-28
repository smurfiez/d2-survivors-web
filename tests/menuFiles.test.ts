// HOR-2524: what D2's menus and Charsi's store panel need from the game files, the manifests' second try, the fonts'
// second try decoded from their PNG, and the reasons REPORT gives when the plain class select or plain card stands in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { filesSource, loadManifest, menusMissing, storeMissing } from '../src/game/menuFiles.ts';
import { fontPixels, type UiArt } from '../src/game/ui.ts';

const notes = () => diagnostics.log.entries.map((e) => `${e.level}: ${e.text}`);

/** Interface art with these fonts, store panel and store buttons. */
function ui(fonts: string[], { panel = true, buttons = 23 } = {}): UiArt {
  return {
    manifest: { fonts: {}, storePanel: panel ? 'ui/store.png' : null, storeButtons: Array.from({ length: buttons }, (_, i) => `ui/storebtn-${i}.png`) },
    fonts: Object.fromEntries(fonts.map((name) => [name, {}])),
    colors: {},
  } as unknown as UiArt;
}

beforeEach(() => {
  diagnostics.log.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('loadManifest', () => {
  it('takes the second try when the first fails, noting nothing', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(new Response('{"a":1}'));
    vi.stubGlobal('fetch', fetch);
    expect(await loadManifest('../d2/frontend.json', 'frontend.json', 0)).toEqual({ a: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(notes()).toEqual([]);
  });

  it('gives up after two tries and notes the last reason', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    expect(await loadManifest('../d2/frontend.json', 'frontend.json', 0)).toBeNull();
    expect(notes()).toEqual(['error: game files: frontend.json: HTTP 404']);
  });

  it('notes JSON that does not parse', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>')));
    expect(await loadManifest('../d2/ui.json', 'ui.json', 0)).toBeNull();
    expect(notes()[0]).toMatch(/^error: game files: ui\.json: SyntaxError/);
  });
});

describe('fontPixels', () => {
  const pixels = { width: 1, height: 1 } as ImageData;

  it('decodes the PNG when the first load fails', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('decode failed')).mockResolvedValueOnce(pixels);
    expect(await fontPixels('ui/font-font16.png', load)).toBe(pixels);
    expect(load).toHaveBeenLastCalledWith('ui/font-font16.png', true);
    expect(notes()).toEqual([]);
  });

  it('notes the font when neither way loads it', async () => {
    const load = vi.fn(async () => {
      throw new Error("Couldn't load ui/font-font30.png");
    });
    expect(await fontPixels('ui/font-font30.png', load)).toBeNull();
    expect(notes()[0]).toMatch(/^error: game files: ui\/font-font30\.png: Error: Couldn't load/);
  });
});

describe('why the plain screens stand in', () => {
  it('names the menus fonts that are missing', () => {
    expect(menusMissing(null)).toBe('no ui.json');
    expect(menusMissing(ui(['font16', 'font30', 'fontexocet10']))).toBeNull();
    expect(menusMissing(ui(['font16']))).toBe('no font30, fontexocet10');
  });

  it("names what Charsi's store panel lacks", () => {
    expect(storeMissing(ui(['font16']))).toBeNull();
    expect(storeMissing(ui(['font16'], { buttons: 12 }))).toBeNull();
    expect(storeMissing(ui([], { panel: false, buttons: 11 }))).toBe('no store panel, 11 store buttons, no font16');
    expect(storeMissing(null)).toBe('no ui.json');
  });

  it('says whose game files these are', () => {
    expect(filesSource({ desktop: true, own: false })).toBe('desktop app');
    expect(filesSource({ desktop: false, own: true })).toBe('own files (browser)');
    expect(filesSource({ desktop: false, own: false })).toBe('hosted');
  });
});
