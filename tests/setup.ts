// What the game's modules ask of a browser, for Node: config.ts reads matchMedia and location as it loads, and meta.ts
// keeps the save in localStorage (here in memory). Each test starts with it empty, with the game's own generator
// (simRandom.ts, HOR-1647) and the real location; items roll without seeds of their own.
import { afterEach, beforeEach, vi } from 'vitest';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { drawWith } from '../src/game/simRandom.ts';
import { setNumberLocale } from '../src/game/numberText.ts';

const items = new Map<string, string>();
const storage = {
  getItem: (key: string) => items.get(key) ?? null,
  setItem: (key: string, value: string) => void items.set(key, String(value)),
  removeItem: (key: string) => void items.delete(key),
  clear: () => items.clear(),
};

// Defined rather than assigned: newer Node has a localStorage of its own that wants a file to keep it in.
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
Object.assign(globalThis, { matchMedia: () => ({ matches: false }), location: new URL('http://localhost/') });
// A floor name drawn on a DOM canvas, as worldText.ts draws one without D2's fonts loaded, is a blank sprite where there's
// no document (HOR-6535): a kill in a Node test rolls its drop (combat.ts kill → pickups.ts layItem), and about one kill
// in 30 an item fell and threw "document is not defined", in any castWorld test that kills. A name that draws (D2's
// fonts loaded, or a test's own document) is the real one, so the tests of the names themselves read them as they are.
vi.mock('../src/game/worldText.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/game/worldText.ts')>();
  const { Sprite, Texture } = await import('pixi.js');
  const inNode =
    <A extends unknown[], R>(label: (...args: A) => R) =>
    (...args: A): R => {
      try {
        return label(...args);
      } catch (error) {
        if (error instanceof ReferenceError && typeof document === 'undefined') return new Sprite(Texture.WHITE) as R;
        throw error;
      }
    };
  return { ...actual, worldLabel: inNode(actual.worldLabel), itemLabel: inNode(actual.itemLabel) };
});
// No run is a Christmas run by the calendar (christmas.ts offlineDay, HOR-9086): the tests play alike in December.
(globalThis as { __d2sToday?: null }).__d2sToday = null;
// Numbers in English's marks whatever the machine's region (numberText.ts, HOR-9160): 1,670,606 and 4.16T.
setNumberLocale('en');

beforeEach(() => {
  storage.clear();
  // Each test opens as a page does, its save's mode not yet fixed: Softcore's unless it settles Hardcore (HOR-3532).
  resetSaveMode();
  // Items roll from the game's draws themselves, not seeds of their own (items.ts seedsOn, HOR-2866): many tests steer it to a
  // roll's least or most. The seeds' own tests turn them back on.
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
});
afterEach(() => {
  drawWith(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
