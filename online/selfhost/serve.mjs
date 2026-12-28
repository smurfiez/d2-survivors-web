// The online server on our own box (HOR-8536, deploy/selfhost.md): the bundled Worker (dist/worker.js) under Miniflare
// (workerd) as long-lived processes. Every binding of online/selfhost.wrangler.toml with its storage on local disk
// (--state: do/ for the account and gate objects, d1/ for the directory, r2/ for the buckets), the two crons fired by
// this process on their minute, and the secrets and any var's override from --env-file (KEY=value lines; the box's
// /etc/d2s-online.env, wrangler dev's online/.dev.vars here).
// One workerd process runs all its JavaScript on one thread, every object's included: about one core. --shards N starts
// N workerd processes from this one node process (deploy/selfhost.md, "Several cores"; online/src/shards.ts): shard k
// listens on --port + k with its state in --state (k = 0) or --state/shard-<k>. Shard 0 alone has D1, the gate, the
// queue and the limits, and fires the crons; it holds no account object. Shards 1 to N-1 share the account objects by
// their ids' hash and reach the rest at shard 0. Any shard answers any call; Caddy sends the players' to 1 to N-1.
// Their objects must sit in their own shard's folder: tools/selfhost/reshard.ts moves them when N changes, with the
// server stopped. N > 1 needs the buckets on R2's S3 (R2_S3_KEY_ID), since each shard's local buckets would be its own; --local-r2 allows it anyway (the Mac's load runs, the tables imported into every shard).
//   node online/selfhost/serve.mjs [--port 8799] [--host 127.0.0.1] [--state online/.wrangler/selfhost-state]
//     [--env-file online/.dev.vars] [--config online/selfhost.wrangler.toml] [--script online/dist/worker.js] [--no-crons]
//     [--shards 1] [--local-r2] [--no-warm]
//   --script: another checkout's bundle (the rehearsal's source runs live's code, tools/selfhost/rehearse.sh)
import { Miniflare, Log, LogLevel, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { probeShards } from './stalls.mjs';
import { hourlyHold, warmState } from './settle.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const here = join(import.meta.dirname, '..');
const state = resolve(opt('state', join(here, '.wrangler/selfhost-state')));
const port = Number(opt('port', '8799'));
const host = opt('host', '127.0.0.1');
const config = resolve(opt('config', join(here, 'selfhost.wrangler.toml')));
const script = resolve(opt('script', join(here, 'dist/worker.js')));
const shards = Number(opt('shards', '1'));
if (!Number.isInteger(shards) || shards < 1 || shards > 32) throw new Error(`--shards takes 1 to 32, not ${opt('shards')}`);

/** KEY=value lines (a # line or a blank one skipped, quotes around the value dropped). */
export function envFile(path) {
  const out = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const text = line.trim();
    if (!text || text.startsWith('#') || !text.includes('=')) continue;
    const at = text.indexOf('=');
    out[text.slice(0, at).trim()] = text.slice(at + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}
const secrets = envFile(resolve(opt('env-file', join(here, '.dev.vars'))));

const { workerOptions } = unstable_getMiniflareWorkerOptions(config);
// Wrangler's options Miniflare 5 has no place for (module rules, zone, routes): the bundle is one ES module.
const { cronTriggers, modulesRules, rootPath, zone, access, connectHandlers, ...worker } = workerOptions;
worker.bindings = { ...worker.bindings, ...secrets };
// The gate keeps its places in memory and writes them once a minute (gate.ts snapshot): never evicted here, so an idle
// spell never loses the last minute's places (the spike's load test, 24 Nov: 751 online read back as 377).
worker.durableObjects = Object.fromEntries(
  Object.entries(worker.durableObjects ?? {}).map(([name, d]) => [name, typeof d === 'object' && d.className === 'Gate' ? { ...d, preventEviction: true } : d]),
);

if (shards > 1 && !secrets.R2_S3_KEY_ID && !args.includes('--local-r2')) {
  throw new Error("--shards over 1 needs the buckets on R2's S3 (R2_S3_KEY_ID in the env file): each shard's local buckets would be its own (--local-r2 to run so anyway)");
}
/** Shard k's folder: the state itself for shard 0 (as one process has always kept it), its own below it for the others. */
const shardState = (root, k) => (k === 0 ? root : join(root, `shard-${k}`));
// The bindings only shard 0 has; the others reach them there (shards.ts SHARD_REMOTE).
const HOME = { d1Databases: ['DB'], queueProducers: ['REPLAYS'], ratelimits: ['LB_LIMIT', 'PLACE_LIMIT'] };
const key = randomBytes(32).toString('hex');
const urls = Array.from({ length: shards }, (_, k) => `http://127.0.0.1:${port + k}`);
const shardWorker = (k) => {
  if (shards === 1) return worker;
  const own = { ...worker, bindings: { ...worker.bindings, SHARD: String(k), SHARDS: String(shards), SHARD_URLS: urls.join(','), SHARD_KEY: key } };
  if (k === 0) return own;
  const remote = [];
  for (const [option, names] of Object.entries(HOME)) {
    if (!own[option]) continue;
    own[option] = { ...own[option] };
    for (const name of names) if (name in own[option]) (delete own[option][name], remote.push(name));
  }
  own.queueConsumers = {};
  if (own.durableObjects?.GATE) {
    const { GATE, ...rest } = own.durableObjects;
    own.durableObjects = rest;
    remote.push('GATE');
  }
  own.bindings.SHARD_REMOTE = remote.join(',');
  return own;
};
// Shard 0's D1 and gate read into the page cache before any shard listens (settle.mjs, HOR-9386): after the box's
// reboot on 13 Dec its cold pages, read one at a time by shard 0's one thread while md2 resynced, timed the other
// shards out for ~13 minutes. Seconds after a boot, a second or two after an ordinary restart; at most WARM_MS.
if (!args.includes('--no-warm')) warmState(shardState(state, 0));
const started = [];
for (let k = 0; k < shards; k++) {
  const one = shardWorker(k);
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      host,
      port: port + k,
      log: new Log(LogLevel.WARN),
      // No request.cf fetched or cached: the code reads none, and Miniflare's cache under node_modules/.mf isn't writable in
      // the image (the box's rehearsal, 24 Nov: EACCES as uid 1000).
      cf: false,
      // Every binding's storage under one folder, as wrangler dev's --persist-to (its v3/: do/, d1/, r2/, cache/...).
      // Never shared between processes: each workerd fires the alarms of every object in its folder.
      resourcePersistencePath: join(shardState(state, k), 'v3'),
      workers: [{ ...one, name: 'd2s-online', modulesRoot: dirname(script), modules: true, scriptPath: script }],
    }),
  );
  started.push(mf);
}
const ready = await Promise.all(started.map((mf) => mf.ready));
const mf = started[0];
console.log(JSON.stringify({ listening: shards === 1 ? ready[0].href : ready.map((url) => url.href), shards, state, environment: worker.bindings.ENVIRONMENT }));

