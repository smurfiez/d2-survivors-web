// HOR-4670: one piece of the item art loaded up front (a floor pickup, a gem, a chest) failing once lost the whole of
// items.json, with nothing in the log: every item in a player's inventory showed its name. items.json is tried twice
// and each piece fails alone, noted, so the inventory's icons stay.
import { Assets, Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { itemIcon, loadItemArt } from '../src/game/itemArt.ts';
import type { Item } from '../src/game/items.ts';
import type { Anim, SheetInfo } from '../src/game/sprites.ts';

const loadAnim = vi.hoisted(() => vi.fn());
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/game/sprites.ts')>()), loadAnim }));

const notes = () => diagnostics.log.entries.map((e) => `${e.level}: ${e.text}`);
const sheet = (file: string): SheetInfo => ({ file, directions: 1, framesPerDirection: 1, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8 });
const anim = (): Anim => ({ frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 });
const icon = (file: string) => ({ file, width: 56, height: 84 });

const manifest = {
  bases: { 'Balrog Skin': { inv: [icon('items/invaar.png')] } },
  uniques: {},
  pickups: { gold: { inv: [icon('items/invgld.png')], flippy: { ...sheet('items/flpgld.png'), restTop: -4 } }, potion: { inv: [icon('items/invhp.png')], flippy: { ...sheet('items/flphp.png'), restTop: -4 } } },
  gems: [1, 2, 3, 4].map((n) => ({ inv: [icon(`items/gem${n}.png`)] })),
  objects: { barrel: { NU: sheet('items/barrel-NU.png') }, chest: { NU: sheet('items/chest-NU.png'), OP: sheet('items/chest-OP.png') } },
};
const armor = { id: 'a1', base: 'Balrog Skin', type: 'tors', rarity: 'magic', name: 'Balrog Skin', level: 1, mods: [] } as unknown as Item;

beforeEach(() => {
  diagnostics.log.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  loadAnim.mockReset().mockImplementation(async () => anim());
  vi.spyOn(Assets, 'load').mockImplementation((async () => Texture.WHITE) as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loadItemArt', () => {
  it('takes the second try of items.json when the first fails', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Load failed')).mockResolvedValueOnce(new Response(JSON.stringify(manifest)));
    vi.stubGlobal('fetch', fetch);
    const art = await loadItemArt('items.json', 0);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(itemIcon(art, armor)?.url).toContain('items/invaar.png');
    expect(notes()).toEqual([]);
  });

  it('notes items.json and gives null when neither try loads it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    expect(await loadItemArt('items.json', 0)).toBeNull();
    expect(notes()).toEqual(['error: game files: items.json: HTTP 503']);
  });

  it('keeps the inventory icons when a floor pickup fails, noting it and leaving it to its placeholder', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest))));
    loadAnim.mockImplementation(async (info: SheetInfo) => {
      if (info.file === 'items/flphp.png') throw new Error("Couldn't load items/flphp.png");
      return anim();
    });
    const art = (await loadItemArt('items.json', 0))!;
    expect(itemIcon(art, armor)?.url).toContain('items/invaar.png');
    expect(art.pickups.gold).toBeDefined();
    expect(art.pickups.potion).toBeUndefined();
    expect(art.pickupIcons.potion?.url).toContain('items/invhp.png');
    expect(notes()).toEqual([expect.stringMatching(/^error: item art: pickup items\/flphp\.png: Error: Couldn't load items\/flphp\.png/)]);
  });

  it('drops every gem tier when one fails, so the placeholder gems draw in order', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest))));
    vi.spyOn(Assets, 'load').mockImplementation((async (url: string) => {
      if (url.includes('gem3')) throw new Error('decode failed');
      return Texture.WHITE;
    }) as never);
    const art = (await loadItemArt('items.json', 0))!;
    expect(art.gems).toEqual([]);
    expect(itemIcon(art, armor)).not.toBeNull();
    expect(notes()).toEqual([expect.stringMatching(/^error: item art: gems: Error: decode failed/)]);
  });

  it('leaves out an object missing a mode, whole, and keeps the others', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest))));
    loadAnim.mockImplementation(async (info: SheetInfo) => {
      if (info.file === 'items/chest-OP.png') throw new Error('Load failed');
      return anim();
    });
    const art = (await loadItemArt('items.json', 0))!;
    expect(Object.keys(art.objects)).toEqual(['barrel']);
    expect(itemIcon(art, armor)).not.toBeNull();
    expect(notes()).toEqual([expect.stringMatching(/^error: item art: object items\/chest-NU\.png: Error: Load failed/)]);
  });
});
