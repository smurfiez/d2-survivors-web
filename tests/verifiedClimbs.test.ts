// Verified climbs (HOR-3060, docs/design/2026-10-25-verified-climbs.md): a hero's climb record in the save (src/game/climb.ts),
// carried by every run (src/leaderboard/climb.ts) and walked by the service from the head it keeps for her
// (src/leaderboard/chains.ts, server/leaderboard.ts). A tier counts on the main board only if her chain holds the one
// below; a run that fails is kept on the board's unverified list with why. Played here as a player would: clears made,
// some runs sent and some not, a save moved, restored, rolled back, and the service restarted.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { BoardResponse, PostResponse, StoredRun } from '../src/leaderboard/api.ts';
import { BAND_MIN_RUNS, BAND_TIMES, throughOf } from '../src/leaderboard/chains.ts';
import { CLIMB_STEPS, rehash, type ClimbRecord } from '../src/leaderboard/climb.ts';
import { DEATH_WAVES, LIMITS, publicId, RECORD_VERSION, validateRecord, type RunRecord } from '../src/leaderboard/record.ts';
import { leaderboardHandler, type LbRequest } from '../server/leaderboard.ts';
import type { LeaderboardIndex } from '../src/leaderboard/board.ts';
import { FileStore, type RunStore } from '../server/leaderboardStore.ts';
import { climbCleared, climbConfirmed, climbLost, climbRecord, readClimbs, syncClimb } from '../src/game/climb.ts';
import { loadSave, MAX_CODE_LENGTH, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { sealedJson } from '../src/game/saveSeal.ts';
import { openTerror, tierCleared, tierLost } from '../src/game/terror.ts';
import { amazonRun, charmWindow, desertMerc } from './leaderboardFixture.ts';
import { fresh, storeKind, STORES } from './leaderboardStores.ts';

const SAVE_KEY = 'd2-survivors/save/v1';
const T0 = Date.parse('2026-10-25T00:00:00Z');
const config = { origins: ['https://d2survivors.example'], acceptDev: false };
/** A tier's run: 6:40, and 7:30 of the wall's between clears. */
const TIER_TIME = 400;
const TIER_WALL = 450_000;

/** An item id as items.ts newId makes one, made `at` (ms). */
const idAt = (at: number) => `abcdefgh${at.toString(36)}`;

function body(text: string): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}

