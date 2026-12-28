// The rows the account objects write (HOR-8536): Cloudflare bills "Durable Objects Storage Rows Written" past 50M a
// month, and on 23 Nov the account objects wrote ~15 rows per API answer, 4.3M an hour at ~1,000 online. A player's
// calls (a run's start, its batches, its end, the camp's save actions) and the Worker's own (a replay's job and verdict,
// a player's job, the hourly sweeps) are played as in replays.test.ts, each statement's rows counted as Cloudflare
// counts them (bindings.ts rowsWritten, checked against workerd's cursor.rowsWritten), and each kind of call held to a
// budget. D2S_ROWS_LOG=<file> writes every statement played, for tools that replay them in workerd.
import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { consume, pullReplays } from '../src/replayer.ts';
import { callAccount } from '../src/account.ts';
import { stableJson, textHash } from '../src/saveHash.ts';
import { hourly } from '../src/index.ts';
import { setDial } from '../src/replayCost.ts';
import { fakeBucket, fakeQueue, fakeTables, FakeStorage, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Run {
  ticket: Record<string, any>;
  over: Record<string, unknown> | null;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  event(kind: string, data?: Record<string, unknown>): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  nextAct(): Promise<number | null>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
  flush(): Promise<void>;
}
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: Record<string, any> }> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
beforeEach(() => void (FakeStorage.readsHeld = false));
afterEach(() => {
  FakeStorage.readsHeld = true;
  FakeStorage.listen = null;
  vi.unstubAllGlobals();
});

const item = (id: string) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] });

/** What each kind of call wrote: by the account object's `op` (or `gate`), its calls, rows, and rows by statement. */
interface Tally {
  calls: number;
  rows: number;
  statements: Map<string, { calls: number; rows: number }>;
}

/**
 * A server as replays.test.ts's (logs to a bucket, replays to a stood-in service), every statement each object runs
 * counted under the call it runs in: the account object's `op` (a call it makes to its sibling counts as that call's),
 * `gate` for the gate's own, and `alarm` for an alarm's.
 */
function server() {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const queue = fakeQueue();
  const s = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', HOLD_BATCHES: '1', REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '1' });
  const before = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: ['dev'] });
    if (path === '/replay') {
      const job = JSON.parse(String(init.body)) as ReplayJob;
      const verdict: ReplayVerdict = { v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600 };
      return Response.json(verdict);
    }
    return new Response('no', { status: 404 });
  });
  // Which call each object is in, by its name: the op of the call delivered last and not yet answered.
  const ops = new Map<string, string[]>();
  const namespace = s.accounts.namespace as unknown as { get(id: { name: string }): { fetch(input: string, init?: RequestInit): Promise<Response> } };
  const get = namespace.get.bind(namespace);
  namespace.get = (id) => {
    const stub = get(id);
    return {
      fetch: async (input, init) => {
        const op = (JSON.parse(String(init?.body ?? '{}')) as { op?: string }).op ?? '?';
        const stack = ops.get(id.name) ?? [];
        ops.set(id.name, stack);
        stack.push(op);
        try {
          return await stub.fetch(input, init);
        } finally {
          stack.pop();
        }
      },
    };
  };
  const tallies = new Map<string, Tally>();
  const log: unknown[][] = [];
  const nameOf = (storage: FakeStorage) => (storage === s.gate.storage ? 'gate' : ([...s.accounts.objects.entries()].find(([, held]) => held.storage === storage)?.[0] ?? 'new'));
  let alarm = false;
  FakeStorage.listen = (storage, query, bindings, written) => {
    const name = nameOf(storage);
    const op = name === 'gate' ? 'gate' : alarm ? 'alarm' : (ops.get(name)?.at(-1) ?? 'outside');
    const tally = tallies.get(op) ?? { calls: 0, rows: 0, statements: new Map() };
    tallies.set(op, tally);
    tally.rows += written;
    const key = query.replace(/\s+/g, ' ').trim();
    const row = tally.statements.get(key) ?? { calls: 0, rows: 0 };
    tally.statements.set(key, row);
    row.calls++;
    row.rows += written;
    log.push([name, op, written, query, ...bindings]);
  };
  // Each call into an object counted once, as it's delivered.
  const count = (op: string) => {
    const tally = tallies.get(op) ?? { calls: 0, rows: 0, statements: new Map() };
    tallies.set(op, tally);
    tally.calls++;
  };
  const counting = namespace.get;
  namespace.get = (id) => {
    const stub = counting(id);
    return { fetch: (input, init) => (count((JSON.parse(String(init?.body ?? '{}')) as { op?: string }).op ?? '?'), stub.fetch(input, init)) };
  };
  const deliver = async () => {
    for (let i = 0; i < 20; i++) {
      if (!queue.sent.length) await pullReplays(s.env, s.now, true);
      if (!queue.sent.length) break;
      const { batch } = queue.take();
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
  };
  const fireAlarms = async () => {
    alarm = true;
    try {
      await s.fireAlarms();
    } finally {
      alarm = false;
    }
  };
  return { ...s, runs, queue, deliver, tallies, log, fireAlarms };
}

