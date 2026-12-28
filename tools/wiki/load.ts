// The wiki's modules loaded as the tests load them (HOR-3881, HOR-3882): through Vite's module loader, with what the
// game's modules ask of a browser stood in for (as tests/setup.ts does). For tools/wiki/extract.ts and stamp.ts, each a
// process of its own, so the build's own Node never has them.
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export interface WikiModules {
  data: typeof import('../../src/wiki/data.ts');
  render: typeof import('../../src/wiki/render.ts');
  snapshot: typeof import('../../src/wiki/snapshot.ts');
}

/** Runs `use` with the wiki's modules loaded, and closes the loader after. */
export async function withWiki<T>(use: (wiki: WikiModules) => T | Promise<T>): Promise<T> {
  return withModules(async (load) =>
    use({
      data: (await load('/src/wiki/data.ts')) as WikiModules['data'],
      render: (await load('/src/wiki/render.ts')) as WikiModules['render'],
      snapshot: (await load('/src/wiki/snapshot.ts')) as WikiModules['snapshot'],
    }),
  );
}

/**
 * Runs `use` with a loader for any of the game's modules (`load('/src/...')`), with what they ask of a browser stood
 * in for, and closes it after. Reads no game file: nothing here fetches public/d2 (the website's word table, HOR-8691).
 */
export async function withModules<T>(use: (load: (path: string) => Promise<Record<string, unknown>>) => T | Promise<T>): Promise<T> {
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, String(value)),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  // __BUILD__ is vite.config.ts's define, which this loader (configFile: false) doesn't read: meta.ts's build.ts reads it.
  Object.assign(globalThis, { matchMedia: () => ({ matches: false }), location: new URL('http://localhost/'), __BUILD__: 'wiki' });
  // The Warlock's pages too (HOR-4429): the one wiki ships to every player, and his class page says he comes with D2R's
  // files. His art and items' lists are the player's own files, as every class's (warlockInstalled.ts reads this).
  process.env.D2S_WARLOCK = '1';
  const server = await createServer({
    configFile: false,
    root: ROOT,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    return await use((path) => server.ssrLoadModule(path));
  } finally {
    await server.close();
  }
}
