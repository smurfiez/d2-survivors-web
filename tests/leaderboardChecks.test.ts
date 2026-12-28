// A Terror tier run's checkpoints (HOR-5971, src/leaderboard/checks.ts, server/leaderboardChecks.ts): the game's schedule
// on its clock and the tier's run id through a saved run; the service holding each checkpoint to the legit rules, the
// same answer whatever it found, and the clear's verdict: refused for a failed one, unverified `unseen` for too few,
// a restart forgiven, the old builds' rule armed by the first release that sends them; Hardcore's the same.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { CHECK_MAX, CHECK_MEAN, CHECK_MIN, checkDue, covered, lateSeal, MAX_UNSEEN, nextGap, THIN_GAP, thinned } from '../src/leaderboard/checks.ts';
import { dropChecks, flushRuns, LATE_BYTES, LATE_PER_RUN, LEDGER_MS, lateChecks, queuedRuns, queueRun, saveLateCheck, sendCheck } from './oldBuild/leaderboardSend.ts';
import { heroKey } from '../src/leaderboard/climb.ts';
import { addLifeStep, newLife, type Life } from '../src/leaderboard/life.ts';
import { HC_CALLS, HC_RECORD, type RunRecord } from '../src/leaderboard/record.ts';
import type { Release } from '../src/leaderboard/legit.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { CHECK_LIMIT, leaderboardHandler, POST_LIMIT, type LbRequest } from '../server/leaderboard.ts';
import { CHECK_GLOBAL, CHECKS_GRACE_MS, Checks, CHECKS_TTL_MS, CHECK_PRUNE_EVERY, CHECK_PRUNE_STEP, HourCount, newHeld } from '../server/leaderboardChecks.ts';
import { servedChecks } from '../src/game/frontend/webBuild.ts';
import { updateLine } from '../src/game/frontend/updateLine.ts';
import type { Reason } from '../src/leaderboard/legit.ts';
import type { RunStore } from '../server/leaderboardStore.ts';
import { fresh, storeKind, STORES } from './leaderboardStores.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { gearTotals } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { captureRun, readSavedRun, restoreRun, takeSnapshot, type RunCounters, type RunHost } from '../src/game/resume.ts';
import { tierStart } from '../src/game/terror.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';
import { newBuild, type Build } from '../src/game/upgrades.ts';
import { tierRun } from './leaderboardFixture.ts';

/** A seeded random (mulberry32), so the draws are the same every time. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The game's schedule (Game.ts sendCheck through checkDue) at 60 fps from `from` to `to`, onto `ats`. */
function schedule(random: () => number, from: number, to: number, ats: number[] = []) {
  let next: number | null = null;
  for (let t = from; t < to; t += 1 / 60) {
    const due = checkDue(next, t, random);
    next = due.next;
    if (due.send) ats.push(t);
  }
  return ats;
}

/** How often `ok` is false over `n` tries. */
const rate = (n: number, ok: () => boolean) => {
  let bad = 0;
  for (let i = 0; i < n; i++) if (!ok()) bad++;
  return bad / n;
};

describe('the schedule on the game clock', () => {
  test('each gap is clamped to 3-60 s and their mean is about 30 s, a little under for the clamp', () => {
    const random = seeded(5971);
    const gaps = Array.from({ length: 20_000 }, () => nextGap(random));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(CHECK_MIN);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(CHECK_MAX);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(mean).toBeGreaterThan(CHECK_MEAN - 5);
    expect(mean).toBeLessThan(CHECK_MEAN);
    expect(nextGap(() => 0)).toBe(CHECK_MIN);
    expect(nextGap(() => 1 - 1e-12)).toBe(CHECK_MAX);
  });

  test('a checkpoint goes only once the game clock reaches the gap drawn: a paused clock sends none', () => {
    const half = () => 0.5;
    const gap = nextGap(half);
    // A tier begun or resumed: the first is due CHECK_MIN on.
    let due = checkDue(null, 100, half);
    expect(due).toEqual({ send: false, next: 100 + CHECK_MIN });
    // The clock stands still (paused, hidden): nothing goes however many frames pass.
    for (let i = 0; i < 1000; i++) expect(checkDue(due.next, 100, half).send).toBe(false);
    due = checkDue(due.next, 100 + CHECK_MIN, half);
    expect(due).toEqual({ send: true, next: 100 + CHECK_MIN + gap });
    // A clock gone back (a resumed run starts its act again): due CHECK_MIN on, never waiting past CHECK_MAX.
    expect(checkDue(due.next, 10, half)).toEqual({ send: false, next: 10 + CHECK_MIN });
  });

  test('coverage: no stretch past MAX_UNSEEN unseen, and one for each 90 s', () => {
    expect(covered([30, 60, 90, 120, 150, 180, 210, 240], 260)).toBe(true);
    expect(covered([], 100)).toBe(false);
    expect(covered([50], 100)).toBe(true);
    expect(covered([MAX_UNSEEN + 1], MAX_UNSEEN + 2)).toBe(false);
    expect(covered([140, 280, 420], 444)).toBe(false);
    expect(covered([100, 200, 300, 400], 444)).toBe(true);
    // A checkpoint dated past the clear counts for nothing.
    expect(covered([100, 200, 300, 500], 444)).toBe(false);
  });
});

