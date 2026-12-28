// HOR-8447: the desktop app checks other players' runs in the background. Its pieces that run without a server or an
// app: GAME OPTIONS' HELP CHECK RUNS line and what the page tells the app (src/game/frontend/helpReplays.ts); when and on
// how many cores the app replays, and its hold for the player's frames (desktop/replays.ts); the replay's blind batches and the checksums it names at the ticks a
// player's job asks for (tools/replay/play.ts); and the replay kit's module walk and paths (tools/replay/kit.ts,
// kitLoader.ts). The server's side is online/test/playerReplays.test.ts; the kit's verdicts against the box's are
// docs/reference/replay.md's "The players' replays".
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { helpReplays, HELP_REPLAYS_KEY, type ReplayState } from '../src/game/frontend/helpReplays.ts';
import { optionRows } from '../src/game/frontend/optionRows.ts';
import ko from '../src/game/lang/ko.json';
import { CLOSING_DAY } from '../src/game/online/closing.ts';

type Check = { tick: number; sum: number; batch: { n: number }; blind?: true };
type CheckpointsOf = new (checks: readonly Check[]) => { pending: Check[]; meet(tick: number, world: () => number, met: (c: Check) => unknown): Promise<Check | null> };
const { Checkpoints, actsOf } = (await import('../tools/replay/play.ts' as string)) as {
  Checkpoints: CheckpointsOf;
  actsOf(job: unknown, readTurns: (bytes: Uint8Array, count: number) => unknown[]): { acts: Map<number, { checks: Check[]; tailFrom: number | null }> };
};
const { namedModules, requestsIn } = (await import('../tools/replay/kit.ts' as string)) as { namedModules(): string[]; requestsIn(code: string): string[] };
const { placed, ROOT_MARK, PIXI_MARK } = (await import('../tools/replay/kitLoader.ts' as string)) as { placed(f: unknown, root: string, pixi: string): Record<string, unknown>; ROOT_MARK: string; PIXI_MARK: string };
type Gate = { runBegan(now: number): void; report(p95: number, replaying: boolean, now: number): void; held(now: number): boolean; base(): number | null };
const app = (await import('../desktop/replays.ts' as string)) as {
  mayReplay(s: ReplayState | null, battery: boolean, signedIn: (s: string) => boolean): boolean;
  coresFor(logical: number, free: boolean): number;
  FrameGate: new () => Gate;
  HOLD_LEAST_MS: number;
  FRAMES_STALE_MS: number;
};

/** A page's storage and body, and an app's bridge that keeps what it's told. */
function page(stored: string | null = null, classes: string[] = ['in-camp'], hidden = false) {
  const store = new Map<string, string>(stored === null ? [] : [[HELP_REPLAYS_KEY, stored]]);
  const told: ReplayState[] = [];
  const body = new Set(classes);
  const option = helpReplays({ replays: (s) => void told.push(s) }, { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) }, () => ({ contains: (c: string) => body.has(c) }), () => hidden);
  return { option, told, store, body };
}

