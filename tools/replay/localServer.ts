/**
 * The online server in Node for the replay service's check (HOR-7090, check.ts): the Worker's own code
 * (online/src/index.ts, its account objects and the game's rules) on the tests' fake bindings (online/test/bindings.ts:
 * D1 and each object's storage on node:sqlite, R2 and the queue in memory), its replays sent to a replay service by
 * URL (REPLAY_PLACE 'url', the VPS's way), and its queue delivered as Cloudflare would. Never deployed; staging is the
 * real thing.
 *
 * The server's clock is the caller's: a call may carry `x-d2s-now` (ms), as a headless page's virtual clock runs
 * faster than real time; the queue's work runs at the last time seen.
 *
 *   node tools/replay/localServer.ts --replay-url http://127.0.0.1:<port> [--port 0] [--sample all|none|<rate>]
 *     [--pack file] [--build file]     a sim pack and a build bundle (bundle.ts) put into its buckets
 *     [--place url,containers]         REPLAY_PLACE ('url' unset)
 *     [--replay-key key]               REPLAY_KEY, the service at --replay-url's
 *     [--containers-url url]           Containers stood in for: the Replayer object (replayer.ts), its container a
 *                                      replay service at this URL (overflow.ts, HOR-7092)
 *     [--consumers 1] [--batch all]    the queue's consumers at once (max_concurrency) and each one's batch
 *     [--hold]                         nothing delivered till POST /local/deliver (a burst of jobs at once)
 *     [--origin http://localhost:5173] a page's origin a browser may call from (ALLOWED_ORIGINS; chaos.ts, HOR-8181)
 *     [--wall]                         a call without `x-d2s-now` reads Node's own clock, not the last one said: a
 *                                      real browser's page (chaos.ts), whose calls can't carry it, plays in real time
 *     [--beta-copy on|off]             BETA_COPY (on): off for check.ts's stand-in for live (HOR-8709), whose
 *                                      sessions the beta's one sign-in checks
 *     [--live-url http://127.0.0.1:N]  LIVE_API: the live the beta's one sign-in asks (HOR-8709, liveSignIn.ts)
 *     [--fault replay-pit]             30 Nov's server (HOR-8852): REPLAY TERROR N runs held to the Pit's no-loot bounds
 *                                      while the game drops loot all run (the modes gate's red case, HOR-8981)
 * POST /local/give {mode, cls, grid, item} puts `item` into `cls`'s inventory, or her stash's own tab (`grid: 'stash'`), in
 * every account's save of `mode` (HOR-7090: a case that needs her holding something no fresh save has, an essence
 * stack), as a test dresses a save.
 * POST /local/restart makes every account object again on its own storage, its memory gone, as a deploy swaps the Worker
 * (HOR-7716's check: a run across an online update). POST /local/alarms fires every object's alarm due by the call's
 * `x-d2s-now`, as Cloudflare would (a run's silence; nothing fires them otherwise); `/local/alarms?early` fires every
 * alarm set, due or not, at that clock, as Cloudflare's may come early (HOR-8688: a run whose batches are held has its
 * alarm 10 minutes on, runs.ts HOLD_ALARM_MS, past any case's clock). The moderator's calls take
 * ADMIN_KEY, printed with the port.
 * POST /local/terror {mode, cls, open, best?} opens `cls`'s Terror at tier `open` (fresh offers) in every account's save of
 * `mode`, as the smoke key's smoke-terror does past its cap of 50, cleared and her best at `best` (chaos.ts's deep tiers
 * and their REPLAYs, HOR-8181).
 * POST /local/drop-pack {id} takes the sim pack of game data `id` out of its tables bucket (HOR-8709: check.ts betapack,
 * a server that holds no pack for the page's data, as the beta held none for its testers' extractions).
 * POST /local/save {mode, save} makes `save` every account's save of `mode`, whole (HOR-7457's soak: a hero who beat Hell's
 * Baal, tools/harness/heroes/, so a Terror tier, the Training Ground and the Forge on her gear can be played).
 * Prints {"listening": port} once it's up, and the Worker's line for each replay ({"replay": ...}).
 */
