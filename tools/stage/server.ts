/**
 * The stage's online server (HOR-7871, deploy/stage.md): one checkout's Worker code, whatever commit it is, on the
 * stage's storage on files (stores.ts), so an older commit's server can run, stop, and a newer one's start on the same
 * accounts, as a beta update swaps the Worker under the same data. Unlike tools/replay/localServer.ts (this checkout's
 * code, its storage in memory, for the replay check), nothing it runs comes from the checkout it lives in: the Worker,
 * its objects, its game rules and its migrations are all `--root`'s, loaded through Vite rooted there, and its settings
 * are that checkout's online/wrangler.toml [env.staging] (wrangler.ts): the queue's consumers, the vars, the buckets.
 *
 *   node tools/stage/server.ts --root <checkout> --state <dir> --replay-url <url> [--replay-key key] [--port 0]
 *     [--hold]          nothing delivered from the queue till POST /local/deliver
 *     [--sample x]      REPLAY_SAMPLE ('all', 'none', a rate); unset, by trust, as staging
 *     [--var K=V]       a var over the checkout's (any number)
 *     [--no-timers]     alarms and crons only when POST /local/clock says
 *     [--env <name>]    the checkout's [env.<name>] instead of [env.staging] (a commit from before 19 Dec has more)
 *
 * Its clock is the stage's (stores.ts fileClock): a call's `x-d2s-now` moves it forward (a headless page's virtual
 * clock), as POST /local/clock does; it never goes back. As it moves, each object's alarm due fires (stores.ts `fireAlarm`, as
 * Cloudflare's alarm would at that time), the five-minute check (opsCheck.ts checkAlerts) and the hourly cron
 * (index.ts hourly) run at their boundaries, and the queue delivers what's due to the checkout's own consumer, as many
 * at once as its max_concurrency says.
 *
 *   POST /local/clock {to?, advance?}   the clock forward; alarms and crons on the way; answers {clock}
 *   GET  /local/state                   {clock, commit, queue: {waiting, due, busy, dropped}, applied, objects}
 *   POST /local/hold | /local/deliver   the queue's deliveries held or let go
 *   POST /local/session {id}            a bearer session for account `id` (the checkout's own startSession)
 *   POST /local/save {account?, mode, save} | /local/give {account?, mode, cls, grid?, item}
 *                                       a save made or dressed, every account's of `mode` or one's (as localServer's)
 *   POST /local/persist | /local/stop   the queue, alarms and clock written; stop also exits
 * Prints {"listening": port, smokeKey, adminKey, commit, applied} once it's up.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer as httpServer } from 'node:http';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { Alarms, dirBucket, fileClock, fileD1, fileNamespace, fileQueue, fireAlarm, Handles } from './stores.ts';
import { settingsOf } from './wrangler.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = resolve(opt('root', '.'));
const state = resolve(opt('state', ''));
if (!opt('state', '')) throw new Error('--state <dir> is required');
const timers = !args.includes('--no-timers');
const commit = (() => {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
})();

export const STAGE_SMOKE_KEY = 'stage-smoke-key';
export const STAGE_ADMIN_KEY = 'stage-admin-key-0123456789abcdef0123456789';

// The checkout's Worker through Vite, rooted there: its TypeScript and the game's modules it bundles.
const vite = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, define: { __BUILD__: JSON.stringify('dev') } });
const load = (path: string) => vite.ssrLoadModule(path) as Promise<Record<string, any>>;
await load('/online/src/gameShim.ts');
const { useRules } = await load('/online/src/rules.ts');
useRules((await load('/src/game/online/serverRules.ts')).serverRules);
const index = await load('/online/src/index.ts');
const replayer = await load('/online/src/replayer.ts');
const session = await load('/online/src/session.ts');
// A save kept in pieces past one storage value (HOR-7752); a commit before it keeps the save in its column.
const pieces = await load('/online/src/pieces.ts').catch(() => ({ readText: (_sql: unknown, _owner: string, data: string) => data, storeText: (_sql: unknown, _owner: string, text: string) => text }));
const ops = await load('/online/src/opsCheck.ts').catch(() => ({}) as Record<string, any>);
const retries = await load('/online/src/d1Retry.ts').catch(() => ({}) as Record<string, any>);

const settings = settingsOf(readFileSync(join(root, 'online/wrangler.toml'), 'utf8'), opt('env', 'staging'));
const clock = fileClock(join(state, 'clock.json'));
const handles = new Handles(Number(opt('handles', '200')));
const alarms = new Alarms(join(state, 'objects', 'alarms.json'));
const { d1, applied } = fileD1(join(state, 'd1.sqlite'), join(root, 'online/migrations'));
const queue = fileQueue(join(state, 'queue.json'), clock.now, settings.consumer?.maxRetries ?? 10);

// The env as staging's: the checkout's vars, each binding it names on the stage's stores, the secrets the stage's own.
let env: Record<string, any> = {};
const namespaces = new Map<string, ReturnType<typeof fileNamespace>>();
const classes: Record<string, any> = { AccountObject: index.AccountObject, Gate: index.Gate };
for (const { name, className } of settings.objects) {
  // Containers have no stand-in here: replays go to the box at --replay-url alone (REPLAY_PLACE 'url').
  if (!classes[className]) continue;
  namespaces.set(name, fileNamespace(join(state, 'objects'), handles, alarms, (s) => new classes[className](s, env)));
}
const extra: Record<string, string> = {};
for (let i = 0; i < args.length; i++) if (args[i] === '--var' && args[i + 1]?.includes('=')) extra[args[i + 1].split('=')[0]] = args[i + 1].slice(args[i + 1].indexOf('=') + 1);
const raw: Record<string, any> = {
  ...settings.vars,
  REPLAY_PLACE: 'url',
  REPLAY_URL: opt('replay-url', 'http://127.0.0.1:8080'),
  ALERT_TO: 'log',
  SESSION_KEY: 'stage-session-key',
  ADDRESS_KEY: 'stage-address-key',
  TURNSTILE_SECRET: 'stage',
  TURNSTILE_SITE_KEY: '',
  SMOKE_KEY: STAGE_SMOKE_KEY,
  ADMIN_KEY: STAGE_ADMIN_KEY,
  ...(opt('replay-key', '') && { REPLAY_KEY: opt('replay-key', '') }),
  ...(opt('sample', '') && { REPLAY_SAMPLE: opt('sample', '') }),
  ...extra,
};
for (const name of settings.d1) raw[name] = d1;
for (const [name, ns] of namespaces) raw[name] = ns.namespace;
for (const name of settings.buckets) raw[name] = dirBucket(join(state, 'r2', name));
for (const name of settings.producers) raw[name] = queue;
for (const name of settings.email) raw[name] = { send: async () => ({ messageId: 'stage' }) };
env = raw;
const wrapped = () => (retries.withOverloadRetries ? retries.withOverloadRetries(env) : env);
const accounts = namespaces.get('ACCOUNTS')!;

// ——— Time: alarms, crons and the queue ———

/** The hourly cron's minute (wrangler.toml "17 * * * *") and the check's period ("*\/5 * * * *"). */
const HOURLY_AT = 17 * 60_000;
const CHECK_EVERY = 5 * 60_000;
let crons = { hourly: Math.floor((clock.now() - HOURLY_AT) / 3_600_000), check: Math.floor(clock.now() / CHECK_EVERY) };
let ticking = false;

