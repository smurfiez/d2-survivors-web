// HOR-9102 (4 Dec, live, 14:50): with `player-top-places` on, the replay box had taken 4,260 of the Terror boards' top 10
// places' jobs by collect as their messages came (each waiting on its disk for a slot) while about 100 were ever parked
// for players' apps, and 897 apps asked for work. The owner: "let players take top-10 too". Such a job the box holds
// but hasn't started goes back to the players' shelf, never played by both and never by neither: the Worker stops asking
// for its verdict, the box drops it unplayed once it's unasked past REPLAY_UNASKED_MS (tools/replay/service.ts
// dropUnasked), and only once the box says it no longer holds it is it parked for players. One the box started in the
// meantime stays the box's, its verdict collected as ever.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import { DIALS } from '../src/replayCost.ts';
import { consume, LET_GO_S } from '../src/replayer.ts';
import type { ReplayMessage } from '../src/replays.ts';
import { COLLECT_EVERY_S, COLLECT_LOST_MS, placePriority, REASONS } from '../src/replayRules.ts';
import { fakeBucket, fakeD1, fakeQueue } from './bindings.ts';

afterEach(() => vi.unstubAllGlobals());

const BUILD = '20261204.1';
const JOB = 'acc1:softcore:r1:3';
const TOP = placePriority(1, 'tier', 250);
const WAIT_MS = DIALS.playerTopWait.fallback * 60_000;

/** Live's box, its answer about the job (`state`: 202 waiting or playing; `gone`: 404, it no longer holds it). */
function box(dials: Record<string, string> = { REPLAY_PLAYER_REPLAYS: '1', REPLAY_PLAYER_TOP_PLACES: '1' }) {
  const said = { state: 'waiting' as 'waiting' | 'playing' | 'gone' };
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const path = new URL(url).pathname;
    asked.push(path);
    if (path.startsWith('/replay/')) return said.state === 'gone' ? Response.json({ error: 'unknown' }, { status: 404 }) : Response.json({ state: said.state }, { status: 202 });
    return new Response('no', { status: 404 });
  });
  const { d1, db } = fakeD1();
  const queue = fakeQueue<ReplayMessage>();
  const env = { REPLAY_PLACE: 'url,pc', REPLAY_URL: 'https://box.test', REPLAY_KEY: 'k', REPLAY_URL_PC: 'https://pc.test', SELFHOST: '1', DB: d1, REPLAYS: queue, RUNS: fakeBucket({}), ...dials } as unknown as Env;
  return { env, db, queue, said, asked };
}

/** A job the box took by collect at `at`, its row taken in D1 as replayOne and sendAgain leave it, and its collect's message. */
function taken(t: ReturnType<typeof box>, at: number, priority = TOP, extra: Partial<ReplayMessage> = {}): ReplayMessage {
  t.db
    .prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, build, data, ticks, kind, taken) VALUES (?, 'acc1', 1, 'softcore', ?, ?, ?, 'place', ?, 'abc123', 9000, 'terror', ?)")
    .run(JOB, priority, at, at, BUILD, at);
  return { account: 'acc1', created: 1, mode: 'softcore', job: JOB, priority, sent: at, reason: 'place', build: BUILD, data: 'abc123', ticks: 9000, kind: 'terror', collect: { served: BUILD, key: null, taken: at, heard: at }, ...extra };
}

/** The queue's messages delivered at `now`: what came of each (the next message and its delay). */
async function deliver(t: ReturnType<typeof box>, now: number) {
  const { batch } = t.queue.take();
  await consume(batch as unknown as MessageBatch<ReplayMessage>, t.env, () => now);
  return t.queue.sent.map((m) => ({ collect: m.body.collect, delaySeconds: m.delaySeconds }));
}
const row = (t: ReturnType<typeof box>) => t.db.prepare('SELECT ready, taken, sent FROM replay_waiting WHERE job = ?').get(JOB) as { ready: number | null; taken: number | null; sent: number };