import { readFileSync } from 'node:fs';
import { createServer as httpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../..', import.meta.url));
// The Worker's modules through Vite, as the tests load them: its TypeScript and the game's modules it bundles.
const vite = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, define: { __BUILD__: JSON.stringify('dev') } });
await vite.ssrLoadModule('/online/src/gameShim.ts');
const bindings = await vite.ssrLoadModule('/online/test/bindings.ts');
const { handle } = await vite.ssrLoadModule('/online/src/index.ts');
// --fault replay-pit (HOR-8981): the server of 30 Nov's night (HOR-8852), whose runs.ts pitRun held every REPLAY TERROR N
// run to the Pit's bounds whatever its switch, while the game (pit.ts PIT off) drops loot all run in them: its rules
// say the Pit is on and no tier run's offer is the Pit's, so a replay alone is held to it. The modes gate must FAIL here.
const fault = opt('fault', '');
if (fault && fault !== 'replay-pit') throw new Error(`localServer.ts: no fault "${fault}" (replay-pit)`);
const { consume, packKey, pullReplays, buildKey, Replayer, d2rKey } = await vite.ssrLoadModule('/online/src/replayer.ts');
// --d2r (HOR-4429): the pack is a D2R extraction's that has the Warlock, as the release puts it (bundle.ts: its mark
// `sim/<data>.d2r` beside it, warlock.json beside itemstats.json), and the server holds D2R's rules beside the classic
// game's, a second copy of the game's modules with him installed, as the Worker's bundle does (online/worker.ts). An
// account's first start on that data puts it on D2R's rules, so the check plays the Warlock online as a D2R player does.
const d2r = args.includes('--d2r');
if (d2r) {
  const his = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, define: { __BUILD__: JSON.stringify('dev') } });
  await his.ssrLoadModule('/online/src/gameShim.ts');
  process.env.D2S_WARLOCK = '1';
  const { d2rRules } = await his.ssrLoadModule('/online/d2rRules.ts');
  delete process.env.D2S_WARLOCK;
  const { rules, useRules } = await vite.ssrLoadModule('/online/src/rules.ts');
  useRules(rules(), d2rRules);
}
// The fault after --d2r: an account on D2R's data plays D2R's rules, so the fault is put into both (16 Dec: the modes
// gate's account went to D2R's rules on its first run, the classic ones alone faulted, and the gate rightly passed).
if (fault === 'replay-pit') {
  const { rules, useRules } = await vite.ssrLoadModule('/online/src/rules.ts');
  const faulted = (r: Record<string, unknown>) => ({ ...r, pitOn: () => true, pitRun: () => false });
  useRules(faulted(rules()), d2r ? faulted(rules(true)) : null);
}
const { AccountObject } = await vite.ssrLoadModule('/online/src/account.ts');
// A save is kept in pieces past one storage value (pieces.ts, HOR-7752): read and written through them, never its column.
const { readText, storeText } = await vite.ssrLoadModule('/online/src/pieces.ts');
type HeldStorage = { sql: unknown; transactionSync<T>(write: () => T): T; db: { prepare(sql: string): { get(): unknown; run(...a: unknown[]): unknown } } };
/** Each `mode` object's save, changed by `change` and written back one version on: how many it changed. */
function changeSaves(mode: string, change: (save: Record<string, unknown>) => Record<string, unknown>): number {
  let given = 0;
  for (const [name, { storage }] of accounts.objects as Map<string, { storage: HeldStorage }>) {
    if (!name.endsWith(`:${mode}`)) continue;
    const row = storage.db.prepare('SELECT version, data FROM save WHERE one = 1').get() as { version: number; data: string | null } | undefined;
    if (!row?.data) continue;
    const save = change(JSON.parse(readText(storage.sql, 'save', row.data)) as Record<string, unknown>);
    storage.transactionSync(() => storage.db.prepare('UPDATE save SET version = ?, data = ? WHERE one = 1').run(row.version + 1, storeText(storage.sql, 'save', JSON.stringify(save))));
    given++;
  }
  return given;
}

