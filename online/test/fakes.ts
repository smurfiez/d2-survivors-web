// The online server's bindings in Node, for its tests (HOR-7087): D1 and each Durable Object's storage on node:sqlite
// (both are SQLite on Cloudflare too), Email Service as a list of what was sent, and Turnstile's siteverify as a stub
// passing the token "pass". Cloudflare's Workers pool for vitest needs vitest 2-3; the repo runs vitest 5.

import { vi } from 'vitest';
import type { Env } from '../src/env.ts';
import { Gate } from '../src/gate.ts';
import { handle } from '../src/index.ts';
import { SITEVERIFY } from '../src/turnstile.ts';
import { hmacHex, randomToken, sha256Hex } from '../src/crypto.ts';
import { SESSION_MS } from '../src/session.ts';
import { fakeAccounts, fakeD1, fakeTables, FakeStorage } from './bindings.ts';

export { DO_VALUE_MOST, fakeAccounts, fakeBucket, fakeD1, fakeQueue, fakeTables, FakeStorage, itemStats } from './bindings.ts';

export interface SentMail {
  to: string;
  from: { email: string; name: string };
  subject: string;
  text: string;
  html: string;
}

/**
 * The gate (gate.ts): one object on its own storage. `restart` makes it again on the same storage, its memory gone, as
 * a deploy does.
 */
export function fakeGate(env: () => Env) {
  const storage = new FakeStorage();
  const held = { object: null as Gate | null };
  const make = () => (held.object = new Gate({ storage } as unknown as DurableObjectState, env()));
  const namespace = {
    idFromName: (name: string) => ({ name, toString: () => name }),
    get: () => ({ fetch: (input: string, init?: RequestInit) => (held.object ?? make()).fetch(new Request(input, init)) }),
  };
  return { namespace: namespace as unknown as DurableObjectNamespace, storage, restart: make };
}

/**
 * Cloudflare's rate limiter (the boards' LB_LIMIT, HOR-7469): `most` calls a key a window, the window closed by the
 * test (`reset`), as Cloudflare's minute ends. `keys` holds what each key counted, to see what it's keyed by.
 */
export function fakeRateLimit(most = 600, clock?: () => number) {
  const keys = new Map<string, number>();
  let minute: number | null = null;
  return {
    keys,
    reset: () => keys.clear(),
    async limit({ key }: { key: string }) {
      // With the test's clock, a new minute's window as Cloudflare's (the door's, HOR-7484).
      if (clock && Math.floor(clock() / 60_000) !== (minute ??= Math.floor(clock() / 60_000))) {
        minute = Math.floor(clock() / 60_000);
        keys.clear();
      }
      const n = (keys.get(key) ?? 0) + 1;
      keys.set(key, n);
      return { success: n <= most };
    },
  };
}