// Each shard asked every second on the shards' own path, a stall logged once as it ends (stalls.mjs, HOR-9299). Only
// sharded: the path is the shards' (an unsharded server's /health would count among the players' answers).
if (shards > 1) probeShards(urls, key);

// The crons (wrangler.toml's): "17 * * * *", the hourly sweep, and "*/5 * * * *", the alerts and the replays' pull,
// each fired at its minute (UTC); the process down at :17 skips that hour's sweep. The hourly one waits while md
// resyncs, recovers or reshapes (never for the monthly check) and goes as it ends, or after 90 min anyway (settle.mjs
// hourlyHold, HOR-9386): its D1 scans on a disk that busy would hold shard 0's thread far longer than its usual minutes.
if (!args.includes('--no-crons')) {
  const runner = await mf.getWorker('d2s-online');
  // The five-minute one first in a minute both are due: the alerts never wait on a held sweep let go.
  const crons = [...(cronTriggers ?? ['17 * * * *', '*/5 * * * *'])].sort((a, b) => Number(!a.startsWith('*/')) - Number(!b.startsWith('*/')));
  const due = (cron, d) => {
    const [minute] = cron.split(' ');
    if (minute.startsWith('*/')) return d.getUTCMinutes() % Number(minute.slice(2)) === 0;
    return d.getUTCMinutes() === Number(minute);
  };
  const hold = hourlyHold();
  let last = Math.floor(Date.now() / 60000);
  setInterval(async () => {
    const d = new Date();
    const minute = Math.floor(d.getTime() / 60000);
    if (minute === last) return;
    last = minute;
    for (const cron of crons) {
      const hourly = !cron.split(' ')[0].startsWith('*/');
      if (hourly ? !hold.tick(due(cron, d), d.getTime()) : !due(cron, d)) continue;
      const began = Date.now();
      const result = await runner.scheduled({ cron, scheduledTime: d }).catch((e) => ({ outcome: String(e) }));
      console.log(JSON.stringify({ cron, outcome: result.outcome, ms: Date.now() - began }));
    }
  }, 5000);
}
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await Promise.all(started.map((one) => one.dispose()));
    process.exit(0);
  });
}