describe("the tier's run id", () => {
  let made = 0;
  /** resume.ts's host, its setRun putting a tier in as Game.enterTier does: a new id each tier it enters. */
  function host() {
    const kit = kitFor('amazon')!;
    let world!: World;
    let build!: Build;
    let run!: RunCounters;
    const me: RunHost = {
      get world() {
        return world;
      },
      get build() {
        return build;
      },
      cls: () => 'amazon',
      difficulty: () => world.difficulty,
      run: () => run,
      setRun: (r) => {
        run = r;
        if (r.terror) {
          world.terror = { tier: r.terror } as World['terror'];
          world.runId = `r_tier_run_${String(++made).padStart(10, '0')}`;
        }
      },
      gearTotals: () => gearTotals({}),
      reset() {
        build = newBuild(kit, 'normal');
        world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player: newPlayer('amazon', {} as HeroView), events: [], belt: null, enemies: [], pickups: [] } as unknown as World;
        run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
      },
      hold: () => {},
      loadSkillArt: async () => {},
      settle: () => {},
      travel: async () => {},
    };
    me.reset();
    return me;
  }

  test('kept through a saved run, never by the next tier or outside a tier', async () => {
    const kept = host();
    kept.world.time = 23_000;
    const snapshot = takeSnapshot(kept);
    expect(snapshot.world.runId).toBeUndefined();
    const tier = host();
    await restoreRun(tier, tierStart(snapshot, { tier: 50, act: 1, affixes: [] }, 0), { newRun: true });
    const id = tier.world.runId!;
    expect(id).toMatch(/^r_tier_run_/);
    tier.world.time += 100;
    // SAVE AND EXIT, then CONTINUE on a new page: the run goes on under its id.
    const saved = readSavedRun(JSON.parse(JSON.stringify(captureRun(tier))), 'amazon')!;
    expect(saved.world.runId).toBe(id);
    const again = host();
    await restoreRun(again, saved);
    expect(again.world.runId).toBe(id);
    // The next tier, from the hero as its boss fell: a new id.
    const next = host();
    await restoreRun(next, tierStart(takeSnapshot(again), { tier: 51, act: 1, affixes: [] }, 0), { newRun: true });
    expect(next.world.runId).not.toBe(id);
    // A run id outside a tier, or of a shape the service never takes, isn't read back.
    expect(readSavedRun({ ...saved, run: { ...saved.run, terror: undefined, continuedAt: undefined } }, 'amazon')?.world.runId).toBeUndefined();
    expect(readSavedRun({ ...saved, world: { ...saved.world, runId: 'short' } }, 'amazon')?.world.runId).toBeUndefined();
  });

  test('the game makes it as a tier begins, and its win carries it online; offline sends no checkpoint (HOR-7493)', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    const enterTier = game.slice(game.indexOf('private enterTier('), game.indexOf('// ——— The training ground'));
    expect(enterTier).toContain('world.runId = newRunId();');
    expect(game).toContain('this.runRecord(this.tierRunId())');
    // Offline play has no leaderboard: no checkpoint goes, in a tier's frame or anywhere.
    expect(game).not.toMatch(/sendCheck|runSends\(/);
  });
});

function body(text: string): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}

const BUILD = '20261103.1 · abcdef0';
const OLD_BUILD = '20261102.2 · 1234567';
const START = Date.parse('2026-11-03T06:00:00Z');
// The page's own clock starts at START too, running on from there: the old client stamps its saved checkpoints with
// the times the tests hand it, then reads them back by Date.now(), so on the real clock they expired once LEDGER_MS
// (31 days) had passed since START, and the tests failed from 4 Dec 06:00 UTC on. (tests/setup.ts restores it after
// each test.)
const realNow = Date.now;
beforeEach(() => {
  const began = realNow();
  vi.spyOn(Date, 'now').mockImplementation(() => START + (realNow() - began));
});
const RELEASES: Release[] = [
  { id: '20261103.1', date: '2026-11-03', at: '2026-11-03T00:00:00Z' },
  { id: '20261102.2', date: '2026-11-02', at: '2026-11-02T12:00:00Z' },
];
const TABLES = { uniques: { 'Peasant Crown': { props: [{ stats: [{ stat: 'item_allskills' }], min: 1, max: 1 }] } } } as unknown as ItemTables;

/**
 * The service on `store` (the suite's kind by default), its clock starting at `start`; `rules.tables` the uniques' rows
 * its legit rules read, which a test may change (a rule put right). `restart` starts it again on `store`.
 */