async function player(mode: 'softcore' | 'hardcore' = 'softcore') {
  const s = server();
  const { body } = await signIn(s, `${mode}@example.com`, { session: 'bearer' });
  const token = body.session.token!;
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const act = async (actions: Record<string, unknown>[]) => {
    const answer = await s.call('POST', `/v1/save/${mode}/actions`, { headers: auth, body: { base: sync.version, actions } });
    const read = (await answer.json()) as Record<string, any>;
    expect(answer.status).toBe(200);
    expect(read.refused).toBeUndefined();
    const fresh = (await (await s.call('GET', `/v1/save/${mode}`, { headers: auth })).json()) as { version: number; save: Save };
    sync.version = fresh.version;
    sync.save = fresh.save;
    return read;
  };
  return { server: s, client, sync, mode, auth, act };
}
type Player = Awaited<ReturnType<typeof player>>;

/** `seconds` of play, a still turn a tick, the clock moving with them. */
function play(p: Player, run: Run, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
  p.server.advance(seconds * 1000);
}

/** What a run does to the hero as the game writes it. */
function gain(save: Save, { xp = 0, gold = 0, items = [] as string[] } = {}) {
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  hero.run.run.xp += xp;
  hero.run.run.level = 1 + Math.floor(hero.run.run.xp / 500);
  save.gold += gold;
  save.inventoryByClass[CLS] = [...(save.inventoryByClass[CLS] ?? []), ...items.map(item)];
}

/** A run played: `batches` batches of 30 s (10 s in Hardcore), an item every sixth, a boss and the next act midway, and its end. */
async function playRun(p: Player, batches: number, tag: string, ask: Record<string, unknown> = {}) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', ...ask });
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, start: { kind: 'run' } });
  const every = p.mode === 'hardcore' ? 10 : 30;
  for (let n = 1; n <= batches; n++) {
    play(p, run, every);
    gain(p.sync.save, { xp: 40, gold: 25, items: n % Math.max(6, Math.round(batches / 5)) === 0 ? [`${tag}${String(n).padStart(14 - tag.length, 'a')}`] : [] });
    if (n === Math.floor(batches / 2)) {
      run.event('boss', { act: 1, last: false });
      await run.send();
      await run.nextAct();
      await p.server.fireAlarms();
      continue;
    }
    await run.send();
    // The object's alarm, as Cloudflare fires it whenever it's due.
    await p.server.fireAlarms();
  }
  play(p, run, 5);
  run.event('boss', { act: 2, last: true });
  await run.finish('won');
}

/** The tallies as a table: each call's rows a call, and its statements by rows a call. */
function table(tallies: Map<string, Tally>): string {
  const lines: string[] = [];
  for (const [op, t] of [...tallies.entries()].sort((a, b) => b[1].rows - a[1].rows)) {
    const calls = Math.max(1, t.calls);
    lines.push(`${op}: ${t.calls} calls, ${t.rows} rows, ${(t.rows / calls).toFixed(1)} a call`);
    for (const [q, r] of [...t.statements.entries()].filter(([, r]) => r.rows > 0).sort((a, b) => b[1].rows - a[1].rows)) {
      lines.push(`  ${(r.rows / calls).toFixed(2).padStart(6)} rows/call  ${(r.calls / calls).toFixed(2).padStart(5)} runs/call  ${q.slice(0, 150)}`);
    }
  }
  return lines.join('\n');
}

