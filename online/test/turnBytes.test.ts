// A run's turns held to a size for its ticks (HOR-7469, runLimits.ts turnBytesMost): honest play, its heaviest bursts
// of gear commands among it, passes; turns padded past the bound end the run, whether in big batches or in many small
// ones; a batch of no ticks carries no turns; a Hardcore tail is held the same way. The game's own run client plays, as
// in gate.test.ts, against the Worker's handler on fakes.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { base64Bytes, TURN_BURST_BYTES, turnBytesMost } from '../src/runLimits.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  over: { reason: string } | null;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A signed-in player with a run started, and the run's row as the account object keeps it. */
async function started(mode: 'softcore' | 'hardcore' = 'softcore') {
  const s = testServer();
  const token = (await signIn(s, `${mode}@example.com`, { session: 'bearer' })).body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const client = new OnlineClient({
    async call(method: string, path: string, body?: unknown) {
      const answer = await s.call(method, path, { headers: auth, ...(body !== undefined && { body }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  const object = () => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  const row = () => object().storage.db.prepare('SELECT state, reason, why, ticks FROM runs').get() as Record<string, any>;
  const kept = () => base64Bytes((object().storage.db.prepare('SELECT SUM(length(turns)) AS n FROM turns_all').get() as { n: number }).n);
  return { s, auth, run, row, kept };
}

/** Thirty seconds of busy play: the stick turning every tick, a click and a held button far from the last ones. */
function busy(run: Run, extra: (tick: number) => unknown[] = () => []) {
  for (let t = 0; t < 900; t++) {
    const side = t % 2 ? 1 : -1;
    run.turn({ move: { x: side, y: -side }, press: { x: side * 4000, y: -side * 4000 }, hold: { x: -side * 4000, y: side * 4000 } }, extra(t));
  }
}

/** The character screen held while every stash tab is sorted twice over: 2,000 gear commands in one turn, some 170 KB. */
const sorting = () =>
  Array.from({ length: 1000 }, (_, i) => {
    const item = { $s: `it1${String(i).padStart(14, 'x')}` };
    return [
      { screen: 'gear', call: 'pickUp', args: [item, { grid: 'shared3', x: i % 10, y: Math.floor(i / 10) % 12 }] },
      { screen: 'gear', call: 'putDown', args: ['shared3', { x: (i + 1) % 10, y: Math.floor(i / 10) % 12 }] },
    ];
  }).flat();

describe("a run's turns held to a size for its ticks", () => {
  it('passes honest play at its heaviest: busy hands every tick and the whole stash sorted, at once and each minute', async () => {
    const { s, run, row, kept } = await started();
    // The sorting at the run's very first tick, before any play has made room: the burst alone covers it.
    busy(run, (t) => (t === 0 ? sorting() : []));
    s.advance(30_000);
    await run.send();
    expect(run.over).toBeNull();
    // Ten minutes more, the stash sorted again every minute.
    for (let batch = 1; batch <= 20; batch++) {
      busy(run, (t) => (batch % 2 === 0 && t === 450 ? sorting() : []));
      s.advance(30_000);
      await run.send();
      expect(run.over).toBeNull();
    }
    // Eleven sortings kept, some 170 KB each, and the busy hands' 11 bytes a tick or so.
    expect(kept()).toBeGreaterThan(11 * 160_000 + 10 * 900 * 21);
    await run.finish('quit');
    expect(row()).toMatchObject({ state: 'ended', reason: 'quit', why: null });
  });

  it('ends a run whose batches are padded past the bound, big or small', async () => {
    // Big: 600 bytes a tick, each batch under the body's limit, the run past its bound by its second.
    const big = await started();
    const junk = 'x'.repeat(560);
    for (let batch = 1; batch <= 3 && !big.run.over; batch++) {
      busy(big.run, () => [{ game: 'drink', args: [junk] }]);
      big.s.advance(30_000);
      await big.run.send();
    }
    expect(big.run.over?.reason).toBe('refused');
    expect(big.row()).toMatchObject({ reason: 'refused', ticks: 900 });
    expect(big.row().why).toMatch(/^\d+ bytes of turns in 1800 ticks$/);

    // Small: a batch a tick, each with 10 KB of commands, until the run's whole is past its bound.
    const small = await started();
    const ten = 'x'.repeat(10_000);
    let batches = 0;
    while (!small.run.over && batches < 200) {
      small.run.turn({ move: { x: 0, y: 0 } }, [{ game: 'drink', args: [ten] }]);
      small.s.advance(34);
      await small.run.send();
      batches++;
    }
    expect(small.run.over?.reason).toBe('refused');
    // Refused at the first batch past it: about the burst's worth of junk, never much more.
    expect(batches).toBeGreaterThan(TURN_BURST_BYTES / 10_100);
    expect(batches).toBeLessThan(TURN_BURST_BYTES / 9_800 + 2);
  });

  it("holds a tail to the run's room, as a batch, never to its own ticks alone (HOR-9443)", async () => {
    const { s, auth, run } = await started('hardcore');
    // Thirty seconds played: the run has room for the burst and 900 ticks' rate, some 650 KB of turns.
    busy(run);
    s.advance(30_000);
    await run.send();
    expect(run.over).toBeNull();
    const turns = (bytes: number) => Buffer.alloc(bytes).toString('base64');
    const tail = (bytes: number) => s.call('POST', '/v1/run/hardcore/tail', { headers: auth, body: { run: run.ticket.run, act: 1, from: 900, count: 2, turns: turns(bytes), log: null } });
    // Past the run's room (its turns so far and the tail's): refused for good, as a batch past it ends the run.
    const over = await tail(turnBytesMost(902));
    expect(over.status).toBe(400);
    expect(((await over.json()) as { message: string }).message).toMatch(/no more than the run's ticks allow/);
    // A turn a held screen piled up, past a batch's body (768 KB of base64) and past two ticks' own bound: taken.
    const big = 600_000;
    expect(turns(big).length).toBeGreaterThan(768 * 1024);
    expect(big).toBeGreaterThan(turnBytesMost(2));
    const taken = await tail(big);
    expect(taken.status).toBe(200);
    expect(await taken.json()).toMatchObject({ stored: true });
  });

  it('refuses a batch of no ticks that carries turns, and a tail past its bound', async () => {
    const { s, auth, run } = await started('hardcore');
    const ticket = run.ticket;
    const body = { run: ticket.run, n: 1, prev: ticket.chain, ticks: 0, count: 0, act: 1, turns: 'AAAA', sum: 0, events: [], patch: { base: '0'.repeat(32), ops: [] }, hash: '0'.repeat(32) };
    const padded = await s.call('POST', '/v1/run/hardcore/batch', { headers: auth, body });
    expect(padded.status).toBe(400);
    expect(((await padded.json()) as { error: string }).error).toBe('bad_run');
    // A tail of no ticks may carry the burst's bytes at most; one of 2 ticks a few hundred more.
    const turns = (bytes: number) => Buffer.alloc(bytes).toString('base64');
    expect(base64Bytes(turns(TURN_BURST_BYTES + 3).length)).toBeGreaterThan(turnBytesMost(0));
    const tail = (count: number, bytes: number) => s.call('POST', '/v1/run/hardcore/tail', { headers: auth, body: { run: ticket.run, act: 1, from: 0, count, turns: turns(bytes), log: null } });
    expect((await tail(0, TURN_BURST_BYTES + 3)).status).toBe(400);
    expect((await tail(2, TURN_BURST_BYTES + 3)).status).not.toBe(400);
  });
});