function service(opts: { start?: number; store?: RunStore } = {}) {
  const store = opts.store ?? fresh();
  const logs: string[] = [];
  const checks = new Checks(store.checks);
  const rules = { tables: TABLES };
  let now = opts.start ?? START;
  const handle = leaderboardHandler({ origins: ['https://d2survivors.example'], acceptDev: false }, { store, now: () => now, log: (l) => logs.push(l), site: () => ({ releases: RELEASES, tables: rules.tables }), checks });
  const post = async (path: string, payload: unknown, address = '203.0.113.7') => {
    const r = await handle({
      method: 'POST',
      url: `/api/leaderboard${path}`,
      address,
      headers: { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin' },
      body: body(JSON.stringify(payload)),
    } satisfies LbRequest);
    return { status: r.status, json: JSON.parse(r.body) as Record<string, unknown> };
  };
  return { store, logs, checks, rules, handle, post, now: () => now, tick: (ms: number) => (now += ms) };
}

let ids = 0;
const runId = () => `r_checked_${String(++ids).padStart(12, '0')}`;

/** The tier run's record as the game makes it `time` seconds in: its clear's, or a checkpoint's. */
function record(s: ReturnType<typeof service>, id: string, time: number, extra: Partial<RunRecord> = {}) {
  return tierRun(3, time, { runId: id, build: BUILD, endedAt: new Date(s.now()).toISOString(), pace: { kills: Math.round(time * 4), seconds: time, damage: time * 1e6, damageSeconds: time }, ...extra });
}

/**
 * A tier run of `time` seconds played on the service's clock: a checkpoint at each of `at` (each `edit` may change its
 * record), then the clear; the checkpoints' answers and the clear's.
 */
async function play(s: ReturnType<typeof service>, time: number, at: number[], edit: (r: RunRecord, at: number) => void = () => {}, extra: Partial<RunRecord> = {}) {
  const id = runId();
  let clock = 0;
  const answers = [];
  for (const t of at) {
    s.tick((t - clock) * 1000);
    clock = t;
    const r = record(s, id, t, extra);
    edit(r, t);
    answers.push(await s.post('/checks', { v: 1, record: r, k: answers.length }));
  }
  s.tick((time - clock) * 1000);
  // Its count and seal as the game says them: every checkpoint posted, none saved.
  const clear = await s.post('/runs', record(s, id, time, { checks: { n: at.length, h: id }, ...extra }));
  return { id, answers, clear };
}

/** Every 30 s of a 444 s tier. */
const EVERY_30 = Array.from({ length: 14 }, (_, i) => 30 * (i + 1));

describe.each(STORES)('on %s', (_, make) => {
beforeEach(() => storeKind(make));

describe('the service', () => {
  test('a run whose checkpoint wore an edited item is refused, its clean clear too; every checkpoint was answered ok', async () => {
    const s = service();
    // Arm the rule as a first checkpoint from the release does.
    await play(s, 444, EVERY_30);
    const { answers, clear } = await play(s, 444, EVERY_30, (r, t) => {
      if (t === 210) r.hero.gear[0].item.s = [['item_allskills', 3]];
    });
    expect(answers.every((a) => a.status === 201 && JSON.stringify(a.json) === '{"ok":true}')).toBe(true);
    // 422, not 410: the game keeps it and sends it again, as a rule put right meanwhile takes it (HOR-4490).
    expect([clear.status, clear.json]).toEqual([422, { error: 'not_legit', reasons: ['checks'] }]);
    expect(s.logs).toContain('leaderboard: a tier 3 checkpoint failed (amazon, level 93): gear');
    expect(s.logs).toContain('leaderboard: refused a tier 3 run (amazon, level 93): checks');
    // The game's own flag on a checkpoint fails it the same.
    const flagged = await play(s, 444, EVERY_30, (r, t) => void (t === 60 && (r.flags = ['gear'])));
    expect(flagged.clear.status).toBe(422);
    // Sent again, it's refused again: a failed run's checkpoints stay till they expire.
    expect((await s.post('/runs', record(s, flagged.id, 444, { checks: { n: 14, h: flagged.id } }))).status).toBe(422);
  });

  test('a gear swap between checkpoints counts when every piece worn is legit', async () => {
    const s = service();
    const { clear } = await play(s, 444, EVERY_30, (r, t) => {
      if (t > 200) r.hero.gear = [];
    });
    expect([clear.status, clear.json.unverified]).toEqual([201, ['chain']]);
  });

  test('a couple lost still count; a 200 s gap, or too few for its time, leave it unverified as unseen', async () => {
    const s = service();
    const lost = await play(s, 444, EVERY_30.filter((t) => t !== 90 && t !== 270));
    expect(lost.clear.json.unverified).toEqual(['chain']);
    const gap = await play(s, 444, [30, 60, 90, 290, 320, 350, 380, 410, 440]);
    expect([gap.clear.status, gap.clear.json.unverified]).toEqual([201, ['chain', 'unseen']]);
    const few = await play(s, 444, [140, 280, 420]);
    expect(few.clear.json.unverified).toEqual(['chain', 'unseen']);
    const none = await play(s, 444, []);
    expect(none.clear.json.unverified).toEqual(['chain', 'unseen']);
    expect(s.logs.at(-1)).toBe('leaderboard: stored a tier 3 run (amazon, level 93, unverified chain+unseen)');
    expect(s.store.index.get(none.id)?.uv).toBeTruthy();
  });

  test("before any checkpoint from a release, a run passes as before; a dev build's never arms it", async () => {
    const s = service();
    const none = await play(s, 444, []);
    expect(none.clear.json.unverified).toEqual(['chain']);
    expect(s.checks.from).toBeNull();
    await play(s, 444, EVERY_30);
    expect(s.checks.from).toBe('20261103.1');
    expect(s.logs).toContain('leaderboard: checkpoints required from 20261103.1 on');
  });

  test("an older release's tier run is judged as before checkpoints for CHECKS_GRACE_MS (48 h) after their release went live: at 47 h it counts, at 49 h it's kept unseen, never refused", async () => {
    const live = Date.parse('2026-11-03T00:00:00Z');
    const s = service({ start: live + 3_600_000 });
    await play(s, 444, EVERY_30);
    expect(s.checks.from).toBe('20261103.1');
    // A clear ending `hours` after the release went live, with no checkpoint: an open tab on the build before it.
    const endingAt = (hours: number) => {
      s.tick(live + hours * 3_600_000 - 444_000 - s.now());
      return play(s, 444, [], undefined, { build: OLD_BUILD });
    };
    // Past a balance release's TERROR_GRACE_MS (2 h), still inside the checkpoints' own.
    expect(CHECKS_GRACE_MS).toBe(48 * 3_600_000);
    const early = await endingAt(3);
    expect([early.clear.status, early.clear.json.unverified]).toEqual([201, ['chain']]);
    const within = await endingAt(47);
    expect([within.clear.status, within.clear.json.unverified]).toEqual([201, ['chain']]);
    const past = await endingAt(49);
    expect([past.clear.status, past.clear.json.unverified]).toEqual([201, ['chain', 'unseen']]);
    // A checkpoint from an older release moves `from` back to it: the oldest release that sends them.
    await play(s, 444, EVERY_30, undefined, { build: OLD_BUILD });
    expect(s.checks.from).toBe('20261102.2');
  });

  test("checkpoints have their own bucket: CHECK_LIMIT an hour, never the runs'", async () => {
    const s = service();
    const id = runId();
    for (let i = 0; i < CHECK_LIMIT; i++) expect((await s.post('/checks', { v: 1, record: record(s, id, 30 + i / 4), k: i % 1000 })).status).toBe(201);
    const over = await s.post('/checks', { v: 1, record: record(s, id, 500) });
    expect([over.status, over.json]).toEqual([429, { error: 'rate_limited' }]);
    expect((await s.post('/runs', record(s, runId(), 444))).status).toBe(201);
    expect(POST_LIMIT).toBeLessThan(CHECK_LIMIT);
  });

  test("a body that isn't a checkpoint is refused by its shape; a difficulty's run or a dev build's too", async () => {
    const s = service();
    const r = record(s, runId(), 30);
    expect((await s.post('/checks', r)).json).toEqual({ error: 'malformed' });
    expect((await s.post('/checks', { v: 2, record: r })).json).toEqual({ error: 'malformed' });
    expect((await s.post('/checks', { v: 1, record: { ...r, runId: 'x' } })).json).toEqual({ error: 'run_id' });
    expect((await s.post('/checks', { v: 1, record: { ...r, board: { kind: 'difficulty', difficulty: 'hell' }, act: undefined, replay: undefined, affixes: undefined } })).json).toEqual({ error: 'board' });
    expect((await s.post('/checks', { v: 1, record: { ...r, build: 'dev · 1234567' } })).json).toEqual({ error: 'build' });
  });

  test('the state goes once the run is stored, and a checkpoint of a stored run is ignored', async () => {
    const s = service();
    const { id, clear } = await play(s, 444, EVERY_30);
    expect(clear.status).toBe(201);
    expect(s.checks.size).toBe(0);
    expect((await s.post('/checks', { v: 1, record: record(s, id, 30, { flags: ['gear'] }) })).status).toBe(201);
    expect(s.checks.size).toBe(0);
  });

  test('held by run id: one from another player ignored; pruned past CHECKS_TTL_MS a step at a time; past the cap the old and clean go first', () => {
    const rows = fresh().checks;
    const checks = new Checks(rows);
    const taken = (at: number, failed: Reason[] = []) => ({ k: at, at, level: 93, xp: 1000, failed });
    checks.add('r_one', 'p1', taken(30), 0);
    checks.add('r_one', 'p2', taken(60, ['gear']), 1000);
    expect(checks.get('r_one', 'p1', 1000)).toMatchObject({ ats: [30], failed: [] });
    expect(checks.get('r_one', 'p2', 1000)).toBeNull();
    // Past the TTL it reads as gone at once, and the prune takes it.
    expect(checks.get('r_one', 'p1', CHECKS_TTL_MS)).toBeNull();
    for (let i = 0; i < 2500; i++) rows.set(`r_old_${i}`, { ...newHeld('p1', 10 + i), ats: [30] });
    rows.set('r_fresh', { ...newHeld('p1', CHECKS_TTL_MS), ats: [30] });
    expect(rows.size).toBe(2502);
    // A step at most CHECK_PRUNE_STEP, at most once every CHECK_PRUNE_EVERY.
    const at = CHECKS_TTL_MS + 5000;
    expect(checks.prune(at)).toBe(CHECK_PRUNE_STEP);
    expect(checks.prune(at + 1)).toBe(0);
    expect(checks.prune(at + CHECK_PRUNE_EVERY)).toBe(2501 - CHECK_PRUNE_STEP);
    expect(rows.size).toBe(1);
    expect(checks.get('r_fresh', 'p1', at + CHECK_PRUNE_EVERY)).not.toBeNull();
    // The cap: a run with a failure, or heard from lately, goes only after the old clean ones.
    rows.set('r_failed', { ...newHeld('p1', at - 10), failed: ['gear'] });
    for (let i = 0; i < 6; i++) rows.set(`r_many_${i}`, newHeld('p1', at + i));
    rows.set('r_recent', newHeld('p1', at + 100));
    expect(rows.trim(4, CHECK_PRUNE_STEP, at + 50)).toBe(5);
    expect(rows.get('r_failed')).toBeDefined();
    expect(rows.get('r_recent')).toBeDefined();
    expect(rows.get('r_many_5')).toBeDefined();
    expect(rows.get('r_many_4')).toBeDefined();
    expect(rows.get('r_many_3')).toBeUndefined();
    expect(rows.get('r_fresh')).toBeUndefined();
  });
});

describe("Hardcore's tier clears", () => {
  /** A Hardcore hero's tier run as the game sends it: her check-in, its checkpoints (version 7, her life record), the clear. */
  async function hardcoreRun(s: ReturnType<typeof service>, at: number[], edit: (r: RunRecord, at: number) => void = () => {}) {
    const hero = `H${String(++ids).padStart(21, '0')}`;
    const key = heroKey(hero);
    const life: Life = newLife(key);
    let a = Math.floor(s.now() / 1000);
    const ticket = `T${String(++ids).padStart(21, '0')}`;
    addLifeStep(life, { k: 'i', t: ticket, a });
    const player = 'p_player_secret_00001';
    const common = { v: HC_CALLS, player, name: 'Kashya', build: BUILD, class: 'amazon', level: 93, xp: 953_779.7 };
    expect((await s.post('/hc/checkin', { ...common, ticket, life: { k: key, ...structuredClone(life) } })).status).toBe(201);
    const act = addLifeStep(life, { k: 'b', w: 'hc-tier-3:2', a: (a += 1) });
    expect((await s.post('/hc/act', { v: HC_CALLS, key, ticket, where: 'hc-tier-3:2', h: act.h })).status).toBe(201);
    const id = runId();
    const hc = (r: RunRecord) => ({ ...r, v: HC_RECORD, mode: 'hc', affixes: [], life: { k: key, ...structuredClone(life) } }) as RunRecord;
    let clock = 0;
    for (const t of at) {
      s.tick((t - clock) * 1000);
      clock = t;
      const r = hc(record(s, id, t));
      edit(r, t);
      expect(await s.post('/checks', { v: 1, record: r, k: t })).toEqual({ status: 201, json: { ok: true } });
    }
    s.tick((444 - clock) * 1000);
    addLifeStep(life, { k: 'e', e: 'c', a: a + 444 });
    return s.post('/hc/runs', hc(record(s, id, 444, { checks: { n: at.length, h: id } })));
  }

  test('a failed checkpoint refuses the clear; too few seen join its unverified', async () => {
    const s = service();
    s.checks.arm(BUILD);
    const seen = await hardcoreRun(s, EVERY_30);
    expect([seen.status, seen.json.unverified]).toEqual([201, ['chain']]);
    const edited = await hardcoreRun(s, EVERY_30, (r, t) => void (t === 120 && (r.hero.gear[0].item.s = [['item_allskills', 3]])));
    expect([edited.status, edited.json]).toEqual([422, { error: 'not_legit', reasons: ['checks'] }]);
    expect(s.logs).toContain('leaderboard: a hardcore tier 3 checkpoint failed (amazon, level 93): gear');
    const unseen = await hardcoreRun(s, [400]);
    expect([unseen.status, unseen.json.unverified]).toEqual([201, ['chain', 'unseen']]);
  });
});

describe('checkpoints saved offline and sent before their run', () => {
  /** The game's fetch, to the service in `s`, or no answer at all while `offline.now`; every path asked, in order. */
  function wire(s: ReturnType<typeof service>) {
    const offline = { now: false };
    const paths: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (offline.now) throw new TypeError('offline');
        paths.push(url.replace('/api/leaderboard', ''));
        const r = await s.handle({ method: init?.method ?? 'GET', url, address: '203.0.113.7', headers: { contentType: 'application/json' }, body: body(String(init?.body ?? '')) });
        return new Response(r.body, { status: r.status });
      }),
    );
    return { offline, paths };
  }

  const KEY = 'd2s:leaderboard-checks';
  const saved = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as { id: string; n: number; base: string; checks: { t: number; record: string; prev: string; h: string }[] }[];

  /** A tier run played with no answer from the service: each checkpoint saved, then its clear queued. */
  async function offlineRun(s: ReturnType<typeof service>, offline: { now: boolean }, at: number[], edit: (r: RunRecord, at: number) => void = () => {}) {
    offline.now = true;
    const id = runId();
    let clock = 0;
    for (const t of at) {
      s.tick((t - clock) * 1000);
      clock = t;
      const r = record(s, id, t);
      edit(r, t);
      await sendCheck(r, s.now());
    }
    s.tick((444 - clock) * 1000);
    queueRun(record(s, id, 444), s.now());
    return id;
  }

  test('an offline run whose checkpoints were saved counts: they go first, on their own path, then the run', async () => {
    const s = service();
    s.checks.arm(BUILD);
    const { offline, paths } = wire(s);
    const id = await offlineRun(s, offline, EVERY_30);
    expect(lateChecks()).toEqual({ runs: 1, checks: 14 });
    offline.now = false;
    await flushRuns(s.now());
    expect(paths).toEqual([...EVERY_30.map(() => '/checks'), '/runs']);
    expect(s.store.index.get(id)?.uv).toBe(0b1);
    expect([queuedRuns(), lateChecks().checks]).toEqual([0, 0]);
    expect(s.logs).toContain('leaderboard: 14 checkpoint(s) of a tier 3 run came late');
    // The same run with none saved: unseen.
    const bare = await offlineRun(s, offline, []);
    offline.now = false;
    await flushRuns(s.now());
    expect(s.store.index.get(bare)?.uv).toBe(0b1 | (1 << 11));
  });

  test('while its checkpoints get no answer the run waits with them; the runs\' batch never counts them', async () => {
    const s = service();
    const { offline, paths } = wire(s);
    await offlineRun(s, offline, EVERY_30);
    // Still offline: nothing goes, the run and its checkpoints wait.
    await flushRuns(s.now());
    expect([queuedRuns(), lateChecks().checks]).toEqual([1, 14]);
    offline.now = false;
    // More checkpoints than the runs' 20 an hour, and the run after them is still taken.
    await offlineRun(s, offline, Array.from({ length: LATE_PER_RUN }, (_, i) => 10 + 18 * i));
    offline.now = false;
    await flushRuns(s.now() + 3_600_000);
    expect(paths.filter((p) => p === '/runs').length).toBe(2);
    expect(paths.filter((p) => p === '/checks').length).toBe(14 + LATE_PER_RUN);
    expect(LATE_PER_RUN + 14).toBeGreaterThan(POST_LIMIT);
    expect(queuedRuns()).toBe(0);
  });

  test('a saved checkpoint in edited gear refuses its run 422 checks, kept to be sent again', async () => {
    const s = service();
    const { offline } = wire(s);
    const id = await offlineRun(s, offline, EVERY_30, (r, t) => void (t === 150 && (r.hero.gear[0].item.s = [['item_allskills', 3]])));
    offline.now = false;
    await flushRuns(s.now());
    expect(s.store.index.has(id)).toBe(false);
    expect(queuedRuns()).toBe(1);
    expect(s.logs).toContain('leaderboard: refused a tier 3 run (amazon, level 93): checks');
  });

  test('a saved chain edited, cut or reordered leaves the run unseen, never refused', async () => {
    for (const change of [
      // Edited gear swapped in by hand, its seal left: a record that doesn't hold it.
      (runs: ReturnType<typeof saved>) => void (runs[0].checks[4].record = runs[0].checks[4].record.replace('"item_allskills",1', '"item_allskills",3')),
      // Two swapped.
      (runs: ReturnType<typeof saved>) => void ([runs[0].checks[2], runs[0].checks[3]] = [runs[0].checks[3], runs[0].checks[2]]),
      // One left out.
      (runs: ReturnType<typeof saved>) => void runs[0].checks.splice(1, 1),
    ]) {
      const s = service();
      s.checks.arm(BUILD);
      const { offline } = wire(s);
      const id = await offlineRun(s, offline, EVERY_30);
      const runs = saved();
      change(runs);
      localStorage.setItem(KEY, JSON.stringify(runs));
      offline.now = false;
      await flushRuns(s.now());
      expect(s.store.index.get(id)?.uv).toBe(0b1 | (1 << 11));
      localStorage.clear();
    }
  });

  test('only a checkpoint with no answer, a 5xx or a 429 is saved: never a 201 or a 400', async () => {
    const s = service();
    wire(s);
    await sendCheck(record(s, runId(), 30));
    await sendCheck({ ...record(s, runId(), 30), build: 'dev · 1234567' });
    expect(lateChecks().checks).toBe(0);
    for (const status of [503, 429]) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status })));
      await sendCheck(record(s, runId(), 30));
    }
    expect(lateChecks()).toEqual({ runs: 2, checks: 2 });
  });

  /** A record's JSON of about `size` characters at run clock `t`. */
  const padded = (t: number, size = 10_000) => `{"t":${t},"pad":"${'x'.repeat(size)}"}`;

  test('the room: the newest run whole; older ones thinned to a subsample that still covers them, its chain sealed again; LATE_BYTES in all', () => {
    const now = Date.parse('2026-11-03T06:00:00Z');
    // An older run cleared and queued, 20 checkpoints of 10 KB.
    queueRun(tierRun(3, 444, { runId: 'r_older_run_0000000001' }), now);
    for (let i = 0; i < 20; i++) saveLateCheck('r_older_run_0000000001', i, 20 + 21 * i, padded(20 + 21 * i), now);
    // The run playing now, saved past the room: the older one is thinned first, then dropped; this one stays whole.
    for (let i = 0; i < 30 && JSON.stringify(saved()).length < LATE_BYTES; i++) saveLateCheck('r_newest_run_000000001', i, 15 + 20 * i, padded(15 + 20 * i, 30_000), now + 1);
    const runs = saved();
    const older = runs.find((r) => r.id === 'r_older_run_0000000001')!;
    const newest = runs.find((r) => r.id === 'r_newest_run_000000001')!;
    expect(JSON.stringify(runs).length).toBeLessThanOrEqual(LATE_BYTES);
    expect(newest.checks.length).toBeGreaterThan(20);
    expect(older.checks.length).toBeLessThan(20);
    expect(older.checks.length).toBeGreaterThan(0);
    // Thinned, it still covers its run: no stretch past THIN_GAP between two kept, its last kept.
    const times = older.checks.map((c) => c.t);
    expect(times.at(-1)).toBe(20 + 21 * 19);
    expect(Math.max(...times.slice(1).map((t, i) => t - times[i]))).toBeLessThanOrEqual(THIN_GAP);
    // Its chain whole, from the run id, and its count what it keeps.
    expect(older.checks.every((c, i) => c.prev === (i ? older.checks[i - 1].h : older.base) && c.h === lateSeal(c.prev, c.record))).toBe(true);
    // Each left out leaves its count (saved straight here, they were counted nowhere first).
    expect(older.n).toBe(older.checks.length - 20);
  });

  test('thinned: what a run keeps still covers it, at every clear time, nothing lost', () => {
    const random = seeded(9);
    for (let n = 0; n < 500; n++) {
      const T = 95 + random() * 505;
      const ats = schedule(random, 0, T);
      const keep = thinned(ats);
      expect(covered(ats.filter((_, i) => keep[i]), T)).toBe(covered(ats, T));
    }
  });

  test('a run that died leaves room first; an entry untouched past LEDGER_MS goes unless its run waits', () => {
    const now = Date.parse('2026-11-03T06:00:00Z');
    saveLateCheck('r_died_run_00000000001', 0, 30, padded(30), now);
    queueRun(tierRun(3, 444, { runId: 'r_waits_run_0000000001' }), now);
    saveLateCheck('r_waits_run_0000000001', 0, 30, padded(30), now);
    expect(lateChecks()).toEqual({ runs: 2, checks: 2 });
    vi.spyOn(Date, 'now').mockReturnValue(now + LEDGER_MS + 10);
    expect(lateChecks()).toEqual({ runs: 1, checks: 1 });
  });

  test('under storage pressure they give way a run at a time, the oldest first: for their own, the run queue and the save', () => {
    const items = new Map<string, string>();
    const quota = { most: 40_000 };
    const used = () => [...items.values()].reduce((n, v) => n + v.length, 0);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (used() - (items.get(k)?.length ?? 0) + v.length > quota.most) throw new DOMException('full', 'QuotaExceededError');
        items.set(k, v);
      },
      removeItem: (k: string) => void items.delete(k),
    });
    for (let i = 0; i < 6; i++) saveLateCheck(`r_pressed_run_${String(i).padStart(7, '0')}`, 0, 30, padded(30, 9_000));
    // Room for four: the runs saved first went, the newest kept.
    expect(lateChecks().runs).toBe(4);
    expect(saved().filter((r) => r.checks.length).map((r) => r.id)).toEqual(['r_pressed_run_0000002', 'r_pressed_run_0000003', 'r_pressed_run_0000004', 'r_pressed_run_0000005']);
    // A run's record wants the room of one: one run's go, not all.
    quota.most = used() + 200;
    expect(queueRun(tierRun(3, 444))).toBe(true);
    expect([lateChecks().runs, queuedRuns()]).toEqual([3, 1]);
    // And for the save, a run at a time too, before the run queue.
    expect(readFileSync('tests/oldBuild/leaderboardSend.ts', 'utf8')).toContain('makeRoomForSave(dropChecks, dropRuns);');
    expect(dropChecks()).toBe(true);
    expect(lateChecks().runs).toBe(2);
    expect(readFileSync('src/game/meta.ts', 'utf8')).toContain("while (refused && attempt('save: making room', step)) refused = store();");
  });
});

