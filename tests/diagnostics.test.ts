// HOR-197: the diagnostics' ring buffer and report, and the helpers that keep a failing step in the journey between
// acts (Game.travel) from leaving the run behind a black veil.
import { afterEach, beforeEach, describe as group, expect, it, vi } from 'vitest';
import { _setAsarSeen, asarWord, attempt, DiagLog, describe, diagnostics, formatDesktop, formatReport, integrityNote, isSoftwareRenderer, outsideScriptNames, outsideScripts, settled, within } from '../src/game/diagnostics.ts';
import { namespaceStorage } from '../src/game/previewStorage.ts';

beforeEach(() => {
  diagnostics.log.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

group('DiagLog', () => {
  it('keeps only the last `size` entries, oldest first', () => {
    const log = new DiagLog(3);
    for (let i = 1; i <= 5; i++) log.add('error', `e${i}`, i);
    expect(log.entries.map((e) => e.text)).toEqual(['e3', 'e4', 'e5']);
  });

  it('folds the same line in a row into one, counted', () => {
    const log = new DiagLog(3);
    for (let i = 0; i < 100; i++) log.add('error', 'render failed', i);
    log.add('warn', 'render failed', 100);
    expect(log.entries).toHaveLength(2);
    expect(log.entries[0]).toMatchObject({ count: 100, at: 99 });
  });

  it('clips a long line', () => {
    const log = new DiagLog();
    log.add('note', 'x'.repeat(1000), 0);
    expect(log.entries[0].text.length).toBeLessThan(410);
  });
});

group('report', () => {
  it('lists the facts, then the log with times and repeat counts', () => {
    const log = new DiagLog();
    log.add('warn', 'WebGL context lost', 75);
    log.add('error', 'travel: scenery: Error: boom', 76.5);
    log.add('error', 'travel: scenery: Error: boom', 77);
    const text = formatReport(
      [
        ['build', '20261015.36'],
        ['renderer', 'ANGLE (NVIDIA)'],
      ],
      log.entries,
    );
    expect(text.split('\n')).toEqual([
      'D2 Survivors diagnostics',
      'build: 20261015.36',
      'renderer: ANGLE (NVIDIA)',
      '',
      'Last errors and warnings:',
      '[1:15] warn: WebGL context lost',
      '[1:17] error: travel: scenery: Error: boom (x2)',
    ]);
  });

  it('reads each fact when made, leaving out the absent and surviving one that throws', () => {
    diagnostics.facts.clear();
    let act = 1;
    diagnostics.fact('act', () => `Act ${act}`);
    diagnostics.fact('memory', () => null);
    diagnostics.fact('run', () => {
      throw new Error('no run');
    });
    act = 2;
    const text = diagnostics.report();
    expect(text).toContain('act: Act 2');
    expect(text).not.toContain('memory');
    expect(text).toContain('run: ? (Error: no run');
    expect(text).toContain('No errors or warnings.');
    diagnostics.facts.clear();
  });

  it("says the desktop app's processes, its GPU features, the processes gone and its data (HOR-466)", () => {
    const line = formatDesktop({
      memory: { main: { now: 98, peak: 120 }, GPU: { now: 310, peak: 402 }, page: { now: 540, peak: 700 } },
      gpu: { webgl: 'enabled', gpu_compositing: 'enabled' },
      gone: [{ type: 'GPU', reason: 'crashed', exitCode: -1073741819, atSeconds: 754 }],
      data: { app: '2026.1016.32', audio: 'wav', at: '2026-10-16T21:12:38.773Z' },
    });
    expect(line).toBe(
      'memory main 98 MB (peak 120), GPU 310 MB (peak 402), page 540 MB (peak 700); GPU webgl enabled, compositing enabled; processes gone: GPU crashed (-1073741819) at 12:34; data extracted by 2026.1016.32, audio wav',
    );
    expect(formatDesktop({ memory: {}, gpu: {}, gone: [], data: null })).toContain('processes gone: none; data unknown');
  });

  it('describes what was thrown, whatever it is', () => {
    expect(describe(new TypeError('bad'))).toMatch(/^TypeError: bad/);
    expect(describe('plain')).toBe('plain');
    expect(describe({ code: 7 })).toBe('{"code":7}');
  });
});

group('the journey between acts', () => {
  it('attempt: a step that throws is noted and the next one runs', () => {
    const ran: string[] = [];
    expect(attempt('travel: next act', () => (ran.push('next act'), 3))).toBe(3);
    expect(
      attempt('travel: terrain', () => {
        throw new Error('no such area');
      }),
    ).toBeUndefined();
    attempt('travel: after', () => ran.push('after'));
    expect(ran).toEqual(['next act', 'after']);
    expect(diagnostics.log.entries.map((e) => e.text)).toEqual([expect.stringMatching(/^travel: terrain: Error: no such area/)]);
  });

  it('settled: a load that throws at once or rejects later still resolves, and is noted', async () => {
    const loads = [
      settled('travel: scenery', () => {
        throw new Error('decode failed');
      }),
      settled('travel: floor art', () => Promise.reject(new Error('upload failed'))),
      settled('travel: monsters', () => Promise.resolve('fine')),
    ];
    await expect(Promise.all(loads)).resolves.toEqual([undefined, undefined, undefined]);
    expect(diagnostics.log.entries.map((e) => e.text.split(': Error')[0])).toEqual(['travel: scenery', 'travel: floor art']);
  });

  it('within: a load that never answers is given up on at the limit', async () => {
    vi.useFakeTimers();
    let done = false;
    const stalled = within(new Promise(() => {}), 30_000).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(29_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await stalled;
    expect(done).toBe(true);
  });

  it('within: a rejected load resolves too, before the limit', async () => {
    await expect(within(Promise.reject(new Error('gone')), 30_000)).resolves.toBeUndefined();
  });

  it('a whole journey with a step that throws, art that fails and a stalled loading screen still comes out the other side', async () => {
    vi.useFakeTimers();
    const LIMIT = 30_000;
    let state = 'travel';
    const journey = (async () => {
      try {
        attempt('travel: next act', () => {
          throw new Error('bad act');
        });
        const art = [settled('travel: floor art', () => Promise.reject(new Error('404'))), settled('travel: scenery', () => new Promise(() => {}))];
        const ready = within(Promise.all(art), LIMIT);
        await within(settled('travel: loading screen', () => ready.then(() => new Promise(() => {}))), LIMIT + 5000);
      } catch (error) {
        diagnostics.note('error', describe(error));
      }
      state = 'playing';
    })();
    await vi.advanceTimersByTimeAsync(LIMIT + 5000);
    await journey;
    expect(state).toBe('playing');
    expect(diagnostics.log.entries.map((e) => e.text.split(': Error')[0])).toEqual(['travel: next act', 'travel: floor art']);
  });
});

// HOR-306: a renderer that draws on the CPU, as WebGL names it on the machines players have.
group('isSoftwareRenderer', () => {
  it('knows the software renderers', () => {
    for (const name of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) (Google Inc. (Google), WebGL2, max texture 8192)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11) (Google Inc. (Microsoft), WebGL2, max texture 16384)',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'Apple Software Renderer',
    ])
      expect(isSoftwareRenderer(name), name).toBe(true);
  });
  it('leaves real GPUs alone', () => {
    for (const name of [
      'ANGLE (NVIDIA, NVIDIA GeForce GTX 1060 6GB Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)',
      'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'unknown',
    ])
      expect(isSoftwareRenderer(name), name).toBe(false);
  });
});

