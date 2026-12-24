// Synchronous mirror over an async key/value backend.
//
// The Electron game reads saves synchronously (saveCopy/saveCopies/graves).
// createMirror loads everything once at boot, then serves reads from an
// in-memory Map and coalesces writes per key into debounced backend puts.
const FLUSH_DELAY_MS = 250;

export function createMirror(
  backend,
  timers = { set: setTimeout, clear: clearTimeout },
) {
  const store = new Map();
  const pending = new Map();
  let flushTimer = null;
  let flushPromise = null;

  function scheduleFlush() {
    if (flushTimer != null) return;
    flushTimer = timers.set(() => {
      flushTimer = null;
      flush().catch((err) => console.error("storage mirror flush failed", err));
    }, FLUSH_DELAY_MS);
  }

  function flush() {
    if (flushTimer != null) {
      timers.clear(flushTimer);
      flushTimer = null;
    }
    if (flushPromise) {
      return flushPromise.then(() => flush());
    }
    if (pending.size === 0) return Promise.resolve();
    const batch = [...pending];
    pending.clear();
    flushPromise = Promise.all(
      batch.map(([key, value]) => backend.put(key, value)),
    ).finally(() => {
      flushPromise = null;
    });
    return flushPromise.then(() => (pending.size ? flush() : undefined));
  }

  return {
    async load() {
      const all = (await backend.loadAll()) ?? {};
      for (const [key, value] of Object.entries(all)) {
        store.set(key, value);
      }
    },
    get(key) {
      return store.get(key);
    },
    set(key, value, urgent = false) {
      store.set(key, value);
      pending.set(key, value);
      if (urgent) {
        flush().catch((err) => console.error("storage mirror flush failed", err));
      } else {
        scheduleFlush();
      }
    },
    flush,
  };
}
