// The box's server over several processes (HOR-8536 follow-up, deploy/selfhost.md "Several cores"). One workerd
// process runs every isolate and every Durable Object on one thread (measured: 4 objects or 4 Workers in one process
// share one core), so online/selfhost/serve.mjs --shards N starts N workerd processes, each with its own state folder.
// Each process ("shard") serves any call; what it reaches is routed here, below the code, by wrapping its env:
//   - ACCOUNTS: each object lives in the one shard its id hashes to (shardOf: 1 to N-1, never shard 0), its SQLite file
//     in that shard's folder and nowhere else. A call for another shard's object goes over 127.0.0.1 to that shard's /__shard/do.
//   - DB, GATE, REPLAYS, LB_LIMIT, PLACE_LIMIT (SHARD_REMOTE): only shard 0 has them; the others reach shard 0's. D1 stays
//     one SQLite file opened by one process, the gate one object, the queue one queue, each limit one count.
// Unset (SHARDS unset or 1, Cloudflare, the tests), nothing changes. The internal calls carry SHARD_KEY, a secret
// serve.mjs makes at each start and hands to its shards alone; Caddy refuses /__shard/ from outside anyway. Each call
// is given up on past SHARD_CALL_MS (deadline.ts, 6 Dec): an object's turn waits on it.

import { within } from './deadline.ts';

/** The shard settings serve.mjs gives each process. */
export interface ShardEnv {
  /** This process's number, 0 to SHARDS-1. */
  SHARD?: string;
  /** How many processes; unset or "1", no sharding. */
  SHARDS?: string;
  /** Each shard's base URL, comma separated, in order: http://127.0.0.1:8799,... */
  SHARD_URLS?: string;
  /** The secret the shards' internal calls carry (made at each start). */
  SHARD_KEY?: string;
  /** The bindings this shard reaches at shard 0's (comma separated): its own config has none of them. */
  SHARD_REMOTE?: string;
  /** How long a call to another shard is waited on, in ms; unset, SHARD_CALL_MS (the tests set it shorter). */
  SHARD_CALL_MS?: string;
}

/**
 * The shard an account object belongs to: FNV-1a of its id's text (workerd's 64 hex digits). Over several shards, never
 * shard 0, which keeps D1, the gate, the queue and the crons (the hourly sweep's D1 scans take minutes of its thread),
 * and takes no player calls (Caddy sends them to the others): shards 1 to n-1 share the objects. One shard: 0.
 */
export function shardOf(id: string, n: number): number {
  if (n <= 1) return 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 1 + (h % (n - 1));
}

export const SHARD_PATH = '/__shard/';
const KEY_HEADER = 'x-d2s-shard-key';
/**
 * How long another shard's answer is waited on, read whole (6 Dec): an account's turn waits on it (D1, the gate, the
 * queue, another account's object), and one that waited for good held the account, and every caller behind it, till a
 * restart. Past it the call fails here. Long enough for shard 0 busy with the hourly sweep's scans.
 */
export const SHARD_CALL_MS = 60_000;

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;
/** The statuses whose answer has no body (a Response made with one throws). */
const NO_BODY = new Set([101, 204, 205, 304]);

interface Shards {
  self: number;
  n: number;
  urls: string[];
  key: string;
  remote: Set<string>;
  /** How long a call to another shard is waited on: SHARD_CALL_MS, or SHARD_CALL_MS from the env (the tests). */
  limitMs: number;
}

function settings(env: ShardEnv): Shards | null {
  const n = Number(env.SHARDS ?? '1');
  if (!(n > 1)) return null;
  const urls = (env.SHARD_URLS ?? '').split(',').map((url) => url.trim().replace(/\/$/, '')).filter(Boolean);
  const self = Number(env.SHARD ?? 'NaN');
  if (urls.length !== n || !(self >= 0 && self < n) || !env.SHARD_KEY) throw new Error(`shards: SHARDS=${n} needs SHARD, ${n} SHARD_URLS and SHARD_KEY`);
  const limitMs = Number(env.SHARD_CALL_MS) > 0 ? Number(env.SHARD_CALL_MS) : SHARD_CALL_MS;
  return { self, n, urls, key: env.SHARD_KEY, remote: new Set((env.SHARD_REMOTE ?? '').split(',').map((name) => name.trim()).filter(Boolean)), limitMs };
}

