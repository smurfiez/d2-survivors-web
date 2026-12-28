// The beta update's gate 4 (HOR-7810, tools/replay/bundle.ts `box`): the replay box TAKES this checkout's simulation,
// handed it under the name the server serves as the Worker hands it, or the update stops with online held. On 12 Nov
// the put and its check passed, the box refused "dev.<etag>" (HOR-7804), and every replay of the night erred: only a
// player's run found it. Against this checkout's own replay service (its key on), and a box as 12 Nov's that refuses.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// bundle.ts by a name the type-check doesn't follow (its Node file system calls are typed past vite-node.d.ts's).
const BUNDLE = '../tools/replay/bundle.ts';
interface BoxOps {
  reach(): Promise<string | null>;
  rebuild(): Promise<string | null>;
}
const { encodeBundle, extraction, handBox, makeBuild, sourceHere } = (await import(BUNDLE)) as {
  encodeBundle(bundle: unknown): Uint8Array;
  extraction(): string;
  handBox(target: 'staging' | 'live', id: string, env: NodeJS.ProcessEnv, look: boolean, ops?: BoxOps): Promise<boolean>;
  makeBuild(id?: string): unknown;
  sourceHere(): string;
};
/** The box's ssh stood in for: each call noted, the rebuild doing `rebuilt` (nothing, by default: a rebuild that didn't take). */
const ops = (o: { reach?: string | null; rebuild?: string | null; rebuilt?: () => Promise<void> } = {}) => {
  const calls: string[] = [];
  return {
    calls,
    reach: async () => (calls.push('reach'), o.reach ?? null),
    rebuild: async () => {
      calls.push('rebuild');
      await o.rebuilt?.();
      return o.rebuild ?? null;
    },
  };
};
/** The replay service at `file` started on `port` (0: any), its key on; its URL once it's listening. */
const start = (file: string, data: string, port = 0) => {
  const proc = spawn(process.execPath, [file, '--port', String(port), '--data', data], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, REPLAY_KEY: KEY } });
  const url = new Promise<string>((done) => {
    proc.stdout!.on('data', (text: Buffer) => {
      const at = /"listening":(\d+)/.exec(text.toString())?.[1];
      if (at) done(`http://127.0.0.1:${at}`);
    });
  });
  return { proc, url };
};

const KEY = 'box-key-for-the-test';
const ADMIN = 'admin-key-for-the-test';
const hasD2 = (() => {
  try {
    return existsSync(join(extraction(), 'itemstats.json'));
  } catch {
    return false;
  }
})();

let child: ChildProcess;
let box = '';
let admin: Server;
let adminBase = '';
/** What the stand-in server says it serves (GET /v1/admin/simulation): this checkout's, unless a test changes it. */
let served: Record<string, unknown> = {};
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-box-'));
const listen = (s: Server) => new Promise<string>((done) => s.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(s.address() as { port: number }).port}`)));

beforeAll(async () => {
  if (!hasD2) return;
  child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data')], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, REPLAY_KEY: KEY } });
  box = await new Promise<string>((done) => {
    child.stdout!.on('data', (text: Buffer) => {
      const port = /"listening":(\d+)/.exec(text.toString())?.[1];
      if (port) done(`http://127.0.0.1:${port}`);
    });
  });
  const md5 = createHash('md5').update(encodeBundle(makeBuild('dev'))).digest('hex');
  served = { build: 'dev', etag: md5, served: `dev.${md5.slice(0, 12)}`, places: [{ place: 'url', answers: true, holds: false }] };
  admin = createServer((req, res) => {
    const ok = req.headers.authorization === `Bearer ${ADMIN}` && req.url!.startsWith('/v1/admin/simulation');
    res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' }).end(JSON.stringify(ok ? served : { error: 'unauthorized' }));
  });
  adminBase = await listen(admin);
}, 60_000);
afterAll(() => {
  child?.kill();
  admin?.close();
  rmSync(dir, { recursive: true, force: true });
});

const env = (url: string, key = KEY) => ({ ...process.env, D2S_REPLAY_URL: url, D2S_ONLINE_BASE: adminBase, ONLINE_STAGING_REPLAY_KEY: key, ONLINE_STAGING_ADMIN_KEY: ADMIN });

