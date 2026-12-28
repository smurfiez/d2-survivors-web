// An account object busy for minutes no longer holds its callers in its line (23 Nov, live): it runs its calls one at a
// time, and a few objects busy with hides, shows and junk-loot held all 40 of the replay queue's consumers (a job asked,
// a verdict told), the hourly sweeps and the players' leases, while the box sat idle with 370 places waiting. Each of
// those asks gives up after a bound (account.ts askAccountWithin) and passes the object by for now.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askAccountWithin } from '../src/account.ts';
import { ASK_JOB_MS, ASK_JOB_PARK_S, ASK_VERDICT_MS, replayOne, SWEEP_ASK_MS, sweepOldLogs, tell } from '../src/replayer.ts';
import type { ReplayVerdict } from '../src/replayJob.ts';
import { REASONS } from '../src/replayRules.ts';
import { fakeBucket, fakeQueue, passHung, signIn, testServer } from './fakes.ts';

/** The calls held at an object's door in this test. */
let held = 0;
afterEach(() => {
  vi.useRealTimers();
  held = 0;
});

/** A server whose object for `account` holds every call `ops` names (all where none) at its door, for good. */
function jammed(ops: string[] | null = null) {
  const s = testServer({ REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', RUNS: fakeBucket() });
  const jam = (account: string) => s.accounts.before.set(`${account}:softcore`, (op) => {
    if (ops && !ops.includes(op)) return undefined;
    held += 1;
    return new Promise<void>(() => {});
  });
  return Object.assign(s, { jam });
}

const message = (account: string) => ({ account, created: 0, mode: 'softcore' as const, job: `${account}:softcore:r0000000000000001:1`, priority: REASONS.place });

/** Runs `work` with setTimeout faked, the clock moved on `ms` for each call held. */
async function after<T>(ms: number, work: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  return passHung(work(), () => held * ms);
}

describe('askAccountWithin', () => {
  it("answers as askAccount does while the object answers in time, and null once it hasn't", async () => {
    const s = jammed(['state']);
    const { body } = await signIn(s, 'a@example.com');
    const call = { op: 'state' as const, mode: 'softcore' as const, account: { id: body.account.id, created: 0 } };
    s.jam(body.account.id);
    expect(await after(1_000, () => askAccountWithin(s.env, call, 1_000))).toBeNull();
    s.accounts.before.clear();
    vi.useRealTimers();
    expect((await askAccountWithin(s.env, call, 1_000))?.status).toBe(200);
  });
});

describe('the queue consumer', () => {
  it('parks a job whose account object is busy past ASK_JOB_MS, rather than waiting in its line', async () => {
    const s = jammed();
    s.jam('aBusy');
    expect(await after(ASK_JOB_MS, () => replayOne(s.env, message('aBusy'), () => s.now))).toEqual({ park: ASK_JOB_PARK_S });
  });

  it('tells a verdict again in a minute where its account object is busy past ASK_VERDICT_MS', async () => {
    const s = jammed();
    s.jam('aBusy');
    const m = message('aBusy');
    const verdict = { v: 1, id: m.job, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 1 } as unknown as ReplayVerdict;
    expect(await after(ASK_VERDICT_MS, () => tell(s.env, m, m.job, verdict, () => s.now))).toEqual({ retry: 60 });
  });
});

describe('the hourly sweeps', () => {
  it('pass by an object busy past SWEEP_ASK_MS and go on to the next', async () => {
    const s = jammed(['sweepLogs']);
    const a = (await signIn(s, 'a@example.com')).body.account.id as string;
    const b = (await signIn(s, 'b@example.com')).body.account.id as string;
    s.db.prepare('INSERT INTO log_sweeps (account, mode, due) VALUES (?, ?, ?), (?, ?, ?)').run(a, 'softcore', 1, b, 'softcore', 2);
    s.jam(a);
    // The busy one passed by, its row kept for the next hour; the next asked (it holds no runs, so its row goes).
    expect(await after(SWEEP_ASK_MS, () => sweepOldLogs(s.env, s.now))).toEqual({ asked: 2, swept: 0 });
    expect(s.db.prepare('SELECT account FROM log_sweeps').all()).toEqual([{ account: a }]);
  });
});
