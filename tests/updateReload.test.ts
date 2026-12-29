// Clicking the update line's reload (updates.restart, status reload) must go through the
// bridge when present so a waiting service worker gets skipWaiting before the reload.
import { afterEach, describe, expect, test, vi } from 'vitest';
// @ts-expect-error -- plain JS shim has no declaration file in the TS test program.
import { installUpdateBridge } from '../tools/browser/shim/bridge-update.js';

describe('updates.restart on a web reload status', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  test('releases the waiting SW with skipWaiting before reloading', async () => {
    const posted: unknown[] = [];
    let controllerListener: (() => void) | null = null;
    let reloads = 0;
    const serviceWorker = {
      async getRegistration() {
        return {
          waiting: {
            postMessage(message: unknown) {
              posted.push(message);
              queueMicrotask(() => controllerListener?.());
            },
          },
        };
      },
      addEventListener(type: string, fn: () => void) {
        if (type === 'controllerchange') controllerListener = fn;
      },
      removeEventListener() {},
    };
    const target = {
      __d2Build: 'build-old',
      __d2LockId: 'lock-old',
      document: { baseURI: 'https://play.example/play/' },
      location: {
        reload() {
          reloads += 1;
        },
      },
    };
    const bridge = installUpdateBridge(target as never, {
      fetch: async () => ({
        ok: true,
        async json() {
          return { build: 'build-new', lockId: 'lock-new' };
        },
      }),
      serviceWorker,
      pollMs: 1e9,
      checkOnStart: false,
    });
    vi.stubGlobal('window', { d2update: (target as unknown as { d2update: unknown }).d2update });
    const { updates } = await import('../src/game/frontend/updates.ts');
    try {
      await bridge.checkWebUpdate({ force: true });
      expect(updates.status).toMatchObject({ kind: 'reload', build: 'build-new' });
      updates.restart();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(posted).toEqual([{ type: 'd2s:sw:skipWaiting' }]);
      expect(reloads).toBe(1);
    } finally {
      bridge.dispose();
    }
  });
});