describe("Hardcore's late checkpoints", () => {
  test('a chain that holds covers her clear; one that breaks leaves it unseen', async () => {
    const s = service();
    s.checks.arm(BUILD);
    const hero = `H${String(++ids).padStart(21, '0')}`;
    const key = heroKey(hero);
    const life: Life = newLife(key);
    const common = { v: HC_CALLS, player: 'p_player_secret_00001', name: 'Kashya', build: BUILD, class: 'amazon', level: 93, xp: 953_779.7 };
    const a = Math.floor(s.now() / 1000);
    const run = async (broken: boolean) => {
      const ticket = `T${String(++ids).padStart(21, '0')}`;
      addLifeStep(life, { k: 'i', t: ticket, a });
      expect((await s.post('/hc/checkin', { ...common, ticket, life: { k: key, ...structuredClone(life) } })).status).toBe(201);
      const act = addLifeStep(life, { k: 'b', w: 'hc-tier-3:2', a: a + 1 });
      expect((await s.post('/hc/act', { v: HC_CALLS, key, ticket, where: 'hc-tier-3:2', h: act.h })).status).toBe(201);
      const id = runId();
      const hc = (r: RunRecord) => ({ ...r, v: HC_RECORD, mode: 'hc', affixes: [], life: { k: key, ...structuredClone(life) } }) as RunRecord;
      // Played offline: the checkpoints made as it went, sent with their seals before the clear.
      let prev = id;
      const late = EVERY_30.map((t) => {
        const text = JSON.stringify(hc(record(s, id, t)));
        const h = lateSeal(prev, text);
        const sent = { record: text, prev, h };
        prev = h;
        return sent;
      });
      // Broken: two sent out of the order they were sealed in.
      if (broken) [late[5], late[6]] = [late[6], late[5]];
      for (const c of late) expect(await s.post('/checks', { v: 2, record: JSON.parse(c.record), late: { prev: c.prev, h: c.h } })).toEqual({ status: 201, json: { ok: true } });
      s.tick(444_000);
      addLifeStep(life, { k: 'e', e: 'c', a: a + 444 });
      // Its count and the seal its chain ends on, as the game says them.
      return s.post('/hc/runs', hc(record(s, id, 444, { checks: { n: late.length, h: prev } })));
    };
    expect((await run(false)).json.unverified).toEqual(['chain']);
    expect((await run(true)).json.unverified).toEqual(['chain', 'unseen']);
    expect(s.logs).toContain('leaderboard: 14 checkpoint(s) of a hardcore tier 3 run came late');
  });
});
});

