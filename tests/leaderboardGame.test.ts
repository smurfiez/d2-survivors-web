// The leaderboard in the game (HOR-2716): which runs are sent and how they wait (leaderboardSend.ts), the save's
// identity (leaderboardId.ts), the window's rows from the API's answers (leaderboardView.ts), the ladder art widened
// (leaderboardArt.ts), and a run's hero inspected (leaderboardInspect.ts).
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { BoardResponse, StoredRun, TiersResponse } from '../src/leaderboard/api.ts';
import { runPace } from '../src/game/leaderboard.ts';
import { newPlayerId, readLeaderboardIdentity } from '../src/game/leaderboardId.ts';
import { newMeter } from '../src/game/damageMeter.ts';
import { buildMarks, inspectActions, inspectCharms, inspectView } from '../src/game/leaderboardInspect.ts';
import { BACKOFF_MINUTES, DEV_FLAG, flushRuns, holdRuns, lbGet, playerId, QUEUE_MAX, queuedRuns, queueRun, runSends, runsHeld, SEND_BATCH } from './oldBuild/leaderboardSend.ts';
import { LADDER_ART, ladderLayout, WIDE } from '../src/game/leaderboardArt.ts';
import { boardOf, boardPath, boardRows, boardTitle, buildHover, classPicks, type LbData, type LbState, pageLine, runRow, shortDate, stripOf, tierStrip, youRows } from '../src/game/leaderboardView.ts';
import { buildAtAGlance } from '../src/leaderboard/board.ts';
import type { Save } from '../src/game/meta.ts';
import type { CharacterView } from '../src/game/character.ts';
import { amazonRun, charmWindow, tierRun } from './leaderboardFixture.ts';