/**
 * Calls shard `to`'s internal `path`: its answer, whatever its status, read whole within SHARD_CALL_MS (`what` names
 * it if it isn't).
 */
function call(s: Shards, fetcher: Fetcher, to: number, path: string, init: RequestInit, headers: Record<string, string> = {}, what = ''): Promise<Response> {
  const sent = new Headers(init.headers);
  for (const [name, value] of Object.entries(headers)) sent.set(name, value);
  sent.set(KEY_HEADER, s.key);
  return within(`shard ${to} ${path}${what && ` ${what}`}`, s.limitMs, async (signal) => {
    const answer = await fetcher(`${s.urls[to]}${SHARD_PATH}${path}`, { ...init, headers: sent, signal });
    const bytes = init.method === 'HEAD' || NO_BODY.has(answer.status) ? null : await answer.arrayBuffer();
    return new Response(bytes, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
  });
}

/** Calls shard `to`'s internal `path` with a JSON body: its JSON answer, or the error it reported thrown here. */
async function ask<T>(s: Shards, fetcher: Fetcher, to: number, path: string, body: unknown): Promise<T> {
  const op = (body as { op?: unknown; name?: unknown }).op ?? (body as { name?: unknown }).name;
  const answer = await call(s, fetcher, to, path, { method: 'POST', body: encode(body) }, { 'content-type': 'application/json' }, typeof op === 'string' ? op : '');
  const text = await answer.text();
  if (!answer.ok) throw new Error(`shard ${to} ${path}: ${answer.status} ${text.slice(0, 300)}`);
  const sent = decode(text) as { ok: boolean; result?: T; error?: string };
  if (!sent.ok) throw new Error(sent.error ?? `shard ${to} ${path} failed`);
  return sent.result as T;
}

// JSON with bytes kept (a D1 blob, a queue message's): {"$bytes": base64}.
function encode(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
      const bytes = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      let text = '';
      for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
      return { $bytes: btoa(text) };
    }
    return v;
  });
}
function decode(text: string): unknown {
  return JSON.parse(text, (_key, v: unknown) => {
    if (v && typeof v === 'object' && !Array.isArray(v) && typeof (v as { $bytes?: unknown }).$bytes === 'string' && Object.keys(v).length === 1) {
      const raw = atob((v as { $bytes: string }).$bytes);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return bytes.buffer;
    }
    return v;
  });
}

/** A Durable Object namespace whose objects live in their own shards (ACCOUNTS), or all in shard 0 (`home`: GATE). */
function routedNamespace(s: Shards, fetcher: Fetcher, name: string, local: DurableObjectNamespace | undefined, home: boolean): DurableObjectNamespace {
  const remoteStub = (to: number, header: Record<string, string>) => ({
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input as RequestInfo, init);
      const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
      return call(
        s,
        fetcher,
        to,
        'do',
        { method: request.method, headers: request.headers, body },
        { ...header, 'x-d2s-shard-ns': name, 'x-d2s-shard-url': request.url },
        `${name} ${header['x-d2s-shard-id'] ?? header['x-d2s-shard-name'] ?? ''}`.trim(),
      );
    },
  });
  if (home) {
    // Only shard 0 holds these objects; this shard's config has no such binding.
    return {
      idFromName: (objectName: string) => ({ name: objectName, toString: () => objectName }),
      get: (id: { name: string }) => remoteStub(0, { 'x-d2s-shard-name': id.name }),
    } as unknown as DurableObjectNamespace;
  }
  if (!local) throw new Error(`shards: ${name} isn't bound here`);
  return {
    idFromName: (objectName: string) => local.idFromName(objectName),
    idFromString: (id: string) => local.idFromString(id),
    get: (id: DurableObjectId) => {
      const to = shardOf(id.toString(), s.n);
      return to === s.self ? local.get(id) : remoteStub(to, { 'x-d2s-shard-id': id.toString() });
    },
  } as unknown as DurableObjectNamespace;
}

interface SentStatement {
  sql: string;
  params: unknown[];
}

