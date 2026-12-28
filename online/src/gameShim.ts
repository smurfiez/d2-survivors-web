// What the game's shared modules ask of a page as they load (HOR-7088), for the Worker: an in-memory localStorage,
// matchMedia and location (config.ts reads the last two as it loads; tests/setup.ts gives Node's tests the same). Only
// what's missing is set, so Node's tests keep theirs. Imported by rules.ts before any module of the game.

const g = globalThis as Record<string, unknown>;
if (g.localStorage === undefined) {
  const items = new Map<string, string>();
  g.localStorage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, String(value)),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
    key: (i: number) => [...items.keys()][i] ?? null,
    get length() {
      return items.size;
    },
  };
}
g.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
g.location ??= new URL('https://api.d2survivors.example/');
// The world's generator takes a fixed seed as it loads (simRandom.ts, as the harness's): a Worker may draw no random
// number in its global scope, and every draw an action makes comes from its own seed anyway.
g.__d2sSeed ??= 0;