describe('how often a legit run is unseen (the review of 3 Nov)', () => {
  const TIMES = [95, 125, 150, 185, 245, 305, 445, 605];
  test('every checkpoint delivered: none, at any clear time from 95 s to 605 s', () => {
    const random = seeded(1);
    for (const T of TIMES) expect(rate(1000, () => covered(schedule(random, 0, T), T)), `${T} s`).toBe(0);
  }, 60_000);

  test('one in twenty lost on the way and never sent again: well under 1%', () => {
    const random = seeded(4);
    const rates = TIMES.map((T) => rate(1000, () => covered(schedule(random, 0, T).filter(() => random() >= 0.05), T)));
    expect(Math.max(...rates)).toBeLessThan(0.005);
  }, 60_000);

  test('SAVE AND EXIT then CONTINUE: the first after the resume is due CHECK_MIN on, so no gap across the save', () => {
    const random = seeded(2);
    const T = 445;
    expect(rate(1000, () => {
      const at = 60 + random() * (T - 120);
      return covered(schedule(random, at, T, schedule(random, 0, at)), T);
    })).toBe(0);
  }, 60_000);

  test('a tier saved by a build before the checkpoints and continued on one: unseen, a one-time change of builds', () => {
    // Its checkpoints start at the resume, 200 s in; the run's time from 0.
    expect(rate(200, () => covered(schedule(seeded(3), 200, 445), 445))).toBe(1);
  });

  test('four players behind one address, each playing 6-minute tiers back to back, stay within CHECK_LIMIT in an hour', () => {
    const random = seeded(6);
    let sent = 0;
    for (let p = 0; p < 4; p++) for (let run = 0; run < 10; run++) sent += schedule(random, 0, 360).length;
    expect(sent).toBeLessThan(CHECK_LIMIT / 2);
  });
});

