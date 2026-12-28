// HOR-5890: a player's page restarted after a crash and every piece of item art loaded up front failed at 0:01 ("Load
// failed"). Each fell back to its placeholder (HOR-4670) and was never asked for again, so the XP gems drew as discs and
// the floor pickups, urns, barrels and chests as placeholders for the rest of the page. A failed piece is asked for
// again in the background, as monster art is (monsterBank.ts RETRY_AFTER), and the art takes it once it loads.
import { Assets, Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { ITEM_RETRY_AFTER, loadItemArt, takeLateItemArt } from '../src/game/itemArt.ts';
import type { Anim, AnimSet, SheetInfo } from '../src/game/sprites.ts';

const loadAnim = vi.hoisted(() => vi.fn());
vi.mock('../src/game/sprites.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/game/sprites.ts')>()), loadAnim }));

const sheet = (file: string): SheetInfo => ({ file, directions: 1, framesPerDirection: 1, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8 });
const anim = (): Anim => ({ frames: [[Texture.WHITE]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 });
const icon = (file: string) => ({ file, width: 56, height: 84 });
const manifest = {
  bases: {},
  uniques: {},
  pickups: { gold: { inv: [icon('items/invgld.png')], flippy: { ...sheet('items/flpgld.png'), restTop: -4 } } },
  gems: [1, 2, 3, 4].map((n) => ({ inv: [icon(`items/gem${n}.png`)] })),
  objects: { barrel: { NU: sheet('items/barrel-NU.png'), OP: sheet('items/barrel-OP.png') } },
};

/** The network down for the page's first second, then back: every piece fails once, then loads. */
let down = true;
beforeEach(() => {
  down = true;
  diagnostics.log.clear();
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest))));
  loadAnim.mockReset().mockImplementation(async (info: SheetInfo) => {
    if (down) throw new TypeError(`Load failed ${info.file}`);
    return anim();
  });
  vi.spyOn(Assets, 'load').mockImplementation((async (url: string) => {
    if (down) throw new TypeError(`Load failed ${url}`);
    return Texture.WHITE;
  }) as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('item art that failed at load', () => {
  it('is asked for again once the network is back, and the floor pickups, gems and objects take it', async () => {
    const art = (await loadItemArt('items.json', 0))!;
    expect(art.pickups.gold).toBeUndefined();
    expect(art.gems).toEqual([]);
    expect(art.objects.barrel).toBeUndefined();

    const late = vi.fn();
    art.onLate = late;
    down = false;
    await vi.advanceTimersByTimeAsync(ITEM_RETRY_AFTER);
    expect(art.pickups.gold?.anim.frames[0][0]).toBe(Texture.WHITE);
    expect(art.gems).toHaveLength(4);
    expect(Object.keys(art.objects.barrel ?? {})).toEqual(['NU', 'OP']);
    expect(late).toHaveBeenCalled();
  });

  it('keeps asking, further apart each time, while the network stays down', async () => {
    const art = (await loadItemArt('items.json', 0))!;
    const tries = () => loadAnim.mock.calls.filter(([info]) => (info as SheetInfo).file === 'items/flpgld.png').length;
    expect(tries()).toBe(1);
    await vi.advanceTimersByTimeAsync(ITEM_RETRY_AFTER);
    expect(tries()).toBe(2);
    // The next try waits twice as long.
    await vi.advanceTimersByTimeAsync(ITEM_RETRY_AFTER);
    expect(tries()).toBe(2);
    await vi.advanceTimersByTimeAsync(ITEM_RETRY_AFTER);
    expect(tries()).toBe(3);
    expect(art.pickups.gold).toBeUndefined();
    // Noted once, at the first failure, not at every try.
    expect(diagnostics.log.entries.filter((e) => e.text.includes('pickup items/flpgld.png'))).toHaveLength(1);
  });
});

describe('takeLateItemArt', () => {
  it("swaps the real gems into the placeholders' list and adds a late object to the game's animations", () => {
    const placeholder = Texture.EMPTY;
    const gems = [placeholder, placeholder, placeholder, placeholder];
    const barrel: AnimSet = { NU: anim() };
    const anims: Record<string, AnimSet> = { zombie: {} };
    takeLateItemArt({ gems: [Texture.WHITE, Texture.WHITE, Texture.WHITE, Texture.WHITE], objects: { barrel } }, gems, anims);
    expect(gems).toEqual([Texture.WHITE, Texture.WHITE, Texture.WHITE, Texture.WHITE]);
    expect(anims.barrel).toBe(barrel);
    expect(anims.zombie).toEqual({});
  });

  it('leaves the placeholder gems while the real tiers are still missing', () => {
    const gems = [Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY];
    takeLateItemArt({ gems: [], objects: {} }, gems, {});
    expect(gems.every((g) => g === Texture.EMPTY)).toBe(true);
  });
});
