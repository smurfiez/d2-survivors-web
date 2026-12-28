// HOR-2699: a click on another hero round the camp's bonfire fades to black while her art loads, and swapHero awaited
// that load with no catch and no limit: one that failed or never ended (a page short of memory) left the screen black
// for good. Its load now goes through loadedWithin: null once it fails or past the limit, so the fade lifts on the hero
// played and a line says her art didn't load.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { diagnostics, loadedWithin } from '../src/game/diagnostics.ts';

beforeEach(() => {
  diagnostics.log.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

describe('loadedWithin', () => {
  it("gives what the load gives, in time", async () => {
    expect(await loadedWithin('swap', Promise.resolve(7), 1000)).toBe(7);
    expect(diagnostics.log.entries).toHaveLength(0);
  });

  it('gives null for a load that fails, and notes why', async () => {
    expect(await loadedWithin('swap', Promise.reject(new Error('decode failed')), 1000)).toBeNull();
    expect(diagnostics.log.entries).toHaveLength(1);
    expect(diagnostics.log.entries[0]).toMatchObject({ level: 'error' });
    expect(diagnostics.log.entries[0].text).toMatch(/^swap: Error: decode failed/);
  });

  it('gives null for a load that never ends, once the limit is past', async () => {
    vi.useFakeTimers();
    const never = new Promise<number>(() => {});
    const result = loadedWithin('swap', never, 12_000);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await result).toBeNull();
    expect(diagnostics.log.entries[0]).toMatchObject({ level: 'warn', text: 'swap: not loaded after 12 s' });
  });
});

describe("the camp's swap (Game.ts swapHero)", () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  const swap = game.slice(game.indexOf('private async swapHero('), game.indexOf('private talkInCamp('));

  it("waits for her art only within its limit, and lifts the fade on the hero played when it doesn't come", () => {
    expect(swap).toContain('loadedWithin(');
    expect(swap).toContain('SWAP_LOAD_LIMIT');
    expect(swap).toMatch(/if \(!heroLook[^)]*\) \{\s*this\.swapping = false;\s*void this\.veil\.up\(SWAP_UP\);/);
    // The kit changes only once her look is in.
    expect(swap.indexOf('this.kit = kit')).toBeGreaterThan(swap.indexOf('await loading'));
  });
});
