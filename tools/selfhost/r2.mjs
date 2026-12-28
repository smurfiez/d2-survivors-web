// The box's buckets (HOR-8536, deploy/selfhost.md): Miniflare keeps each R2 bucket in its own format under the state
// folder (r2/<bucket>/blobs and a SQLite index), so objects go in and out through Miniflare itself, never by copying
// files. A plain folder is the other side: rclone's copy of a Cloudflare bucket (`rclone sync r2:<bucket> <dir>`), or
// what `export` writes. The server is stopped while either runs (one process owns the state).
//   node tools/selfhost/r2.mjs import --state <dir> --binding RUNS --from <folder>   every file under it, its path the key
//   node tools/selfhost/r2.mjs export --state <dir> --binding RUNS --to <folder>     every object, its key the path
//   node tools/selfhost/r2.mjs count  --state <dir> --binding RUNS                   objects and bytes
// [--config online/selfhost.wrangler.toml]: the bucket names the bindings stand for.
import { Miniflare, Log, LogLevel, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const [command, ...args] = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const root = join(import.meta.dirname, '../..');
const state = resolve(opt('state', ''));
const binding = opt('binding', 'RUNS');
if (!['import', 'export', 'count'].includes(command) || !opt('state')) {
  console.error('usage: node tools/selfhost/r2.mjs import|export|count --state <dir> --binding RUNS|TABLES [--from|--to <folder>]');
  process.exit(2);
}
const { workerOptions } = unstable_getMiniflareWorkerOptions(resolve(opt('config', join(root, 'online/selfhost.wrangler.toml'))));
const mf = new Miniflare(
  convertV4MiniflareOptions({
    log: new Log(LogLevel.WARN),
    // No request.cf fetched or cached: the code reads none, and Miniflare's cache under node_modules/.mf isn't writable in
    // the image (the box's rehearsal, 24 Nov: EACCES as uid 1000).
    cf: false,
    resourcePersistencePath: join(state, 'v3'),
    workers: [{ name: 'r2', modules: true, script: 'export default { fetch: () => new Response("") }', compatibilityDate: '2026-11-01', r2Buckets: workerOptions.r2Buckets }],
  }),
);
const bucket = await mf.getR2Bucket(binding);
const type = (key) => (key.endsWith('.json') ? 'application/json' : 'application/octet-stream');

/** Every file under `dir`, its path from it. */
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
}

const began = Date.now();
let objects = 0;
let bytes = 0;
if (command === 'import') {
  const from = resolve(opt('from'));
  const all = files(from);
  // 16 at once: Miniflare's bucket is one object; more only queue.
  const queue = [...all];
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const key = relative(from, file).split('\\').join('/');
        const body = readFileSync(file);
        await bucket.put(key, body, { httpMetadata: { contentType: type(key) } });
        objects++;
        bytes += body.length;
      }
    }),
  );
} else {
  let cursor;
  do {
    const listed = await bucket.list({ cursor, limit: 1000 });
    for (const o of listed.objects) {
      objects++;
      bytes += o.size;
      if (command === 'export') {
        const got = await bucket.get(o.key);
        const out = join(resolve(opt('to')), o.key);
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, Buffer.from(await got.arrayBuffer()));
      }
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}
await mf.dispose();
console.log(JSON.stringify({ command, binding, objects, mb: +(bytes / 1e6).toFixed(1), seconds: (Date.now() - began) / 1000 }));
