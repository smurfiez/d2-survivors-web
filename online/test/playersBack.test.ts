// HOR-9128 (5 Dec, live, 14:25 CET): the Terror boards' and The Siege's top 10 places had 1,496 jobs with the replay box
// for a lost lease (HOR-9127: two in three leases never reached their app that morning), 432 whose second app never
// came, and 192 a box pull took with no player ever asked, which HOR-9102's let-go passes by (a pulled message). The
// box proved 596 of 600 lost-lease jobs it judged in a day: players would have. The repair (`playersBack`, run by hand) marks those the box took
// (`replay_waiting.back`); here, the Worker's side: a marked job the box hasn't started is let go as HOR-9102's are and,
// once the box no longer holds it, handed back to players' apps; one the box started stays its own.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import { BACK_HEAD_START_MS, PLAYER_TICKS_MOST, playersBack } from '../src/playerReplays.ts';
import { DIALS } from '../src/replayCost.ts';
import { BACK_READ_MS, consume, LET_GO_S } from '../src/replayer.ts';
import type { ReplayMessage } from '../src/replays.ts';
import { COLLECT_EVERY_S, placePriority, PLAYER_TOP_BAND, REASONS } from '../src/replayRules.ts';
import { fakeBucket, fakeD1, fakeQueue } from './bindings.ts';
import { testServer } from './fakes.ts';

afterEach(() => vi.unstubAllGlobals());

const BUILD = '20261204.1';
const JOB = 'acc1:softcore:r1:3';
const TOP = placePriority(1, 'tier', 250);
const WAIT_MS = DIALS.playerTopWait.fallback * 60_000;
const MIGRATION = readFileSync(join(import.meta.dirname, '../migrations/0043_players_back.sql'), 'utf8');

/** Live's box, its answer about the job (`state`: 202 waiting or playing; `gone`: 404, it no longer holds it). */
function box(dials: Record<string, string> = { REPLAY_PLAYER_REPLAYS: '1', REPLAY_PLAYER_TOP_PLACES: '1' }) {
  const said = { state: 'waiting' as 'waiting' | 'playing' | 'gone' };
  vi.stubGlobal('fetch', async (url: string) => {
    const path = new URL(url).pathname;
    if (path.startsWith('/replay/')) return said.state === 'gone' ? Response.json({ error: 'unknown' }, { status: 404 }) : Response.json({ state: said.state }, { status: 202 });
    return new Response('no', { status: 404 });
  });
  const { d1, db } = fakeD1();
  const queue = fakeQueue<ReplayMessage>();
  const env = { REPLAY_PLACE: 'url,pc', REPLAY_URL: 'https://box.test', REPLAY_KEY: 'k', REPLAY_URL_PC: 'https://pc.test', SELFHOST: '1', DB: d1, REPLAYS: queue, RUNS: fakeBucket({}), ...dials } as unknown as Env;
  return { env, db, queue, said };
}
type Box = ReturnType<typeof box>;

/**
 * A job a box pull took at `at`, as live's are: its row taken in D1, its collect's message the pull's (`pulled`, and
 * none of the build, data or ticks its first message carried). `back`: marked by the repair.
 */
function pulled(t: Box, at: number, { job = JOB, priority = TOP, back = true } = {}): ReplayMessage {
  t.db
    .prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, build, data, ticks, kind, taken, pulled, players, back) VALUES (?, 'acc1', 1, 'softcore', ?, ?, ?, 'place', ?, 'abc123', 9000, 'terror', ?, ?, 1, ?)")
    .run(job, priority, at, at, BUILD, at, at, back ? 1 : null);
  return { account: 'acc1', created: 1, mode: 'softcore', job, priority, sent: at, pulled: true, reason: 'place', collect: { served: BUILD, key: null, taken: at, heard: at } };
}

/** The job's row with players as `lose` or the sweep left it to the box, `standing` of its leases back with a verdict. */
function boxed(t: Box, why: string, standing = 0, job = JOB) {
  t.db.prepare("INSERT INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, why, at, settled, tries, second_for) VALUES (?, 'acc1', 1, 'softcore', ?, 'abc123', 7, '[[1,2]]', 0, 'box', ?, 1, 1, 3, 'app9')").run(job, BUILD, why);
  for (let i = 0; i < standing; i++) t.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state, back) VALUES (?, ?, ?, 0, 'n', 1, 2, 'back', 2)").run(`lease${i}${job}`, job, `app${i}`);
  t.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES (?, ?, 'app8', 0, 'm', 1, 2, 'dropped')").run(`lost${job}`, job);
}