describe.skipIf(!hasD2)("the replay box takes the served build (bundle.ts box, the beta update's gate 4)", () => {
  it('--look: it answers and takes the key, nothing handed over; a wrong key fails', async () => {
    expect(await handBox('staging', 'dev', env(box), true)).toBe(true);
    expect(await handBox('staging', 'dev', env(box, 'wrong'), true)).toBe(false);
    const health = (await (await fetch(`${box}/health`)).json()) as { builds: string[] };
    expect(health.builds).toEqual([]);
  });

  it('hands this checkout\'s simulation and sim pack to the box as the Worker does, and its /health lists them; again, held already', async () => {
    expect(await handBox('staging', 'dev', env(box), false)).toBe(true);
    const health = (await (await fetch(`${box}/health`)).json()) as { builds: string[]; packs: string[] };
    expect(health.builds).toContain(served.served);
    expect(health.packs).toHaveLength(1);
    expect(await handBox('staging', 'dev', env(box), false)).toBe(true);
  }, 120_000);

  it("a box that refuses the served name (12 Nov's image, HOR-7804) fails it", async () => {
    const old = createServer((req, res) => {
      // Its source this commit's, so the hand-over is what's tried (an older service is the next tests').
      if (req.url === '/health') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, packs: [], builds: [], source: sourceHere() }));
      req.resume();
      req.on('end', () => {
        const refused = req.url!.startsWith('/builds/dev.');
        res.writeHead(refused ? 400 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(refused ? { error: `that's build dev, not build ${req.url!.slice(8)}` } : { taken: 'x' }));
      });
    });
    const url = await listen(old);
    try {
      expect(await handBox('staging', 'dev', env(url), false)).toBe(false);
    } finally {
      old.close();
    }
  }, 120_000);

  it('a server serving another simulation than this checkout\'s (HOR-7718) fails it before anything is handed over', async () => {
    const was = served;
    served = { ...was, etag: '0'.repeat(32), served: 'dev.000000000000' };
    try {
      expect(await handBox('staging', 'dev', env(box), false)).toBe(false);
    } finally {
      served = was;
    }
  }, 60_000);

  it("a box that takes the build but says no spareJobs (13 Nov's: every background job parked) fails it at the end (HOR-7849)", async () => {
    const took: string[] = [];
    const noSpare = createServer((req, res) => {
      if (req.url === '/health') {
        const name = (p: string) => took.filter((t) => t.startsWith(p)).map((t) => t.slice(p.length));
        return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, packs: name('/packs/'), builds: name('/builds/'), source: sourceHere() }));
      }
      req.resume();
      req.on('end', () => {
        took.push(req.url!);
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"taken":"x"}');
      });
    });
    const url = await listen(noSpare);
    try {
      expect(await handBox('staging', 'dev', env(url), false)).toBe(false);
      expect(took).toHaveLength(2);
    } finally {
      noSpare.close();
    }
  }, 120_000);

  it('a box that does not answer fails it', async () => {
    expect(await handBox('staging', 'dev', env('http://127.0.0.1:9'), true)).toBe(false);
  });

  it("a box on 12 Nov's service (no source said, no spareJobs: 13 Nov's update left it so) is rebuilt, then takes the build", async () => {
    let old: Server | null = createServer((req, res) => {
      if (req.url === '/health') return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, packs: [], builds: [], running: 0, waiting: 0, workers: 2 }));
      res.writeHead(500).end();
    });
    const url = await listen(old);
    const port = Number(new URL(url).port);
    let fresh: ChildProcess | null = null;
    // The rebuild: the old service stopped, this checkout's started in its place, as docker build and the restart do.
    const box = ops({
      rebuilt: async () => {
        await new Promise<void>((done) => old!.close(() => done()));
        old = null;
        fresh = start('tools/replay/service.ts', join(dir, 'rebuilt'), port).proc;
      },
    });
    try {
      expect(await handBox('staging', 'dev', env(url), false, box)).toBe(true);
      expect(box.calls).toEqual(['rebuild']);
      const health = (await (await fetch(`${url}/health`)).json()) as { source: string; spareJobs: boolean; builds: string[] };
      expect(health).toMatchObject({ source: sourceHere(), spareJobs: true });
      expect(health.builds).toContain(served.served);
    } finally {
      old?.close();
      (fresh as ChildProcess | null)?.kill();
    }
  }, 120_000);
});

