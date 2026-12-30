// A pushed admin save import, rollback or restore takes over the live online page:
// the server has already replaced the authoritative save and aborted open runs, so
// the client's in-memory copy must not keep showing the old hero.
import { describe, expect, test } from 'vitest';
import { listenSaveRestored, restoredSaveDecision, type OnlinePage } from '../src/game/online/page.ts';

const page = (over: Partial<OnlinePage> = {}) => ({
  mode: 'softcore',
  account: { id: 'acc1' },
  run: null,
  sync: { run: null, reload: () => Promise.resolve(), newer: false },
  ...over,
} as unknown as OnlinePage);

const push = (over: Record<string, unknown> = {}) => ({
  type: 'save_restored',
  accountId: 'acc1',
  mode: 'softcore',
  saveRev: 201,
  reason: 'admin_import',
  ...over,
});

/** Minimal EventTarget on globalThis for the listener test (Vitest's Node env has no window). */
function withEventTarget<T>(fn: () => T): T {
  const g = globalThis as Record<string, unknown>;
  const had = { addEventListener: 'addEventListener' in g, removeEventListener: 'removeEventListener' in g, dispatchEvent: 'dispatchEvent' in g };
  const saved = { addEventListener: g.addEventListener, removeEventListener: g.removeEventListener, dispatchEvent: g.dispatchEvent };
  const listeners = new Set<(ev: Event) => void>();
  g.addEventListener = (_type: string, listener: (ev: Event) => void) => listeners.add(listener);
  g.removeEventListener = (_type: string, listener: (ev: Event) => void) => listeners.delete(listener);
  g.dispatchEvent = (ev: Event) => { for (const listener of listeners) listener(ev); return true; };
  try { return fn(); } finally {
    for (const [key, existed] of Object.entries(had)) {
      if (existed) g[key] = saved[key as keyof typeof saved];
      else delete g[key];
    }
  }
}

const emit = (detail?: unknown) => {
  const ev = new Event('d2s:save-restored');
  if (detail !== undefined) (ev as Event & { detail?: unknown }).detail = detail;
  (globalThis as unknown as { dispatchEvent: (ev: Event) => void }).dispatchEvent(ev);
};

describe('restoredSaveDecision', () => {
  test('a matching push in the camp reloads the authoritative save', () => {
    expect(restoredSaveDecision(page(), push())).toBe('reload_save');
  });

  test('a push for another account or mode is ignored', () => {
    expect(restoredSaveDecision(page(), push({ accountId: 'acc2' }))).toBeNull();
    expect(restoredSaveDecision(page(), push({ mode: 'hardcore' }))).toBeNull();
    expect(restoredSaveDecision(page(), null)).toBeNull();
  });

  test('a push while a run is under way reloads the page to end the aborted run', () => {
    expect(restoredSaveDecision(page({ run: { id: 'r1' } as any }), push())).toBe('reload');
    const sync = { run: { id: 'r1' }, reload: () => Promise.resolve(), newer: false };
    expect(restoredSaveDecision(page({ sync: sync as any }), push())).toBe('reload');
  });
});

describe('listenSaveRestored', () => {
  test('a pushed save_restored event reloads the server save through OnlineSync', async () => {
    withEventTarget(() => {
      const reloaded: string[] = [];
      const p = page({ sync: { run: null, reload: (why: string) => { reloaded.push(why); return Promise.resolve(); }, newer: false } as any });
      const stop = listenSaveRestored(p);
      try {
        emit();
        emit(push({ accountId: 'acc2' }));
        expect(reloaded).toEqual([]);
        emit(push());
        expect(reloaded).toEqual(['save_restored']);
      } finally {
        stop();
      }
    });
  });
});