/** Rows a call of `op` wrote, on average. */
const perCall = (tallies: Map<string, Tally>, op: string) => {
  const t = tallies.get(op);
  return t ? t.rows / Math.max(1, t.calls) : 0;
};

/**
 * The rows a run wrote, a batch: its batches', its start's and its end's, and the alarm's (which writes what's held).
 * Measured 23 Nov before HOR-8536 at 7.9 a batch, plus 3 an item.
 */
const perBatch = (tallies: Map<string, Tally>) => ['runBatch', 'runStart', 'alarm'].reduce((n, op) => n + (tallies.get(op)?.rows ?? 0), 0) / tallies.get('runBatch')!.calls;

/**
 * Rows an hour at 1,000 online (HOR-8536), from the runs played: their rows a minute of play, and 40 save actions a
 * player an hour (live, 23 Nov: about a third as many as batches) at their rows a call.
 */
const anHour = (tallies: Map<string, Tally>, minutes: number) => Math.round(1000 * ((['runBatch', 'runStart', 'alarm'].reduce((n, op) => n + (tallies.get(op)?.rows ?? 0), 0) / minutes) * 60 + 40 * perCall(tallies, 'act')));

/**
 * The budgets (HOR-8536): rows a batch, all in, and a call. Measured 23 Nov before: 7.9 a batch, 3 an action, 7.5 a start.
 * A start 9 since 25 Nov: the runs' index by start (replays.ts, c22695753) is one row more a run, the price of a verdict
 * no longer reading every run its account ever played (331,000 rows in 102 s on the box). A batch 2.25 and 1.55, a start
 * 10, since HOR-9265 (8 Dec): run_log's claims kept by item id, a row a claim once its run ends and a run's mark as its
 * first row is made and as it's indexed (logItems.ts), about 0.2 a batch, the price of a run's end no longer reading
 * every claim of the account (6,900 rows a run's end on live; and these counts now take a trigger's rows too).
 */
const BUDGET = { softBatch: 2.25, hardBatch: 1.55, act: 1, runStart: 10, townAct: 2 };