describe("GAME OPTIONS' HELP CHECK RUNS (HOR-8447)", () => {
  // Online play open, whatever today is (HOR-9749: a page opens online until the closing dates, closing.ts).
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: CLOSING_DAY - 10 * 86_400_000 }));
  afterEach(() => void vi.useRealTimers());

  test('the desktop app alone has it, after AUTO UPDATE, its words in Korean too', () => {
    const rows = optionRows('game', { inGame: false, updates: true, files: false, replays: true });
    const labels = rows.map((r) => r.label);
    expect(labels.indexOf('HELP CHECK RUNS')).toBe(labels.indexOf('AUTO UPDATE') + 1);
    expect(optionRows('game', { inGame: false, updates: false, files: true }).map((r) => r.label)).not.toContain('HELP CHECK RUNS');
    const row = rows.find((r) => r.label === 'HELP CHECK RUNS')!;
    expect(row.toggle).toBe('replays');
    const k = ko as Record<string, string>;
    for (const text of ['HELP CHECK RUNS', 'HELP CHECK RUNS: *', row.hint!]) expect(k[text], text).toBeTruthy();
    // It says what and when, nothing of how (the owner words it; no anti-cheat details).
    expect(row.hint).not.toMatch(/cheat|checksum|canary|hidden/i);
  });

  test('on by default, kept as turned, and the app told each change', () => {
    const p = page();
    expect(p.option.available).toBe(true);
    expect(p.option.on).toBe(true);
    p.option.setOn(false);
    expect(p.store.get(HELP_REPLAYS_KEY)).toBe('0');
    expect(p.told.at(-1)).toMatchObject({ on: false, free: true });
    expect(page('0').option.on).toBe(false);
  });

  test('free at rest (the menus, the camp) or minimized; a run or the pause menu over one is not', () => {
    for (const [classes, free] of [[['in-camp'], true], [['frontend-open'], true], [['no-run'], true], [['frontend-open', 'frontend-over-run'], false], [[], false]] as const) {
      const p = page(null, [...classes]);
      p.option.setOn(true);
      expect(p.told.at(-1)!.free, classes.join(' ')).toBe(free);
    }
    const minimized = page(null, [], true);
    minimized.option.setOn(true);
    expect(minimized.told.at(-1)!.free).toBe(true);
  });

  test("the frames' 95th percentile told every few seconds of play, null once they stop", () => {
    const p = page(null, []);
    const frames = { total: 0, summary: (last?: number) => ({ frames: last ?? 0, frameP95: 18.26 }) };
    p.option.watch(frames);
    frames.total = 300;
    p.option.sample();
    expect(p.told.at(-1)).toMatchObject({ free: false, frameP95: 18.3 });
    // No frame since (the menus, minimized): none to judge by.
    p.option.sample();
    expect(p.told.at(-1)!.frameP95).toBeNull();
  });

  test('the website has no bridge: no line, nothing told', () => {
    const option = helpReplays(null, null, () => null);
    expect(option.available).toBe(false);
    option.setOn(false);
    expect(option.on).toBe(false);
  });
});

describe('when and how much the app replays (desktop/replays.ts, the owner\'s 22 Nov)', () => {
  test('whenever the app is open with the line on, a known server it is signed in to, on mains power: during runs too', () => {
    const ok: ReplayState = { on: true, free: true, server: 'https://api.d2survivors.example', build: '20261120.1', frameP95: null };
    const signedIn = () => true;
    expect(app.mayReplay(ok, false, signedIn)).toBe(true);
    expect(app.mayReplay({ ...ok, free: false }, false, signedIn)).toBe(true);
    expect(app.mayReplay(ok, true, signedIn)).toBe(false);
    expect(app.mayReplay({ ...ok, on: false }, false, signedIn)).toBe(false);
    expect(app.mayReplay({ ...ok, server: 'https://elsewhere.example' }, false, signedIn)).toBe(false);
    expect(app.mayReplay({ ...ok, server: null }, false, signedIn)).toBe(false);
    expect(app.mayReplay(ok, false, () => false)).toBe(false);
    expect(app.mayReplay(null, false, signedIn)).toBe(false);
  });

  test('cores: one during a run on 4 logical cores or more, none below; half at rest, 3 at most', () => {
    expect([2, 3, 4, 8, 16].map((n) => app.coresFor(n, false))).toEqual([0, 0, 1, 1, 1]);
    expect([1, 2, 4, 6, 8, 16].map((n) => app.coresFor(n, true))).toEqual([0, 1, 2, 3, 3, 3]);
  });

  test("held for a run's baseline, then whenever its frames slow clearly past it, and let go as they recover", () => {
    const g = new app.FrameGate();
    let t = 0;
    g.runBegan(t);
    expect(g.held(t)).toBe(true);
    g.report(16.7, false, (t += 5000));
    expect(g.base()).toBe(16.7);
    expect(g.held(t)).toBe(false);
    // A little slower: within the band, it goes on.
    g.report(19, true, (t += 5000));
    expect(g.held(t)).toBe(false);
    // Clearly slower (16.7 × 1.25 and 2 ms past it): held.
    g.report(25, true, (t += 5000));
    expect(g.held(t)).toBe(true);
    // Recovered, but not before the hold's least.
    g.report(16.9, false, (t += 5000));
    expect(g.held(t)).toBe(true);
    g.report(16.9, false, (t += app.HOLD_LEAST_MS));
    expect(g.held(t)).toBe(false);
    // Slow again within the minute: held twice as long.
    g.report(26, true, (t += 5000));
    g.report(16.8, false, (t += app.HOLD_LEAST_MS));
    expect(g.held(t)).toBe(true);
    g.report(16.8, false, (t += app.HOLD_LEAST_MS));
    expect(g.held(t)).toBe(false);
  });

  test('frames that stop (the menus, minimized) hold nothing', () => {
    const g = new app.FrameGate();
    g.runBegan(0);
    expect(g.held(app.FRAMES_STALE_MS + 1)).toBe(false);
  });
});