/** A test server: the env, what was emailed, and a call helper carrying the build. */
export function testServer(overrides: Partial<Env> = {}) {
  const { d1, db } = fakeD1();
  const sent: SentMail[] = [];
  const mail = { fail: null as string | null };
  let env: Env;
  const accounts = fakeAccounts(() => env);
  const gate = fakeGate(() => env);
  env = {
    DB: d1,
    ACCOUNTS: accounts.namespace,
    GATE: gate.namespace,
    TABLES: fakeTables(),
    LB_LIMIT: fakeRateLimit(),
    PLACE_LIMIT: fakeRateLimit(20, () => now),
    EMAIL: {
      send: async (message: SentMail) => {
        if (mail.fail) throw Object.assign(new Error('refused'), { code: mail.fail });
        sent.push(message);
        return { messageId: `m${sent.length}` };
      },
    } as unknown as SendEmail,
    ENVIRONMENT: 'staging',
    // The background proving (HOR-7772) off unless a test turns it on: its jobs would sit in every other test's queue.
    REPLAY_BACKGROUND: '0',
    // A run's batches kept in its open run_log row, as live keeps them (HOR-8536: env.ts HOLD_BATCHES);
    // D2S_HOLD_BATCHES=0 runs the tests written through.
    HOLD_BATCHES: process.env.D2S_HOLD_BATCHES ?? '1',
    ALLOWED_ORIGINS: 'https://d2survivors.example,http://localhost:5173',
    MIN_BUILD: '',
    ALLOW_DEV_BUILD: '1',
    SMOKE_ADDRESS: 'smoke@d2survivors.example',
    TURNSTILE_SITE_KEY: 'test-site-key',
    SESSION_KEY: 'test-session-key',
    ADDRESS_KEY: 'test-address-key',
    TURNSTILE_SECRET: 'test-turnstile-secret',
    SMOKE_KEY: 'test-smoke-key',
    GOOGLE_CLIENT_ID: 'google-client.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    DISCORD_CLIENT_ID: '1234567890',
    DISCORD_CLIENT_SECRET: 'discord-secret',
    ...overrides,
  };
  // Turnstile passes the token "pass" alone.
  const turnstile = vi.fn(async (_url: string, init: RequestInit) => {
    const form = new URLSearchParams(init.body as string | URLSearchParams);
    return Response.json({ success: form.get('response') === 'pass' });
  });
  /** Other hosts a test stands in for (providers.ts's Google and Discord: test/providers.ts), each answering or passing. */
  const network: ((url: string, init: RequestInit) => Promise<Response | null>)[] = [];
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    if (String(url) === SITEVERIFY) return turnstile(String(url), init);
    for (const host of network) {
      const answer = await host(String(url), init);
      if (answer) return answer;
    }
    throw new Error(`no network in tests: ${String(url)}`);
  });

  let now = Date.UTC(2026, 10, 7, 12, 0, 0);
  /** The attempt the last code request was answered (emailCode.ts, HOR-7484): the game sends it back with the code. */
  let attempt = '';
  const call = async (method: string, path: string, options: { body?: unknown; headers?: Record<string, string>; ip?: string } = {}) => {
    const headers: Record<string, string> = { 'x-d2s-build': '20261107.1', 'cf-connecting-ip': options.ip ?? '203.0.113.7', ...options.headers };
    if (options.body !== undefined) headers['content-type'] ??= 'application/json';
    // Bytes as they are (a sim pack's gzip, HOR-8709); anything else but text as JSON.
    const body = options.body === undefined ? undefined : typeof options.body === 'string' || options.body instanceof Uint8Array ? options.body : JSON.stringify(options.body);
    const answer = await handle(new Request(`https://api-staging.d2survivors.example${path}`, { method, headers, body }), env, now);
    if (path === '/v1/auth/email/code' && answer.status === 202) attempt = ((await answer.clone().json()) as { attempt?: string }).attempt ?? '';
    return answer;
  };
  /** The six digits of the last email sent. */
  const lastCode = () => /(\d{6})/.exec(sent.at(-1)?.subject ?? '')?.[1] ?? '';
  return {
    env,
    db,
    sent,
    mail,
    turnstile,
    network,
    accounts,
    gate,
    call,
    lastCode,
    lastAttempt: () => attempt,
    advance: (ms: number) => void (now += ms),
    /** Every object's alarm due by now, fired as Cloudflare would (account.ts alarm, at the test's clock). */
    /**
     * `silence`: the clock first on to the latest alarm set (HOR-8536): while a run's batches are held, its silence ends
     * it at the alarm's next round (runs.ts HOLD_ALARM_MS), not 75 s after its last batch; a test of a run gone silent
     * waits for it. Written through, nothing moves.
     */
    async fireAlarms(options: { silence?: boolean } = {}) {
      if (options.silence) {
        const latest = Math.max(...[...accounts.objects.values()].map(({ storage }) => storage.alarm ?? 0));
        if (latest > now) now = latest;
      }
      for (const { object, storage } of accounts.objects.values()) {
        if (storage.alarm !== null && storage.alarm <= now) {
          storage.alarm = null;
          await object.alarmAt(now);
        }
      }
    },
    get now() {
      return now;
    },
  };
}

/**
 * Every session gone, as a sign-out elsewhere leaves them (HOR-7592): D1's directory and each object's own (an `s2`
 * session is checked in its object). The answer puts them all back, as a sign-in again would make one.
 */
