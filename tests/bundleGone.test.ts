// A bundle the page names that the site no longer serves (HOR-7641: a preview redeployed under an open tab): Vite's
// `vite:preloadError` makes the page ask the site's build.json at once, and the corner's line offers the reload.
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

test('a bundle that fails to load asks build.json at once, and the corner offers the reload', async () => {
  vi.stubEnv('DEV', false);
  vi.doMock('../src/game/build.ts', () => ({ BUILD_ID: 'preview claude/x ·1111111' }));
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, listener: () => void) => listeners.set(type, [...(listeners.get(type) ?? []), listener]);
  vi.stubGlobal('window', { addEventListener: on });
  vi.stubGlobal('location', { protocol: 'https:' });
  vi.stubGlobal('navigator', { webdriver: false });
  vi.stubGlobal('document', { baseURI: 'https://d2survivors.example/next/play/', body: { classList: { contains: () => false } }, addEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('sessionStorage', { getItem: () => '1', setItem: () => {} });
  let served = 'preview claude/x ·1111111';
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: URL) => {
    asked.push(String(url));
    return { ok: true, json: async () => ({ build: served }) };
  });
  const { updates } = await import('../src/game/frontend/updates.ts');
  const heard: unknown[] = [];
  updates.onStatus((status) => heard.push(status));
  updates.watchSite();
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect(asked[0]).toBe('https://d2survivors.example/next/build.json');
  expect(heard).toEqual([]);
  // The next preview went up, taking this page's bundles: one fails to load.
  served = 'preview claude/x ·2222222';
  for (const listener of listeners.get('vite:preloadError') ?? []) listener();
  await vi.waitFor(() => expect(heard).toHaveLength(1));
  expect(asked).toHaveLength(2);
  expect(heard[0]).toMatchObject({ kind: 'reload', build: 'preview claude/x ·2222222' });
});
