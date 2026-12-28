// Puts every account object in the folder of the shard that owns it, for `serve.mjs --shards N` (deploy/selfhost.md,
// "Several cores"; online/src/shards.ts). With the server STOPPED: each object's SQLite file (and its -wal and -shm)
// is renamed into its owner's folder, its alarm moved with it from one folder's metadata.sqlite to the other's, since
// each workerd fires the alarm of every object in its own folder. Shard 0's folder is the state itself, shard k's
// <state>/shard-<k>. Going back to one process is `--shards 1`: everything into the state itself. Renames on one
// disk: seconds for live's ~10,700 objects. It refuses where a server answers on the ports, where a file would land on
// another, or where the gate or D1 sit outside shard 0, and checks every object's place and the counts at the end.
//   node tools/selfhost/reshard.ts --state /var/lib/d2s-online --shards 4 [--port 8799] [--dry-run]
import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { shardOf } from '../../online/src/shards.ts';

const args = process.argv.slice(2);
const option = (name: string, fallback?: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const state = option('state');
const shards = Number(option('shards'));
const port = Number(option('port', '8799'));
const dry = args.includes('--dry-run');
if (!state || !Number.isInteger(shards) || shards < 1 || shards > 32) {
  console.error('usage: node tools/selfhost/reshard.ts --state <dir> --shards <1-32> [--port 8799] [--dry-run]');
  process.exit(2);
}

/** The account objects' folder in shard k's state (Miniflare's: <worker name>-<class>). */
const ACCOUNTS = 'd2s-online-AccountObject';
const HOME_ONLY = ['d2s-online-Gate'];
const root = (k: number) => (k === 0 ? state : join(state, `shard-${k}`));
const objectsDir = (k: number) => join(root(k), 'v3', 'do', ACCOUNTS);
const OBJECT = /^([0-9a-f]{64})\.sqlite$/;

/** Every shard folder there is now: the state itself and each shard-<k> below it. */
function present(): number[] {
  const found = [0];
  for (const name of readdirSync(state!)) {
    const m = /^shard-(\d+)$/.exec(name);
    if (m) found.push(Number(m[1]));
  }
  return found.sort((a, b) => a - b);
}

async function refuseIfServing() {
  for (let k = 0; k < Math.max(shards, ...present().map((n) => n + 1)); k++) {
    const up = await fetch(`http://127.0.0.1:${port + k}/health`, { signal: AbortSignal.timeout(500) }).then(
      () => true,
      () => false,
    );
    if (up) throw new Error(`a server answers on 127.0.0.1:${port + k}: stop it first (systemctl stop d2s-online)`);
  }
}

const ALARM_SCHEMA = 'CREATE TABLE IF NOT EXISTS _cf_ALARM (actor_id TEXT PRIMARY KEY, scheduled_time INTEGER, actor_name TEXT) WITHOUT ROWID';
const metas = new Map<number, DatabaseSync>();
function meta(k: number): DatabaseSync | null {
  if (metas.has(k)) return metas.get(k)!;
  const file = join(objectsDir(k), 'metadata.sqlite');
  if (!existsSync(file) && dry) return null;
  mkdirSync(objectsDir(k), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(ALARM_SCHEMA);
  metas.set(k, db);
  return db;
}

function count(): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const k of present()) {
    const dir = objectsDir(k);
    out.set(k, existsSync(dir) ? readdirSync(dir).flatMap((name) => OBJECT.exec(name)?.[1] ?? []) : []);
  }
  return out;
}

await refuseIfServing();
const before = count();
const total = [...before.values()].reduce((n, ids) => n + ids.length, 0);
for (const k of present()) {
  if (k === 0) continue;
  for (const name of HOME_ONLY) if (existsSync(join(root(k), 'v3', 'do', name))) throw new Error(`${name} sits in shard ${k}'s folder: it belongs in shard 0's alone`);
  if (existsSync(join(root(k), 'v3', 'd1', 'miniflare-D1DatabaseObject'))) throw new Error(`a D1 sits in shard ${k}'s folder: D1 is shard 0's alone`);
}
let moved = 0;
let alarms = 0;
const began = Date.now();
for (const [from, ids] of before) {
  for (const id of ids) {
    const to = shardOf(id, shards);
    if (to === from) continue;
    const target = join(objectsDir(to), `${id}.sqlite`);
    if (existsSync(target)) throw new Error(`${id} is in both shard ${from}'s and shard ${to}'s folders: look before going on`);
    moved++;
    if (dry) continue;
    mkdirSync(objectsDir(to), { recursive: true });
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const file = join(objectsDir(from), `${id}.sqlite${suffix}`);
      if (existsSync(file)) renameSync(file, `${target}${suffix}`);
    }
  }
}
// Every alarm in the folder of its object's owner: a pass of its own over each folder's alarms, so a run cut short
// (between a file's rename and its alarm's) comes right when it's run again. Its times are nanoseconds: BigInts.
for (const from of present()) {
  const source = meta(from);
  if (!source) continue;
  const rows = source.prepare('SELECT actor_id, scheduled_time, actor_name FROM _cf_ALARM');
  rows.setReadBigInts(true);
  for (const row of rows.all() as { actor_id: string; scheduled_time: bigint | null; actor_name: string | null }[]) {
    const to = shardOf(row.actor_id, shards);
    if (to === from) continue;
    alarms++;
    if (dry) continue;
    meta(to)!.prepare('INSERT OR REPLACE INTO _cf_ALARM (actor_id, scheduled_time, actor_name) VALUES (?, ?, ?)').run(row.actor_id, row.scheduled_time, row.actor_name);
    source.prepare('DELETE FROM _cf_ALARM WHERE actor_id = ?').run(row.actor_id);
  }
}
for (const db of metas.values()) db.close();

const after = dry ? before : count();
const placed = [...after.values()].reduce((n, ids) => n + ids.length, 0);
const misplaced = dry ? 0 : [...after].reduce((n, [k, ids]) => n + ids.filter((id) => shardOf(id, shards) !== k).length, 0);
const perShard = Object.fromEntries(Array.from({ length: shards }, (_, k) => [k, [...before.values()].flat().filter((id) => shardOf(id, shards) === k).length]));
console.log(JSON.stringify({ state, shards, dry, objects: total, moved, alarms, perShard, misplaced, seconds: (Date.now() - began) / 1000 }));
if (placed !== total || misplaced) {
  console.error(`reshard: ${placed} objects after, ${total} before, ${misplaced} out of place`);
  process.exit(1);
}