/** The service, its clock the test's: each post from an address of its own, under the hour's limit. */
function service(store: RunStore = fresh()) {
  const clock = { now: T0 };
  const logs: string[] = [];
  const handle = leaderboardHandler(config, { store, now: () => clock.now, log: (l) => logs.push(l) });
  let n = 0;
  const post = async (record: unknown, path = '/runs') => {
    const r = await handle({
      method: 'POST',
      url: `/api/leaderboard${path}`,
      address: `203.0.113.${++n % 250}`,
      headers: { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin' },
      body: body(JSON.stringify(record)),
    } satisfies LbRequest);
    return { status: r.status, json: JSON.parse(r.body) as PostResponse & { error?: string; reasons?: string[] } };
  };
  const get = async <T>(url: string) => JSON.parse((await handle({ method: 'GET', url, address: '198.51.100.9', headers: {}, body: body('') })).body) as T;
  return { store, clock, logs, post, get };
}

/** A save with the Amazon in the tiers (Hell's Baal fallen), her bank at `clock`. */
function tierSave(clock = 20_000): Save {
  const save = { version: 13, terror: {}, heroes: { amazon: { kept: { time: clock, run: { level: 93 } } } } } as unknown as Save;
  openTerror(save, 'amazon');
  return save;
}

/** A player in the tiers: her save, her clock and the wall's, and the runs she makes. */
function player(save = tierSave(), player = 'p_player_secret_00001', start = T0) {
  let clock = (save.heroes!.amazon!.kept!.time as number) ?? 0;
  let now = start;
  const me = {
    save,
    get now() {
      return now;
    },
    /** Clears `tier` (the save's ladder and her record), as the game's bossFell does. */
    clear(tier: number, opts: { time?: number; wall?: number; clock?: number } = {}) {
      now += opts.wall ?? TIER_WALL;
      clock += opts.clock ?? TIER_TIME + 20;
      tierCleared(save, 'amazon', tier);
      save.heroes!.amazon!.kept!.time = clock;
      climbCleared(save, 'amazon', { tier, clock, time: opts.time ?? TIER_TIME }, now);
    },
    /** The run's record as the game makes it: version 4, her climb record with it. */
    record(tier: number, extra: Partial<RunRecord> = {}): RunRecord {
      const climb = climbRecord(save, 'amazon', clock, now);
      const base = amazonRun();
      return {
        ...base,
        v: RECORD_VERSION,
        player,
        runId: `r_climb_${String(++made).padStart(6, '0')}_${String(tier).padStart(5, '0')}`,
        endedAt: new Date(now).toISOString(),
        board: { kind: 'tier', tier },
        time: TIER_TIME,
        act: 2,
        replay: false,
        affixes: [],
        // A million a kill: over a tier's floor on damage a kill (legit.ts tooLittleDamage, HOR-3906) to tier 340.
        pace: { kills: 2000, seconds: TIER_TIME, damage: 2e9, damageSeconds: TIER_TIME },
        hero: { ...base.hero, gear: base.hero.gear.map((g) => ({ ...g, item: { ...g.item, i: idAt(T0 - 86_400_000) } })) },
        ...(climb && { climb }),
        ...extra,
      };
    },
    /** Sent: the service's answer, its confirmation trimming her record as leaderboardSend.ts hands it on. */
    async send(svc: ReturnType<typeof service>, record: RunRecord) {
      svc.clock.now = Math.max(svc.clock.now, now + 1000);
      const answer = await svc.post(record);
      if ('climb' in answer.json && answer.json.climb && record.climb) {
        climbConfirmed(save, { hero: record.climb.hero, through: throughOf(record.climb), ...answer.json.climb });
      }
      return answer;
    },
    /**
     * Dies in `tier` (the save's ladder loses it, her record takes the death) after `time` of it, and, `online`, sends
     * the death at once as Game.ts climbDeath does: the service's answer trims her record.
     */
    async die(svc: ReturnType<typeof service>, tier: number, online = true, time = 200) {
      now += time * 1000 + 30_000;
      clock += time;
      tierLost(save, 'amazon');
      save.heroes!.amazon!.kept!.time = clock;
      climbLost(save, 'amazon', { tier, clock, time }, now);
      if (!online) return null;
      const climb = climbRecord(save, 'amazon', clock, now)!;
      svc.clock.now = Math.max(svc.clock.now, now + 1000);
      const answer = await svc.post({ v: DEATH_WAVES, player, build: '20261024.1 · abcdef0', class: 'amazon', climb }, '/deaths');
      if ('climb' in answer.json && answer.json.climb) climbConfirmed(save, { hero: climb.hero, through: throughOf(climb), ...answer.json.climb });
      return answer;
    },
    /** Clears `tier` and sends its run. */
    async climb(svc: ReturnType<typeof service>, tier: number) {
      me.clear(tier);
      return me.send(svc, me.record(tier));
    },
  };
  return me;
}

/**
 * `record` with five items, each made at its date (ms) with its level: her worn one, her mercenary's and her three
 * charms, as many places as the item checks read.
 */
function wearing(record: RunRecord, items: [number, number][]): RunRecord {
  const merc = desertMerc();
  const places = [record.hero.gear[0], merc.gear[0], ...charmWindow()];
  places.forEach((place, i) => (place.item = { ...place.item, i: idAt(items[i % items.length][0]), l: items[i % items.length][1] }));
  return { ...record, hero: { ...record.hero, gear: [places[0] as RunRecord['hero']['gear'][number]], charms: places.slice(2) as RunRecord['hero']['charms'] }, merc };
}

/** Runs made so far, every player's: each its own id. */
let made = 0;

const board = (svc: ReturnType<typeof service>, tier: number) => svc.get<BoardResponse>(`/api/leaderboard/boards/tier-${tier}`);

describe.each(STORES)('on %s', (_, make) => {
  beforeEach(() => storeKind(make));

  describe('a climb with every run sent', () => {
    test('each tier counts, and each confirmation trims her record to what came since', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 12; tier++) {
        const answer = await p.climb(svc, tier);
        expect(answer.status).toBe(201);
        expect(answer.json).not.toHaveProperty('unverified');
        expect('climb' in answer.json && answer.json.climb?.t).toBe(tier);
        // Confirmed: nothing left but the base, at the tier the service holds.
        expect(p.save.climbs!.amazon!.steps).toEqual([]);
        expect(p.save.climbs!.amazon!.base.t).toBe(tier);
      }
      const twelve = await board(svc, 12);
      expect(twelve.rows).toHaveLength(1);
      expect(twelve.unverified).toBeUndefined();
      // The record isn't kept with the run: the service keeps her head under her key, never her id.
      const stored = await svc.get<StoredRun>(`/api/leaderboard/runs/${twelve.rows[0].id}`);
      expect(stored).not.toHaveProperty('climb');
      expect(JSON.stringify([...svc.store.index.chains.chains()])).not.toContain(p.save.climbs!.amazon!.hero);
    });

    test('a run sent again (its answer lost) gets the same head back, and stays one run', async () => {
      const svc = service();
      const p = player();
      p.clear(1);
      const record = p.record(1);
      const first = await svc.post(record);
      const again = await svc.post(record);
      expect(again.status).toBe(200);
      expect('climb' in again.json && again.json.climb).toEqual('climb' in first.json && first.json.climb);
      expect(svc.store.index.size).toBe(1);
    });
  });

  describe('runs never sent leave no hole', () => {
    test('SEND MY RUNS off for thirty tiers, then on: the next run carries them all and counts', async () => {
      const svc = service();
      const p = player();
      await p.climb(svc, 1);
      for (let tier = 2; tier <= 31; tier++) p.clear(tier);
      expect(p.save.climbs!.amazon!.steps).toHaveLength(30);
      const answer = await p.climb(svc, 32);
      expect(answer.json).not.toHaveProperty('unverified');
      expect((await board(svc, 32)).rows).toHaveLength(1);
    });

    test("the queue's runs lost (offline, its cap, refused): a later one still holds the chain", async () => {
      const svc = service();
      const p = player();
      await p.climb(svc, 1);
      p.clear(2);
      const lost = p.record(2);
      p.clear(3);
      const kept = p.record(3);
      // Run 2 never reaches the service; run 3 carries clear 2.
      expect((await p.send(svc, kept)).json).not.toHaveProperty('unverified');
      // Run 2 arrives late, from the same base: it walks from it still, and counts.
      expect((await p.send(svc, lost)).json).not.toHaveProperty('unverified');
    });

    test('every queued run made from one base walks from it, oldest first, each counting', async () => {
      const svc = service();
      const p = player();
      await p.climb(svc, 1);
      const queued: RunRecord[] = [];
      for (let tier = 2; tier <= 41; tier++) {
        p.clear(tier);
        queued.push(p.record(tier));
      }
      for (const record of queued) expect((await p.send(svc, record)).json).not.toHaveProperty('unverified');
      // The last one's answer trimmed everything.
      expect(p.save.climbs!.amazon!.steps).toEqual([]);
      expect(p.save.climbs!.amazon!.base.t).toBe(41);
    });
  });

  describe('a chain held once (HOR-5485)', () => {
    test('the service loses her chain: the clears it holds back stay on her record, and once it is given back her next run counts', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 5; tier++) await p.climb(svc, tier);
      // Her chain and furthest tier forgotten (a removal of her last runs without --keep-chains, 1 Nov).
      const me = await publicId('p_player_secret_00001');
      svc.store.index.chains.forget(new Set([me]));
      for (let tier = 6; tier <= 8; tier++) {
        const answer = await p.climb(svc, tier);
        expect(answer.json).toMatchObject({ unverified: ['gap'] });
        // Held: no confirmation, so the game keeps the clears the chain didn't count.
        expect(answer.json).not.toHaveProperty('climb');
      }
      expect(p.save.climbs!.amazon!.steps.map((s) => s.t)).toEqual([6, 7, 8]);
      // Sent again, a held run confirms nothing either.
      expect((await svc.post(p.record(8))).json).not.toHaveProperty('climb');
      // Her furthest tier given back (from the backup before): her next run walks 6 to 9 again, and counts.
      svc.store.index.chains.learn(me, 'amazon', 5);
      const nine = await p.climb(svc, 9);
      expect(nine.json).not.toHaveProperty('unverified');
      expect(p.save.climbs!.amazon!.steps).toEqual([]);
      expect(p.save.climbs!.amazon!.base.t).toBe(9);
      expect((await p.climb(svc, 10)).json).not.toHaveProperty('unverified');
    });

    test('a clear the walk refuses holds every tier past it, each saying why, and its clears stay on her record', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 3; tier++) await p.climb(svc, tier);
      // Tier 4 cleared in less time than a tier takes: the walk refuses it, and every tier past it waits on it.
      p.clear(4, { time: 30 });
      expect((await p.send(svc, p.record(4))).json).toMatchObject({ unverified: ['clock'] });
      for (let tier = 5; tier <= 6; tier++) expect((await p.climb(svc, tier)).json).toMatchObject({ unverified: ['gap', 'clock'] });
      expect(p.save.climbs!.amazon!.steps.map((s) => s.t)).toEqual([4, 5, 6]);
    });
  });

  describe('what the chain refuses to count', () => {
    test('an imported hero at a deep tier with nothing behind her: unverified, gap, on the list with why', async () => {
      const svc = service();
      const save = tierSave();
      save.terror!.amazon = { ...save.terror!.amazon!, open: 176, best: 175, cleared: 175 };
      const p = player(save, 'p_imported_player_0001');
      const answer = await p.climb(svc, 176);
      expect(answer.status).toBe(201);
      expect('unverified' in answer.json && answer.json.unverified).toEqual(['gap']);
      const tier = await board(svc, 176);
      expect(tier.rows).toEqual([]);
      expect(tier.unverified?.map((r) => r.why)).toEqual([['gap']]);
      // Nor do the tiers, the statistics or the tier picker count it.
      expect((await svc.get<{ highest: number }>('/api/leaderboard/tiers')).highest).toBe(0);
      // Inspected, it says why.
      const stored = await svc.get<StoredRun>(`/api/leaderboard/runs/${tier.unverified![0].id}`);
      expect(stored.unverified).toEqual(['gap']);
    });

    test('a fingerprint changed by hand, a clock gone back, or clears faster than play', async () => {
      const svc = service();
      const p = player();
      await p.climb(svc, 1);
      p.clear(2);
      const tampered = p.record(2);
      tampered.climb!.steps[0].t = 2;
      tampered.climb!.steps[0].s = 900;
      expect('unverified' in (await svc.post({ ...tampered, runId: 'r_tampered_0000000001' })).json).toBe(true);
      // A clear whose clock didn't grow by its tier's time.
      const fast = player(tierSave(), 'p_fast_player_0000001');
      await fast.climb(svc, 1);
      fast.clear(2, { clock: 60 });
      expect((await fast.send(svc, fast.record(2))).json).toMatchObject({ unverified: ['clock'] });
      // And the failed clear holds the chain where it was: the next tier is a gap.
      expect('unverified' in (await fast.climb(svc, 3)).json && 'gap').toBe('gap');
      // Its clears a minute of the wall's apart, the clock's six: since HOR-6013 a clock put right, its world clock grown
      // as it should (a sped-up game is the checkpoints' to tell, HOR-5971).
      const sped = player(tierSave(), 'p_sped_player_0000001');
      await sped.climb(svc, 1);
      sped.clear(2, { wall: 60_000 });
      expect('unverified' in (await sped.send(svc, sped.record(2))).json).toBe(false);
    });

    test("a device's clock days ahead: her clears' dates and her items' alike, so her climb counts (25 Oct)", async () => {
      const svc = service();
      // A desktop 5 days ahead of the service: every date the game writes is.
      const ahead = player(tierSave(), 'p_clock_ahead_player1', T0 + 5 * 86_400_000);
      for (let tier = 1; tier <= 3; tier++) {
        ahead.clear(tier);
        const record = ahead.record(tier);
        record.hero.gear[0].item.i = idAt(ahead.now - 3_600_000);
        svc.clock.now = T0 + tier * TIER_WALL;
        const answer = await svc.post(record);
        expect(answer.json, `tier ${tier}`).not.toHaveProperty('unverified');
      }
    });

    test('a tier run of this build with no climb record', async () => {
      const svc = service();
      const p = player();
      p.clear(1);
      const { climb: _, ...bare } = p.record(1);
      expect('unverified' in (await svc.post(bare)).json && (await svc.post(bare)).json).toMatchObject({ unverified: ['chain'] });
    });

    test("an item made after its run's own end; a device's clock days ahead, its run and items alike, counts", async () => {
      const svc = service();
      const p = player();
      p.clear(1);
      const later = p.record(1);
      later.hero.gear[0].item.i = idAt(p.now + 3 * 86_400_000);
      expect((await svc.post(later)).json).toMatchObject({ unverified: ['items'] });
      // A desktop's clock 5 days ahead (25 Oct): its run's end and its items' dates alike, so it counts.
      const ahead = player(tierSave(), 'p_item_ahead_player_01');
      ahead.clear(1);
      const skewedRun = ahead.record(1, { endedAt: new Date(ahead.now + 5 * 86_400_000).toISOString() });
      skewedRun.hero.gear[0].item.i = idAt(ahead.now + 5 * 86_400_000 - 3_600_000);
      expect((await svc.post(skewedRun)).json).not.toHaveProperty('unverified');
      // An item made two days after that run's own end still doesn't.
      const after = player(tierSave(), 'p_item_after_player_01');
      after.clear(1);
      const late = after.record(1, { endedAt: new Date(after.now + 5 * 86_400_000).toISOString() });
      late.hero.gear[0].item.i = idAt(after.now + 7 * 86_400_000);
      expect((await svc.post(late)).json).toMatchObject({ unverified: ['items'] });
      // A device's clock a few hours ahead: within a day, it counts.
      const fast = player(tierSave(), 'p_item_fast_player_001');
      fast.clear(1);
      const skewed = fast.record(1);
      skewed.hero.gear[0].item.i = idAt(fast.now + 6 * 3_600_000);
      expect((await svc.post(skewed)).json).not.toHaveProperty('unverified');
    });

    test("a paid save editor's item ids (HOR-5992): refused or unverified all but about 1 in 50, never a kit of three", async () => {
      // "D2 Survivors Save Editor" 10.8 makes an item's id from 16 random base-36 characters, and a second maker of it
      // from those and '_-'. Read as newId's date, the first is a random time from 1970 to 2059: forged refuses one
      // before 2025, and the chain one more than a day past the run (itemsLatest). Only one dated in between counts.
      let seed = 1;
      const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
      const editorId = (alphabet: string) => Array.from({ length: 16 }, () => alphabet[Math.floor(rand() * alphabet.length)]).join('');
      const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';
      const svc = service();
      let made = 0;
      const counts = async (ids: string[]) => {
        const p = player(tierSave(), `p_editor_id_${String(++made).padStart(10, '0')}`);
        p.clear(1);
        const record = p.record(1);
        // Her helm, then her charms.
        record.hero.charms = charmWindow();
        const items = [record.hero.gear[0].item, ...record.hero.charms.map((c) => c.item)];
        ids.forEach((id, k) => (items[k].i = id));
        svc.clock.now = p.now + 1000;
        const answer = await svc.post(record);
        return answer.status === 201 && !('unverified' in answer.json);
      };
      for (const alphabet of [BASE36, `${BASE36}_-`]) {
        let through = 0;
        for (let k = 0; k < 150; k++) if (await counts([editorId(alphabet)])) through++;
        // Seeded: 0 and 2 of 150 count; the bound is the 2% a random id dates between 2025 and the run.
        expect(through, alphabet).toBeLessThanOrEqual(8);
      }
      let kits = 0;
      for (let k = 0; k < 60; k++) if (await counts([editorId(BASE36), editorId(BASE36), editorId(BASE36)])) kits++;
      expect(kits).toBe(0);
      // The game's own ids, made as the run went, all count.
      for (let k = 0; k < 5; k++) expect(await counts([idAt(T0 + k * 60_000)])).toBe(true);
    });

    test('an item older than the save, its hero or the chain: the stash\'s, another hero\'s, one from before HOR-3060', async () => {
      const svc = service();
      // 20261025.1 stamped an existing save's birth as it first loaded: everything in it is older.
      const p = player();
      const born = Math.floor(p.now / 1000);
      p.save.born = born;
      p.clear(1);
      expect(p.record(1).climb!.since).toBe(born);
      // Her hero's id came after them too, made as the save loaded (climb.ts syncClimb).
      const record = wearing(p.record(1), [
        [T0 - 10 * 86_400_000, 90],
        [T0 - 300 * 86_400_000, 40],
        [born * 1000 - 60_000, 119],
      ]);
      expect((await svc.post(record)).json).not.toHaveProperty('unverified');
    });

    test('a long climb\'s run as a player\'s came (25 Oct): gear from the days before, levels its clock\'s minutes and a tier\'s price', async () => {
      const svc = service();
      // A Necromancer climbing on from Hell with 760 minutes on her clock, her Paladin's gear through the shared stash.
      const p = player(tierSave(45_600), 'p_seoyu_like_player_01');
      for (let tier = 1; tier <= 88; tier++) p.clear(tier, { wall: 400_000 });
      await p.send(svc, p.record(88));
      p.clear(89);
      // The release's first load stamped her save's birth.
      p.save.born = Math.floor(p.now / 1000) - 3600;
      const day = (d: number, h: number) => Date.parse(`2026-10-${d}T${String(h).padStart(2, '0')}:00:00Z`);
      // Her gear as the board shows it: dates from 20 to 25 Oct, levels from her clock's minutes (before HOR-3051) to
      // tier 89's price, the last made an hour before the run.
      const record = wearing(p.record(89), [
        [day(20, 11), 81],
        [day(22, 18), 97],
        [day(24, 11), 495],
        [day(25, 5), 839],
        [p.now - 3_600_000, 105 + 8 * 89],
      ]);
      expect((await svc.post(record)).json).not.toHaveProperty('unverified');
    });

    test("an item's level: where the save's heroes have been (HOR-3051's tier prices), or an older item's clock", async () => {
      const svc = service();
      const p = player();
      p.clear(1);
      // Dropped in tier 200 by another of her heroes, through the shared stash: the save has been there.
      const shared = p.record(1);
      shared.hero.gear[0].item.l = 105 + 8 * 200;
      shared.climb!.deep = 200;
      expect((await svc.post(shared)).json).not.toHaveProperty('unverified');
      // Or in tier 201, the next, where one fought and fell: past the furthest cleared by one tier.
      const fell = player(tierSave(), 'p_item_level_player_03');
      fell.clear(1);
      const next = fell.record(1);
      next.hero.gear[0].item.l = 105 + 8 * 201;
      next.climb!.deep = 200;
      expect((await svc.post(next)).json).not.toHaveProperty('unverified');
      // Two past it, with a clock too short to have made it before HOR-3051: no hero of the save's could have.
      const far = player(tierSave(), 'p_item_level_player_04');
      far.clear(1);
      const beyond = far.record(1);
      beyond.hero.gear[0].item.l = 105 + 8 * 202;
      beyond.climb!.deep = 200;
      expect((await svc.post(beyond)).json).toMatchObject({ unverified: ['items'] });
      // No hero of the save's has: an item from someone else's save.
      const q = player(tierSave(), 'p_item_level_player_01');
      q.clear(1);
      const foreign = q.record(1);
      foreign.hero.gear[0].item.l = 105 + 8 * 200;
      expect((await svc.post(foreign)).json).toMatchObject({ unverified: ['items'] });
      // An item from before HOR-3051 kept its run's minute: within the save's clock.
      const r = player(tierSave(400_000), 'p_item_level_player_02');
      r.clear(1);
      const older = r.record(1);
      older.hero.gear[0].item.l = 6000;
      expect((await svc.post(older)).json).not.toHaveProperty('unverified');
    });

    test("pace or damage far past the class's band on the tiers around it", async () => {
      const svc = service();
      for (let i = 0; i < BAND_MIN_RUNS; i++) {
        const p = player(tierSave(), `p_band_player_${String(i).padStart(7, '0')}`);
        for (let tier = 1; tier <= 3; tier++) await p.climb(svc, tier);
      }
      const p = player(tierSave(), 'p_band_outlier_000001');
      await p.climb(svc, 1);
      await p.climb(svc, 2);
      p.clear(3);
      const record = p.record(3);
      record.pace = { ...record.pace!, damage: record.pace!.damage * BAND_TIMES * 2 };
      expect((await p.send(svc, record)).json).toMatchObject({ unverified: ['band'] });
      // Its clear still holds her chain: a fair tier 4 counts.
      expect((await p.climb(svc, 4)).json).not.toHaveProperty('unverified');
    });
  });

  describe('forks, imports and grandfathering', () => {
    test('a hero from before the waves: her older build\'s Terror runs are refused (HOR-3098), so her claim holds nothing the service has', async () => {
      const svc = service();
      // Her older build's runs (version 3), played before the waves.
      for (const tier of [1, 2, 3, 4, 5]) {
        const old = { ...amazonRun(), board: { kind: 'tier' as const, tier }, time: TIER_TIME, act: 2, replay: false, runId: `r_old_build_run_0000${tier}` };
        const r = await svc.post(old);
        // Never taken by a later service: 410, which the game drops (HOR-5781).
        expect(r.status).toBe(410);
        expect(r.json).toEqual({ error: 'gone', reasons: ['build'] });
      }
      expect((await board(svc, 5)).rows).toHaveLength(0);
      // The new build: her climb's five claimed, which the service holds nothing of: the tier after it is a gap.
      const save = tierSave();
      for (let tier = 1; tier <= 5; tier++) tierCleared(save, 'amazon', tier);
      const p = player(save);
      expect(syncClimb(save, 'amazon', T0)!.base.t).toBe(5);
      expect((await p.climb(svc, 6)).json).toMatchObject({ unverified: ['gap'] });
    });

    test('an old backup restored carries on from the head it held; a stranger claiming a deep tier does not', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 5; tier++) await p.climb(svc, tier);
      const backup = structuredClone(p.save);
      for (let tier = 6; tier <= 9; tier++) await p.climb(svc, tier);
      // The backup comes back (Safari's storage wiped, last week's code imported): her tiers 6-9 again, from its head.
      const restored = player(backup, undefined, p.now);
      for (let tier = 6; tier <= 7; tier++) expect((await restored.climb(svc, tier)).json).not.toHaveProperty('unverified');
      // A copy whose record starts nowhere the service knows, claiming tier 40 for the same player: held to her 9.
      const copy = tierSave();
      for (let tier = 1; tier <= 40; tier++) tierCleared(copy, 'amazon', tier);
      const stranger = player(copy);
      expect((await stranger.climb(svc, 41)).json).toMatchObject({ unverified: ['gap'] });
    });

    test('rollback: an older build clears tiers the record never saw, refused (HOR-3098); back on this build its claim holds only what the service has', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 3; tier++) await p.climb(svc, tier);
      const hero = p.save.climbs!.amazon!.hero;
      // The older build keeps the field as it is (meta.ts loadSave's rest) and sends version 3 runs for 4 and 5: from
      // before the waves, refused.
      for (const tier of [4, 5]) {
        tierCleared(p.save, 'amazon', tier);
        expect((await svc.post({ ...amazonRun(), board: { kind: 'tier', tier }, time: TIER_TIME, act: 2, replay: false, runId: `r_rolled_back_00000${tier}` })).status).toBe(410);
      }
      const back = syncClimb(p.save, 'amazon', T0 + 86_400_000)!;
      expect(back.hero).toBe(hero);
      expect(back.base.t).toBe(5);
      expect(back.steps).toEqual([]);
      // The service has her at 3: tier 6 is past it.
      expect((await p.climb(svc, 6)).json).toMatchObject({ unverified: ['gap'] });
    });

    test("Akara's restart or swap brings another hero: another id", async () => {
      const p = player();
      p.clear(1);
      const save = p.save;
      const first = save.climbs!.amazon!.hero;
      // An older build's restart: her clock is back near the start.
      save.heroes!.amazon!.kept!.time = 50;
      expect(syncClimb(save, 'amazon', T0)!.hero).not.toBe(first);
    });
  });

  describe('the save', () => {
    test('a stored save in the tiers from before the chain loads as it was, with her record made', () => {
      const save = tierSave();
      tierCleared(save, 'amazon', 1);
      tierCleared(save, 'amazon', 2);
      const stored = { ...loadSave('amazon'), terror: save.terror, heroes: save.heroes } as unknown as Save;
      delete stored.climbs;
      localStorage.setItem(SAVE_KEY, sealedJson(stored));
      const loaded = loadSave('amazon');
      expect(loaded.climbs!.amazon).toMatchObject({ base: { t: 2, c: 0, a: 0 }, steps: [], seen: 2 });
      const { climbs: _, ...rest } = loaded;
      const again = loadSave('amazon');
      const { climbs: __, ...restAgain } = again;
      expect(rest).toEqual(restAgain);
      expect(loaded.leaderboard?.edited).toBeUndefined();
    });

    test('a save is born only when it has nothing in it: one from before, with gold and tiers, never is', () => {
      localStorage.clear();
      const fresh = loadSave('amazon');
      expect(fresh.born).toBeGreaterThan(0);
      // 20261025.1 stamped such a save as it first loaded, older than everything in it (a player's, 25 Oct).
      const { born: _, ...older } = { ...fresh, gold: 120_000, terror: tierSave().terror, heroes: tierSave().heroes, freshStartOffered: true } as Save;
      localStorage.setItem(SAVE_KEY, sealedJson(older));
      expect(loadSave('amazon').born).toBeUndefined();
      localStorage.clear();
    });

    test('a damaged record only starts again: her id kept, the save untouched otherwise', () => {
      const save = tierSave();
      const climb = syncClimb(save, 'amazon', T0)!;
      const raw = { amazon: { ...structuredClone(climb), steps: [{ t: 1, c: 1, s: 1, a: 1, h: 'not-a-print' }] }, barbarian: 'junk' };
      const read = readClimbs(raw)!;
      expect(read.amazon!.hero).toBe(climb.hero);
      expect(read.amazon!.seen).toBe(-1);
      expect(read).not.toHaveProperty('barbarian');
      expect(readClimbs('nonsense')).toBeUndefined();
    });

    test('a save code carries her record and the save\'s birth; a damaged one is dropped, never the code', async () => {
      const p = player();
      for (let tier = 1; tier <= 3; tier++) p.clear(tier);
      const save = { ...loadSave('amazon'), terror: p.save.terror, heroes: p.save.heroes, climbs: p.save.climbs, born: 1_792_000_000 } as Save;
      const back = await readSaveCode(await saveCode(save));
      expect('save' in back && back.save.climbs).toEqual(p.save.climbs);
      expect('save' in back && back.save.born).toBe(1_792_000_000);
      const damaged = await readSaveCode(await saveCode({ ...save, climbs: { amazon: { junk: true } } } as unknown as Save));
      expect('save' in damaged && damaged.save.climbs).toBeUndefined();
    });
  });

  describe('the worst case: all 9,999 tiers with sending off', () => {
    // 9,999 clears played one by one: about 5.4 s alone on a 4-core cloud VM, past vitest's 5 s (HOR-8183).
    test('her record, the save, its code and the post stay small', { timeout: 30_000 }, async () => {
      const p = player();
      for (let tier = 1; tier <= 9999; tier++) p.clear(tier);
      const climb = p.save.climbs!.amazon!;
      expect(climb.steps).toHaveLength(CLIMB_STEPS);
      expect(climb.fold!.n).toBe(9999 - CLIMB_STEPS);
      const recordJson = JSON.stringify(p.record(9999));
      expect(JSON.stringify(climb).length).toBeLessThan(6_000);
      expect(recordJson.length).toBeLessThan(LIMITS.body / 4);
      expect('error' in validateRecord(JSON.parse(recordJson))).toBe(false);
      // Every class so far, in one save and its code.
      const save = { ...loadSave('amazon'), terror: p.save.terror, heroes: p.save.heroes, climbs: Object.fromEntries(['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'].map((c) => [c, climb])) } as Save;
      expect(JSON.stringify(save).length).toBeLessThan(60_000);
      expect((await saveCode(save)).length).toBeLessThan(MAX_CODE_LENGTH / 20);
      // And the service takes it, the chain whole from tier 0.
      const svc = service();
      expect((await p.send(svc, p.record(9999))).json).not.toHaveProperty('unverified');
    });
  });

  describe('the service keeps the chains', () => {
    const dirs: string[] = [];
    afterEach(() => {
      for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
    });

    test('restarted and compacted, a hero carries on from her head, and her furthest tier still caps a claim', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'lb-climb-'));
      dirs.push(dir);
      let svc = service(new FileStore(dir));
      const p = player();
      for (let tier = 1; tier <= 4; tier++) await p.climb(svc, tier);
      (svc.store as FileStore).close();
      // A restart reads the chain lines back; compaction rewrites them.
      const store = new FileStore(dir);
      expect(store.index.chains.size).toBe(1);
      store.compact();
      svc = service(store);
      expect((await p.climb(svc, 5)).json).not.toHaveProperty('unverified');
      store.close();
    });

    test("a player's removal takes her chains and tiers with her runs", async () => {
      const svc = service();
      const p = player();
      await p.climb(svc, 1);
      const index = svc.store.index as LeaderboardIndex;
      const ids = [...index.summaries()].map((s) => s.id);
      index.remove(ids);
      expect(svc.store.index.chains.size).toBe(0);
      expect(svc.store.index.chains.knowns()).toEqual([]);
    });
  });

  describe('the record as the service reads it', () => {
    test('an older record with a climb is refused; a climb out of shape is too', () => {
      const p = player();
      p.clear(1);
      const record = p.record(1);
      expect(validateRecord({ ...record, v: 3 })).toEqual({ error: 'climb' });
      expect(validateRecord({ ...record, climb: { ...record.climb, hero: '<b>' } })).toEqual({ error: 'climb' });
      const many = structuredClone(record.climb!) as ClimbRecord;
      many.steps = Array.from({ length: 70 }, () => many.steps[0]);
      rehash(many);
      expect(validateRecord({ ...record, climb: many })).toEqual({ error: 'climb' });
    });
  });

  describe("the smoke gate's returning players (tools/smoke-saves.ts)", () => {
    test('each loads as before: her record the only thing added, a damaged one changing nothing else', async () => {
      const { journeySaves } = await import('../tools/smoke-saves.ts');
      const load = async (j: { via: string; text: string; cls: string }) => {
        localStorage.clear();
        if (j.via === 'code') {
          const read = await readSaveCode(j.text);
          if (!('save' in read)) throw new Error(read.error);
          return read.save;
        }
        if (j.text) localStorage.setItem(SAVE_KEY, j.text);
        return loadSave(j.cls as 'amazon');
      };
      const strip = (save: Save) => {
        const { climbs: _, born: __, ...rest } = structuredClone(save);
        return rest;
      };
      for (const j of await journeySaves()) {
        const loaded = await load(j);
        if (j.via === 'code') continue;
        // The same save with a damaged record in it: the rest reads the same.
        const raw = j.text ? (JSON.parse(j.text) as Record<string, unknown>) : null;
        if (!raw) continue;
        const damaged = await load({ ...j, text: JSON.stringify({ ...raw, climbs: { [j.cls]: { hero: 'x', steps: 'no' } } }) });
        expect(strip(damaged), j.id).toEqual(strip(loaded));
        // Only the hero in the tiers has a record: her climb's tier claimed.
        if (j.id === 'terror') expect(loaded.climbs?.paladin?.base.t).toBe(12);
        else expect(loaded.climbs, j.id).toBeUndefined();
      }
    });
  });

  describe('save scumming: a save restored from before a death in a tier (the owner, 25 Oct)', () => {
    test('exported before a tier run, dead in it, the old code imported: its next run is restored, and so is its line', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 5; tier++) await p.climb(svc, tier);
      // The code exported before tier 6, as SAVES does.
      const code = await saveCode({ ...loadSave('amazon'), terror: p.save.terror, heroes: p.save.heroes, climbs: p.save.climbs } as Save);
      const answer = await p.die(svc, 6);
      expect(answer!.status).toBe(201);
      // The old code back: tier 6 again, the death undone.
      const read = await readSaveCode(code);
      if (!('save' in read)) throw new Error(read.error);
      const scum = player({ ...read.save, heroes: structuredClone(p.save.heroes) } as Save, undefined, p.now);
      scum.save.heroes!.amazon!.kept!.time = read.save.climbs!.amazon!.base.c + 10;
      expect((await scum.climb(svc, 6)).json).toMatchObject({ unverified: ['restored'] });
      expect((await scum.climb(svc, 7)).json).toMatchObject({ unverified: ['restored'] });
      const six = await board(svc, 6);
      expect(six.rows).toEqual([]);
      expect(six.unverified?.[0].why).toEqual(['restored']);
    });

    test('a death and the climb on from it: every run counts', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 3; tier++) await p.climb(svc, tier);
      await p.die(svc, 4);
      // The death confirmed: her record trimmed past it.
      expect(p.save.climbs!.amazon!.steps).toEqual([]);
      for (const tier of [3, 4, 5]) expect((await p.climb(svc, tier)).json).not.toHaveProperty('unverified');
      await p.die(svc, 6);
      await p.die(svc, 5);
      for (const tier of [5, 6]) expect((await p.climb(svc, tier)).json).not.toHaveProperty('unverified');
    });

    test("a run queued before the death, sent after it, still counts: it's the start of the death's chain", async () => {
      const svc = service();
      const p = player();
      await p.climb(svc, 1);
      p.clear(2);
      const queued = p.record(2);
      await p.die(svc, 3);
      expect((await p.send(svc, queued)).json).not.toHaveProperty('unverified');
      expect((await p.climb(svc, 3)).json).not.toHaveProperty('unverified');
    });

    // HOR-6816 (a player's Amazon, 5 Nov): a spree of fast clears backed the game's queue up (20 runs an hour), the
    // queue sent its oldest, and a death went at once ahead of the runs still waiting. Those came after it, `restored`.
    test.each([5, 30, 60])(
      'runs still queued behind a death sent at once never come out restored: %i clears queued (HOR-6816)',
      async (queuedCount) => {
        const svc = service();
        const p = player();
        for (let tier = 1; tier <= 5; tier++) await p.climb(svc, tier);
        const queued: RunRecord[] = [];
        for (let tier = 6; tier < 6 + queuedCount; tier++) {
          p.clear(tier);
          queued.push(p.record(tier));
        }
        // The queue sends its oldest few: their answers trim her record.
        const sentFirst = Math.min(5, queuedCount - 2);
        for (const record of queued.slice(0, sentFirst)) expect((await p.send(svc, record)).json).not.toHaveProperty('unverified');
        // She dies one tier on, the death sent at once, ahead of the rest.
        expect((await p.die(svc, 6 + queuedCount))!.status).toBe(201);
        for (const record of queued.slice(sentFirst)) expect((await p.send(svc, record)).json).not.toHaveProperty('unverified');
        expect((await p.climb(svc, 6 + queuedCount)).json).not.toHaveProperty('unverified');
      },
    );

    // HOR-6515 (a player's Paladin, 3 Nov): HOR-6214 refused every run for hours, each waiting in the game's queue for
    // the retry 6 hours on. Her deaths rode in each record (or went at once and were taken). Fixed, her runs went through
    // as she played, many of them, so the head each queued record starts from was gone by its retry: stored as claims,
    // each counted its deaths again on the chain's, and her own save, behind the count, was `restored` from then on.
    test.each([
      ['her deaths refused too, riding in each record', false],
      ['her deaths sent at once and taken', true],
    ])('runs refused for hours, then stored on the retry, never mark her own save restored: %s (HOR-6515)', async (_, online) => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 5; tier++) await p.climb(svc, tier);
      const late: RunRecord[] = [];
      for (let tier = 6; tier <= 12; tier++) {
        await p.die(svc, tier, online);
        p.clear(tier);
        late.push(p.record(tier));
      }
      for (let tier = 13; tier <= 40; tier++) expect((await p.climb(svc, tier)).json).not.toHaveProperty('unverified');
      for (const record of late) expect((await p.send(svc, record)).json).not.toHaveProperty('unverified');
      const chain = svc.store.index.chains.chainOf([...svc.store.index.chains.chains()][0][0])!;
      expect(chain.dm).toBe(7);
      for (let tier = 41; tier <= 43; tier++) expect((await p.climb(svc, tier)).json).not.toHaveProperty('unverified');
    });

    test('a copy whose head is long gone still counts the death it dies now: the other copy is restored (HOR-6515)', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 5; tier++) await p.climb(svc, tier);
      const copy = player(structuredClone(p.save), undefined, p.now);
      // The first copy climbs on, past the 16 heads kept: the other's head goes.
      for (let tier = 6; tier <= 30; tier++) await p.climb(svc, tier);
      const twin = player(copy.save, undefined, p.now);
      expect((await twin.die(svc, 6))!.status).toBe(201);
      const chain = svc.store.index.chains.chainOf([...svc.store.index.chains.chains()][0][0])!;
      expect(chain.dm).toBe(1);
      expect((await p.climb(svc, 31)).json).toMatchObject({ unverified: ['restored'] });
    });

    test('a death offline goes with the next run, which counts; one restored away before it reached the service is never told', async () => {
      const svc = service();
      const p = player();
      for (let tier = 1; tier <= 3; tier++) await p.climb(svc, tier);
      const before = structuredClone(p.save);
      await p.die(svc, 4, false);
      expect(p.save.climbs!.amazon!.steps.at(-1)).toMatchObject({ t: 4, x: 1 });
      expect((await p.climb(svc, 4)).json).not.toHaveProperty('unverified');
      // Another hero's save, restored before her offline death was ever sent: the service never heard of it.
      const q = player(tierSave(), 'p_offline_death_00001');
      for (let tier = 1; tier <= 3; tier++) await q.climb(svc, tier);
      const saved = structuredClone(q.save);
      await q.die(svc, 4, false);
      const scum = player(saved, 'p_offline_death_00001', q.now);
      expect((await scum.climb(svc, 4)).json).not.toHaveProperty('unverified');
      expect(before.climbs!.amazon!.steps).toEqual([]);
    });

    test('a death is folded with the clears, and the fold still counts it', async () => {
      const svc = service();
      const p = player();
      await p.climb(svc, 1);
      await p.die(svc, 2, false);
      for (let tier = 2; tier <= 60; tier++) p.clear(tier);
      expect(p.save.climbs!.amazon!.fold?.k).toBe(1);
      expect((await p.climb(svc, 61)).json).not.toHaveProperty('unverified');
      expect(svc.store.index.chains.chainOf([...svc.store.index.chains.chains()][0][0])!.dm).toBe(1);
    });

    test("a death's record must end on the death", async () => {
      const svc = service();
      const p = player();
      p.clear(1);
      const climb = climbRecord(p.save, 'amazon', 20_420, p.now)!;
      expect((await svc.post({ v: DEATH_WAVES, player: 'p_player_secret_00001', build: '20261024.1 · abcdef0', class: 'amazon', climb }, '/deaths')).json).toEqual({ error: 'climb' });
    });
  });
});
