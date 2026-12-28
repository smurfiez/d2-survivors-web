// D2's tables on the server (HOR-7088): what the save actions roll items from (itemstats.json, the extraction's), and a
// hireling's Strength and Dexterity for his doll (hirelings.json, HOR-7594), read once an isolate from wherever this
// module says, through Cloudflare's cache for TABLES_CACHE_S (HOR-8536). The one place that knows the source, so it can switch to another.
// Staging reads a PRIVATE R2 bucket (TABLES, filled by online/tables.ts from the main checkout's extraction); live has
// no source until the owner decides whether D2's tables may live on our server (the design, decision 1), and its
// save actions are refused (503 tables_missing) rather than rolled without them. Never the repo, never a public bucket.
import type { Env } from './env.ts';
import { ApiError } from './http.ts';
import { hasD2rRules, rules } from './rules.ts';
import { shutExtra } from './shut.ts';

/** The tables this isolate has put into the rules: null till the first call that needs them. */
let loaded: Promise<boolean> | null = null;

/**
 * How long a table read from R2 is kept in Cloudflare's cache for the next isolate (HOR-8536): ~46k R2 reads an hour on
 * 23 Nov at ~480 online, two each cold isolate.
 */
export const TABLES_CACHE_S = 600;

/** Live's isolates that log where their tables came from: one in this many (each line is a Workers Logs event). */
export const TABLES_LOG_ONE_IN = 50;

/** Cloudflare's cache where this runtime has one (HOR-8536); none in Node's tests. A cache that fails is passed by. */
function cacheOf(): Cache | null {
  const found = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  return found ?? null;
}

/** D1's settings key the tables' put stamps (online/tables.ts, HOR-8536): when they were last put, in ms. */
export const TABLES_PUT_KEY = 'tables.put';

/**
 * The cache's version of the tables (HOR-8536): when they were last put, as `node online/tables.ts <env>` stamps it in
 * D1's settings after its R2 put, read once an isolate (one row). A put changes the cache's key at once, whatever its
 * order with the Worker's deploy (the beta and candidate updates put the tables after it), so no isolate reads a copy
 * from before. Null with no stamp (a bucket put before HOR-8536, wrangler dev, the tests) or D1 failing: no cache, R2 as
 * before. Not R2's etag: a HEAD is billed as a read, as the GET it would save.
 */
async function putStamp(env: Env): Promise<number | null> {
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?1').bind(TABLES_PUT_KEY).first<{ value: number }>();
    return typeof row?.value === 'number' && row.value > 0 ? row.value : null;
  } catch {
    return null;
  }
}

/** Where an isolate's table came from, logged by every isolate off live and one in TABLES_LOG_ONE_IN on it (HOR-8536). */
function said(how: 'hit' | 'miss' | 'unavailable', name: string, logged: boolean) {
  if (logged) console.log(`[tables] cache ${how} ${name}`);
}

/**
 * One table: from Cloudflare's cache where an isolate put this put's copy there in the last TABLES_CACHE_S,
 * else from R2 (and put there for the next). Null where R2 has none. The cache is the data center's alone, and holds
 * only what R2 gave.
 */
async function table(env: Env, name: string, stamp: number | null, logged: boolean): Promise<unknown | null> {
  const cache = cacheOf();
  const key = stamp ? `https://tables.internal/${env.ENVIRONMENT ?? 'dev'}/${stamp}/${name}` : null;
  if (cache && key) {
    try {
      const hit = await cache.match(key);
      if (hit) {
        said('hit', name, logged);
        return await hit.json();
      }
    } catch (error) {
      console.warn(`[tables] cache: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const object = await env.TABLES?.get(name);
  if (!object) return null;
  if (!cache || !key) {
    said('unavailable', name, logged);
    return (await object.json()) as unknown;
  }
  said('miss', name, logged);
  const text = await object.text();
  try {
    await cache.put(key, new Response(text, { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${TABLES_CACHE_S}` } }));
  } catch (error) {
    console.warn(`[tables] cache: ${error instanceof Error ? error.message : String(error)}`);
  }
  return JSON.parse(text) as unknown;
}

async function read(env: Env): Promise<boolean> {
  const logged = env.ENVIRONMENT !== 'live' || Math.random() < 1 / TABLES_LOG_ONE_IN;
  const stamp = cacheOf() ? await putStamp(env) : null;
  // warlock.json (HOR-4429): D2R's Warlock's rows, the release's from its D2R extraction; optional, as hirelings'.
  const [itemStats, hirelings, warlock] = await Promise.all([
    table(env, 'itemstats.json', stamp, logged),
    table(env, 'hirelings.json', stamp, logged),
    table(env, 'warlock.json', stamp, logged),
  ]);
  if (!itemStats) return false;
  // The hirelings' is optional (HOR-7594): a bucket put before it holds none, and his doll's moves are refused there, as
  // before; nothing else waits on it. Read with the item tables, not when a call needs it: a batch's checks read his
  // doll too (serverRules.ts `mercs`), and pass a doll they can't build.
  rules().useTables(itemStats, hirelings);
  // D2R's rules lay his rows over the same tables (serverRules.ts useTables); without warlock.json they're the classic's.
  if (hasD2rRules()) rules(true).useTables(itemStats, hirelings, warlock);
  return true;
}

/**
 * The tables in, once an isolate; a 503 where this environment has none, with the owner's shut line where one is set
 * (shut.ts). A failed read is tried again next call.
 */
export async function needTables(env: Env, now = Date.now()): Promise<void> {
  loaded ??= read(env).catch((error) => {
    console.error('tables', error);
    return false;
  });
  const ok = await loaded;
  if (!ok) {
    loaded = null;
    throw new ApiError(503, 'tables_missing', "Online play isn't open here yet.", await shutExtra(env, now));
  }
}

/** For tests: the next call reads the tables again. */
export function forgetTables() {
  loaded = null;
}
