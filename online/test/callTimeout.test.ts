// An online call with no answer is given up on after a bounded wait (HOR-7932): the website's transport
// (src/game/online/api.ts webTransport), as the desktop app's main process already does (desktop/online.ts). A run sends
// its next batch only once the one in flight is answered, so one request stuck on a stalled connection held every batch
// after it till the browser failed it, minutes on a stalled HTTP/2 connection: on 14 Nov a player lost two runs a minute in,
// ended by the server for silence, the server having answered every call it heard. Given up on, the call is an answer
// lost (status null), and the run's lost-answer path sends again (run.ts unanswered), on a fresh connection.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Answer = { status: number | null; body: Record<string, any> };
type Transport = { call(method: string, path: string, body?: unknown, keepalive?: boolean): Promise<Answer> };
interface Run {
  over: { reason: string } | null;
  stop(kind: null): void;
  turn(intent: unknown): void;
  send(): Promise<void>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient, webTransport, CALL_WAIT_MS } = (await import(paths.api)) as {
  OnlineClient: new (transport: Transport) => { load(mode: string): Promise<Answer> };
  webTransport(base: string, build?: string, page?: string): Transport;
  CALL_WAIT_MS: number;
};
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};

const BASE = 'https://api-staging.d2survivors.example';
const STILL = { move: { x: 0, y: 0 } };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/**
 * A signed-in page on the website's own transport, its fetch the test server's. `stall`: the next batch's call never
 * answers, held on the way to the server ('request') or on its way back once the server took it ('answer'), till the
 * transport gives up on it.
 */
async function page() {
  const server = testServer();
  const { body } = await signIn(server, 'desk@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const line = { stall: null as 'request' | 'answer' | null, batches: 0 };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    // As fetch does: rejected once its signal aborts, at once where it already has.
    const hang = () =>
      new Promise<never>((_, reject) => {
        const aborted = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
        if (init.signal?.aborted) aborted();
        else init.signal?.addEventListener('abort', aborted);
      });
    const path = url.slice(BASE.length);
    const batch = path.endsWith('/batch');
    if (batch) line.batches++;
    const stall = batch ? line.stall : null;
    if (stall) line.stall = null;
    if (stall === 'request') return hang();
    const headers = { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` };
    const answer = await server.call(init.method ?? 'GET', path, { headers, ...(typeof init.body === 'string' && { body: JSON.parse(init.body) }) });
    if (stall === 'answer') return hang();
    return answer;
  });
  const client = new OnlineClient(webTransport(BASE, 'dev', 'd2survivors.example'));
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
  (run as unknown as { sum: () => number }).sum = () => 0x1234;
  run.stop(null);
  const object = () => [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
  const held = () => object().storage.db.prepare('SELECT ticks, batches, state FROM runs').get() as { ticks: number; batches: number; state: string };
  const play = (seconds: number) => {
    for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
    server.advance(seconds * 1000);
  };
  return { server, run, line, held, play };
}

/** `run`'s batch sent while its call stalls: settled once the transport gives up on it, CALL_WAIT_MS on. */
async function stalled(run: Run, line: { batches: number }) {
  // Its wait on this page's timers, stood in for: the stall needs no real time.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  let settled = false;
  const before = line.batches;
  const sending = run.send().then(() => void (settled = true));
  // On its way once its hashes are taken (real work, not the page's timers).
  for (let i = 0; line.batches === before; i++) {
    if (i > 10_000) throw new Error('the batch was never sent');
    await new Promise((done) => setImmediate(done));
  }
  await vi.advanceTimersByTimeAsync(CALL_WAIT_MS - 1);
  expect(settled).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await sending;
  expect(settled).toBe(true);
  vi.useRealTimers();
}

describe('an online call stuck on a stalled connection (HOR-7932)', () => {
  it('is given up on after CALL_WAIT_MS, and the run sends again: its batches go on, the run is never ended for silence', async () => {
    const { server, run, line, held, play } = await page();
    play(30);
    await run.send();
    expect(held()).toMatchObject({ ticks: 900, batches: 1, state: 'open' });
    // The next batch's request never reaches the server.
    line.stall = 'request';
    play(30);
    await stalled(run, line);
    expect(held()).toMatchObject({ ticks: 900, batches: 1, state: 'open' });
    // Sent again on the run's lost-answer path, well inside the silence: the same turns, answered.
    server.advance(CALL_WAIT_MS);
    await run.send();
    expect(held()).toMatchObject({ ticks: 1800, batches: 2, state: 'open' });
    play(30);
    await run.send();
    expect(held()).toMatchObject({ ticks: 2700, batches: 3, state: 'open' });
    expect(run.over).toBeNull();
  });

  it('whose call the server did take: sent again, the server answers from what it holds, nothing taken twice', async () => {
    const { server, run, line, held, play } = await page();
    play(30);
    await run.send();
    // The server takes the batch; its answer never comes back.
    line.stall = 'answer';
    play(30);
    await stalled(run, line);
    expect(held()).toMatchObject({ ticks: 1800, batches: 2, state: 'open' });
    // Sent again, the server holds it already: it answers `behind` with where it stands (HOR-7491), and the page goes on
    // from there, a batch of no ticks confirming it. Every tick taken once.
    server.advance(CALL_WAIT_MS);
    await run.send();
    expect(held()).toMatchObject({ ticks: 1800, state: 'open' });
    play(30);
    await run.send();
    expect(held()).toMatchObject({ ticks: 2700, state: 'open' });
    expect(run.over).toBeNull();
  });

  it('is bounded well inside a run\'s silence, and gives a slow but healthy batch its time', () => {
    // A batch every 30 s (10 s in Hardcore), the server's silence 60 s: a call given up on and sent again at once
    // reaches it with time to spare. Never under a batch's own few seconds on a slow line (512 KB of turns at
    // most, runLimits.ts TURN_BURST_BYTES).
    expect(CALL_WAIT_MS).toBeGreaterThanOrEqual(15_000);
    expect(CALL_WAIT_MS).toBeLessThanOrEqual(30_000);
  });
});
