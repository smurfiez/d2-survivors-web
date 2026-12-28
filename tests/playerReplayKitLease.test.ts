// The desktop app on a lease for another build's run (desktop/replays.ts with replayKits.ts): it says it fetches kits,
// fetches the kit the lease named, checks it, and replays with it in a utility process as with its own; a kit that
// isn't the lease's gives the lease up and the app asks for its own build's runs alone for an hour. Electron and the
// app's session are stood in for.
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// kitPack.ts, replays.ts and replayKits.ts by names the type-check doesn't follow (their Node file system calls are
// typed past vite-node.d.ts's).
const { kitSha, packKit } = (await import('../tools/replay/kitPack.ts' as string)) as { kitSha(bytes: Uint8Array): string; packKit(dir: string): Uint8Array };

const forks: { path: string; child: EventEmitter & { messages: unknown[] } }[] = [];
vi.mock('electron', () => ({
  powerMonitor: { isOnBatteryPower: () => false, on: () => {} },
  utilityProcess: {
    fork: (path: string) => {
      const child = Object.assign(new EventEmitter(), { messages: [] as unknown[], pid: undefined, kill: () => {}, postMessage: (m: unknown) => child.messages.push(m) });
      forks.push({ path, child });
      return child;
    },
  },
}));
vi.mock('../desktop/online.ts', () => ({ allowedServer: (s: unknown) => (typeof s === 'string' ? s : null), signedInAt: () => true }));
type Send = (server: string, build: string, method: string, path: string, body: string | undefined) => Promise<{ status: number; body: string }>;
type Bytes = (server: string, build: string, path: string, most: number) => Promise<{ status: number | null; bytes: Uint8Array | null }>;
const { startReplays, KITS_OFF_MS } = (await import('../desktop/replays.ts' as string)) as {
  startReplays(o: { send: Send; bytes: Bytes; kit: string; kits: string; d2: string; cores: number; log: (line: string) => void }): {
    state(s: { on: boolean; free: boolean; server: string; build: string }): void;
    close(): void;
  };
  KITS_OFF_MS: number;
};
const { kitFolder } = (await import('../desktop/replayKits.ts' as string)) as { kitFolder(kit: { build: string; sha256: string; bytes: number }): string };

const SERVER = 'https://api.test';
const OWN = '20261124.1';
const OLD = '20261120.1';
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'd2s-kit-lease-'));
  forks.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

/** A kit folder of `build` (kit.ts's shape, small). */
function kitAt(at: string, build: string) {
  mkdirSync(join(at, 'tools', 'replay'), { recursive: true });
  mkdirSync(join(at, 'public'), { recursive: true });
  writeFileSync(join(at, 'kit.json'), JSON.stringify({ build, commit: 'abc' }));
  writeFileSync(join(at, 'modules.json.gz'), gzipSync('{}'));
  writeFileSync(join(at, 'tools', 'replay', 'worker.cjs'), '');
  return at;
}

/** The app started on build OWN with a lease for a run of OLD waiting, its kit served as `served`. */
function app(served: (bytes: Uint8Array) => Uint8Array | null) {
  const own = kitAt(join(dir, 'own'), OWN);
  const bytes = packKit(kitAt(join(dir, 'old-src'), OLD));
  const kit = { build: OLD, sha256: kitSha(bytes), bytes: bytes.length };
  const asks: Record<string, unknown>[] = [];
  const dropped: string[] = [];
  let leases = 0;
  const send = vi.fn(async (_server: string, _build: string, _method: string, path: string, body: string | undefined) => {
    if (path === '/v1/replays/lease') {
      const asked = JSON.parse(body ?? '{}') as Record<string, unknown>;
      asks.push(asked);
      // As the server does: another build's run to an app that fetches kits alone.
      if (asked.kits !== true) return { status: 200, body: JSON.stringify({ none: true, again: 60 }) };
      leases++;
      return { status: 200, body: JSON.stringify({ lease: `lease${leases}`.padEnd(24, 'x'), job: { id: 'j', build: OLD, data: 'abc1230000000000' }, due: Date.now() + 1_200_000, kit }) };
    }
    if (path.endsWith('/drop')) dropped.push(path);
    return { status: 200, body: '{}' };
  });
  const fetched: string[] = [];
  const replays = startReplays({
    send,
    bytes: async (_s, _b, path) => (fetched.push(path), { status: 200, bytes: served(bytes) }),
    kit: own,
    kits: join(dir, 'kits'),
    d2: join(dir, 'd2'),
    cores: 8,
    log: () => {},
  });
  replays.state({ on: true, free: true, server: SERVER, build: OWN });
  return { replays, kit, asks, dropped, fetched };
}

describe("another build's run (desktop/replays.ts, replayKits.ts)", () => {
  test("the app says it fetches kits, fetches the lease's, and replays with it as with its own", async () => {
    const { replays, kit, asks, fetched } = app((b) => b);
    await vi.waitFor(() => expect(forks.length).toBeGreaterThan(0));
    expect(asks[0]).toMatchObject({ kits: true, slots: 3 });
    expect(fetched).toEqual([`/v1/replays/kit/${OLD}`]);
    const folder = join(dir, 'kits', kitFolder(kit));
    expect(forks[0].path).toBe(join(folder, 'tools', 'replay', 'worker.cjs'));
    expect(forks[0].child.messages[0]).toMatchObject({ job: { build: OLD }, publicDir: join(folder, 'public'), d2Dir: join(dir, 'd2') });
    replays.close();
  });

  test("a kit that isn't the lease's gives the lease up, plays nothing, and the app asks for its own build alone for an hour", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { replays, asks, dropped } = app((b) => b.slice(1));
    await vi.waitFor(() => expect(dropped).toHaveLength(1));
    expect(forks).toEqual([]);
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.waitFor(() => expect(asks.length).toBeGreaterThan(1));
    expect(asks[1].kits).toBeUndefined();
    await vi.advanceTimersByTimeAsync(KITS_OFF_MS);
    // A minute an ask: its own build's alone for the hour, then kits again (and given up again: the same wrong kit).
    const withKits = asks.flatMap((a, i) => (a.kits === true ? [i] : []));
    expect(withKits).toHaveLength(2);
    expect(withKits[1]).toBeGreaterThanOrEqual(KITS_OFF_MS / 60_000 - 1);
    expect(dropped).toHaveLength(2);
    expect(forks).toEqual([]);
    replays.close();
  });
});