// HOR-4307: both pages that couldn't steer on 20261028.2 ran a third-party bookmarklet that replaces built-ins the game
// relies on; the report says when one is in the page.
// The run start's integrity note (online/src/integrity.ts): what the page already knows, sent as a signal alone.
group('integrityNote', () => {
  afterEach(() => _setAsarSeen(null));

  it("names the page's outside scripts short: the bookmarklet with its version, each built-in replaced", () => {
    const raw = WeakMap.prototype.get;
    class Patched extends WeakMap {}
    Patched.prototype.get = function (this: WeakMap<object, unknown>, key: object) {
      return raw.call(this, key);
    };
    expect(outsideScriptNames({ WeakMap, requestAnimationFrame: Math.max } as never)).toEqual([]);
    expect(outsideScriptNames({ WeakMap: Patched, __D2ZH: true, __D2ZH_VERSION: 'V68 <b>' } as never)).toEqual(['d2_zh:V68b', 'WeakMap.get']);
  });

  it("reads the app's app.asar line as its word: ok, patched, unknown for unreadable, none till checked", () => {
    expect(asarWord('ok')).toBe('ok');
    expect(asarWord("patched (app.asar isn't its app.asar.sha256)")).toBe('patched');
    expect(asarWord('unreadable (app.asar: EBUSY)')).toBe('unknown');
    expect(asarWord('?')).toBeNull();
    expect(asarWord(undefined)).toBeNull();
  });

  it("says foreign for another app's copy (HOR-9107): a packaged app not ours, or one run from a folder but by our own dev build", () => {
    expect(asarWord('foreign (executable electron, not run from app.asar)')).toBe('foreign');
    expect(asarWord('unpackaged', '20261204.1')).toBe('foreign');
    expect(asarWord('unpackaged', 'dev')).toBe('ok');
  });

  it("names the page's scripts that aren't the game's own files (HOR-9107), each once, and none of ours or our known hosts'", () => {
    const at = (href: string, srcs: string[]) => ({ WeakMap, location: { href }, document: { scripts: srcs.map((src) => ({ src })) } }) as never;
    const ours = ['https://d2survivors.example/assets/index-abc.js', '/assets/vendor.js', 'https://challenges.cloudflare.com/turnstile/v0/api.js', 'https://analytics.example/script.js', ''];
    expect(outsideScriptNames(at('https://d2survivors.example/', ours))).toEqual([]);
    expect(outsideScriptNames(at('http://localhost:5173/', ['/src/main.ts', '/@vite/client', '/node_modules/.vite/deps/x.js']))).toEqual([]);
    expect(outsideScriptNames(at('https://d2survivors.example/', ['https://d2survival.com/patch/gheed-gamble.js?v=2', '/inject.js', 'https://evil.example/inject.js', 'http://[bad']))).toEqual(['script:gheed-gamble.js', 'script:inject.js']);
    // In the desktop app (file: pages) its own bundle is an /assets/ file of the same place.
    expect(outsideScriptNames(at('file:///C:/app/index.html', ['file:///C:/app/assets/index.js', 'file:///C:/mods/hd-loader.js']))).toEqual(['script:hd-loader.js']);
  });

  it("is unknown on the website (no app), and the app's word once its main process said it", () => {
    expect(integrityNote({ WeakMap } as never)).toEqual({ asar: 'unknown', page: [] });
    _setAsarSeen('patched');
    expect(integrityNote({ WeakMap, __D2ZH: true } as never)).toEqual({ asar: 'patched', page: ['d2_zh'] });
  });
});