/** Every alarm due by now fired, and each cron whose time has come since the last (at most three hourly runs a move). */
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const now = clock.now();
    for (const name of alarms.due(now)) {
      const ns = [...namespaces.values()].find((n) => n.names().includes(name) || n.objects.has(name)) ?? accounts;
      try {
        await fireAlarm(ns.held(name).object as Parameters<typeof fireAlarm>[0], now);
      } catch (error) {
        console.error(`[stage] alarm ${name}: ${(error as Error).message}`);
      }
    }
    const hour = Math.floor((now - HOURLY_AT) / 3_600_000);
    for (let h = Math.max(crons.hourly + 1, hour - 2); h <= hour; h++) {
      crons.hourly = h;
      if (index.hourly) await index.hourly(wrapped(), h * 3_600_000 + HOURLY_AT).catch((error: Error) => console.error(`[stage] hourly: ${error.message}`));
    }
    const check = Math.floor(now / CHECK_EVERY);
    if (check > crons.check && ops.checkAlerts) {
      crons.check = check;
      await ops.checkAlerts(wrapped(), now, async () => new Response('{}')).catch((error: Error) => console.error(`[stage] check: ${error.message}`));
    }
  } finally {
    ticking = false;
  }
}

/** The queue's consumers, as many as the checkout's max_concurrency, each a batch of max_batch_size. */
let held = args.includes('--hold');
const consumers = settings.consumer?.maxConcurrency ?? 1;
const batchSize = settings.consumer?.maxBatchSize ?? 1;
let busy = 0;
function deliver() {
  while (!held && busy < consumers) {
    const batch = queue.take(batchSize);
    if (!batch.messages.length) return;
    busy++;
    Promise.resolve(replayer.consume(batch, wrapped(), clock.now))
      .catch((error: Error) => {
        console.error(`[stage] queue: ${error.message}`);
        queue.failed(batch);
      })
      .finally(() => {
        // A message neither acked nor retried is acked, as Cloudflare's implicit ack after a batch returns.
        busy--;
      });
  }
}
setInterval(deliver, 100);
if (timers) setInterval(() => void tick(), 250);