/** A run the game queues (HOR-5970: a tier's; a Softcore difficulty's leaves the queue as it's read). */
const queued = (extra: Partial<RunRecord> = {}) => tierRun(1, 420, { runId: 'r_amazon_000000000001', ...extra });
import { killSeconds, validateRecord, type RunRecord } from '../src/leaderboard/record.ts';
import { breaches } from '../src/leaderboard/legit.ts';
import { paceOf } from '../src/leaderboard/chains.ts';
import { LeaderboardIndex } from '../src/leaderboard/board.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { gearTotals } from '../src/game/items.ts';
import { timeOnDifficulty } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { captureRun, readSavedRun, replayStart, restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { tierStart } from '../src/game/terror.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';
import { newBuild, type Build } from '../src/game/upgrades.ts';
import { runClock } from '../src/game/win.ts';

afterEach(() => vi.unstubAllGlobals());

const clean = { search: '', dev: false, webdriver: false };
const counts = { counts: true, tainted: false, harness: false };

describe('which runs are sent', () => {
  test("a player's clear, from a clean page", () => {
    expect(runSends(counts, {}, clean)).toBe(true);
  });

  test('never a run that counts for nothing, a tainted one, the harness, automation or SEND MY RUNS off', () => {
    expect(runSends({ ...counts, counts: false }, {}, clean)).toBe(false);
    expect(runSends({ ...counts, tainted: true }, {}, clean)).toBe(false);
    expect(runSends({ ...counts, harness: true }, {}, clean)).toBe(false);
    expect(runSends(counts, {}, { ...clean, webdriver: true })).toBe(false);
    expect(runSends(counts, { leaderboard: { off: true } }, clean)).toBe(false);
  });

  test('never from a save edited outside the game (HOR-2866)', () => {
    expect(runSends({ counts: true, tainted: false, harness: false }, { leaderboard: { edited: true } }, { search: '', dev: false, webdriver: false })).toBe(false);
    expect(runSends({ counts: true, tainted: false, harness: false }, { leaderboard: { imported: true } }, { search: '', dev: false, webdriver: false })).toBe(true);
  });

  test('never from a page with a play parameter: ?god, ?t=, ?power, ?speed', () => {
    for (const search of ['?god', '?t=1450', '?power=3', '?speed=4', '?camp&god']) expect(runSends(counts, {}, { ...clean, search }), search).toBe(false);
    // Routing ones don't count.
    expect(runSends(counts, {}, { ...clean, search: '?camp' })).toBe(true);
  });

  test('a dev build only with the local flag, and then its tainted runs too', () => {
    expect(runSends({ ...counts, tainted: true }, {}, { ...clean, dev: true })).toBe(false);
    localStorage.setItem(DEV_FLAG, '1');
    expect(runSends({ ...counts, tainted: true }, {}, { ...clean, dev: true })).toBe(true);
    expect(runSends({ ...counts, tainted: true }, {}, { ...clean, dev: true, search: '?god' })).toBe(false);
  });
});

describe('the queue', () => {
  test('a run waits once, goes when the server takes it, and waits again when it is down', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"ok":true}', { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const run = queued();
    expect(queueRun(run)).toBe(true);
    expect(queueRun(run)).toBe(true);
    expect(queuedRuns()).toBe(1);
    await flushRuns();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/leaderboard/runs');
    expect(queuedRuns()).toBe(0);
    // Down: it waits, a try counted; refused once its back-off is up: it rests to be tried again (HOR-4490).
    fetch.mockImplementation(async () => new Response('', { status: 503 }));
    queueRun(tierRun(4, 400));
    await flushRuns();
    expect(queuedRuns()).toBe(1);
    fetch.mockImplementation(async () => new Response('{"error":"version"}', { status: 400 }));
    await flushRuns(Date.now() + BACKOFF_MINUTES[0] * 60_000);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(queuedRuns()).toBe(1);
  });

  test('a flush with nothing to send never holds the next one back', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"ok":true}', { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    await flushRuns();
    queueRun(queued());
    await flushRuns();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('no answer at all (offline) waits; the oldest give way past the cap', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    for (let i = 0; i < QUEUE_MAX + 5; i++) queueRun(tierRun(1, 400 + i));
    expect(queuedRuns()).toBe(QUEUE_MAX);
    await flushRuns();
    expect(queuedRuns()).toBe(QUEUE_MAX);
  });

  // HOR-2938: players turned SEND MY RUNS off and on to unstick a queue behind the server's cap, which dropped it.
  test('SEND MY RUNS off holds what waits, sending none of it; on again sends it', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"ok":true}', { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    queueRun(queued());
    queueRun(tierRun(2, 400));
    holdRuns(true);
    expect(runsHeld()).toBe(true);
    await flushRuns();
    expect(fetch).not.toHaveBeenCalled();
    expect(queuedRuns()).toBe(2);
    holdRuns(false);
    await flushRuns();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(queuedRuns()).toBe(0);
  });

  test('a long queue drains on its own, a few at a time, within the 20 POSTs an hour an address may make', async () => {
    vi.useFakeTimers();
    try {
      const posted: number[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          posted.push(Date.now());
          return new Response('{"ok":true}', { status: 201 });
        }),
      );
      for (let i = 0; i < QUEUE_MAX; i++) queueRun(tierRun(1, 400 + i));
      await flushRuns();
      expect(posted).toHaveLength(SEND_BATCH);
      // No run ends, and no reload: the timer sends the rest.
      await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
      expect(queuedRuns()).toBe(0);
      expect(posted).toHaveLength(QUEUE_MAX);
      for (const at of posted) expect(posted.filter((t) => t >= at && t < at + 60 * 60_000).length).toBeLessThanOrEqual(20);
    } finally {
      vi.useRealTimers();
    }
  });

  test("refused, it backs off, longer each time, and waits out the server's Retry-After; a 429 counts no try", async () => {
    vi.useFakeTimers();
    try {
      const posted: number[] = [];
      let answer = () => new Response('', { status: 503 });
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          posted.push(Date.now());
          return answer();
        }),
      );
      const start = Date.now();
      queueRun(queued());
      queueRun(tierRun(3, 400));
      await flushRuns();
      // The batch stops at the first refusal.
      expect(posted).toHaveLength(1);
      // A run's end meanwhile sends nothing before the wait is up.
      await flushRuns();
      expect(posted).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(BACKOFF_MINUTES[0] * 60_000);
      expect(posted).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(BACKOFF_MINUTES[1] * 60_000 - 1000);
      expect(posted).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1000);
      expect(posted).toHaveLength(3);
      // The server's cap: an hour, whatever the back-off says.
      answer = () => new Response('{"error":"busy"}', { status: 429, headers: { 'Retry-After': '3600' } });
      await vi.advanceTimersByTimeAsync(BACKOFF_MINUTES[2] * 60_000);
      expect(posted).toHaveLength(4);
      const capped = Date.now();
      answer = () => new Response('{"ok":true}', { status: 201 });
      await vi.advanceTimersByTimeAsync(3600_000 - 1000);
      expect(posted).toHaveLength(4);
      await vi.advanceTimersByTimeAsync(1000);
      expect(posted.slice(4).every((at) => at >= capped + 3600_000)).toBe(true);
      expect(queuedRuns()).toBe(0);
      expect(Date.now() - start).toBeGreaterThan(3600_000);
    } finally {
      vi.useRealTimers();
    }
  });

  test('GETs read JSON, or null for anything else', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"highest":3,"tiers":[]}', { status: 200 })));
    expect(await lbGet<TiersResponse>('/tiers')).toEqual({ highest: 3, tiers: [] });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })));
    expect(await lbGet('/tiers')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 429 })));
    expect(await lbGet('/tiers')).toBeNull();
  });
});