async function deliver(t: Box, now: number) {
  const { batch } = t.queue.take();
  await consume(batch as unknown as MessageBatch<ReplayMessage>, t.env, () => now);
  return t.queue.sent.map((m) => ({ collect: m.body.collect, delaySeconds: m.delaySeconds }));
}
const waiting = (t: Box, job = JOB) => t.db.prepare('SELECT ready, taken, players, back FROM replay_waiting WHERE job = ?').get(job) as { ready: number | null; taken: number | null; players: number | null; back: number | null };
const row = (t: Box, job = JOB) => t.db.prepare('SELECT state, why, tries, second_for, ready FROM player_jobs WHERE job = ?').get(job) as { state: string; why: string | null; tries: number; second_for: string | null; ready: number } | undefined;

/** Let go at `now`, then the box's answer `then` once the Worker asks again. */
async function letGoThen(t: Box, then: 'waiting' | 'playing' | 'gone', now = 61_000) {
  const [next] = await deliver(t, now);
  expect(next.delaySeconds).toBe(LET_GO_S);
  expect(next.collect).toMatchObject({ letGo: now });
  // Meanwhile it's the box's still: never parked, never leased.
  expect(waiting(t)).toMatchObject({ ready: null, taken: now, back: 1 });
  t.said.state = then;
  const later = now + LET_GO_S * 1000;
  return { later, sent: await deliver(t, later) };
}

describe('a job the box took, marked to go back to players (HOR-9128)', () => {
  it("a top 10 place's job a box pull took, no player ever asked and never played (HOR-9102's trace): let go, then on the players' shelf, the box's pull only after the wait", async () => {
    const t = box();
    await t.env.REPLAYS!.send(pulled(t, 1_000));
    const { later, sent } = await letGoThen(t, 'gone');
    expect(sent).toEqual([]);
    expect(waiting(t)).toEqual({ ready: later + WAIT_MS, taken: null, players: null, back: null });
    expect(row(t)).toBeUndefined();
  });

  it('unmarked, a pulled job stays the box’s as before (HOR-9102: its wait is over)', async () => {
    const t = box();
    await t.env.REPLAYS!.send(pulled(t, 1_000, { back: false }));
    const [next] = await deliver(t, 61_000);
    expect(next.delaySeconds).toBe(COLLECT_EVERY_S);
    expect(next.collect).not.toHaveProperty('letGo');
  });

  it('one left to the box for a lost lease, none of its leases standing: offered to players again as a first lease, its tries cleared', async () => {
    for (const why of ['its app asked again', 'a lease lapsed', 'a lease given up', 'its first lease not written', 'no partner in time']) {
      const t = box();
      boxed(t, why);
      await t.env.REPLAYS!.send(pulled(t, 1_000));
      const { later } = await letGoThen(t, 'gone');
      expect(row(t), why).toMatchObject({ state: 'again', why, tries: 0, second_for: null });
      expect(waiting(t), why).toEqual({ ready: later + WAIT_MS, taken: null, players: null, back: null });
    }
  });

  it('one whose first app’s verdict stands (no partner in time, or its partner’s lease lost): open for a new partner, its wait for one counted from now', async () => {
    for (const why of ['no partner in time', 'a lease lapsed', 'its app asked again']) {
      const t = box();
      boxed(t, why, 1);
      await t.env.REPLAYS!.send(pulled(t, 1_000));
      const { later } = await letGoThen(t, 'gone');
      expect(row(t), why).toEqual({ state: 'open', why: null, tries: 0, second_for: null, ready: later });
      // Its row is the players', so the job stays off their first-lease shelf; the box's pull passes an open job by.
      expect(waiting(t), why).toEqual({ ready: later + WAIT_MS, taken: null, players: 1, back: null });
    }
  });

  it('a first lease not written beside one standing is never opened for a partner: that lease was asked other ticks', async () => {
    const t = box();
    boxed(t, 'its first lease not written', 1);
    await t.env.REPLAYS!.send(pulled(t, 1_000));
    await letGoThen(t, 'gone');
    expect(row(t)).toMatchObject({ state: 'box', why: 'its first lease not written', tries: 3 });
  });

  it('one two apps disagreed on or both parted from is never handed back, marked or not', async () => {
    for (const why of ['both parted alike', 'not both proven', 'no longer a job to hand out', 'too short for players']) {
      const t = box();
      boxed(t, why, 2);
      await t.env.REPLAYS!.send(pulled(t, 1_000));
      await letGoThen(t, 'gone');
      expect(row(t), why).toMatchObject({ state: 'box', why, tries: 3 });
      expect(waiting(t).players, why).toBe(1);
    }
  });

  it('one the box started in the meantime, or still holds past its drop, stays the box’s: its verdict asked for every minute, its mark cleared', async () => {
    for (const then of ['playing', 'waiting'] as const) {
      const t = box();
      boxed(t, 'its app asked again');
      await t.env.REPLAYS!.send(pulled(t, 1_000));
      const { later, sent } = await letGoThen(t, then);
      expect(sent[0].delaySeconds).toBe(COLLECT_EVERY_S);
      expect(sent[0].collect).not.toHaveProperty('letGo');
      expect(waiting(t)).toMatchObject({ ready: null, taken: later, back: null });
      expect(row(t)).toMatchObject({ state: 'box', tries: 3 });
      // Asked again a minute on (the marks read afresh): never let go a second time.
      const [again] = await deliver(t, later + BACK_READ_MS + 1_000);
      expect(again.delaySeconds).toBe(COLLECT_EVERY_S);
      expect(again.collect).not.toHaveProperty('letGo');
    }
  });

  it('with players off, the dial off or its wait at 0, a marked job stays the box’s, asked every minute as before', async () => {
    for (const dials of [{ REPLAY_PLAYER_REPLAYS: '1' }, { REPLAY_PLAYER_REPLAYS: '1', REPLAY_PLAYER_TOP_PLACES: '1', REPLAY_PLAYER_TOP_WAIT: '0' }, { REPLAY_PLAYER_TOP_PLACES: '1' }] as Record<string, string>[]) {
      const t = box(dials);
      await t.env.REPLAYS!.send(pulled(t, 1_000));
      const [next] = await deliver(t, 61_000);
      expect(next.delaySeconds).toBe(COLLECT_EVERY_S);
      expect(waiting(t).back).toBe(1);
    }
  });
});

