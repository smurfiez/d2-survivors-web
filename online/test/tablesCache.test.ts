// D2's tables through Cloudflare's cache (HOR-8536, tables.ts): an isolate that starts reads them from the cache another
// put them in, R2 not asked, keyed by the tables' put (D1's `tables.put`, stamped by online/tables.ts) so a put is read
// afresh at once; past TABLES_CACHE_S, with no stamp, or where the runtime has no cache or it fails, from R2 as before.
// Each isolate says where they came from (`[tables] cache hit|miss|unavailable`), one in TABLES_LOG_ONE_IN on live.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetTables, needTables, TABLES_CACHE_S, TABLES_PUT_KEY } from '../src/tables.ts';
import type { Env } from '../src/env.ts';
import { fakeD1, fakeTables, hirelingsTable } from './bindings.ts';

// The tables these count include the extraction's hirelings.json, which a checkout without the game files doesn't have.
const extracted = hirelingsTable() !== null;

/** Cloudflare's cache in memory: match and put, each entry kept for its max-age. */
function fakeCache(now: () => number) {
  const kept = new Map<string, { body: string; until: number }>();
  return {
    kept,
    default: {
      async match(key: string) {
        const hit = kept.get(key);
        return hit && hit.until > now() ? new Response(hit.body) : undefined;
      },
      async put(key: string, response: Response) {
        const age = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1] ?? 0);
        kept.set(key, { body: await response.text(), until: now() + age * 1000 });
      },
    },
  };
}

function envWith(stamp: number | null = 1000, environment = 'staging') {
  const tables = fakeTables();
  const { d1, db } = fakeD1();
  if (stamp !== null) db.prepare('INSERT INTO settings (key, value, at) VALUES (?, ?, ?)').run(TABLES_PUT_KEY, stamp, stamp);
  const gets: string[] = [];
  const get = tables.get.bind(tables);
  (tables as { get: unknown }).get = (name: string) => {
    gets.push(name);
    return get(name);
  };
  const restamp = (at: number) => db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(at, TABLES_PUT_KEY);
  return { env: { TABLES: tables, ENVIRONMENT: environment, DB: d1 } as unknown as Env, gets, restamp };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  forgetTables();
});

describe("D2's tables through Cloudflare's cache", () => {
  it.skipIf(!extracted)('reads R2 once for the isolates of a data center within TABLES_CACHE_S, and again after', async () => {
    let t = 0;
    const cache = fakeCache(() => t);
    vi.stubGlobal('caches', cache);
    const { env, gets } = envWith();
    await needTables(env);
    expect(gets.sort()).toEqual(['hirelings.json', 'itemstats.json', 'warlock.json']);
    expect([...cache.kept.keys()].sort()).toEqual(['https://tables.internal/staging/1000/hirelings.json', 'https://tables.internal/staging/1000/itemstats.json', 'https://tables.internal/staging/1000/warlock.json']);
    // Another isolate (this one's tables forgotten): from the cache.
    forgetTables();
    t += (TABLES_CACHE_S - 1) * 1000;
    await needTables(env);
    expect(gets.length).toBe(3);
    // Past its time: R2 again.
    forgetTables();
    t += 2000;
    await needTables(env);
    expect(gets.length).toBe(6);
  });

  it.skipIf(!extracted)('reads a put afresh at once: its stamp is in the key', async () => {
    const cache = fakeCache(() => 0);
    vi.stubGlobal('caches', cache);
    const { env, gets, restamp } = envWith();
    await needTables(env);
    forgetTables();
    await needTables(env);
    expect(gets.length).toBe(3);
    // The tables put again (node online/tables.ts staging): the next isolate reads R2, though the old copy is fresh.
    restamp(2000);
    forgetTables();
    await needTables(env);
    expect(gets.length).toBe(6);
  });

  it('reads R2 with no stamp (a bucket put before it), the cache never asked', async () => {
    const cache = fakeCache(() => 0);
    vi.stubGlobal('caches', cache);
    const { env, gets } = envWith(null);
    await needTables(env);
    forgetTables();
    await needTables(env);
    expect(gets.length).toBe(6);
    expect(cache.kept.size).toBe(0);
  });

  it.skipIf(!extracted)('says where each table came from: every isolate off live, one in TABLES_LOG_ONE_IN on it', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const cache = fakeCache(() => 0);
    vi.stubGlobal('caches', cache);
    const { env } = envWith();
    await needTables(env);
    forgetTables();
    await needTables(env);
    vi.unstubAllGlobals();
    forgetTables();
    await needTables(env);
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('[tables]')).sort();
    expect(lines).toEqual(['[tables] cache hit hirelings.json', '[tables] cache hit itemstats.json', '[tables] cache hit warlock.json', '[tables] cache miss hirelings.json', '[tables] cache miss itemstats.json', '[tables] cache miss warlock.json', '[tables] cache unavailable hirelings.json', '[tables] cache unavailable itemstats.json', '[tables] cache unavailable warlock.json']);
    // Live: sampled.
    log.mockClear();
    const live = envWith(1000, 'live');
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    forgetTables();
    await needTables(live.env);
    expect(log.mock.calls.filter((c) => String(c[0]).startsWith('[tables]'))).toEqual([]);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    forgetTables();
    await needTables(live.env);
    expect(log.mock.calls.filter((c) => String(c[0]).startsWith('[tables]')).length).toBe(3);
  });

  it('reads R2 as before where the cache fails or the runtime has none', async () => {
    vi.stubGlobal('caches', { default: { match: async () => { throw new Error('no cache here'); }, put: async () => { throw new Error('no cache here'); } } });
    const { env, gets } = envWith();
    await needTables(env);
    forgetTables();
    vi.unstubAllGlobals();
    await needTables(env);
    expect(gets.length).toBe(6);
  });

  it("refuses as before where R2 has no tables, and keeps no answer for it", async () => {
    const cache = fakeCache(() => 0);
    vi.stubGlobal('caches', cache);
    const env = { TABLES: { get: async () => null }, ENVIRONMENT: 'staging', DB: fakeD1().d1 } as unknown as Env;
    await expect(needTables(env)).rejects.toMatchObject({ status: 503 });
    expect(cache.kept.size).toBe(0);
  });
});