/** D1 reached at shard 0's: the calls the code makes (prepare, bind, first, all, run, raw, batch). */
function remoteD1(s: Shards, fetcher: Fetcher): D1Database {
  const statement = (sql: string, params: unknown[]): D1PreparedStatement & SentStatement =>
    ({
      sql,
      params,
      bind: (...values: unknown[]) => statement(sql, values),
      first: (column?: string) => ask(s, fetcher, 0, 'd1', { op: 'first', sql, params, column }),
      all: () => ask(s, fetcher, 0, 'd1', { op: 'all', sql, params }),
      run: () => ask(s, fetcher, 0, 'd1', { op: 'run', sql, params }),
      raw: (options?: { columnNames?: boolean }) => ask(s, fetcher, 0, 'd1', { op: 'raw', sql, params, columnNames: options?.columnNames === true }),
    }) as unknown as D1PreparedStatement & SentStatement;
  return {
    prepare: (sql: string) => statement(sql, []),
    batch: (statements: (D1PreparedStatement & Partial<SentStatement>)[]) =>
      ask(
        s,
        fetcher,
        0,
        'd1',
        {
          op: 'batch',
          statements: statements.map((one) => {
            if (typeof one.sql !== 'string') throw new Error("shards: a batch takes this shard's own statements");
            return { sql: one.sql, params: one.params ?? [] };
          }),
        },
      ),
    exec: () => Promise.reject(new Error('shards: D1 exec is not forwarded')),
    dump: () => Promise.reject(new Error('shards: D1 dump is not forwarded')),
  } as unknown as D1Database;
}

function remoteQueue(s: Shards, fetcher: Fetcher): Queue<unknown> {
  return {
    send: (body: unknown, options?: unknown) => ask(s, fetcher, 0, 'queue', { op: 'send', body, options }).then(() => undefined),
    sendBatch: (messages: unknown, options?: unknown) => ask(s, fetcher, 0, 'queue', { op: 'sendBatch', messages, options }).then(() => undefined),
  } as unknown as Queue<unknown>;
}

function remoteLimit(s: Shards, fetcher: Fetcher, name: string): RateLimit {
  return { limit: (options: { key: string }) => ask(s, fetcher, 0, 'limit', { name, key: options.key }) } as unknown as RateLimit;
}

const routed = new WeakMap<object, object>();

/**
 * `env` with its objects, D1, gate, queue and limits reached where they live (above): the same object each time for the
 * same `env`. Unsharded, `env` itself.
 */
export function withShards<E extends object>(env: E, fetcher: Fetcher = (input, init) => fetch(input, init)): E {
  const s = settings(env as ShardEnv);
  if (!s) return env;
  const kept = routed.get(env);
  if (kept) return kept as E;
  const raw = env as Record<string, unknown>;
  const over: Record<string, unknown> = {};
  if (raw.ACCOUNTS) over.ACCOUNTS = routedNamespace(s, fetcher, 'ACCOUNTS', raw.ACCOUNTS as DurableObjectNamespace, false);
  for (const name of s.remote) {
    if (s.self === 0) throw new Error('shards: shard 0 holds every remote binding itself');
    if (name === 'DB') over.DB = remoteD1(s, fetcher);
    else if (name === 'GATE') over.GATE = routedNamespace(s, fetcher, 'GATE', undefined, true);
    else if (name === 'REPLAYS') over.REPLAYS = remoteQueue(s, fetcher);
    else if (name === 'LB_LIMIT' || name === 'PLACE_LIMIT') over[name] = remoteLimit(s, fetcher, name);
    else throw new Error(`shards: no way to reach ${name} at shard 0`);
  }
  const view = new Proxy(env, { get: (target, key) => (typeof key === 'string' && key in over ? over[key] : Reflect.get(target, key)) });
  routed.set(env, view);
  return view as E;
}

/** Whether `request` is another shard's internal call (serve it with serveShard, before anything else). */
export function isShardCall(request: Request, env: ShardEnv): boolean {
  return Number(env.SHARDS ?? '1') > 1 && new URL(request.url).pathname.startsWith(SHARD_PATH);
}