describe("a top 10 place's job the box took but hasn't started (HOR-9102)", () => {
  it('is asked for no more, past the box’s wait unasked, then parked for players once the box no longer holds it; the box pulls it only after the wait', async () => {
    const t = box();
    await t.env.REPLAYS!.send(taken(t, 1_000));
    const now = 61_000;
    const [next] = await deliver(t, now);
    // Asked again only once the box has dropped it unplayed (REPLAY_UNASKED_MS, COLLECT_LOST_MS), never sooner.
    expect(next.delaySeconds).toBe(LET_GO_S);
    expect(LET_GO_S * 1000).toBeGreaterThan(COLLECT_LOST_MS);
    expect(next.collect).toMatchObject({ letGo: now });
    // Meanwhile it's the box's still: never leased, never pulled.
    expect(row(t)).toMatchObject({ ready: null, taken: now, sent: now });
    t.said.state = 'gone';
    const later = now + LET_GO_S * 1000;
    expect(await deliver(t, later)).toEqual([]);
    // On the players' shelf, ready for the box's pull only after the wait.
    expect(row(t)).toMatchObject({ ready: later + WAIT_MS, taken: null });
  });

  it('one the box started in the meantime stays the box’s: its verdict asked for every minute, as ever', async () => {
    const t = box();
    await t.env.REPLAYS!.send(taken(t, 1_000));
    await deliver(t, 61_000);
    t.said.state = 'playing';
    const later = 61_000 + LET_GO_S * 1000;
    const [next] = await deliver(t, later);
    expect(next.delaySeconds).toBe(COLLECT_EVERY_S);
    expect(next.collect).not.toHaveProperty('letGo');
    expect(next.collect).toMatchObject({ heard: later });
    expect(row(t)).toMatchObject({ ready: null, taken: later });
  });

  it('one the box still holds waiting past its drop (a box from before it) stays the box’s too', async () => {
    const t = box();
    await t.env.REPLAYS!.send(taken(t, 1_000));
    await deliver(t, 61_000);
    const [next] = await deliver(t, 61_000 + LET_GO_S * 1000);
    expect(next.delaySeconds).toBe(COLLECT_EVERY_S);
    expect(next.collect).not.toHaveProperty('letGo');
  });

  it('with the dial off, its wait at 0, or players off, the box keeps it, asked every minute as before', async () => {
    for (const dials of [{ REPLAY_PLAYER_REPLAYS: '1' }, { REPLAY_PLAYER_REPLAYS: '1', REPLAY_PLAYER_TOP_PLACES: '1', REPLAY_PLAYER_TOP_WAIT: '0' }, { REPLAY_PLAYER_TOP_PLACES: '1' }] as Record<string, string>[]) {
      const t = box(dials);
      await t.env.REPLAYS!.send(taken(t, 1_000));
      const [next] = await deliver(t, 61_000);
      expect(next.delaySeconds).toBe(COLLECT_EVERY_S);
    }
  });

  it("a craft, the ladder's top 10, a job pulled after its wait, one players left to the box, the PC's and a run past what players take stay the box's", async () => {
    const cases: [number, Partial<ReplayMessage>, boolean][] = [
      [REASONS.craft, {}, false],
      [placePriority(1, 'ladder', 250), {}, false],
      [TOP, { pulled: true }, false],
      [TOP, {}, true],
      [TOP, { collect: { place: 'pc', served: BUILD, key: null, taken: 1_000, heard: 1_000 } }, false],
      [TOP, { ticks: 3 * 3600 * 30 + 1 }, false],
    ];
    for (const [priority, extra, boxed] of cases) {
      const t = box();
      await t.env.REPLAYS!.send(taken(t, 1_000, priority, extra));
      if (boxed) t.db.prepare("INSERT INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, why, at, settled) VALUES (?, 'acc1', 1, 'softcore', ?, 'abc123', 0, '[]', 0, 'box', 'not both proven', 1, 1)").run(JOB, BUILD);
      const [next] = await deliver(t, 61_000);
      expect(next.delaySeconds).toBe(COLLECT_EVERY_S);
    }
  });
});