function persist() {
  queue.save();
  alarms.save();
  clock.save();
}

/** Each `mode` object's save (one account's, or every one's), changed by `change` and written back one version on. */
function changeSaves(mode: string, account: string | undefined, change: (save: Record<string, unknown>) => Record<string, unknown>): number {
  let given = 0;
  for (const name of accounts.names()) {
    if (!name.endsWith(`:${mode}`) || (account && name !== `${account}:${mode}`)) continue;
    const { storage } = accounts.held(name);
    const row = storage.db.prepare('SELECT version, data FROM save WHERE one = 1').get() as { version: number; data: string | null } | undefined;
    if (!row?.data) continue;
    const save = change(JSON.parse(pieces.readText(storage.sql, 'save', row.data)) as Record<string, unknown>);
    storage.transactionSync(() => storage.db.prepare('UPDATE save SET version = ?, data = ? WHERE one = 1').run(row.version + 1, pieces.storeText(storage.sql, 'save', JSON.stringify(save))));
    given++;
  }
  return given;
}

const server = httpServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const said = Number(request.headers['x-d2s-now']);
  if (Number.isFinite(said) && said > 0) clock.to(said);
  const answer = (status: number, value: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  };
  const body = () => (chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}) as Record<string, any>;
  try {
    if (request.url?.startsWith('/local/')) {
      const path = request.url.split('?')[0];
      if (path === '/local/clock' && request.method === 'POST') {
        const { to, advance } = body();
        if (typeof to === 'number') clock.to(to);
        if (typeof advance === 'number') clock.to(clock.now() + advance);
        await tick();
        deliver();
        return answer(200, { clock: clock.now() });
      }
      if (path === '/local/state') {
        const now = clock.now();
        return answer(200, { clock: now, commit, root, applied, objects: accounts.names().length, queue: { waiting: queue.waiting.length, due: queue.waiting.filter((w) => w.at <= now).length, nextDue: queue.nextDue(), busy, held, dropped: queue.dropped.length, consumers } });
      }
      if (path === '/local/hold') {
        held = true;
        return answer(200, { held });
      }
      if (path === '/local/deliver') {
        held = false;
        deliver();
        return answer(200, { waiting: queue.waiting.length });
      }
      if (path === '/local/session') {
        const { id } = body();
        const made = await session.startSession(env, String(id), clock.now());
        return answer(200, made);
      }
      if (path === '/local/save') {
        const { mode, save, account } = body();
        return answer(200, { given: changeSaves(mode, account, () => save) });
      }
      if (path === '/local/give') {
        const { mode, cls, grid, item, account } = body();
        const given = changeSaves(mode, account, (save) => {
          const key = grid === 'stash' ? 'stashTabs' : 'inventoryByClass';
          const was = save[key] as Record<string, unknown[]> | undefined;
          return { ...save, [key]: { ...was, [cls]: [...(was?.[cls] ?? []), item] } };
        });
        return answer(200, { given });
      }
      if (path === '/local/persist') {
        persist();
        return answer(200, { persisted: true });
      }
      if (path === '/local/stop') {
        persist();
        answer(200, { stopping: true });
        handles.closeAll();
        setTimeout(() => process.exit(0), 50);
        return;
      }
      return answer(404, { error: 'no such local call' });
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) if (typeof value === 'string') headers.set(name, value);
    const sent = chunks.length ? Buffer.concat(chunks) : undefined;
    const now = clock.now();
    const out: Response = await index.handle(new Request(`https://api-staging.d2survivors.example${request.url}`, { method: request.method, headers, ...(sent && request.method !== 'GET' && { body: sent }) }), wrapped(), now);
    if (ops.flushAnswers) void ops.flushAnswers(wrapped(), now).catch(() => {});
    const outHeaders: Record<string, string> = {};
    out.headers.forEach((value, name) => (outHeaders[name] = value));
    response.writeHead(out.status, outHeaders);
    response.end(Buffer.from(await out.arrayBuffer()));
  } catch (error) {
    console.error(`[stage] ${request.method} ${request.url}: ${(error as Error).stack ?? error}`);
    if (!response.headersSent) answer(500, { error: 'stage', message: (error as Error).message });
  }
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    persist();
    handles.closeAll();
    process.exit(0);
  });
}
server.listen(Number(opt('port', '0')), '127.0.0.1', () => {
  const address = server.address();
  process.stdout.write(`${JSON.stringify({ listening: typeof address === 'object' && address ? address.port : 0, smokeKey: STAGE_SMOKE_KEY, adminKey: STAGE_ADMIN_KEY, commit, applied })}\n`);
});