export function dropSessions(server: ReturnType<typeof testServer>): () => void {
  const rows = server.db.prepare('SELECT * FROM sessions').all() as Record<string, string | number>[];
  server.db.prepare('DELETE FROM sessions').run();
  const held = [...server.accounts.objects.values()].map(({ storage }) => {
    const has = storage.tables().includes('auth_sessions');
    const kept = has ? (storage.db.prepare('SELECT id, expires FROM auth_sessions').all() as { id: string; expires: number }[]) : [];
    if (has) storage.db.prepare('DELETE FROM auth_sessions').run();
    return { storage, kept };
  });
  return () => {
    for (const row of rows) server.db.prepare(`INSERT INTO sessions (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`).run(...Object.values(row));
    for (const { storage, kept } of held) for (const row of kept) storage.db.prepare('INSERT INTO auth_sessions (id, expires) VALUES (?, ?)').run(row.id, row.expires);
  };
}

/** An `s1` token as before HOR-7592 (`s1.<random>.<sig>`), for `account`, its D1 row written: the D1 path's. */
export async function s1Token(server: ReturnType<typeof testServer>, account: string): Promise<string> {
  const token = `s1.${randomToken(32)}`;
  server.db.prepare('INSERT INTO sessions (id, account, created, expires) VALUES (?, ?, ?, ?)').run(await sha256Hex(token), account, server.now, server.now + SESSION_MS);
  return `${token}.${(await hmacHex(server.env.SESSION_KEY, `session:${token}`)).slice(0, 32)}`;
}

/** Asks for a code and signs in with it: the answer's body and Set-Cookie. */
export async function signIn(server: ReturnType<typeof testServer>, address = 'player@example.com', extra: Record<string, unknown> = {}) {
  const asked = await server.call('POST', '/v1/auth/email/code', { body: { address, turnstile: 'pass' } });
  if (asked.status !== 202) throw new Error(`code request answered ${asked.status}: ${await asked.text()}`);
  const answer = await server.call('POST', '/v1/auth/email/verify', { body: { address, code: server.lastCode(), attempt: server.lastAttempt(), ...extra } });
  const body = (await answer.json()) as { account: { id: string; name: string | null }; created: boolean; session: { token?: string; expires: number } };
  return { status: answer.status, body, cookie: (answer.headers.get('set-cookie') ?? '').split(';')[0] };
}

/**
 * `count` replay jobs waiting in D1 below a place's priority, parked for a pull (HOR-8473): the backlog that went round
 * live's queue on 22 Nov (37,000 jobs, 38,000 messages). Each is an account's with no such job, so its object drops it
 * as it comes. Priorities spread from the background's to under a place's, asked a second apart, oldest first.
 */
export function seedWaiting(server: ReturnType<typeof testServer>, count: number) {
  const insert = server.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, ready) VALUES (?, ?, 0, 'softcore', ?, ?, ?, 'chain', ?)");
  server.db.exec('BEGIN');
  for (let i = 0; i < count; i++) {
    const account = `aWait${String(i).padStart(17, '0')}`;
    const at = server.now - (count - i) * 1000;
    insert.run(`${account}:softcore:r${String(i).padStart(16, '0')}:1`, account, 5 + ((i * 7919) % 490), at, at, at);
  }
  server.db.exec('COMMIT');
}

/**
 * `answer`, waited for on a faked setTimeout. The clock moves a second at a time, and only for the time held calls are
 * to wait out (`hung`, in ms: nothing before the first is reached), a second over at most. Everything else is real work
 * (a session's crypto, a log unzipped): on a slow machine a clock running on through it timed out calls that weren't
 * stuck, or was spent before the stuck one was asked.
 */
export async function passHung<T>(answer: Promise<T>, hung: () => number): Promise<T> {
  let done = false;
  const settled = () => void (done = true);
  answer.then(settled, settled);
  const began = performance.now();
  for (let passed = 0; !done; ) {
    if (performance.now() - began > 20_000) throw new Error(`no answer: ${hung()} ms of held calls, ${passed} passed`);
    await new Promise((go) => setImmediate(go));
    if (!hung() || passed > hung()) continue;
    await vi.advanceTimersByTimeAsync(1_000);
    passed += 1_000;
  }
  return answer;
}