describe('rows written by the account objects (HOR-8536)', () => {
  // And with the `pack-stored` dial on (HOR-9281): records kept against bases and verdicts' marks slimmed, a share of
  // the records from before swept at each run's end (storeSweep.ts), within the same budgets.
  it.each([0, 1])('a Softcore session: runs, save actions, the replays and the hourly sweeps (pack-stored %i)', async (pack) => {
    const p = await player('softcore');
    const s = p.server;
    if (pack) await setDial(s.env, 'packStored', 2, s.now);
    s.tallies.clear();

    await playRun(p, 30, 'ra');
    await s.fireAlarms();
    // The camp: Charsi's wares shown, one bought, stashed, a loot filter set and set back.
    await p.act([{ kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: true, akara: false }]);
    const stock = p.sync.save.stockByClass[CLS] as { id: string }[];
    await p.act([{ kind: 'buyStock', cls: CLS, item: stock[0].id }]);
    await p.act([{ kind: 'toStash', cls: CLS, item: stock[0].id, page: 'shared1' }]);
    for (let i = 0; i < 4; i++) await p.act([{ kind: 'lootFilter', filter: i % 2 ? {} : { magic: 'sell' } }]);
    // Its replay: the job and the verdict.
    await s.deliver();
    // A second run, a minute on.
    s.advance(60_000);
    await playRun(p, 30, 'rb');
    await s.fireAlarms();
    await s.deliver();
    const minutes = (2 * (30 * 30 + 5)) / 60;
    // The Worker's own: a player's job asked, the hourly's sweeps.
    const object = [...s.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))!;
    const account = { id: object[0].split(':')[0], created: 0 };
    const runId = (object[1].storage.db.prepare('SELECT id FROM runs ORDER BY started DESC LIMIT 1').get() as { id: string }).id;
    await callAccount(s.env, { op: 'playerJob', job: `${account.id}:softcore:${runId}:1`, account, mode: 'softcore', now: s.now } as never);
    await callAccount(s.env, { op: 'placeLater', run: runId, account, mode: 'softcore', now: s.now } as never);
    await callAccount(s.env, { op: 'recheck', run: runId, account, mode: 'softcore', now: s.now } as never);
    await callAccount(s.env, { op: 'sweepLogs', account, mode: 'softcore', now: s.now } as never);
    s.advance(3_600_000);
    await hourly(s.env, s.now);

    if (process.env.D2S_ROWS_LOG) writeFileSync(process.env.D2S_ROWS_LOG, JSON.stringify(s.log));
    const ran = JSON.stringify([...s.accounts.objects.values()].flatMap(({ storage }) => (storage.tables().includes('runs') ? storage.db.prepare('SELECT reason, why, batches, gapped FROM runs').all() : [])));
    if (process.env.D2S_ROWS_TABLE) writeFileSync(`${process.env.D2S_ROWS_TABLE}.soft.txt`, `${ran}\n${table(s.tallies)}\nrows a batch, all in: ${perBatch(s.tallies).toFixed(2)}; an hour at 1,000 online, all Softcore: ${anHour(s.tallies, minutes)}\n`);
    expect(perBatch(s.tallies)).toBeLessThanOrEqual(BUDGET.softBatch);
    expect(perCall(s.tallies, 'act')).toBeLessThanOrEqual(BUDGET.act);
    expect(perCall(s.tallies, 'runStart')).toBeLessThanOrEqual(BUDGET.runStart);
    // The Worker's own calls write next to nothing.
    for (const op of ['load', 'replayJob', 'playerJob', 'placeLater', 'recheck']) expect(perCall(s.tallies, op)).toBe(0);
  });

  it("town visits in a run (save actions between its batches), with an account's history behind it", async () => {
    const p = await player('softcore');
    const s = p.server;
    // An account that has played: 300 runs ended and settled, their replays done, as live's busy accounts hold.
    const object = [...s.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    const db = object.storage.db;
    const cols = ['id', ...(db.prepare('PRAGMA table_info(runs)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull && c.dflt_value === null && c.name !== 'id').map((c) => c.name)];
    for (let i = 0; i < 300; i++) {
      const values = cols.map((c) => (c === 'id' ? `rHist${String(i).padStart(12, '0')}` : c === 'state' ? 'ended' : ['cls', 'kind', 'difficulty', 'build', 'data', 'chain', 'start_save'].includes(c) ? 'x' : 1));
      object.storage.sql.exec(`INSERT INTO runs (${cols.join(', ')}, settled, ended, reason) VALUES (${cols.map(() => '?').join(', ')}, 1, 1, 'quit')`, ...values);
      object.storage.sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, applied) VALUES (?, ?, 1, 0, 'sample', 1, 'done', 0, 1, 1, 1)", `j${i}`, values[cols.indexOf('id')]);
      // Its log as run_log keeps an archived run's: what its batches brought, its turns gone.
      const id = values[cols.indexOf('id')];
      const items = Array.from({ length: 8 }, (_, k) => ({ act: 1, id: `h${i}i${k}`, hash: `hash${i}${k}`, rarity: 'magic' }));
      object.storage.sql.exec('INSERT INTO run_log (run, n, data) VALUES (?, 0, ?)', id, JSON.stringify({ batches: [], items, events: [{ n: 3, kind: 'boss', tick: 900, data: null, at: 1 }], stacks: [], acts: [{ act: 1, seed: 1, at: 1 }], actions: [], actionItems: [] }));
    }
    s.tallies.clear();
    const act = (body: Record<string, unknown>) => (p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act(body);
    let n = 0;
    for (let visit = 0; visit < 4; visit++) {
      for (let i = 0; i < 3; i++) {
        play(p, run, 30);
        gain(p.sync.save, { xp: 40, gold: 2000, items: [`tv${String(++n).padStart(13, 'a')}`] });
        await run.send();
        await s.fireAlarms();
      }
      // A town visit: the last item stashed, a filter set.
      expect(act({ kind: 'toStash', cls: CLS, item: `tv${String(n).padStart(13, 'a')}`, page: 'shared1' })).toMatchObject({ ok: true });
      expect(act({ kind: 'lootFilter', filter: visit % 2 ? {} : { magic: 'sell' } })).toMatchObject({ ok: true });
      await p.sync.flush();
    }
    play(p, run, 30);
    await run.send();
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    if (process.env.D2S_ROWS_LOG) writeFileSync(`${process.env.D2S_ROWS_LOG}.town.json`, JSON.stringify(s.log));
    if (process.env.D2S_ROWS_TABLE) writeFileSync(`${process.env.D2S_ROWS_TABLE}.town.txt`, table(s.tallies));
    expect(perCall(s.tallies, 'act')).toBeLessThanOrEqual(BUDGET.townAct);
  });

  it('a long run: its batches read no more late than early (HOR-8536: a sum over all its turns each batch)', async () => {
    const p = await player('softcore');
    const s = p.server;
    s.tallies.clear();
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    let from = 0;
    for (let n = 1; n <= 240; n++) {
      play(p, run, 30);
      gain(p.sync.save, { xp: 40, gold: 25, items: n % 30 === 0 ? [`lr${String(n).padStart(13, 'a')}`] : [] });
      if (n === 221) from = s.log.length;
      await run.send();
      await s.fireAlarms();
    }
    const object = [...s.accounts.objects.values()].find(({ storage }) => storage.tables().includes('runs'))!;
    expect(run.over, JSON.stringify(object.storage.db.prepare('SELECT why, batches FROM runs').all())).toBeNull();
    if (process.env.D2S_ROWS_LOG) writeFileSync(`${process.env.D2S_ROWS_LOG}.long.json`, JSON.stringify({ from, log: s.log }));
  });

  it('a Hardcore run', async () => {
    const p = await player('hardcore');
    const s = p.server;
    s.tallies.clear();

    await playRun(p, 90, 'hc');
    await s.fireAlarms();
    await s.deliver();
    const ran = JSON.stringify([...s.accounts.objects.values()].flatMap(({ storage }) => (storage.tables().includes('runs') ? storage.db.prepare('SELECT reason, why, batches, gapped, locked FROM runs').all() : [])));
    if (process.env.D2S_ROWS_TABLE) writeFileSync(`${process.env.D2S_ROWS_TABLE}.hard.txt`, `${ran}\n${table(s.tallies)}\nrows a batch, all in: ${perBatch(s.tallies).toFixed(2)}; an hour at 1,000 online, all Hardcore (no actions): ${anHour(s.tallies, (90 * 10 + 5) / 60)}\n`);
    expect(perBatch(s.tallies)).toBeLessThanOrEqual(BUDGET.hardBatch);
  });

  it("a start's integrity note writes no row of its own: in the run's row, a start or a whole run the same rows with it or without", async () => {
    /** A start's rows, as an old client asks it (no note) or with one. */
    const startRows = async (integrity?: unknown) => {
      const p = await player('softcore');
      const s = p.server;
      s.tallies.clear();
      const body = { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: p.sync.version, hash: await textHash(stableJson(p.sync.save)), ...(integrity !== undefined && { integrity }) };
      const answer = await s.call('POST', '/v1/run/softcore/start', { headers: p.auth, body });
      expect(answer.status).toBe(200);
      return s.tallies.get('runStart')!.rows;
    };
    const none = await startRows();
    expect(await startRows({ asar: 'patched', page: ['d2_zh:V68', 'Storage.setItem', 'drawImage'] })).toBe(none);
    expect(await startRows('garbled')).toBe(none);
    /** A whole run's rows, every call's, with `integrity` as its note. */
    const runRows = async (integrity: unknown) => {
      const p = await player('softcore');
      const s = p.server;
      s.tallies.clear();
      await playRun(p, 10, 'in', { integrity });
      await s.fireAlarms();
      return [...s.tallies.values()].reduce((n, t) => n + t.rows, 0);
    };
    expect(await runRows({ asar: 'patched', page: ['d2_zh:V68'] })).toBe(await runRows({ asar: 'ok', page: [] }));
  });
});
