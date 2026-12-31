// Verified climbs through the game's queue (HOR-3060): leaderboardSend.ts posting to the service as the website does
// (fetch) and as the old desktop app did (its bridge, which may mark a run patched),
// offline, with SEND MY RUNS off then on, and after an update from a build before the waves whose Terror runs still wait. Each
// stored run's answer reaches the game (onClimbConfirmed) and trims the save's record.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { BoardResponse } from '../src/leaderboard/api.ts';
import { DEATH_WAVES, RECORD_VERSION, type RunRecord } from '../src/leaderboard/record.ts';
import { leaderboardHandler } from '../server/leaderboard.ts';
import { climbCleared, climbConfirmed, climbLost, climbRecord } from '../src/game/climb.ts';
import { BATCH_GAP, flushRuns, holdRuns, onClimbConfirmed, queuedRuns, queueRun, sendDeath } from './oldBuild/leaderboardSend.ts';
import type { Save } from '../src/game/meta.ts';
import { openTerror, tierCleared } from '../src/game/terror.ts';
import { amazonRun } from './leaderboardFixture.ts';
import { fresh, storeKind, STORES } from './leaderboardStores.ts';

const T0 = Date.parse('2026-10-25T00:00:00Z');
/** An old build's patched mark on a run's record. */
function markPatched(body: string) {
  try {
    const record = JSON.parse(body) as { notes?: unknown };
    if (!Array.isArray(record.notes) || record.notes.includes('patched')) return body;
    record.notes.push('patched');
    return JSON.stringify(record);
  } catch {
    return body;
  }
}
const config = { origins: ['https://d2s.smurfiez.com'], acceptDev: false };

function body(text: string): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}

/** The service behind the website's fetch, or the old desktop bridge; `up` false: no answer (offline). */
function wire(desktop: boolean) {
  const store = fresh();
  const clock = { now: T0 };
  const net = { up: true, posts: 0 };
  const handle = leaderboardHandler(config, { store, now: () => clock.now, log: () => {} });
  const ask = async (method: string, path: string, text?: string) => {
    if (!net.up) return null;
    net.posts++;
    const r = await handle({ method, url: `/api/leaderboard${path}`, address: `203.0.113.${net.posts % 250}`, headers: method === 'POST' ? { contentType: 'application/json' } : {}, body: body(text ?? '') });
    return r;
  };
  if (desktop) {
    // As the main process: no origin, the body passed on as it came.
    vi.stubGlobal('d2app', {
      leaderboard: async (method: string, path: string, text?: string) => {
        const r = await ask(method, path, text);
        return r ? { status: r.status, body: r.body } : { status: null, body: null };
      },
    });
  } else {
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const r = await ask(init.method ?? 'GET', url.replace('/api/leaderboard', ''), init.body as string | undefined);
      if (!r) throw new TypeError('offline');
      return new Response(r.body, { status: r.status, headers: r.headers });
    });
  }
  return { store, clock, net, board: async (tier: number) => JSON.parse((await handle({ method: 'GET', url: `/api/leaderboard/boards/tier-${tier}`, address: '198.51.100.9', headers: {}, body: body('') })).body) as BoardResponse };
}

/** The game's side: a save in the tiers, her clears, each run queued as Game.postRun queues it, the answers heard. */
function game() {
  const save = { version: 13, heroes: { amazon: { kept: { time: 20_000, run: { level: 93 } } } } } as unknown as Save;
  openTerror(save, 'amazon');
  let clock = 20_000;
  let now = T0;
  let n = 0;
  onClimbConfirmed((c) => climbConfirmed(save, c));
  return {
    save,
    get now() {
      return now;
    },
    clear(tier: number, queue = true) {
      now += 450_000;
      clock += 420;
      tierCleared(save, 'amazon', tier);
      save.heroes!.amazon!.kept!.time = clock;
      climbCleared(save, 'amazon', { tier, clock, time: 400 }, now);
      if (!queue) return;
      const base = amazonRun();
      const record: RunRecord = {
        ...base,
        v: RECORD_VERSION,
        runId: `r_queue_${String(++n).padStart(5, '0')}_${tier}_x`,
        endedAt: new Date(now).toISOString(),
        board: { kind: 'tier', tier },
        time: 400,
        act: 2,
        replay: false,
        affixes: [],
        pace: { kills: 2000, seconds: 400, damage: 4e8, damageSeconds: 400 },
        hero: { ...base.hero, gear: base.hero.gear.map((g) => ({ ...g, item: { ...g.item, i: `abcdefgh${(T0 - 86_400_000).toString(36)}` } })) },
        climb: climbRecord(save, 'amazon', clock, now),
      };
      queueRun(record, now);
    },
  };
}