group('outsideScripts', () => {
  it('says nothing of a page with its built-ins as the browser made them', () => {
    // Node's EventTarget is written in JS, so a scope of the engine's own built-ins stands in for a browser page.
    expect(outsideScripts({ WeakMap, requestAnimationFrame: Math.max } as never)).toBeNull();
  });

  it('names the d2_zh.js bookmarklet and its version, and each built-in a script replaced', () => {
    const raw = WeakMap.prototype.get;
    class Patched extends WeakMap {}
    Patched.prototype.get = function (this: WeakMap<object, unknown>, key: object) {
      return raw.call(this, key);
    };
    const scope = { WeakMap: Patched, __D2ZH: true, __D2ZH_VERSION: 'V32' };
    Object.defineProperty(scope, 'devicePixelRatio', { get: () => 1, enumerable: true });
    expect(outsideScripts(scope as never)).toBe('the d2_zh.js bookmarklet V32; replaced WeakMap.get, devicePixelRatio');
  });

  /** A Storage class of its own whose get, set and remove are the engine's (Map's), so they read as the browser's. */
  function nativeStorage() {
    class Store extends Map<string, string> {}
    const proto = Store.prototype as unknown as Storage;
    proto.getItem = Map.prototype.get as never;
    proto.setItem = Map.prototype.set as never;
    proto.removeItem = Map.prototype.delete as never;
    return Store as unknown as typeof Storage & (new () => Storage);
  }

  it("says nothing of the beta's own storage, previewStorage's namespacing (HOR-8284)", () => {
    const Store = nativeStorage();
    expect(outsideScripts({ Storage: Store } as never)).toBeNull();
    namespaceStorage(new Store());
    expect(Store.prototype.setItem).not.toBe(Map.prototype.set);
    expect(outsideScripts({ Storage: Store } as never)).toBeNull();
  });

  it("names a setItem anything else replaced, an outside script's wrapping of the beta's included", () => {
    const Live = nativeStorage();
    const raw = Live.prototype.setItem;
    Live.prototype.setItem = function (this: Storage, key: string, value: string) {
      raw.call(this, key, value);
    };
    expect(outsideScripts({ Storage: Live } as never)).toBe('replaced Storage.setItem');

    const Beta = nativeStorage();
    namespaceStorage(new Beta());
    const ours = Beta.prototype.setItem;
    Beta.prototype.setItem = function (this: Storage, key: string, value: string) {
      ours.call(this, key, value);
    };
    expect(outsideScripts({ Storage: Beta } as never)).toBe('replaced Storage.setItem');
  });
});