// The box runs this commit's replay service (HOR-7845), or gate 4 rebuilds it. Needs no D2: it's proven before anything is
// made or handed over.
describe("the replay box's service is this commit's (bundle.ts box, HOR-7845)", () => {
  const work = mkdtempSync(join(tmpdir(), 'd2s-replay-service-'));
  // An older service: this checkout's files, one changed, run from a folder of their own as the box's image holds them.
  const olderDir = join(work, 'older');
  let here: ReturnType<typeof start>;
  let older: ReturnType<typeof start>;
  beforeAll(async () => {
    const { mkdirSync } = await import('node:fs');
    mkdirSync(olderDir, { recursive: true });
    for (const name of ['Dockerfile', 'service.ts', 'format.ts']) copyFileSync(join('tools/replay', name), join(olderDir, name));
    appendFileSync(join(olderDir, 'service.ts'), '\n// an older service\n');
    here = start('tools/replay/service.ts', join(work, 'here'));
    older = start(join(olderDir, 'service.ts'), join(work, 'older-data'));
    await Promise.all([here.url, older.url]);
  }, 60_000);
  afterAll(() => {
    here?.proc.kill();
    older?.proc.kill();
    rmSync(work, { recursive: true, force: true });
  });
  const boxEnv = (url: string) => ({ ...process.env, D2S_REPLAY_URL: url, ONLINE_STAGING_REPLAY_KEY: KEY, ONLINE_STAGING_ADMIN_KEY: ADMIN, D2S_BOX_WAIT_MS: '500' });

  it("/health says the service's source: a checkout's tools/replay as bundle.ts reads it, an edited one not", async () => {
    const said = async (url: string) => ((await (await fetch(`${url}/health`)).json()) as { source: string }).source;
    expect(await said(await here.url)).toBe(sourceHere());
    expect(await said(await older.url)).toMatch(/^[0-9a-f]{16}$/);
    expect(await said(await older.url)).not.toBe(sourceHere());
  });

  it('the look (gate 1e): this commit\'s passes; an older one passes only where ssh reaches the box to rebuild it, and rebuilds nothing', async () => {
    const same = ops();
    expect(await handBox('staging', 'dev', boxEnv(await here.url), true, same)).toBe(true);
    expect(same.calls).toEqual([]);
    const reachable = ops();
    expect(await handBox('staging', 'dev', boxEnv(await older.url), true, reachable)).toBe(true);
    expect(reachable.calls).toEqual(['reach']);
    const unreachable = ops({ reach: 'no D2_REPLAY_HOST in .env.deploy' });
    expect(await handBox('staging', 'dev', boxEnv(await older.url), true, unreachable)).toBe(false);
    expect(unreachable.calls).toEqual(['reach']);
  });

  it('gate 4: an older service is rebuilt; a rebuild that fails, or after which it still runs the older one, stops the update', async () => {
    const failed = ops({ rebuild: 'docker build failed' });
    expect(await handBox('staging', 'dev', boxEnv(await older.url), false, failed)).toBe(false);
    expect(failed.calls).toEqual(['rebuild']);
    const didnt = ops();
    expect(await handBox('staging', 'dev', boxEnv(await older.url), false, didnt)).toBe(false);
    expect(didnt.calls).toEqual(['rebuild']);
    // Nothing handed to it either way.
    const health = (await (await fetch(`${await older.url}/health`)).json()) as { builds: string[]; packs: string[] };
    expect([health.builds, health.packs]).toEqual([[], []]);
  }, 30_000);

  it("the box over ssh: without D2_REPLAY_HOST or D2_DEPLOY_KEY it can't be rebuilt, said so before anyone is warned", async () => {
    const { D2_REPLAY_HOST: _h, D2_DEPLOY_KEY: _k, ...rest } = process.env;
    expect(await handBox('staging', 'dev', { ...rest, D2S_REPLAY_URL: await older.url, ONLINE_STAGING_REPLAY_KEY: KEY }, true)).toBe(false);
  });
});