/** Flushes until the queue is empty, each batch's wait past. */
async function drain(clock: { now: number }, from: number) {
  let at = from;
  for (let i = 0; i < 20 && queuedRuns(); i++) {
    clock.now = at;
    await flushRuns(at);
    at += BATCH_GAP + 1000;
  }
}

beforeEach(() => {
  localStorage.clear();
  holdRuns(false);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each(STORES)('on %s', (_, make) => {
  beforeEach(() => storeKind(make));

  for (const desktop of [false, true]) {
    describe(desktop ? 'the old desktop bridge' : 'the website', () => {
      test('offline for ten tiers: the queue sends them once it can, each counting, and her record trims to nothing', async () => {
        const w = wire(desktop);
        const g = game();
        w.net.up = false;
        for (let tier = 1; tier <= 10; tier++) g.clear(tier);
        await flushRuns(g.now);
        expect(queuedRuns()).toBe(10);
        w.net.up = true;
        await drain(w.clock, g.now + 3_600_000);
        expect(queuedRuns()).toBe(0);
        for (const tier of [1, 5, 10]) expect((await w.board(tier)).rows).toHaveLength(1);
        expect(g.save.climbs!.amazon!.steps).toEqual([]);
        expect(g.save.climbs!.amazon!.base.t).toBe(10);
      });

      test('a death in a tier is sent at once and held on her chain; her record trims past it', async () => {
        const w = wire(desktop);
        const g = game();
        g.clear(1);
        await drain(w.clock, g.now + 60_000);
        w.clock.now = g.now + 120_000;
        // terror.ts tierLost banks her as she fell, then the death goes on her record.
        g.save.heroes!.amazon!.kept!.time = 20_700;
        climbLost(g.save, 'amazon', { tier: 2, clock: 20_700, time: 200 }, g.now + 100_000);
        const climb = climbRecord(g.save, 'amazon', 20_700, g.now + 100_000)!;
        await sendDeath(JSON.stringify({ v: DEATH_WAVES, player: amazonRun().player, build: amazonRun().build, class: 'amazon', climb }));
        expect([...w.store.index.chains.chains()][0][1].dm).toBe(1);
        expect(g.save.climbs!.amazon!.steps).toEqual([]);
      });

      test("a patched app's mark keeps the record's climb as it was", () => {
        const g = game();
        g.clear(1, false);
        const climb = climbRecord(g.save, 'amazon', 20_420, g.now);
        const sent = JSON.stringify({ ...amazonRun(), climb });
        expect(JSON.parse(markPatched(sent))).toMatchObject({ climb, notes: ['patched'] });
      });

      test('SEND MY RUNS off: nothing goes, her clears still go on her record; on again, all of it counts', async () => {
        const w = wire(desktop);
        const g = game();
        holdRuns(true);
        // Off, the game queues nothing new (runSends), but her record takes every clear.
        for (let tier = 1; tier <= 6; tier++) g.clear(tier, false);
        await flushRuns(g.now);
        expect(w.net.posts).toBe(0);
        expect(g.save.climbs!.amazon!.steps).toHaveLength(6);
        holdRuns(false);
        g.clear(7);
        await drain(w.clock, g.now + 60_000);
        expect((await w.board(7)).rows).toHaveLength(1);
        expect((await w.board(7)).unverified).toBeUndefined();
        expect(g.save.climbs!.amazon!.steps).toEqual([]);
      });

      test("an update from a build before the waves: its queued Terror runs are refused (HOR-3098), then this build's carry on", async () => {
        const w = wire(desktop);
        // The old build's runs, waiting in the queue as it left them (version 3, no record): played before the waves.
        for (const tier of [1, 2, 3]) queueRun({ ...amazonRun(), board: { kind: 'tier', tier }, time: 400, act: 2, replay: false, runId: `r_old_build_000000${tier}` }, T0);
        // This build: her climb's three claimed as the save loads, then tier 4.
        const g = game();
        for (const tier of [1, 2, 3]) tierCleared(g.save, 'amazon', tier);
        g.clear(4);
        await drain(w.clock, g.now + 60_000);
        expect((await w.board(3)).rows).toHaveLength(0);
        // Her claim of three holds nothing the service has: tier 4 waits on the unverified list (HOR-3097 starts every
        // hero again at tier 1, so no hero brings such a claim).
        expect((await w.board(4)).rows).toHaveLength(0);
        expect((await w.board(4)).unverified).toHaveLength(1);
      });
    });
  }
});