const json = (status: number, body: unknown) => new Response(encode(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * Another shard's internal call, served from this shard's own bindings (`env` as workerd gave it, D1 already wrapped by
 * the caller if it likes): an object's call where this shard owns it, or D1, the queue or a limit on shard 0.
 */
export async function serveShard(request: Request, env: ShardEnv & Record<string, unknown>): Promise<Response> {
  const s = settings(env);
  if (!s) return json(404, { ok: false, error: 'not sharded' });
  if (request.headers.get(KEY_HEADER) !== s.key) return json(403, { ok: false, error: 'not a shard' });
  const what = new URL(request.url).pathname.slice(SHARD_PATH.length);
  // serve.mjs's probe of each shard (online/selfhost/stalls.mjs, HOR-9299): here, never one of the players' answers.
  if (what === 'ping') return json(200, { ok: true, shard: s.self });
  if (what === 'do') {
    const ns = request.headers.get('x-d2s-shard-ns') ?? '';
    const target = request.headers.get('x-d2s-shard-url') ?? 'https://object.internal/';
    const local = env[ns] as DurableObjectNamespace | undefined;
    if (!local || (ns !== 'ACCOUNTS' && ns !== 'GATE')) return json(404, { ok: false, error: `no ${ns} here` });
    let stub: DurableObjectStub;
    const id = request.headers.get('x-d2s-shard-id');
    if (id) {
      // Never an object another shard owns: its file is that shard's alone (two processes on one file corrupt it).
      if (shardOf(id, s.n) !== s.self) return json(421, { ok: false, error: `object ${id} is shard ${shardOf(id, s.n)}'s, not ${s.self}'s` });
      stub = local.get(local.idFromString(id));
    } else {
      const name = request.headers.get('x-d2s-shard-name');
      if (!name || ns !== 'GATE' || s.self !== 0) return json(400, { ok: false, error: 'an object by name is the gate, on shard 0' });
      stub = local.get(local.idFromName(name));
    }
    const headers = new Headers(request.headers);
    for (const name of [KEY_HEADER, 'x-d2s-shard-ns', 'x-d2s-shard-url', 'x-d2s-shard-id', 'x-d2s-shard-name']) headers.delete(name);
    const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
    return stub.fetch(target, { method: request.method, headers, body });
  }
  if (s.self !== 0) return json(404, { ok: false, error: `${what} lives on shard 0` });
  const sent = decode(await request.text()) as Record<string, unknown>;
  try {
    return json(200, { ok: true, result: await serveHome(what, sent, env) });
  } catch (error) {
    return json(200, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

async function serveHome(what: string, sent: Record<string, unknown>, env: Record<string, unknown>): Promise<unknown> {
  if (what === 'd1') {
    const db = env.DB as D1Database;
    const made = (one: { sql: string; params: unknown[] }) => db.prepare(one.sql).bind(...(one.params ?? []));
    switch (sent.op) {
      case 'first':
        return sent.column === undefined || sent.column === null ? made(sent as never).first() : made(sent as never).first(sent.column as string);
      case 'all':
        return made(sent as never).all();
      case 'run':
        return made(sent as never).run();
      case 'raw':
        return sent.columnNames ? made(sent as never).raw({ columnNames: true }) : made(sent as never).raw();
      case 'batch':
        return db.batch((sent.statements as { sql: string; params: unknown[] }[]).map(made));
    }
    throw new Error(`no D1 ${String(sent.op)}`);
  }
  if (what === 'queue') {
    const queue = env.REPLAYS as Queue<unknown>;
    if (sent.op === 'send') return queue.send(sent.body, (sent.options ?? undefined) as QueueSendOptions | undefined).then(() => null);
    if (sent.op === 'sendBatch') return queue.sendBatch(sent.messages as MessageSendRequest<unknown>[], (sent.options ?? undefined) as QueueSendBatchOptions | undefined).then(() => null);
    throw new Error(`no queue ${String(sent.op)}`);
  }
  if (what === 'limit') {
    const name = String(sent.name);
    if (name !== 'LB_LIMIT' && name !== 'PLACE_LIMIT') throw new Error(`no limit ${name}`);
    return (env[name] as RateLimit).limit({ key: String(sent.key) });
  }
  throw new Error(`no ${what} here`);
}