describe.each(STORES)('the review of 3 Nov, on %s', (_, make) => {
  beforeEach(() => storeKind(make));
  /** A Peasant Crown of +3, which a wrong rule caps at 1 and the right one allows. */
  const WRONG_CAP = { uniques: { 'Peasant Crown': { props: [{ stats: [{ stat: 'item_allskills' }], min: 1, max: 1 }] } } } as unknown as ItemTables;
  const RIGHT_CAP = { uniques: { 'Peasant Crown': { props: [{ stats: [{ stat: 'item_allskills' }], min: 1, max: 3 }] } } } as unknown as ItemTables;

  /** The game's fetch to the service in `s`; `answer` may answer a request itself first (offline, a refusal). */
  function wire(s: ReturnType<typeof service>, answer: (url: string, body: string) => Response | 'offline' | null = () => null) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const said = answer(url, String(init?.body ?? ''));
        if (said === 'offline') throw new TypeError('offline');
        if (said) return said;
        const r = await s.handle({ method: init?.method ?? 'GET', url, address: '203.0.113.7', headers: { contentType: 'application/json' }, body: body(String(init?.body ?? '')) });
        return new Response(r.body, { status: r.status });
      }),
    );
  }

  /** A tier run played through the game's own sends (sendCheck at each of `at`, then the clear queued and flushed). */
  async function played(s: ReturnType<typeof service>, at: number[], edit: (r: RunRecord, t: number) => void = () => {}) {
    const id = runId();
    let clock = 0;
    for (const t of at) {
      s.tick((t - clock) * 1000);
      clock = t;
      const r = record(s, id, t);
      edit(r, t);
      await sendCheck(r, s.now());
    }
    s.tick((444 - clock) * 1000);
    queueRun(record(s, id, 444), s.now());
    await flushRuns(s.now());
    return id;
  }

  test('a clear sent days after its live checkpoints (the tab closed at the boss, back on Friday) still finds them', async () => {
    const s = service();
    s.checks.arm(BUILD);
    const id = runId();
    let clock = 0;
    for (const [k, t] of EVERY_30.entries()) {
      s.tick((t - clock) * 1000);
      clock = t;
      await s.post('/checks', { v: 1, record: record(s, id, t), k });
    }
    s.tick(5 * 86_400_000);
    const clear = await s.post('/runs', record(s, id, 444, { endedAt: new Date(s.now() - 5 * 86_400_000).toISOString(), checks: { n: 14, h: id } }));
    expect(clear.json.unverified).toEqual(['chain']);
  });

  test('a wrong rule that fails only mid-run checkpoints: 422, kept; put right, the run sent again is taken', async () => {
    const s = service();
    s.checks.arm(BUILD);
    s.rules.tables = WRONG_CAP;
    wire(s);
    const id = await played(s, EVERY_30, (r, t) => void (t <= 240 && (r.hero.gear[0].item.s = [['item_allskills', 3]])));
    expect(s.logs).toContain('leaderboard: refused a tier 3 run (amazon, level 93): checks');
    expect([s.store.index.has(id), queuedRuns()]).toEqual([false, 1]);
    s.rules.tables = RIGHT_CAP;
    s.tick(6 * 3_600_000);
    await flushRuns(s.now());
    expect(s.store.index.get(id)?.uv).toBe(0b1);
    expect(queuedRuns()).toBe(0);
  });

  test('a saved checkpoint refused for good (a 413) is left out and the rest sealed again: the run counts', async () => {
    const s = service();
    s.checks.arm(BUILD);
    let offline = true;
    let late = 0;
    wire(s, (url) => {
      if (offline) return 'offline';
      return url.endsWith('/checks') && ++late === 2 ? new Response('{"error":"too_large"}', { status: 413 }) : null;
    });
    const id = runId();
    let clock = 0;
    for (const t of EVERY_30) {
      s.tick((t - clock) * 1000);
      clock = t;
      await sendCheck(record(s, id, t), s.now());
    }
    s.tick((444 - clock) * 1000);
    queueRun(record(s, id, 444), s.now());
    offline = false;
    await flushRuns(s.now());
    expect(s.store.index.get(id)?.uv).toBe(0b1);
  });

  test('a live checkpoint the service took whose answer was lost, saved and sent late, counts once', async () => {
    const s = service();
    s.checks.arm(BUILD);
    let lose = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const r = await s.handle({ method: init?.method ?? 'GET', url, address: '203.0.113.7', headers: { contentType: 'application/json' }, body: body(String(init?.body ?? '')) });
        // Taken, but its answer never came back.
        if (lose) throw new TypeError('the connection dropped');
        return new Response(r.body, { status: r.status });
      }),
    );
    const id = runId();
    let clock = 0;
    for (const t of EVERY_30) {
      s.tick((t - clock) * 1000);
      clock = t;
      lose = t === 120 || t === 300;
      await sendCheck(record(s, id, t), s.now());
    }
    lose = false;
    expect(lateChecks().checks).toBe(2);
    s.tick((444 - clock) * 1000);
    queueRun(record(s, id, 444), s.now());
    await flushRuns(s.now());
    expect(s.store.index.get(id)?.uv).toBe(0b1);
  });

  test('cheat: edited gear for the last 140 s, its checkpoints blocked: the count the clear carries leaves it unseen', async () => {
    const s = service();
    s.checks.arm(BUILD);
    const id = runId();
    let clock = 0;
    for (const [k, t] of EVERY_30.entries()) {
      s.tick((t - clock) * 1000);
      clock = t;
      if (t <= 300) await s.post('/checks', { v: 1, record: record(s, id, t), k });
    }
    s.tick(24_000);
    const clear = await s.post('/runs', record(s, id, 444, { checks: { n: 14, h: id } }));
    expect([clear.status, clear.json.unverified]).toEqual([201, ['chain', 'unseen']]);
    // A clear sent with no count at all is unseen too.
    const bare = await s.post('/runs', record(s, runId(), 444));
    expect(bare.json.unverified).toEqual(['chain', 'unseen']);
  });

  test('cheat: one clean checkpoint replayed with made-up times in the same second covers nothing past the first', async () => {
    const s = service();
    s.checks.arm(BUILD);
    const id = runId();
    for (const [k, t] of EVERY_30.entries()) await s.post('/checks', { v: 1, record: record(s, id, t), k });
    const clear = await s.post('/runs', record(s, id, 444, { checks: { n: 14, h: id } }));
    expect([clear.status, clear.json.unverified]).toEqual([201, ['chain', 'unseen']]);
  });

  test("a checkpoint whose level or experience drops below the one before's counts for nothing; a resume starts again", () => {
    const checks = new Checks(fresh().checks);
    const at = (t: number, level: number, xp: number, seen: number) => checks.add('r_levels_00000000001', 'p1', { k: t, at: t, level, xp, failed: [] }, seen);
    at(30, 90, 5000, 30_000);
    at(60, 90, 4000, 60_000);
    at(90, 91, 10, 90_000);
    // The clock gone back after a few seconds' wait (a CONTINUE): she's where the act began, and it counts.
    at(10, 90, 1000, 100_000);
    expect(checks.get('r_levels_00000000001', 'p1', 100_000)?.ats).toEqual([30, 90, 10]);
    expect(checks.get('r_levels_00000000001', 'p1', 100_000)?.ks.length).toBe(4);
  });

  test("everyone's checkpoints an hour stop at CHECK_GLOBAL: 429, which the game saves to send later", () => {
    const count = new HourCount(3);
    expect([count.take(0), count.take(1000), count.take(2000), count.take(3000)]).toEqual([true, true, true, false]);
    expect(count.take(3_600_000)).toBe(true);
    expect(CHECK_GLOBAL).toBeGreaterThan(36_000 * 4);
  });
});

