// HOR-3540: each Hardcore hero's life record in the save (src/game/hcLife.ts, the game's half), and the calls an older
// build made of it to the old service (tests/oldBuild/hcLife.ts since HOR-7529: the game makes none since HOR-7493),
// checked in, its acts begun and checked out, her death's call kept till the service confirms it, and the waypoint's
// warning before a start that left her unranked for good. The calls go to the service's own handler here, end to end.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { heroKey } from '../src/leaderboard/climb.ts';
import { lifeHead } from '../src/leaderboard/life.ts';
import { HC_RECORD, validateHcDeath, type RunRecord } from '../src/leaderboard/record.ts';
import { heroIdFor } from '../src/game/climb.ts';
import { deathSeams, fallenOf, hardcoreDeath } from '../src/game/hardcoreDeath.ts';
import {
  askHeroes,
  callFacts,
  CALLS_MAX,
  installHcLife,
  lifeAct,
  lifeCall,
  lifeCallsWaiting,
  lifeCheckIn,
  lifeConfirmed,
  lifeDied,
  lifeEnd,
  lifeOf,
  lifeRecord,
  queueLifeCall,
  rankWarning,
  reach,
  readLifeCalls,
  readLifeOut,
  readLives,
  resetHcLife,
  sendAct,
  sendCheckIn,
  sendCheckOut,
  sendDeaths,
  sendLifeCalls,
  SENDING_OFF_LINE,
  type CallFacts,
  type HcHost,
} from './oldBuild/hcLife.ts';
import { flushRuns, holdHcRunsWhile, queueRun } from './oldBuild/leaderboardSend.ts';
import { loadSave, writeSave, type Save } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import { standing } from '../src/game/saveCheck.ts';
import { freshTierHero } from '../src/game/terror.ts';
import { bankHero } from '../src/game/meta.ts';
import { leaderboardHandler } from '../server/leaderboard.ts';
import { LOST_CHECKINS_UNTIL } from '../server/leaderboardHc.ts';
import type { RunStore } from '../server/leaderboardStore.ts';
import { amazonRun, tierRun } from './leaderboardFixture.ts';
import { fresh, storeKind, STORES } from './leaderboardStores.ts';

/** A page opening in `mode`, as a reload leaves it (hardcoreSaves.test.ts). */
function page(mode: 'softcore' | 'hardcore') {
  resetSaveMode();
  resetModeSwitch();
  return settleMode(true, `?mode=${mode}`, true);
}

const FACTS: Omit<CallFacts, 'level' | 'xp'> = { player: 'p_player_secret_00001', name: 'Kashya', build: '20261024.1 · abcdef0' };
const STANDING = { level: 30, xp: 30_000 };

/** The service on this side of the wire: the calls the game sends go to its handler, and are kept to look at. */
function wire(save: () => Save, opts: { facts?: boolean; down?: boolean; status?: number; wasDown?: (at: number) => boolean; store?: RunStore } = {}) {
  const store = opts.store ?? fresh();
  const handle = leaderboardHandler({ origins: [], acceptDev: false }, { store, now: () => Date.now(), log: () => {}, ...(opts.wasDown && { down: opts.wasDown }) });
  const sent: { path: string; body: Record<string, unknown>; keepalive: boolean }[] = [];
  const dead: string[] = [];
  const host: HcHost = {
    save,
    write: () => void writeSave(save(), true),
    dead: (found) => void dead.push(...found.keys()),
    facts: () => (opts.facts === false ? null : FACTS),
    request: async (path, body, keepalive = false) => {
      sent.push({ path, body: JSON.parse(body) as Record<string, unknown>, keepalive });
      if (opts.down) return { status: null, body: null };
      if (opts.status) return { status: opts.status, body: '{"error":"busy"}', retryAfter: 3600 };
      const r = await handle({
        method: 'POST',
        url: `/api/leaderboard${path}`,
        address: '203.0.113.7',
        headers: { contentType: 'application/json' },
        body: (async function* () {
          yield new TextEncoder().encode(body);
        })(),
      });
      return { status: r.status, body: r.body };
    },
  };
  installHcLife(host);
  return { store, sent, dead, host };
}

/** A Hardcore save with a level-30 Amazon banked, made on a fresh Hardcore page. */
function hardcoreSave(): Save {
  page('hardcore');
  const save = loadSave('amazon');
  const h = freshTierHero('amazon');
  save.unlocked = { amazon: 'hell' };
  save.baalSlain = { amazon: 'hell' };
  bankHero(save, { ...h, difficulty: 'hell', run: { ...h.run, level: 90, xp: 90_000, pendingLevelUps: 0 }, build: { ...h.build, level: 90, history: Array(89).fill('level') } });
  writeSave(save, true);
  return save;
}