const SMOKE_KEY = 'local-smoke-key';
const ADMIN_KEY = 'local-admin-key-0123456789abcdef0123456789';
const { d1 } = bindings.fakeD1();
const tables = bindings.fakeBucket();
const runs = bindings.fakeBucket();
await tables.put('itemstats.json', JSON.stringify(bindings.itemStats()));
// And the hirelings' table (HOR-7594), as online/tables.ts puts staging's: without it the server builds no hireling's doll,
// and every move on his doll mid-run was refused `gone`, her copy loaded over with the server's (HOR-7724: the check's
// hireling cases, proven now and then, refused now and then, as a later read of that copy parted the run).
const hirelings = bindings.hirelingsTable();
if (hirelings) await tables.put('hirelings.json', JSON.stringify(hirelings));
for (const [flag, bucket, key] of [
  ['pack', tables, packKey],
  ['build', runs, buildKey],
] as const) {
  const file = opt(flag, '');
  if (!file) continue;
  const id = opt(`${flag}-id`, '');
  await bucket.put(key(id), new Uint8Array(readFileSync(file)));
  if (flag === 'pack' && d2r) {
    await tables.put(d2rKey(id), new Uint8Array(0));
    await tables.put('warlock.json', readFileSync(fileURLToPath(new URL('../../public/d2/warlock.json', import.meta.url)), 'utf8'));
  }
}
const queue = bindings.fakeQueue();
let env: Record<string, unknown> = {};
const accounts = bindings.fakeAccounts(() => env);
env = {
  DB: d1,
  ACCOUNTS: accounts.namespace,
  TABLES: tables,
  RUNS: runs,
  REPLAYS: queue,
  EMAIL: { send: async () => ({ messageId: 'local' }) },
  ENVIRONMENT: 'staging',
  ALLOWED_ORIGINS: opt('origin', 'http://localhost:5173'),
  MIN_BUILD: '',
  ALLOW_DEV_BUILD: '1',
  // The beta's COPY MY LIVE SAVE and one sign-in (HOR-8709), as staging takes them: check.ts's betacopy case. Off for
  // its stand-in for live, whose /v1/me the beta's one sign-in asks (--live-url, LIVE_API).
  BETA_COPY: opt('beta-copy', 'on'),
  ...(opt('live-url', '') && { LIVE_API: opt('live-url', '') }),
  SMOKE_ADDRESS: 'smoke@d2survivors.example',
  TURNSTILE_SITE_KEY: '',
  SESSION_KEY: 'local-session-key',
  ADDRESS_KEY: 'local-address-key',
  TURNSTILE_SECRET: 'local',
  SMOKE_KEY,
  ADMIN_KEY,
  REPLAY_PLACE: opt('place', 'url'),
  REPLAY_URL: opt('replay-url', 'http://127.0.0.1:8080'),
  REPLAY_SAMPLE: opt('sample', ''),
  ...(opt('replay-key', '') && { REPLAY_KEY: opt('replay-key', '') }),
};

// Containers stood in for: the Worker's own Replayer object, its container a replay service already running.
const containersUrl = opt('containers-url', '');
if (containersUrl) {
  const container = {
    running: true,
    start() {},
    async setInactivityTimeout() {},
    getTcpPort: () => ({ fetch: (url: string, init?: RequestInit) => fetch(`${containersUrl}${new URL(url).pathname}`, init) }),
  };
  const objects = new Map<string, { fetch(request: Request): Promise<Response> }>();
  env.REPLAYER = {
    idFromName: (name: string) => name,
    get(name: string) {
      if (!objects.has(name)) objects.set(name, new Replayer({ container }, env));
      const object = objects.get(name)!;
      return { fetch: (url: string, init?: RequestInit) => object.fetch(new Request(url, init)) };
    },
  };
}

/** The last time a caller said, for the queue's work; with --wall, Node's own clock wherever a call said none. */
let clock = Date.now();
const wall = args.includes('--wall');
const now = () => (wall ? Date.now() : clock);

/**
 * The queue, delivered by --consumers at once, each a batch of what's waiting (--batch at most), highest first; a retry
 * comes back a second later. Held with --hold till POST /local/deliver.
 */
let held = args.includes('--hold');
const consumers = Math.max(1, Number(opt('consumers', '1')));
const batchSize = opt('batch', '') ? Number(opt('batch', '')) : undefined;
const busy = new Set<number>();
setInterval(() => {
  for (let c = 0; c < consumers; c++) {
    if (held || busy.has(c) || !queue.sent.length) continue;
    busy.add(c);
    const { batch, retried } = queue.take(batchSize);
    consume(batch, env, now)
      .then(() => {
        if (retried.length) setTimeout(() => queue.sent.push(...retried.map((r: { body: unknown }) => ({ body: r.body }))), 1000);
      })
      .catch((error: unknown) => console.error('queue', error))
      .finally(() => busy.delete(c));
  }
}, 200);