describe("the save's identity", () => {
  test('made once, read back as it makes sense', () => {
    const save = {} as Save;
    const id = playerId(save);
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(playerId(save)).toBe(id);
    expect(newPlayerId()).not.toBe(id);
    expect(readLeaderboardIdentity({ id, name: 'Kashya', off: true, imported: true })).toEqual({ id, name: 'Kashya', off: true, imported: true });
    expect(readLeaderboardIdentity({ id: 'short', name: 'Hitler', off: 'yes', extra: 1 })).toBeNull();
    expect(readLeaderboardIdentity('nope')).toBeNull();
    expect(readLeaderboardIdentity({ imported: true, edited: true })).toEqual({ imported: true, edited: true });
  });
});

describe('what the game marks (HOR-2866)', () => {
  test("the run's pace: its kills over the world's seconds, the meter's damage over its own", () => {
    const meter = newMeter(600);
    meter.list.push({ key: 'magicArrow', damage: 1_000_000.4, window: new Float64Array(5) }, { key: 'merc', damage: 250_000, window: new Float64Array(5) });
    expect(runPace({ kills: 1200, time: 1950.04, meter })).toEqual({
      kills: 1200,
      seconds: 1950,
      damage: 1_250_000,
      damageSeconds: 1350,
      sources: [
        ['magicArrow', 1_000_000],
        ['merc', 250_000],
      ],
    });
    expect(runPace({ kills: 3, time: 10, meter: undefined })).toEqual({ kills: 3, seconds: 10, damage: 0, damageSeconds: 0 });
  });

  test('its sources (HOR-3152): the eight biggest, the largest first, none under a point and none the service would refuse', () => {
    const meter = newMeter(0);
    for (let i = 0; i < 10; i++) meter.list.push({ key: `skill${i}`, damage: 100 * (i + 1) + 0.9, window: new Float64Array(5) });
    meter.list.push({ key: 'other', damage: 0.5, window: new Float64Array(5) }, { key: '<odd key>', damage: 5000, window: new Float64Array(5) });
    const pace = runPace({ kills: 1, time: 60, meter });
    expect(pace.sources).toHaveLength(8);
    expect(pace.sources![0]).toEqual(['skill9', 1000]);
    expect(pace.sources!.at(-1)).toEqual(['skill2', 300]);
    // Each a whole number at or under its own, so they never sum past the total.
    expect(pace.sources!.reduce((sum, [, d]) => sum + d, 0)).toBeLessThanOrEqual(pace.damage);
    expect(validateRecord(amazonRun({ v: 5, pace }))).not.toHaveProperty('error');
  });
});