beforeEach(() => {
  resetSaveTrouble();
  resetModeSwitch();
  resetHcLife();
  deathSeams.grave = () => {};
  deathSeams.service = (_, save) => void import('./oldBuild/hcLife.ts').then((m) => m.sendDeaths(save));
});

/** The clock past HOR-4673's grace, where the service holds an unseen check-in `offline` again. */
function pastGrace() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(LOST_CHECKINS_UNTIL + 3600_000);
}

afterEach(() => {
  vi.useRealTimers();
  resetHcLife();
  holdHcRunsWhile(() => false);
  vi.unstubAllGlobals();
});

describe.each(STORES)('on %s', (_, make) => {
  beforeEach(() => storeKind(make));

  describe('her record in the save', () => {
    test("her hero id from level 1: a new hero's made at her first run, before she has a bank", () => {
      page('hardcore');
      const save = loadSave('sorceress');
      expect(save.climbs?.sorceress).toBeUndefined();
      const life = lifeOf(save, 'sorceress');
      expect(life.hero).toBe(save.climbs!.sorceress!.hero);
      expect(lifeOf(save, 'sorceress')).toBe(life);
      expect(heroIdFor(save, 'sorceress')).toBe(life.hero);
    });

    test('a run checked in, its acts begun once a ticket, ended; a run left open is checked out as an exit at the next', () => {
      const save = hardcoreSave();
      const { life, ticket } = lifeCheckIn(save, 'amazon', 1_800_000_000_000);
      expect(life.ticket).toBe(ticket);
      expect(lifeAct(save, 'amazon', 'hc-normal:1')!.k).toBe('b');
      // The same act again on one ticket (the farm's re-save, a resumed act): not twice on her record.
      expect(lifeAct(save, 'amazon', 'hc-normal:1')).toBeNull();
      lifeAct(save, 'amazon', 'hc-normal:2');
      // A tab closed mid-run: the next run checks the open one out first.
      const next = lifeCheckIn(save, 'amazon', 1_800_000_100_000);
      expect(life.steps.map((s) => (s.k === 'e' ? `e${s.e}` : s.k))).toEqual(['i', 'b', 'b', 'ex', 'i']);
      expect(next.ticket).not.toBe(ticket);
      // Its acts begin anew on the new ticket.
      expect(lifeAct(save, 'amazon', 'hc-normal:2')).not.toBeNull();
      expect(lifeEnd(save, 'amazon', 'c')).toBe(true);
      expect(lifeEnd(save, 'amazon', 'x')).toBe(false);
      expect(lifeAct(save, 'amazon', 'hc-normal:3')).toBeNull();
    });

    test('kept in the sealed save, read back strictly; a Softcore save has none', () => {
      const save = hardcoreSave();
      lifeCheckIn(save, 'amazon');
      lifeAct(save, 'amazon', 'hc-normal:1');
      writeSave(save, true);
      const back = loadSave('amazon');
      expect(back.lives?.amazon?.steps.length).toBe(2);
      expect(back.lives?.amazon?.ticket).toBe(save.lives!.amazon!.ticket);
      expect(back.lives?.amazon?.begun).toEqual(['hc-normal:1']);
      // A record edited by hand, or of the wrong shape, is dropped, never the save.
      expect(readLives({ amazon: { ...save.lives!.amazon, steps: [{ ...save.lives!.amazon!.steps[0], a: 1 }] } })).toBeUndefined();
      expect(readLives({ amazon: { hero: 'short' } })).toBeUndefined();
      expect(readLifeOut([{ v: 1 }])).toBeUndefined();
      page('softcore');
      const soft = loadSave('amazon');
      (soft as Save).lives = save.lives;
      writeSave(soft, true);
      expect(loadSave('amazon').lives).toBeUndefined();
    });
  });

  describe('the calls, end to end against the service', () => {
    test('a check-in, its acts and its check-out: each answer trims her record, and she stays ranked', async () => {
      let save = hardcoreSave();
      const { sent, store } = wire(() => save);
      const { life, ticket } = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(life, 'amazon', { ...FACTS, ...STANDING }), ticket });
      expect(save.lives!.amazon!.steps).toEqual([]);
      const step = lifeAct(save, 'amazon', 'hc-normal:1')!;
      await sendAct(save, 'amazon', step);
      lifeEnd(save, 'amazon', 'x');
      await sendCheckOut(lifeCall(save.lives!.amazon!, 'amazon', { ...FACTS, ...STANDING }));
      expect(save.lives!.amazon!.steps).toEqual([]);
      expect(sent.map((c) => c.path)).toEqual(['/hc/checkin', '/hc/act', '/hc/checkout']);
      // Her key and the run's ticket, never her hero id.
      expect(JSON.stringify(sent)).not.toContain(save.lives!.amazon!.hero);
      const state = store.index.lives.get(heroKey(save.lives!.amazon!.hero))!;
      expect([state.why, state.tickets, state.open, state.level]).toEqual([null, 1, null, 30]);
      expect(reach()).toBe('fresh');
      // Reloaded, the save carries on from where the service confirmed.
      writeSave(save, true);
      save = loadSave('amazon');
      expect(save.lives!.amazon!.base).toEqual({ h: state.line.at(-1), n: state.n });
    });

    test('her clear goes as a version 7 record to Hardcore\'s service, even while Softcore\'s SEND MY RUNS holds its queue', async () => {
      const save = hardcoreSave();
      const { store } = wire(() => save);
      const { life, ticket } = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(life, 'amazon', { ...FACTS, ...STANDING }), ticket });
      lifeEnd(save, 'amazon', 'c');
      const record: RunRecord = { ...amazonRun({ runId: 'r_hardcore_000000001' }), v: HC_RECORD, mode: 'hc', life: lifeRecord(save.lives!.amazon!) };
      const fetch = vi.fn(async (url: string, init: RequestInit) => {
        const r = await leaderboardHandler({ origins: [], acceptDev: false }, { store, now: () => Date.now(), log: () => {} })({
          method: 'POST',
          url: String(url),
          address: '203.0.113.7',
          headers: { contentType: 'application/json' },
          body: (async function* () {
            yield new TextEncoder().encode(String(init.body));
          })(),
        });
        return new Response(r.body, { status: r.status });
      });
      vi.stubGlobal('fetch', fetch);
      localStorage.setItem('d2s:leaderboard-held', '1');
      queueRun(tierRun(1, 420, { runId: 'r_softcore_000000001' }));
      queueRun(record);
      await flushRuns();
      expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(['/api/leaderboard/hc/runs']);
      // A Hell clear walks her life to Hell's place (HOR-5970: on no board).
      expect(store.index.lives.get(heroKey(save.lives!.amazon!.hero))!.reach).toBe(2);
      // Softcore's waits, held.
      expect(JSON.parse(localStorage.getItem('d2s:leaderboard-queue')!).map((q: { id: string }) => q.id)).toEqual(['r_softcore_000000001']);
      localStorage.removeItem('d2s:leaderboard-held');
      localStorage.removeItem('d2s:leaderboard-queue');
    });

    test('a death in play (HOR-7493): her record ends on it, and nothing is kept to send or sent', async () => {
      const save = hardcoreSave();
      const { sent } = wire(() => save);
      lifeCheckIn(save, 'amazon');
      const before = sent.length;
      const fallen = fallenOf(save, { cls: 'amazon', level: 31, xp: 31_000, difficulty: 'normal', tier: null, act: 3, side: null, time: 900, by: { who: 'Andariel', what: 'Poison Nova' }, worn: {}, now: 1_800_000_000_000 });
      hardcoreDeath(save, fallen);
      expect([save.lives?.amazon, save.lifeOut]).toEqual([undefined, undefined]);
      expect(loadSave('amazon').lifeOut).toBeUndefined();
      await new Promise((done) => setTimeout(done, 20));
      expect(sent.length).toBe(before);
    });

    test("the module's death call, which the game no longer makes (HOR-7493): kept in the save and sent with keepalive till the service confirms it", async () => {
      const save = hardcoreSave();
      const { sent, store } = wire(() => save);
      const { life, ticket } = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(life, 'amazon', { ...FACTS, ...STANDING }), ticket });
      const key = heroKey(life.hero);
      const fallen = fallenOf(save, { cls: 'amazon', level: 31, xp: 31_000, difficulty: 'normal', tier: null, act: 3, side: null, time: 900, by: { who: 'Andariel', what: 'Poison Nova' }, worn: {}, now: 1_800_000_000_000 });
      lifeDied(save, fallen, callFacts(save, 'amazon'));
      expect(save.lives?.amazon).toBeUndefined();
      expect(save.lifeOut!.length).toBe(1);
      expect('error' in validateHcDeath(save.lifeOut![0])).toBe(false);
      await sendDeaths(save);
      await vi.waitFor(() => expect(save.lifeOut).toBeUndefined());
      const death = sent.find((c) => c.path === '/hc/deaths')!;
      expect(death.keepalive).toBe(true);
      expect(store.index.lives.get(key)!.dead).toEqual({ difficulty: 'normal', act: 4, at: 1_800_000_000, by: 'Andariel', skill: 'Poison Nova' });
    });

    test("SEND MY RUNS off (no facts): her record takes the death, but nothing's kept to send", () => {
      const save = hardcoreSave();
      lifeCheckIn(save, 'amazon');
      const fallen = fallenOf(save, { cls: 'amazon', level: 31, xp: 0, difficulty: 'normal', tier: null, act: 0, side: null, time: 1, by: null, worn: {}, now: 1_800_000_000_000 });
      expect(lifeDied(save, fallen, null)).toBeNull();
      expect([save.lives, save.lifeOut]).toEqual([undefined, undefined]);
    });

    test('confirmed by an answer that lost its way: a death confirmed goes from the save; a reason is kept on her record', () => {
      const save = hardcoreSave();
      const { life } = lifeCheckIn(save, 'amazon');
      const key = heroKey(life.hero);
      expect(lifeConfirmed(save, key, lifeHead(life), 'offline')).toBe(true);
      expect([save.lives!.amazon!.steps, save.lives!.amazon!.why]).toEqual([[], 'offline']);
      expect(standing(save, 'amazon', null)).toMatchObject({ counts: false, why: 'unranked', mark: 'offline' });
    });
  });

  describe('offline, and the waypoint before a start', () => {
    test('SEND MY RUNS off: a start of a ranked hero reads the line; the leaderboard unreachable, one unranked already, or Softcore, none', async () => {
      const save = hardcoreSave();
      wire(() => save, { down: true });
      expect(rankWarning(save, 'amazon', 'Amazon', { sends: true, off: false })).toBeNull();
      await askHeroes();
      expect(reach()).toBe('unreachable');
      // HOR-4673: her calls wait till it answers, so a start now leaves her ranked.
      expect(rankWarning(save, 'amazon', 'Amazon', { sends: true, off: false })).toBeNull();
      expect(rankWarning(save, 'amazon', 'Amazon', { sends: true, off: true })).toBe(SENDING_OFF_LINE('Amazon'));
      // A build or page that sends nothing: nothing to warn of.
      expect(rankWarning(save, 'amazon', 'Amazon', { sends: false, off: true })).toBeNull();
      lifeOf(save, 'amazon').why = 'offline';
      expect(rankWarning(save, 'amazon', 'Amazon', { sends: true, off: false })).toBeNull();
      page('softcore');
      const soft = loadSave('amazon');
      expect(rankWarning(soft, 'amazon', 'Amazon', { sends: true, off: true })).toBeNull();
    });

    test("a check-out sent while its run's check-in is still on the way never overtakes it: a slow network never unranks her", async () => {
      const save = hardcoreSave();
      const w = wire(() => save);
      const fast = w.host.request;
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      w.host.request = async (path, body, keepalive) => {
        if (path === '/hc/checkin') await gate;
        return fast(path, body, keepalive);
      };
      const { life, ticket } = lifeCheckIn(save, 'amazon');
      const checkIn = sendCheckIn({ ...lifeCall(life, 'amazon', { ...FACTS, ...STANDING }), ticket });
      const act = sendAct(save, 'amazon', lifeAct(save, 'amazon', 'hc-normal:1')!);
      lifeEnd(save, 'amazon', 'x');
      const out = sendCheckOut(lifeCall(save.lives!.amazon!, 'amazon', { ...FACTS, ...STANDING }));
      release();
      await Promise.all([checkIn, act, out]);
      expect(w.sent.map((c) => c.path)).toEqual(['/hc/checkin', '/hc/act', '/hc/checkout']);
      const state = w.store.index.lives.get(heroKey(life.hero))!;
      expect([state.why, state.open]).toEqual([null, null]);
    });

    test('the waypoint asks each click in turn: the warning first, then the saved run the start ends, then the start', async () => {
      const { rowClick } = await import('../src/game/waypointPanel.ts');
      const warning = SENDING_OFF_LINE('Amazon');
      expect(rowClick({ armed: false, warned: false, warning, replaces: true })).toBe('warn');
      expect(rowClick({ armed: true, warned: true, warning, replaces: true })).toBe('replace');
      expect(rowClick({ armed: true, warned: false, warning, replaces: true })).toBe('start');
      // The warning alone; the saved run alone, as before; neither, Softcore's plain start.
      expect(rowClick({ armed: true, warned: true, warning, replaces: false })).toBe('start');
      expect(rowClick({ armed: false, warned: false, warning: null, replaces: true })).toBe('replace');
      expect(rowClick({ armed: true, warned: false, warning: null, replaces: true })).toBe('start');
      expect(rowClick({ armed: false, warned: false, warning: null, replaces: false })).toBe('start');
    });

    test('HOR-4673: a check-in with no answer waits in the save, its run playing; it goes first once the service answers, and she stays ranked', async () => {
      const save = hardcoreSave();
      const store = fresh();
      const down = wire(() => save, { down: true });
      const first = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(first.life, 'amazon', { ...FACTS, ...STANDING }), ticket: first.ticket });
      const step = lifeAct(save, 'amazon', 'hc-normal:1')!;
      await sendAct(save, 'amazon', step);
      // Each new call tries what waits first: the check-in again, the act behind it.
      expect(down.sent.map((c) => c.path)).toEqual(['/hc/checkin', '/hc/checkin']);
      expect(save.lifeCalls!.map((q) => q.p)).toEqual(['checkin', 'act']);
      expect(lifeCallsWaiting(save)).toBe(true);
      // Kept with the save, read back as written.
      writeSave(save, true);
      expect(loadSave('amazon').lifeCalls).toEqual(save.lifeCalls);
      // A busy service (429) or one down (503) is no answer either: it waits on. The game opening sends what waits
      // (installHcLife, HOR-6010), and a send asked meanwhile tries once more: both busy.
      const busy = wire(() => save, { status: 429, store });
      await sendLifeCalls();
      expect([busy.sent.map((c) => c.path), save.lifeCalls!.length]).toEqual([['/hc/checkin', '/hc/checkin'], 2]);
      const up = wire(() => save, { store });
      lifeEnd(save, 'amazon', 'x');
      await sendCheckOut(lifeCall(save.lives!.amazon!, 'amazon', { ...FACTS, ...STANDING }));
      expect(up.sent.map((c) => c.path)).toEqual(['/hc/checkin', '/hc/act', '/hc/checkout']);
      expect(up.sent[0].body).toEqual(down.sent[0].body);
      expect([save.lifeCalls, save.lives!.amazon!.why, save.lives!.amazon!.steps]).toEqual([undefined, undefined, []]);
      const state = store.index.lives.get(heroKey(first.life.hero))!;
      expect([state.why, state.tickets, state.open]).toEqual([null, 1, null]);
    });

    test('HOR-4673: her clear waits in the runs\' queue while her calls before it wait, then goes as they are answered', async () => {
      const save = hardcoreSave();
      const store = fresh();
      wire(() => save, { down: true });
      holdHcRunsWhile(() => lifeCallsWaiting(save));
      const { life, ticket } = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(life, 'amazon', { ...FACTS, ...STANDING }), ticket });
      lifeEnd(save, 'amazon', 'c');
      const record: RunRecord = { ...amazonRun({ runId: 'r_hardcore_000000002' }), v: HC_RECORD, mode: 'hc', life: lifeRecord(save.lives!.amazon!) };
      const fetch = vi.fn(async (url: string, init: RequestInit) => {
        const r = await leaderboardHandler({ origins: [], acceptDev: false }, { store, now: () => Date.now(), log: () => {} })({
          method: 'POST',
          url: String(url),
          address: '203.0.113.7',
          headers: { contentType: 'application/json' },
          body: (async function* () {
            yield new TextEncoder().encode(String(init.body));
          })(),
        });
        return new Response(r.body, { status: r.status });
      });
      vi.stubGlobal('fetch', fetch);
      queueRun(record);
      await flushRuns();
      expect(fetch).not.toHaveBeenCalled();
      // The service answers: the check-in goes, then the clear, as the game's drained flushes it.
      const up = wire(() => save, { store });
      up.host.drained = () => void flushRuns();
      await sendLifeCalls();
      await vi.waitFor(() => expect(store.index.lives.get(heroKey(life.hero))!.reach).toBe(2));
      expect(store.index.get('r_hardcore_000000002')?.uv).toBeFalsy();
      expect(store.index.lives.get(heroKey(life.hero))!.why).toBeNull();
      localStorage.removeItem('d2s:leaderboard-queue');
      localStorage.removeItem('d2s:leaderboard-wait');
    });

    test('HOR-4673: at most CALLS_MAX wait, an act or a check-out giving way before a check-in; read back strictly', () => {
      const save = hardcoreSave();
      queueLifeCall(save, 'checkin', { a: 1 }, 1);
      for (let i = 0; i < CALLS_MAX; i++) queueLifeCall(save, 'act', { i }, 2 + i);
      expect(save.lifeCalls!.length).toBe(CALLS_MAX);
      expect(save.lifeCalls![0].p).toBe('checkin');
      // What the service wouldn't take is dropped, never the save.
      expect(readLifeCalls([{ p: 'checkin', c: { a: 1 }, at: 1 }, { p: 'nope', c: {}, at: 1 }, 'x'])).toBeUndefined();
      const { life, ticket } = lifeCheckIn(save, 'amazon');
      const call = { ...lifeCall(life, 'amazon', { ...FACTS, ...STANDING }), ticket };
      expect(readLifeCalls([{ p: 'checkin', c: call, at: 5 }, { p: 'act', c: call, at: 6 }])).toEqual([{ p: 'checkin', c: call, at: 5 }]);
    });

    test('a check-in lost for good (an older build sent it once) leaves her offline as the next check-in carries it', async () => {
      pastGrace();
      const save = hardcoreSave();
      const down = wire(() => save, { down: true });
      const first = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(first.life, 'amazon', { ...FACTS, ...STANDING }), ticket: first.ticket });
      expect(down.sent.length).toBe(1);
      expect(save.lives!.amazon!.steps.length).toBe(1);
      delete save.lifeCalls;
      const up = wire(() => save);
      const next = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(next.life, 'amazon', { ...FACTS, ...STANDING }), ticket: next.ticket });
      expect(save.lives!.amazon!.why).toBe('offline');
      expect(up.store.index.lives.get(heroKey(next.life.hero))!.why).toBe('offline');
    });

    test('HOR-3906: a check-in lost because the service itself was down leaves her ranked', async () => {
      const save = hardcoreSave();
      const down = wire(() => save, { down: true });
      const first = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(first.life, 'amazon', { ...FACTS, ...STANDING }), ticket: first.ticket });
      expect(down.sent.length).toBe(1);
      delete save.lifeCalls;
      const at = save.lives!.amazon!.steps[0].a;
      const up = wire(() => save, { wasDown: (a) => a >= at - 5 && a <= at + 5 });
      const next = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(next.life, 'amazon', { ...FACTS, ...STANDING }), ticket: next.ticket });
      expect(save.lives!.amazon!.why).toBeUndefined();
      expect(up.store.index.lives.get(heroKey(next.life.hero))!.why).toBeNull();
    });

    test('HOR-3906: a mark the service takes back leaves the save too, as its next answer says nothing against her', async () => {
      pastGrace();
      const save = hardcoreSave();
      const store = fresh();
      wire(() => save, { down: true });
      const first = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(first.life, 'amazon', { ...FACTS, ...STANDING }), ticket: first.ticket });
      delete save.lifeCalls;
      wire(() => save, { store });
      const next = lifeCheckIn(save, 'amazon');
      await sendCheckIn({ ...lifeCall(next.life, 'amazon', { ...FACTS, ...STANDING }), ticket: next.ticket });
      expect(save.lives!.amazon!.why).toBe('offline');
      // The service takes it back (the old service's re-check, --offline-since).
      const key = heroKey(next.life.hero);
      store.index.lives.set(key, { ...store.index.lives.get(key)!, why: null });
      lifeEnd(save, 'amazon', 'x');
      await sendCheckOut(lifeCall(lifeOf(save, 'amazon'), 'amazon', { ...FACTS, ...STANDING }));
      expect(save.lives!.amazon!.why).toBeUndefined();
      expect(standing(save, 'amazon', null)).not.toMatchObject({ why: 'unranked' });
    });
  });

  describe('Softcore untouched', () => {
    test("a Softcore save never makes a life record or a death's call", () => {
      page('softcore');
      const save = loadSave('amazon');
      const fallen = { cls: 'amazon', level: 1, xp: 0, difficulty: 'normal', act: 1, at: 1, time: 1 } as const;
      expect(lifeDied(save, fallen, { ...FACTS, ...STANDING })).toBeNull();
      expect([save.lives, save.lifeOut]).toEqual([undefined, undefined]);
    });
  });
});