const server = httpServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  if (request.url === '/local/give' && request.method === 'POST') {
    const { mode, cls, grid, item } = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { mode: string; cls: string; grid?: 'stash'; item: Record<string, unknown> };
    const given = changeSaves(mode, (save) => {
      const key = grid === 'stash' ? 'stashTabs' : 'inventoryByClass';
      const held = save[key] as Record<string, unknown[]> | undefined;
      return { ...save, [key]: { ...held, [cls]: [...(held?.[cls] ?? []), item] } };
    });
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ given }));
  }
  if (request.url === '/local/drop-pack' && request.method === 'POST') {
    const { id } = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id: string };
    const had = (await tables.head(packKey(id))) !== null;
    await tables.delete(packKey(id));
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ dropped: had }));
  }
  if (request.url === '/local/save' && request.method === 'POST') {
    const { mode, save } = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { mode: string; save: Record<string, unknown> };
    const given = changeSaves(mode, () => save);
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ given }));
  }
  if (request.url === '/local/terror' && request.method === 'POST') {
    // The smoke key's smoke-terror past its cap of 50 (chaos.ts's Terror 150, HOR-8181): the account object's own call on
    // every account of `mode` that has a save, as the Worker makes it.
    const { mode, cls, open, best } = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { mode: string; cls: string; open: number; best?: number };
    let opened = 0;
    for (const [name, { object }] of accounts.objects as Map<string, { object: Record<string, (...a: unknown[]) => any> }>) {
      if (!name.endsWith(`:${mode}`)) continue;
      const call = { op: 'smokeTerror', cls, open, mode, account: { id: name.slice(0, -mode.length - 1), created: 0 }, now: now() };
      object.smokeTerror(call, now());
      // Cleared and her best at `best` too, so a REPLAY may play it (the camp's row, terror.ts beginReplay).
      if (best) {
        const { version, save } = object.loaded(call, now());
        save.terror[cls].best = best;
        save.terror[cls].cleared = best;
        object.write(save, version + 1, now());
      }
      opened++;
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ opened }));
  }
  if ((request.url === '/local/alarms' || request.url === '/local/alarms?early') && request.method === 'POST') {
    const at = Number(request.headers['x-d2s-now']) || now();
    const early = request.url.endsWith('?early');
    let fired = 0;
    for (const { object, storage } of accounts.objects.values() as Iterable<{ object: { alarmAt(now: number): Promise<void> }; storage: { alarm: number | null } }>) {
      if (storage.alarm === null || (!early && storage.alarm > at)) continue;
      storage.alarm = null;
      // The object's alarm work at the call's clock (account.ts alarmAt, HOR-7592's name for it).
      await object.alarmAt(at);
      fired++;
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ fired }));
  }
  if (request.url === '/local/restart' && request.method === 'POST') {
    const objects = accounts.objects as Map<string, { object: unknown; storage: unknown }>;
    for (const [name, held] of objects) {
      const state = { storage: held.storage, id: { name, toString: () => name } };
      objects.set(name, { object: new AccountObject(state, env), storage: held.storage });
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ restarted: objects.size }));
  }
  if (request.url === '/local/deliver' && request.method === 'POST') {
    held = false;
    response.writeHead(200, { 'content-type': 'application/json' });
    return response.end(JSON.stringify({ waiting: queue.sent.length }));
  }
  const said = Number(request.headers['x-d2s-now']);
  if (Number.isFinite(said) && said > 0) clock = said;
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) if (typeof value === 'string') headers.set(name, value);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const answer: Response = await handle(new Request(`https://api-staging.d2survivors.example${request.url}`, { method: request.method, headers, ...(body && request.method !== 'GET' && { body }) }), env, now());
  const out: Record<string, string> = {};
  answer.headers.forEach((value, name) => (out[name] = value));
  response.writeHead(answer.status, out);
  response.end(Buffer.from(await answer.arrayBuffer()));
});
server.listen(Number(opt('port', '0')), '127.0.0.1', () => {
  const address = server.address();
  process.stdout.write(`${JSON.stringify({ listening: typeof address === 'object' && address ? address.port : 0, smokeKey: SMOKE_KEY, adminKey: ADMIN_KEY })}\n`);
});