// HOR-4168: a run from a kept hero, a tier's among them, sent her whole clock as its pace's seconds (23,148 s on a
// 228 s clear), so its kills a minute read about 27 for every class and KILLS_A_MINUTE never tripped.
describe("the pace's seconds: the kills' own, never less than the record's time (HOR-4168)", () => {
  /** A run's host without Pixi, as tests/akaraPoints.test.ts has it. */
  function fakeHost() {
    const kit = kitFor('amazon')!;
    let world!: World;
    let build!: Build;
    let run!: RunCounters;
    const host: RunHost = {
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
    host.reset();
    return host;
  }

  /** `seconds` of play with `kills` kills, its meter begun on the first frame in play, as Game's frame begins it. */
  function play(host: RunHost, seconds: number, kills: number) {
    const world = host.world;
    world.meter ??= newMeter(world.time + 1 / 60);
    world.time += seconds;
    world.kills += kills;
  }

  /** CONTINUE TO NIGHTMARE (Game.enterNextDifficulty): the run's clock on the difficulty from here, its kills going on. */
  const pastBaal = (host: RunHost) => host.setRun({ ...host.run(), continuedAt: host.world.time, pastBaal: 1 });

  /** A saved run (CONTINUE) on a new page: its act's start captured, read back from the save and restored. */
  async function resumed(host: RunHost, saved = captureRun(host)) {
    const again = fakeHost();
    await restoreRun(again, readSavedRun(JSON.parse(JSON.stringify(saved)), 'amazon')!);
    return again;
  }

  /** The boss falls now: the record's time (Game.difficultyTime) and pace, which the service takes, not refusing it as `fields`. */
  function sent(host: RunHost, tier = 0) {
    const world = host.world;
    const time = timeOnDifficulty(runClock(world.time, world.time), host.run().continuedAt ?? null);
    const pace = runPace(world);
    const record = tier ? tierRun(tier, time, { pace }) : amazonRun({ v: 5, time, pace });
    expect(breaches(record, { releases: null, tables: null, now: Date.now(), acceptDev: true }).map((b) => b.reason)).not.toContain('fields');
    expect(pace.seconds).toBeGreaterThanOrEqual(time);
    expect(pace.damageSeconds).toBeLessThanOrEqual(pace.seconds);
    return { time, pace, kp: paceOf(record).kills };
  }

  /** Her kept hero, as Hell's Baal fell 23,000 s into her clock (takeSnapshot). */
  function keptHero() {
    const host = fakeHost();
    play(host, 23_000, 40_000);
    return takeSnapshot(host);
  }

  test('a fresh run: from its start', () => {
    const host = fakeHost();
    play(host, 1800, 3000);
    expect(sent(host)).toMatchObject({ time: 1800, pace: { kills: 3000, seconds: 1800 }, kp: 100 });
  });

  test('a run gone on past Baal: its kills and seconds from the run\'s start, longer than its time on the difficulty', () => {
    const host = fakeHost();
    play(host, 1800, 3000);
    pastBaal(host);
    play(host, 1200, 3000);
    expect(sent(host)).toMatchObject({ time: 1200, pace: { kills: 6000, seconds: 3000, damageSeconds: 3000 }, kp: 120 });
  });

  test("a Terror tier's run: from the tier's start on her clock, not her clock's start", async () => {
    const host = fakeHost();
    await restoreRun(host, tierStart(keptHero(), { tier: 50, act: 1, affixes: [] }, 0));
    expect(host.world).toMatchObject({ time: 23_000, kills: 0, killsFrom: 23_000 });
    play(host, 228, 3000);
    const { time, pace, kp } = sent(host, 50);
    expect(time).toBeCloseTo(228);
    expect(pace).toMatchObject({ kills: 3000, seconds: 228 });
    expect(Math.round(kp)).toBe(789);
  });

  test("a waypoint's run from her bank (replayStart), and its Normal from 0", async () => {
    const nightmare = fakeHost();
    await restoreRun(nightmare, replayStart(keptHero(), 'nightmare', 0), { newRun: true });
    play(nightmare, 900, 1800);
    expect(sent(nightmare)).toMatchObject({ time: 900, pace: { kills: 1800, seconds: 900 }, kp: 120 });
    const normal = fakeHost();
    await restoreRun(normal, replayStart(keptHero(), 'normal', 0), { newRun: true });
    play(normal, 600, 600);
    expect(sent(normal)).toMatchObject({ time: 600, pace: { kills: 600, seconds: 600 } });
  });

  test('a resumed run: its kills from where they began, the save keeping it; its meter from the resume', async () => {
    const host = fakeHost();
    await restoreRun(host, tierStart(keptHero(), { tier: 50, act: 1, affixes: [] }, 0));
    play(host, 100, 1200);
    host.world.actStart = host.world.time;
    const saved = captureRun(host);
    expect(saved.world.killsFrom).toBe(23_000);
    const again = await resumed(host, saved);
    play(again, 128, 1800);
    expect(sent(again, 50)).toMatchObject({ pace: { kills: 3000, seconds: 228, damageSeconds: 128 } });

    // A fresh run gone on past Baal, resumed: its kills from the run's start still.
    const fresh = fakeHost();
    play(fresh, 1800, 3000);
    pastBaal(fresh);
    play(fresh, 600, 1000);
    fresh.world.actStart = fresh.world.time;
    const on = await resumed(fresh);
    play(on, 600, 2000);
    expect(sent(on)).toMatchObject({ time: 1200, pace: { kills: 6000, seconds: 3000 } });
  });

  test("a run saved by an older build, without its kills' start: from its difficulty's or tier's start, or the run's", async () => {
    const host = fakeHost();
    await restoreRun(host, tierStart(keptHero(), { tier: 50, act: 1, affixes: [] }, 0));
    play(host, 100, 1200);
    host.world.actStart = host.world.time;
    const { killsFrom: _, ...world } = captureRun(host).world;
    const older: SavedRun = { ...captureRun(host), world };
    const again = await resumed(host, older);
    expect(again.world.killsFrom).toBe(23_000);
    play(again, 128, 1800);
    expect(sent(again, 50)).toMatchObject({ pace: { seconds: 228 } });
    // A start past the run's clock is dropped as the save is read, the run kept.
    expect(readSavedRun({ ...captureRun(host), world: { ...world, killsFrom: 99_999 } }, 'amazon')?.world).toEqual(world);
  });

  test("the service reads a tier's kills a minute over its time, an older build's clock or not; a difficulty's over its pace's seconds", () => {
    const pace = { kills: 3000, seconds: 23_148, damage: 0, damageSeconds: 228 };
    expect(killSeconds(tierRun(50, 228), pace)).toBe(228);
    expect(Math.round(paceOf(tierRun(50, 228, { pace })).kills)).toBe(789);
    expect(killSeconds(amazonRun({ time: 1200 }), { ...pace, seconds: 3000 })).toBe(3000);
  });

  test("a stored tier summary's kills a minute from before (`kp`, her clock's) is none; a difficulty's reads as it was", () => {
    const index = new LeaderboardIndex();
    const tier = index.summarize({ ...tierRun(50, 228, { pace: { kills: 3000, seconds: 23_148, damage: 0, damageSeconds: 228 } }), receivedAt: amazonRun().endedAt });
    expect(tier.kp).toBe(789);
    const line = index.summaryLine(tier);
    expect(line).toMatchObject({ km: 789 });
    expect(line).not.toHaveProperty('kp');
    expect(index.readSummaryLine(JSON.parse(JSON.stringify(line)))?.kp).toBe(789);
    const { km: _, ...rest } = line;
    expect(index.readSummaryLine({ ...rest, kp: 7 })?.kp).toBe(0);
    const hell = index.summaryLine(index.summarize({ ...amazonRun({ pace: { kills: 3000, seconds: 1800, damage: 0, damageSeconds: 1800 } }), receivedAt: amazonRun().endedAt }));
    const { km: __, ...older } = hell;
    expect(index.readSummaryLine({ ...older, kp: 100 })?.kp).toBe(100);
  });
});

const board = (rows: BoardResponse['rows']): BoardResponse => ({ board: 'tier-3', total: rows.length, rows });
const rowOf = (rank: number, extra: Partial<BoardResponse['rows'][number]> = {}): BoardResponse['rows'][number] => ({
  rank,
  id: `r_${String(rank).padStart(20, '0')}`,
  player: `p${String(rank).padStart(15, '0')}`,
  name: `Hero${String.fromCharCode(64 + (rank % 26) + 1)}`,
  class: 'sorceress',
  level: 90,
  time: 1900 + rank,
  endedAt: '2026-10-24T01:00:00.000Z',
  flags: [],
  continued: true,
  glow: false,
  ...extra,
});
const data = (over: Partial<LbData> = {}): LbData => ({ boards: new Map(), tiers: null, offline: false, me: null, ...over });
const state = (over: Partial<LbState> = {}): LbState => ({ tab: 'terror', page: 0, tier: 3, strip: null, cls: null, naming: false, ...over });

describe("the window's rows", () => {
  test('a run: rank, name, class, level, build, time and date across; red mark and reasons when flagged; gold when hers', () => {
    const build = [{ id: 'fireBall', name: 'Fire Ball', level: 20 }];
    const row = runRow(rowOf(3, { flags: ['points'], player: 'pmine0000000000', build }), 'pmine0000000000');
    expect(row.run).toMatchObject({ rank: '3', name: 'HeroD', nameColor: 'gold', cls: 'Sorceress', classId: 'sorceress', level: '90', time: '31:43', date: '24 Oct', build });
    expect(row.marked).toBe(true);
    expect(row.hover.some((l) => l.color === 'red' && /stat points/.test(l.text))).toBe(true);
    expect(buildHover(build[0])).toEqual([
      { text: 'Fire Ball', color: 'blue' },
      { text: 'Level 20', color: 'white' },
    ]);
    // No name: her class; no build from an older service: no icons.
    expect(runRow(rowOf(1, { name: null }), null).run).toMatchObject({ name: 'Sorceress', nameColor: 'white', build: [] });
  });

  test("a row's build at a glance: her skills, the highest first, six at most", () => {
    const skills = [1, 8, 3, 8, 2, 5, 7, 4].map((level, i) => ({ id: `s${i}`, name: `S${i}`, level }));
    expect(buildAtAGlance(skills)!.map((s) => s.id)).toEqual(['s1', 's3', 's6', 's5', 's7', 's2']);
  });

  test("a board pages by the window's rows, and says where it is", () => {
    const rows = Array.from({ length: 100 }, (_, i) => rowOf(i + 1));
    const d = data({ boards: new Map([['tier-3', board(rows)]]) });
    const first = boardRows(state(), d, 10);
    expect([first.rows.length, first.pages, first.total]).toEqual([10, 10, 100]);
    expect(boardRows(state({ page: 8 }), d, 12).rows.map((r) => r.run?.rank)).toEqual(['97', '98', '99', '100']);
    expect(pageLine(0, 10, 100)).toBe('1-10 of 100');
    expect(pageLine(9, 10, 100)).toBe('91-100 of 100');
    expect(boardTitle(state({ cls: 'sorceress' }), data({ boards: new Map([['tier-3?class=sorceress', board(rows)]]) }))).toEqual({ title: 'Terror 3', line: '100 heroes · best 31:41' });
    // Loading, then offline with a retry, then empty.
    expect(boardRows(state({ tier: 4 }), d, 10).rows[0].label).toBe('Loading…');
    expect(boardRows(state({ tier: 4 }), data({ offline: true }), 10).rows[0].act).toEqual({ kind: 'retry' });
    expect(boardRows(state(), data({ boards: new Map([['tier-3', board([])]]) }), 10).rows[0].label).toBe('No runs yet');
  });

  test("Terror: its tier's board, and the strip of ten tiers in the window's head", () => {
    const tiers: TiersResponse = { highest: 57, tiers: [1, 2, 9, 37, 57].map((tier) => ({ tier, runs: tier, players: 1, best: { time: 400, name: null, class: 'amazon' } })) };
    expect(boardOf({ tab: 'terror', tier: 37 })).toBe('tier-37');
    expect(boardOf({ tab: 'you', tier: null })).toBeNull();
    const d = data({ tiers, boards: new Map([['tier-37', board([rowOf(1), rowOf(2)])]]) });
    expect(boardRows(state({ tab: 'terror', tier: 37 }), d, 10).rows.map((r) => r.act.kind)).toEqual(['run', 'run']);
    expect(boardTitle(state({ tab: 'terror', tier: 37 }), d)).toEqual({ title: 'Terror 37', line: '37 runs · best 6:40' });
    // The strip with the tier: 31-40, 37 lit, the tiers no one cleared greyed; lower and higher strips to page to.
    const strip = tierStrip({ tier: 37, strip: null }, tiers);
    expect(strip.strip).toBe(3);
    expect(strip.cells.map((c) => c.tier)).toEqual([31, 32, 33, 34, 35, 36, 37, 38, 39, 40]);
    expect(strip.cells.filter((c) => c.usable).map((c) => c.tier)).toEqual([37]);
    expect(strip.cells.find((c) => c.shown)?.tier).toBe(37);
    expect([strip.lower, strip.higher]).toEqual([true, true]);
    // The last strip ends at the highest tier with runs; paging never goes past either end.
    const last = tierStrip({ tier: 37, strip: 9 }, tiers);
    expect([last.strip, last.cells.at(-1)?.tier, last.higher]).toEqual([5, 57, false]);
    expect(tierStrip({ tier: 2, strip: null }, tiers)).toMatchObject({ strip: 0, lower: false });
    expect(stripOf(10)).toBe(0);
    expect(stripOf(11)).toBe(1);
    // No tier cleared by anyone yet.
    expect(boardRows(state({ tab: 'terror' }), data({ tiers: { highest: 0, tiers: [] } }), 10).rows[0].label).toBe('No tier cleared yet');
  });

  test('a class picked (HOR-3520): its own board of each tab, ranked among its runs alone, and All for every class', () => {
    expect(classPicks(null).map((p) => p.name)).toEqual(['All', 'Amazon', 'Assassin', 'Necromancer', 'Barbarian', 'Paladin', 'Sorceress', 'Druid']);
    expect(classPicks('druid').filter((p) => p.shown).map((p) => p.cls)).toEqual(['druid']);
    // Each class's board is its own key and asks the service for that class.
    expect(boardOf({ tab: 'terror', tier: 3, cls: 'druid' })).toBe('tier-3?class=druid');
    expect(boardPath(boardOf({ tab: 'terror', tier: 12, cls: 'amazon' })!)).toBe('/boards/tier-12?class=amazon');
    expect(boardOf({ tab: 'you', tier: null, cls: 'amazon' })).toBeNull();
    const druids = board([rowOf(1, { class: 'druid' }), rowOf(2, { class: 'druid' })]);
    const d = data({ boards: new Map([['tier-3', board([rowOf(1), rowOf(2), rowOf(3)])], ['tier-3?class=druid', druids]]) });
    expect(boardRows(state({ cls: 'druid' }), d, 10).rows.map((r) => r.run?.classId)).toEqual(['druid', 'druid']);
    expect(boardTitle(state({ cls: 'druid' }), d)).toEqual({ title: 'Terror 3', line: '2 heroes · best 31:41' });
    // Not loaded yet for the class, whatever every class's board holds.
    expect(boardRows(state({ tier: 4, cls: 'druid' }), d, 10).rows[0].label).toBe('Loading…');
    // Terror: the tiers' list counts every class, so a class's line is its own board's heroes and best.
    const tiers: TiersResponse = { highest: 3, tiers: [{ tier: 3, runs: 40, players: 30, best: { time: 300, name: null, class: 'amazon' } }] };
    const t = data({ tiers, boards: new Map([['tier-3?class=druid', board([rowOf(1, { class: 'druid', time: 420 })])], ['tier-3?class=paladin', board([])]]) });
    expect(boardTitle(state({ tab: 'terror', tier: 3, cls: 'druid' }), t)).toEqual({ title: 'Terror 3', line: '1 hero · best 7:00' });
    expect(boardTitle(state({ tab: 'terror', tier: 3, cls: 'paladin' }), t).line).toBe('0 heroes');
    expect(boardTitle(state({ tab: 'terror', tier: 3 }), t).line).toBe('40 runs · best 5:00');
    expect(boardRows(state({ tab: 'terror', tier: 3, cls: 'paladin' }), t, 10).rows[0].label).toBe('No runs yet');
  });

  test('You: the account\'s name; nothing of the device (HOR-7493, HOR-7529); none pending, the name alone (HOR-7811)', () => {
    expect(youRows({ name: null }).map((r) => r.label)).toEqual(['Your name']);
    expect(youRows({ name: 'Kashya' }).map((r) => r.line?.text)).toEqual(['Kashya']);
  });

  test("D2's ladder window widened: its edges kept, its middle repeated to the board's size", () => {
    // A wide screen's: 680 wide, ten rows of 26 under the heading bar; the table's lines moved with the stretch.
    expect([WIDE.width, WIDE.height]).toEqual([680, 462]);
    expect(WIDE.across.reduce((n, p) => n + p.length, 0)).toBe(680);
    expect(WIDE.down.reduce((n, p) => n + p.length, 0)).toBe(WIDE.height);
    expect(WIDE.table).toEqual({ top: 121, headBottom: 144, bottom: 406, left: 14, trough: 645, right: 661 });
    expect(WIDE.rows).toEqual({ top: 145, height: 26, count: 10 });
    expect(WIDE.rows.top + WIDE.rows.count * WIDE.rows.height + 1).toBe(WIDE.table.bottom);
    expect(WIDE.tabs).toEqual({ y: 121 - LADDER_ART.tab.foot, width: 85, count: 5 });
    // The art at its own width and with no band added keeps D2's lines where they are.
    const own = ladderLayout(LADDER_ART.size, 8, 26, 0);
    expect(own.table).toMatchObject({ top: LADDER_ART.tableTop, headBottom: LADDER_ART.headBottom, trough: LADDER_ART.trough });
  });

  test('dates in either language', () => {
    expect(shortDate('2026-10-24T12:00:00.000Z', 'en')).toBe('24 Oct');
    expect(shortDate('2026-10-24T12:00:00.000Z', 'ko')).toBe('10월 24일');
    expect(shortDate('nonsense', 'en')).toBe('');
  });
});

describe("a run's hero inspected", () => {
  const stored = (): StoredRun => ({ ...amazonRun({ flags: ['points'], notes: ['imported'] }), player: '0123456789abcdef', receivedAt: '2026-10-24T01:02:04.000Z' });
  const base = { className: 'Sorceress', stats: [], skills: [], cls: 'sorceress', level: 1, equipped: {}, inventory: [{ item: {}, x: 0, y: 0 }], stash: null, held: null, icon: () => null } as unknown as CharacterView;

  test("the character screen's view: her name, level, stats, marks and build; nothing of the player's", () => {
    const view = inspectView(stored(), base);
    expect(view.cls).toBe('amazon');
    expect(view.className).toBe('Amazon');
    expect(view.inventory).toEqual([]);
    expect(view.stats).toEqual([
      { label: 'Strength', value: '75' },
      { label: 'Life', value: '1,204' },
    ]);
    expect(view.inspect).toMatchObject({ name: 'Kashya', level: 93 });
    expect(buildMarks(stored()).map((l) => l.color)).toEqual(['red', 'grey']);
    // Her build for her skill tree, by game id and level: skills and passives alike, as D2's tree holds both.
    expect(view.inspect!.build.skills.map((s) => [s.id, s.level])).toEqual([
      ['magicArrow', 8],
      ['guidedArrow', 8],
      ['valkyrie', 8],
    ]);
    expect(view.inspect!.build.passives.map((p) => p.level)).toEqual([5, 5]);
  });

  test('her skill modifiers (HOR-3048): each skill and aura with the option she ran with, none where she had none on', () => {
    const run = stored();
    run.hero.skills[0].mod = 'ricochet';
    run.hero.passives[1].mod = 'split';
    const build = inspectView(run, base).inspect!.build;
    expect(build.skills.map((s) => s.mod)).toEqual(['ricochet', undefined, undefined]);
    expect(build.passives.map((p) => p.mod)).toEqual([undefined, 'split']);
    expect(inspectView(stored(), base).inspect!.build.skills.every((s) => !('mod' in s))).toBe(true);
  });

  test("her Charms window (HOR-1367): each charm on its cell and what they gave; none for a record from before charms", () => {
    expect(inspectView(stored(), base).charms).toBeUndefined();
    const run = stored();
    run.hero.charms = [...charmWindow(), { at: [2, 0], item: { i: 'unreadable', b: 'Small Charm', t: 'charm', r: 'q' as never, n: 'x', l: 1 } }];
    const view = inspectCharms(run);
    expect(view.charms!.map((p) => [p.item.name, p.x, p.y])).toEqual([
      ["Bowyer's Grand Charm", 0, 0],
      ['Small Charm of Vita', 1, 0],
      ["Gheed's Fortune", 4, 0],
    ]);
    expect(view.charmLines!.map((l) => l.text)).toEqual(expect.arrayContaining(['+20 to Life', 'Reduces all Vendor Prices 15%']));
  });

  test("her weapon set put away (HOR-9007): II shows it in her hands, the rest of her gear kept; none to show on a record without one", () => {
    const run = stored();
    run.hero.gear = [
      ...run.hero.gear,
      { slot: 'weapon', item: { i: 'w0bow0001mvjy7w6', b: 'Hydra Bow', t: 'weapon', r: 'n', n: 'Hydra Bow', l: 80 } },
    ];
    run.hero.swap = [
      { slot: 'weapon', item: { i: 'w0cta0001mvjy7w6', b: 'Crystal Sword', t: 'weapon', r: 'n', n: 'Crystal Sword', l: 60 } },
      { slot: 'shield', item: { i: 's0buck001mvjy7w6', b: 'Buckler', t: 'shield', r: 'n', n: 'Buckler', l: 10 } },
    ];
    const one = inspectView(run, base);
    expect(one.equipped.weapon?.name).toBe('Hydra Bow');
    expect(one.equipped.shield).toBeUndefined();
    expect(one.inspect!.weaponSet).toEqual({ set: 1, two: true });
    const two = inspectView(run, base, 2);
    expect(two.equipped.weapon?.name).toBe('Crystal Sword');
    expect(two.equipped.shield?.name).toBe('Buckler');
    expect(two.equipped.head?.name).toBe('Peasant Crown');
    expect(two.inspect!.weaponSet).toEqual({ set: 2, two: true });
    // A record from before weapon swap, or with set II empty, carries none: II stays greyed, set I shown.
    const old = inspectView(stored(), base, 2);
    expect(old.inspect!.weaponSet).toEqual({ set: 1, two: false });
    expect(old.equipped.head?.name).toBe('Peasant Crown');
  });

  test('nothing moves on her screen; its close goes back', () => {
    const close = vi.fn();
    const actions = inspectActions(close);
    actions.pickUp({} as never, {} as never);
    expect(actions.release()).toBe(false);
    actions.close();
    expect(close).toHaveBeenCalledOnce();
  });
});