describe("a player's job in the replay (tools/replay/play.ts)", () => {
  const batch = (n: number, from: number, count: number, sum: number | null, blind?: true) => ({ n, act: 1, from, count, turns: '', sum, ...(blind && { blind }) });
  const read = (_: Uint8Array, count: number) => Array.from({ length: count }, () => ({ intent: {} }));

  test('a blind batch is a checkpoint met as it comes, never a Hardcore tail', () => {
    const job = { acts: [{ n: 1 }], upTo: 1, batches: [batch(1, 0, 900, 11), batch(2, 900, 900, null, true), batch(3, 1800, 900, 33)] };
    const { acts } = actsOf(job, read);
    const act = acts.get(1)!;
    expect(act.tailFrom).toBeNull();
    expect(act.checks.map((c) => [c.tick, c.blind ?? false])).toEqual([
      [900, false],
      [1800, true],
      [2700, false],
    ]);
    // A batch with no checksum and no blind is a tail's, as ever.
    expect(actsOf({ ...job, batches: [batch(1, 0, 900, 11), batch(2, 900, 30, null)] }, read).acts.get(1)!.tailFrom).toBe(900);
  });

  test('the world against a blind checkpoint: met whatever it reads; the next still checked', async () => {
    const checks = new Checkpoints([
      { tick: 900, sum: 0, batch: { n: 2 }, blind: true },
      { tick: 1800, sum: 0xabc, batch: { n: 3 } },
    ]);
    const met: number[] = [];
    expect(await checks.meet(900, () => 0x123, (c) => met.push(c.batch.n))).toBeNull();
    expect(met).toEqual([2]);
    // The next one parts where the world differs, as ever.
    for (let t = 1800; t <= 1808; t++) expect(await checks.meet(t, () => 0x999, () => {})).toBe(t - 1800 >= 8 ? checks.pending[0] : null);
  });
});

describe('the replay kit (tools/replay/kit.ts)', () => {
  test('walks from every module the replay loads by name, the browser generator first', () => {
    const named = namedModules();
    expect(named[0]).toBe('/src/game/cosmeticRandom.ts');
    for (const id of ['/src/game/Game.ts', '/tools/harness/seed.ts', '/src/game/inputLog.ts', '/src/game/checksum.ts', '/src/game/online/runPatch.ts', '/src/game/cowLevel.ts']) expect(named).toContain(id);
  });

  test("reads a module's requests, comments before a dynamic import's included", () => {
    const code = '__vite_ssr_import__("/src/a.ts", {importedNames:["x"]});\nawait __vite_ssr_dynamic_import__(\n\t/* @vite-ignore */\n\t"/src/b.ts"\n);\n__vite_ssr_import__("pixi.js");';
    expect(requestsIn(code)).toEqual(['/src/a.ts', '/src/b.ts', 'pixi.js']);
  });

  test("puts a module on the kit's root, and Pixi on its one file", () => {
    expect(placed({ code: '', file: `${ROOT_MARK}src/a.ts`, id: `${ROOT_MARK}src/a.ts`, url: '/src/a.ts' }, '/kit/', 'file:///kit/pixi.mjs')).toMatchObject({ file: '/kit/src/a.ts', id: '/kit/src/a.ts' });
    expect(placed({ externalize: PIXI_MARK, type: 'module' }, '/kit/', 'file:///kit/pixi.mjs')).toEqual({ externalize: 'file:///kit/pixi.mjs', type: 'module' });
    expect(placed({ externalize: 'node:fs', type: 'builtin' }, '/kit/', 'x')).toEqual({ externalize: 'node:fs', type: 'builtin' });
  });
});