describe('migration 0043 (HOR-9128)', () => {
  it('only adds the column and its index, so it applies at HOR-9127’s restart: no row changed', () => {
    const statements = MIGRATION.split('\n').filter((l) => !l.startsWith('--')).join('\n').split(';').map((x) => x.trim()).filter(Boolean);
    expect(statements).toEqual(['ALTER TABLE replay_waiting ADD COLUMN back INTEGER', 'CREATE INDEX IF NOT EXISTS replay_waiting_back ON replay_waiting (job) WHERE back = 1']);
  });
});

describe('the repair, run once by hand (HOR-9128: `online-mod players-back`)', () => {
  const NOW = 1_800_000_000_000;
  /** A job waiting: parked for a pull (`ready`) or taken by the box. */
  const job = (t: Box, id: string, { taken = false, priority = TOP, build = BUILD as string | null, ticks = 9000 } = {}) =>
    t.db
      .prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, build, data, ticks, kind, taken, ready, players) VALUES (?, 'acc1', 1, 'softcore', ?, 5, 5, 'place', ?, 'abc123', ?, 'terror', ?, ?, 1)")
      .run(id, priority, build, ticks, taken ? 5 : null, taken ? null : 5);
  const TAKEN: [string, Parameters<typeof job>[2], string | null, boolean][] = [
    ['lost', { taken: true }, 'a lease lapsed', true],
    ['lost-place', { taken: true, priority: REASONS.place }, 'its app asked again', true],
    ['partner', { taken: true }, 'no partner in time', true],
    ['parted', { taken: true }, 'both parted alike', false],
    ['fresh-top', { taken: true }, null, true],
    ['fresh-place', { taken: true, priority: REASONS.place }, null, false],
    ['fresh-craft', { taken: true, priority: REASONS.craft }, null, false],
    ['fresh-long', { taken: true, ticks: PLAYER_TICKS_MOST + 1 }, null, false],
    ['fresh-no-build', { taken: true, build: null }, null, false],
    ['hero:tail', { taken: true }, null, false],
  ];
  /** Every kind of row the repair meets: four parked, and the box's taken ones. */
  function seeded() {
    const t = box();
    for (const id of ['p-alone', 'p-partner', 'p-parted', 'p-unwritten']) job(t, id);
    boxed(t, 'its app asked again', 0, 'p-alone');
    boxed(t, 'no partner in time', 1, 'p-partner');
    boxed(t, 'both parted alike', 2, 'p-parted');
    boxed(t, 'its first lease not written', 1, 'p-unwritten');
    for (const [id, how, why] of TAKEN) {
      job(t, id, how);
      if (why) boxed(t, why, 0, id);
    }
    return t;
  }
  const everything = (t: Box) => ({
    jobs: t.db.prepare('SELECT * FROM player_jobs ORDER BY job').all(),
    waiting: t.db.prepare('SELECT * FROM replay_waiting ORDER BY job').all(),
  });

  it('the band is a craft’s priority down, as the let-go reads it', () => {
    expect(PLAYER_TOP_BAND[1]).toBe(REASONS.craft);
    expect(BACK_HEAD_START_MS).toBe(WAIT_MS);
  });

  it('a dry run counts each group and changes nothing; the run then changes exactly those; a second run changes nothing', async () => {
    const t = seeded();
    const before = everything(t);
    const dry = await playersBack(t.env, NOW, false);
    expect(dry).toEqual({ open: 1, again: 1, marked: 3, markedTop: 1 });
    expect(everything(t)).toEqual(before);
    expect(await playersBack(t.env, NOW, true)).toEqual(dry);
    const after = everything(t);
    expect(after).not.toEqual(before);
    expect(await playersBack(t.env, NOW + 60_000, false)).toEqual({ open: 0, again: 0, marked: 0, markedTop: 0 });
    expect(await playersBack(t.env, NOW + 60_000, true)).toEqual({ open: 0, again: 0, marked: 0, markedTop: 0 });
    expect(everything(t)).toEqual(after);
  });

  it('parked: a lost lease’s or a missing partner’s job is the players’ again, tries cleared, the box’s pull ten minutes on; a disagreement stays the box’s', async () => {
    const t = seeded();
    await playersBack(t.env, NOW, true);
    expect(row(t, 'p-alone')).toMatchObject({ state: 'again', tries: 0, second_for: null });
    expect(waiting(t, 'p-alone')).toEqual({ ready: NOW + WAIT_MS, taken: null, players: null, back: null });
    expect(row(t, 'p-partner')).toMatchObject({ state: 'open', why: null, tries: 0, second_for: null, ready: NOW });
    expect(waiting(t, 'p-partner')).toEqual({ ready: 5, taken: null, players: 1, back: null });
    expect(row(t, 'p-parted')).toMatchObject({ state: 'box', why: 'both parted alike', tries: 3 });
    expect(row(t, 'p-unwritten')).toMatchObject({ state: 'box', tries: 3 });
    for (const id of ['p-parted', 'p-unwritten']) expect(waiting(t, id), id).toEqual({ ready: 5, taken: null, players: 1, back: null });
  });

  it('taken by the box: marked, and nothing else changed, where players left it for a lost lease or a missing partner, or it’s a top 10 place’s no player was asked', async () => {
    const t = seeded();
    await playersBack(t.env, NOW, true);
    for (const [id, , why, marked] of TAKEN) {
      expect(waiting(t, id), id).toMatchObject({ taken: 5, ready: null, back: marked ? 1 : null });
      if (why) expect(row(t, id), id).toMatchObject({ state: 'box', why, tries: 3 });
    }
  });

  it('through the admin call (`online-mod players-back`): a dry run unless apply, a reason asked, one line in the log', async () => {
    const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
    const s = testServer({ ADMIN_KEY: ADMIN });
    const call = (body: Record<string, unknown>) => s.call('POST', '/v1/admin/players-back', { headers: { authorization: `Bearer ${ADMIN}` }, body });
    s.db
      .prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, build, data, ticks, kind, taken, ready, players) VALUES ('a:softcore:r:1', 'a', 1, 'softcore', ?, 5, 5, 'place', ?, 'abc123', 9000, 'terror', 5, NULL, 1)")
      .run(TOP, BUILD);
    const marked = () => (s.db.prepare("SELECT back FROM replay_waiting WHERE job = 'a:softcore:r:1'").get() as { back: number | null }).back;
    const logLines = () => (s.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'players-back'").get() as { n: number }).n;
    expect((await call({ apply: true })).status).toBe(400);
    const dry = await call({ actor: 'owner', reason: 'HOR-9128', apply: false });
    expect(await dry.json()).toMatchObject({ apply: false, open: 0, again: 0, marked: 0, markedTop: 1 });
    expect(marked()).toBeNull();
    expect(logLines()).toBe(0);
    const done = await call({ actor: 'owner', reason: 'HOR-9128', apply: true });
    expect(await done.json()).toMatchObject({ apply: true, markedTop: 1 });
    expect(marked()).toBe(1);
    expect(logLines()).toBe(1);
    expect(await (await call({ reason: 'again', apply: true })).json()).toMatchObject({ apply: true, open: 0, again: 0, marked: 0, markedTop: 0 });
  });
});