describe('older tabs and apps are told their Terror runs won\'t rank (build.json `checks`)', () => {
  test("a page or app older than the release Terror runs need says so in the update line, in its own words; balance's stays", () => {
    expect(servedChecks({ build: '20261103.1 ·abc', checks: '20261103.1' })).toBe('20261103.1');
    expect(servedChecks({ build: '20261103.1 ·abc' })).toBeNull();
    expect(updateLine({ kind: 'reload', build: '20261103.1', at: 0, unranked: true }, false, 0)?.text).toBe("A new build is ready: click to reload, or your Terror runs won't rank");
    expect(updateLine({ kind: 'reload', build: '20261103.1', at: 0, unranked: true }, false, 0, true, true)?.text).toBe("A new build is ready: tap to reload, or your Terror runs won't rank");
    expect(updateLine({ kind: 'ready', build: '20261103.1', at: 0, unranked: true }, false, 0)?.text).toBe("Update ready: click to restart, or your Terror runs won't rank");
    expect(updateLine({ kind: 'reload', build: '20261103.1', at: 0, stale: true, unranked: true }, false, 0)?.text).toMatch(/^Balance changed/);
    // The release that started them says it, never `balance`: HOR-5971's fragment, folded into 20261103.1's entry.
    const release = (JSON.parse(readFileSync('public/changelog.json', 'utf8')) as { build: string; checks?: boolean; balance?: boolean }[]).find((e) => e.build === '20261103.1');
    expect(release).toMatchObject({ checks: true });
    expect(release?.balance).toBeUndefined();
    expect(readFileSync('vite.config.ts', 'utf8')).toContain('...(checks && { checks })');
  });
});