// HOR-9129: the app's lease ask (desktop/replays.ts) waits 60 s for its answer, where it gave up at 20 s while the server
// wrote the lease all the same (HOR-9127, 5 Dec: two in three leases never reached their app); an ask that failed is
// asked again in 60 s, not 10 minutes; each ask names the leases the app is really playing, so the server hands it back
// the one it never got (online/src/playerReplays.ts `lease`); and a lease it already plays is never started twice.
describe("the app's lease ask (desktop/replays.ts, HOR-9129)", () => {
  type Sent = { method: string; path: string; body: Record<string, unknown> | null; ms: number | undefined };
  type Answer = { status: number | null; body: string | null };

  /** The app started on its own build's kit, Electron and the app's session stood in for, the server's answers `answer`. */
  async function startApp(answer: (sent: Sent, asks: number) => Answer) {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { gzipSync } = await import('node:zlib');
    const { EventEmitter } = await import('node:events');
    const forks: (InstanceType<typeof EventEmitter> & { messages: unknown[] })[] = [];
    vi.resetModules();
    vi.doMock('electron', () => ({
      powerMonitor: { isOnBatteryPower: () => false, on: () => {} },
      utilityProcess: {
        fork: () => {
          const child = Object.assign(new EventEmitter(), { messages: [] as unknown[], pid: undefined, kill: () => {}, postMessage: (m: unknown) => child.messages.push(m) });
          forks.push(child);
          return child;
        },
      },
    }));
    vi.doMock('../desktop/online.ts', () => ({ allowedServer: (s: unknown) => (typeof s === 'string' ? s : null), signedInAt: () => true }));
    const { startReplays } = (await import('../desktop/replays.ts' as string)) as {
      startReplays(o: { send: (...a: unknown[]) => Promise<Answer>; kit: string; d2: string; cores: number; log: (line: string) => void }): { state(s: ReplayState): void; close(): void };
    };
    const dir = mkdtempSync(join(tmpdir(), 'd2s-lease-ask-'));
    const kit = join(dir, 'kit');
    mkdirSync(join(kit, 'tools', 'replay'), { recursive: true });
    writeFileSync(join(kit, 'kit.json'), JSON.stringify({ build: BUILD, commit: 'abc' }));
    writeFileSync(join(kit, 'modules.json.gz'), gzipSync('{}'));
    writeFileSync(join(kit, 'tools', 'replay', 'worker.cjs'), '');
    const sent: Sent[] = [];
    let asks = 0;
    const send = vi.fn(async (_server: unknown, _build: unknown, method: unknown, path: unknown, body: unknown, ms: unknown) => {
      const one: Sent = { method: String(method), path: String(path), body: typeof body === 'string' ? (JSON.parse(body) as Record<string, unknown>) : null, ms: ms as number | undefined };
      sent.push(one);
      if (one.path === '/v1/replays/lease') asks++;
      return answer(one, asks);
    });
    const replays = startReplays({ send, kit, d2: join(dir, 'd2'), cores: 8, log: () => {} });
    replays.state({ on: true, free: true, server: 'https://api.test', build: BUILD, frameP95: null });
    return { replays, sent, forks, asked: () => sent.filter((s) => s.path === '/v1/replays/lease') };
  }

  const BUILD = '20261208.1';
  const leaseOf = (id: string) => ({ status: 200, body: JSON.stringify({ lease: id.padEnd(24, 'x'), job: { id: 'j', build: BUILD, data: 'abc1230000000000' }, due: Date.now() + 1_200_000 }) });
  const none = { status: 200, body: JSON.stringify({ none: true, again: 60 }) };

  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock('electron');
    vi.doUnmock('../desktop/online.ts');
  });

  test('the ask waits 60 s for its answer', async () => {
    const { replays, asked } = await startApp(() => none);
    await vi.waitFor(() => expect(asked()).toHaveLength(1));
    expect(asked()[0].ms).toBe(60_000);
    replays.close();
  });

  test('an ask that failed is asked again in 60 s, not 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { replays, asked } = await startApp(() => ({ status: null, body: null }));
    await vi.waitFor(() => expect(asked()).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(59_000);
    expect(asked()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.waitFor(() => expect(asked()).toHaveLength(2));
    replays.close();
  });

  test('each ask names the leases the app is playing, and a lease it already plays is never started twice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    // The first ask leases "one"; every ask after it is answered "one" again, as an older server may hand it.
    const { replays, sent, forks, asked } = await startApp(() => leaseOf('one'));
    await vi.waitFor(() => expect(forks).toHaveLength(1));
    expect(asked()[0].body).toMatchObject({ held: [] });
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(asked().length).toBeGreaterThan(1));
    expect(asked()[1].body).toMatchObject({ held: ['one'.padEnd(24, 'x')] });
    // Not started again, and not given up: it's playing.
    expect(forks).toHaveLength(1);
    expect(sent.filter((s) => s.path.endsWith('/drop'))).toEqual([]);
    replays.close();
  });
});
