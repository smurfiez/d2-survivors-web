// The owner's rules for the Terror waves' release (HOR-3067, 25 Oct), played through the real service (server/leaderboard.ts
// with its file store, the legit rules against releases and the real item tables, the climb walk and the chains) with
// records the game makes (leaderboard.ts makeRecord, climb.ts climbRecord) from saves the game keeps:
//  (A) no Terror run from a build before this release is taken, a difficulty's run from 20261025.1 still is;
//  (C) every legit run of the new build is taken and verified: a fresh climb, an old deep hero restarted at tier 1 in
//      her deep gear, fast clears, replays, a hero switch, Akara's re-draft, clears made offline or with SEND MY RUNS
//      off and carried by the next run, a device's clock ahead, behind and put right, a save moved to another device,
//      a save restored from before (unverified only when a death it undoes is the service's), and charms, set items,
//      a unique and a skill modifier worn and on.
// Needs public/d2/itemstats.json (the real tables), as tests/legitFuzz.test.ts.
import { simRandom } from '../src/game/simRandom.ts';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { climbCleared, climbConfirmed, climbLost, climbRecord } from '../src/game/climb.ts';
import { makeSetItem, makeUnique, rollBase, uniqueList, type EquipSlot, type Item } from '../src/game/items.ts';
import { CHARMS, settle } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { makeRecord, type RecordInput } from '../src/game/leaderboard.ts';
import { bankHero, keepRedraft, keptHero, loadSave, readSaveCode, redraftBuild, resetHero, restartHero, restartTiers, saveCode, swapRetired, type Save } from '../src/game/meta.ts';
import { redraftWritten } from '../src/game/resume.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { beginReplay, openTerror, replayCleared, rollOffers, terrorOf, tierCleared, tierLost } from '../src/game/terror.ts';
import { applyRedraft, redraftChoices, redraftRoom } from '../src/game/upgrades.ts';
import type { BoardResponse, PlayerResponse, PostResponse, StatsResponse, TiersResponse } from '../src/leaderboard/api.ts';
import { Chains, itemsLatest, throughOf } from '../src/leaderboard/chains.ts';
import { addStep, claim, CLIMB_STEPS, CORRECTION, walk, type Climb, type ClimbRecord } from '../src/leaderboard/climb.ts';
import type { Release } from '../src/leaderboard/legit.ts';
import { DEATH_WAVES, RECORD_VERSION, type RunRecord } from '../src/leaderboard/record.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { leaderboardHandler, type LbRequest } from '../server/leaderboard.ts';
import { FileStore } from '../server/leaderboardStore.ts';
import { amazonRun, amazonRunV1 } from './leaderboardFixture.ts';
import { seedRandom } from './random.ts';
import { bankAt, fakeHost, idAt, modsOf } from './tierHeroes.ts';

const REAL_TABLES = 'public/d2/itemstats.json';
const describeReal = describe.skipIf(!existsSync(REAL_TABLES));
const DAY = 86_400_000;
/** The release day of the waves' build, and the service's clock as the tests start. */
const T0 = Date.parse('2026-10-26T12:00:00Z');
const NEW_BUILD = '20261026.1 ·0a1b2c3d';
const OLD_BUILD = '20261025.1 ·7dfb6e0c';
const RELEASES: Release[] = [
  { id: '20261026.1', date: '2026-10-26', line: NEW_BUILD },
  { id: '20261025.1', date: '2026-10-25', line: OLD_BUILD },
  { id: '20261024.2', date: '2026-10-24' },
  { id: '20261024.1', date: '2026-10-24' },
];

let tables: ItemStatData | null = null;
beforeAll(() => {
  if (!existsSync(REAL_TABLES)) return;
  tables = JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData;
  useItemStats(tables);
});
afterAll(() => useItemStats(null));
beforeEach(() => {
  localStorage.clear();
  // The game's rolls, each from a seed of its own, as the game makes them (tests/setup.ts turns them off elsewhere).
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
});

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function body(text: string): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}

/** The real service on a file store of its own: its clock the test's, the releases and the real tables its site's. */
function service() {
  const dir = mkdtempSync(join(tmpdir(), 'd2s-lb-waves-'));
  dirs.push(dir);
  const store = new FileStore(dir);
  const clock = { now: T0 };
  const logs: string[] = [];
  const handle = leaderboardHandler({ origins: ['https://d2survivors.example'], acceptDev: false }, { store, now: () => clock.now, log: (l) => logs.push(l), site: () => ({ releases: RELEASES, tables: tables as unknown as ItemTables }) });
  let n = 0;
  const post = async (record: unknown, path = '/runs') => {
    const r = await handle({
      method: 'POST',
      url: `/api/leaderboard${path}`,
      address: `203.0.113.${++n % 250}`,
      headers: { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin' },
      body: body(JSON.stringify(record)),
    } satisfies LbRequest);
    return { status: r.status, json: JSON.parse(r.body) as Partial<Extract<PostResponse, { ok: true }>> & { error?: string; reasons?: string[] } };
  };
  const get = async <T,>(url: string) => JSON.parse((await handle({ method: 'GET', url: `/api/leaderboard${url}`, address: `198.51.100.${++n % 250}`, headers: {}, body: body('') })).body) as T;
  return { dir, store, clock, logs, post, get };
}
type Service = ReturnType<typeof service>;

const iso = (ms: number) => new Date(ms).toISOString();

/** Gear for `cls` at price level `level` (where it dropped: a tier's 105 + 8 per tier), made at `madeAt` on her device. */
function gearFor(cls: ClassName, level: number, madeAt: number): { equipped: Partial<Record<EquipSlot, Item>>; charms: Item[] } {
  const unique = uniqueList().find((u) => u.type === 'ring')!;
  const set = SET_ITEMS.find((s) => s.base === 'Amulet')!;
  const equipped: Partial<Record<EquipSlot, Item>> = {
    ring1: rollBase('Ring', 'rare', level, 99, cls),
    ring2: makeUnique(unique, level, 99),
    amulet: makeSetItem(set, level, 99),
  };
  const charms = settle([rollBase('Small Charm', 'magic', level, 99, cls), rollBase('Grand Charm', 'magic', level, 99, cls)], CHARMS).placements.map((p) => p.item);
  let n = 0;
  for (const item of [...Object.values(equipped), ...charms]) item!.id = idAt(madeAt, ++n);
  return { equipped, charms };
}

let runs = 0;

/**
 * A player in the tiers: her save (one class's hero), the service's clock and her device's (`skew` past it), her world
 * clock, and the runs she makes and sends as the game does.
 */
class Player {
  readonly save: Save;
  readonly cls: ClassName;
  readonly id: string;
  clock: number;
  skew = 0;
  imported = false;
  constructor(save: Save, cls: ClassName, id: string) {
    this.save = save;
    this.cls = cls;
    this.id = id;
    this.clock = keptHero(save, cls)!.time;
  }

  get device() {
    return this.svc.clock.now + this.skew;
  }
  svc!: Service;

  /** Clears `tier` in `seconds` (a replay's, `replay`), as the game's bossFell does: the ladder, the bank, the climb. */
  clear(tier: number, seconds = 400, replay = false) {
    this.svc.clock.now += (seconds + 40) * 1000;
    this.clock += seconds + 20;
    if (replay) {
      expect(beginReplay(this.save, this.cls, tier)).not.toBeNull();
      replayCleared(this.save, this.cls);
    } else tierCleared(this.save, this.cls, tier, simRandom, seconds);
    keptHero(this.save, this.cls)!.time = this.clock;
    climbCleared(this.save, this.cls, { tier, clock: this.clock, time: seconds, ...(replay && { replay: true }) }, this.device);
  }

  /** The run's record as makeRecord makes it at its boss's fall. */
  record(board: RunRecord['board'], seconds: number, extra: { replay?: boolean } = {}): RunRecord {
    const hero = keptHero(this.save, this.cls)!;
    const climb = climbRecord(this.save, this.cls, this.clock, this.device);
    const input: RecordInput = {
      runId: `r_waves_${String(++runs).padStart(10, '0')}`,
      player: this.id,
      name: 'Waver',
      build: NEW_BUILD,
      platform: 'web',
      lang: 'en',
      endedAt: iso(this.device),
      board,
      time: seconds,
      continued: true,
      ...(board.kind === 'tier' && { act: 2, replay: !!extra.replay, affixes: [] }),
      cls: this.cls,
      level: hero.run.level,
      xp: 0,
      glow: false,
      hero: { ...hero.build, slots: hero.build.slots ?? 10 } as unknown as RecordInput['hero'],
      mods: modsOf(hero.build),
      equipped: (this.save.equippedByClass[this.cls] ?? {}) as RecordInput['equipped'],
      charms: this.save.charmsByClass?.[this.cls] ?? [],
      ranks: this.save.ranks,
      tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      stats: [],
      numbers: { life: 3000, strength: 100, dexterity: 100, vitality: 300, energy: 50, fireResist: 75, coldResist: 75, lightningResist: 75, poisonResist: 75, magicFind: 100 },
      pace: { kills: Math.round(seconds * 12), seconds, damage: seconds * 2e6, damageSeconds: seconds },
      imported: this.imported,
      ...(climb && { climb }),
    };
    return makeRecord(input);
  }

  /** Sent, and the answer's head handed to the save as leaderboardSend.ts does. */
  async send(record: RunRecord) {
    const answer = await this.svc.post(record);
    if (answer.json.climb && record.climb) climbConfirmed(this.save, { hero: record.climb.hero, through: throughOf(record.climb), ...answer.json.climb });
    return answer;
  }

  /** Clears `tier` and sends its run at once: the service's answer. */
  async climb(tier: number, seconds = 400) {
    this.clear(tier, seconds);
    return this.send(this.record({ kind: 'tier', tier }, seconds));
  }

  /** Dies in `tier` after `seconds`, the death sent at once (Game.ts climbDeath). */
  async die(tier: number, seconds = 200) {
    this.svc.clock.now += (seconds + 30) * 1000;
    this.clock += seconds;
    tierLost(this.save, this.cls);
    keptHero(this.save, this.cls)!.time = this.clock;
    climbLost(this.save, this.cls, { tier, clock: this.clock, time: seconds }, this.device);
    const climb = climbRecord(this.save, this.cls, this.clock, this.device)!;
    const answer = await this.svc.post({ v: DEATH_WAVES, player: this.id, build: NEW_BUILD, class: this.cls, climb }, '/deaths');
    if (answer.json.climb) climbConfirmed(this.save, { hero: climb.hero, through: throughOf(climb as ClimbRecord), ...answer.json.climb });
    return answer;
  }
}

/** A new save of this build with `cls`'s hero at level 90 in the tiers, wearing gear from tier `deep`'s price level. */
function freshPlayer(svc: Service, cls: ClassName = 'sorceress', id = `p_waves_${cls}_000000001`, deep = 1) {
  seedRandom(cls.length * 7);
  const save = loadSave(cls);
  const hero = bankAt(cls, 90, 30_000);
  bankHero(save, hero);
  save.unlocked = { ...save.unlocked, [cls]: 'hell' };
  openTerror(save, cls);
  const { equipped, charms } = gearFor(cls, 105 + 8 * deep, svc.clock.now - 2 * DAY);
  save.equippedByClass = { ...save.equippedByClass, [cls]: equipped };
  save.charmsByClass = { ...save.charmsByClass, [cls]: charms };
  const p = new Player(save, cls, id);
  p.svc = svc;
  return p;
}

const verified = (answer: { status: number; json: { unverified?: string[]; error?: string; reasons?: string[] } }) => ({ status: answer.status, unverified: answer.json.unverified ?? [], refused: answer.json.reasons ?? answer.json.error ?? null });
const OK = { status: 201, unverified: [], refused: null };

describeReal('(C) every legit run of the waves build is taken and verified', () => {
  test('a fresh hero climbing tiers 1 to 10, and the boards, the tiers, her page and the statistics read back', async () => {
    const svc = service();
    const p = freshPlayer(svc);
    for (let tier = 1; tier <= 10; tier++) expect([tier, verified(await p.climb(tier))]).toEqual([tier, OK]);
    const tiers = await svc.get<TiersResponse>('/tiers');
    expect(tiers.tiers.map((t) => t.tier).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const board = await svc.get<BoardResponse>('/boards/tier-10');
    expect(board.rows).toHaveLength(1);
    expect(board.unverified ?? []).toEqual([]);
    const player = await svc.get<PlayerResponse>(`/players/${board.rows[0].player}`);
    expect(player.runs).toHaveLength(10);
    const stats = await svc.get<StatsResponse>('/stats');
    expect(stats.totals.runs).toBe(10);
    // The record she sent wore charms, a set item, a unique and a skill modifier on.
    const run = board.rows[0];
    const stored = await svc.get<RunRecord>(`/runs/${run.id}`);
    expect(stored.hero.charms).toHaveLength(2);
    expect(stored.hero.gear.map((g) => g.item.r).sort()).toEqual(['r', 's', 'u']);
    expect(stored.hero.skills.some((s) => s.mod)).toBe(true);
  });

  test('an old deep hero restarted at tier 1, wearing tier 89 gear: tiers 1, 2 and 3 verified', async () => {
    const svc = service();
    seedRandom(5);
    // Her save as 20261025.1 kept it: the ladder at tier 90, her climb record of the old tiers, her gear from tier 89.
    const save = { ...loadSave('necromancer') } as Save;
    delete save.wavesRestart;
    bankHero(save, bankAt('necromancer', 95, 600));
    save.unlocked = { necromancer: 'hell' };
    save.terror = { necromancer: { open: 90, best: 89, cleared: 89, offers: rollOffers(90) } };
    const { equipped, charms } = gearFor('necromancer', 105 + 8 * 89, T0 - 3 * DAY);
    save.equippedByClass = { necromancer: equipped };
    save.charmsByClass = { necromancer: charms };
    expect(restartTiers(save)).toBe(true);
    expect(save.wavesRestart).toEqual({ deep: 89 });
    const p = new Player(save, 'necromancer', 'p_waves_deep_0000000001');
    p.svc = svc;
    for (let tier = 1; tier <= 3; tier++) expect([tier, verified(await p.climb(tier))]).toEqual([tier, OK]);
  });

  test('fast clears open up to three tiers, and the next one after them is verified', async () => {
    const svc = service();
    const p = freshPlayer(svc, 'amazon');
    // 3:29.6 floors to 3:29: three tiers, on the screen, the ladder and the service alike.
    expect(verified(await p.climb(1, 209.6))).toEqual(OK);
    expect(terrorOf(p.save, 'amazon')?.open).toBe(4);
    expect(verified(await p.climb(4, 280))).toEqual(OK);
    expect(terrorOf(p.save, 'amazon')?.open).toBe(6);
    expect(verified(await p.climb(6, 500))).toEqual(OK);
    expect(verified(await p.climb(7, 99))).toEqual(OK);
    expect(terrorOf(p.save, 'amazon')?.open).toBe(10);
    expect(verified(await p.climb(10))).toEqual(OK);
  });

  test('replays: a cleared tier played again counts, and the climb goes on past it', async () => {
    const svc = service();
    const p = freshPlayer(svc, 'paladin');
    for (let tier = 1; tier <= 5; tier++) await p.climb(tier);
    p.clear(3, 150, true);
    expect(verified(await p.send(p.record({ kind: 'tier', tier: 3 }, 150, { replay: true })))).toEqual(OK);
    // A replay's fast clear opens nothing: the climb goes on at tier 6.
    expect(terrorOf(p.save, 'paladin')?.open).toBe(6);
    expect(verified(await p.climb(6))).toEqual(OK);
  });

  test('a hero switch: two classes of one save climbing in turns, then Akara swapping a retired hero back in', async () => {
    const svc = service();
    const sorc = freshPlayer(svc, 'sorceress', 'p_waves_switch_00000001');
    bankHero(sorc.save, bankAt('necromancer', 90, 40_000));
    sorc.save.unlocked = { ...sorc.save.unlocked, necromancer: 'hell' };
    openTerror(sorc.save, 'necromancer');
    const necro = new Player(sorc.save, 'necromancer', sorc.id);
    necro.svc = svc;
    for (let tier = 1; tier <= 4; tier++) {
      expect(verified(await sorc.climb(tier))).toEqual(OK);
      expect(verified(await necro.climb(tier))).toEqual(OK);
    }
    // Akara restarts the Sorceress (her level-90 self retired at tier 4), then swaps her back in.
    sorc.save.baalSlain = { ...sorc.save.baalSlain, sorceress: 'hell' };
    expect(restartHero(sorc.save, 'sorceress')).toBe(true);
    expect(swapRetired(sorc.save, 'sorceress', 0)).toBe(true);
    expect(terrorOf(sorc.save, 'sorceress')?.open).toBe(5);
    sorc.clock = keptHero(sorc.save, 'sorceress')!.time;
    expect(verified(await sorc.climb(5))).toEqual(OK);
    expect(verified(await necro.climb(5))).toEqual(OK);
  });

  test("Akara's re-draft between clears: her next tiers are verified", async () => {
    const svc = service();
    const p = freshPlayer(svc, 'barbarian');
    for (let tier = 1; tier <= 3; tier++) await p.climb(tier);
    p.save.gold = 100_000;
    expect(resetHero(p.save, 'barbarian')).not.toBeNull();
    const hero = keptHero(p.save, 'barbarian')!;
    const build = redraftBuild(p.save, kitFor('barbarian')!, hero, 'hell');
    const world = fakeHost('barbarian').world;
    let owed = hero.run.redraft ?? 0;
    for (let hand = 0; owed > 0 && redraftRoom(build) > 0 && hand < 400; hand++) {
      const choices = redraftChoices(build, owed, 'hell');
      if (!choices.length) break;
      owed -= applyRedraft(build, world, choices[0].choice, choices[0].levels).placed;
    }
    keepRedraft(p.save, 'barbarian', redraftWritten(hero, build, owed));
    for (let tier = 4; tier <= 6; tier++) expect([tier, verified(await p.climb(tier))]).toEqual([tier, OK]);
  });

  test('clears made offline, or with SEND MY RUNS off, go with the next run, then the held runs are sent in order', async () => {
    const svc = service();
    const p = freshPlayer(svc, 'druid');
    await p.climb(1);
    const held: RunRecord[] = [];
    for (let tier = 2; tier <= 6; tier++) {
      p.clear(tier);
      held.push(p.record({ kind: 'tier', tier }, 400));
    }
    // Back on: the queue sends them oldest first, five at a time, each verified from the head it was made from.
    for (const record of held) expect(verified(await p.send(record))).toEqual(OK);
    expect(verified(await p.climb(7))).toEqual(OK);
    // Only the last one sent, the others lost from the queue: it carries every clear.
    p.clear(8);
    p.clear(9);
    expect(verified(await p.send(p.record({ kind: 'tier', tier: 9 }, 400)))).toEqual(OK);
  });

  test("a device's clock days ahead, put right, set behind and put right again: every run verified, its items too", async () => {
    const svc = service();
    const p = freshPlayer(svc, 'assassin');
    await p.climb(1);
    // Five days ahead: her clears and the items she finds then are dated so.
    p.skew = 5 * DAY;
    expect(verified(await p.climb(2))).toEqual(OK);
    const ahead = gearFor('assassin', 105 + 8 * 2, p.device);
    p.save.equippedByClass.assassin = ahead.equipped;
    expect(verified(await p.climb(3))).toEqual(OK);
    // Put right: her next clear's date goes back five days, and she still wears what she found while it ran ahead.
    p.skew = 0;
    expect(verified(await p.climb(4))).toEqual(OK);
    expect(verified(await p.climb(5))).toEqual(OK);
    // Three days behind, then put right.
    p.skew = -3 * DAY;
    expect(verified(await p.climb(6))).toEqual(OK);
    p.save.equippedByClass.assassin = gearFor('assassin', 105 + 8 * 6, svc.clock.now).equipped;
    expect(verified(await p.climb(7))).toEqual(OK);
    p.skew = 0;
    expect(verified(await p.climb(8))).toEqual(OK);
    // Ahead and put right between two clears that go in one record (offline): the record walks.
    p.skew = 2 * DAY;
    p.clear(9);
    p.skew = 0;
    p.clear(10);
    expect(verified(await p.send(p.record({ kind: 'tier', tier: 10 }, 400)))).toEqual(OK);
  });

  test('a save moved to another device by its code: the climb goes on there, verified', async () => {
    const svc = service();
    const p = freshPlayer(svc, 'sorceress', 'p_waves_moved_00000001');
    for (let tier = 1; tier <= 3; tier++) await p.climb(tier);
    const code = await saveCode(p.save);
    localStorage.clear();
    const read = (await readSaveCode(code)) as { save: Save };
    expect(read.save.wavesRestart).toBeDefined();
    const moved = new Player(read.save, 'sorceress', p.id);
    moved.svc = svc;
    moved.imported = true;
    // That device's clock is two hours behind.
    moved.skew = -2 * 3600_000;
    for (let tier = 4; tier <= 6; tier++) expect([tier, verified(await moved.climb(tier))]).toEqual([tier, OK]);
  });

  test('a save restored from before: verified, unless it undoes a death the service holds (restored)', async () => {
    const svc = service();
    const p = freshPlayer(svc, 'amazon', 'p_waves_restore_000001');
    for (let tier = 1; tier <= 3; tier++) await p.climb(tier);
    const before = await saveCode(p.save);
    // No death since: two more clears, then the old code back, and her climb goes on from it.
    await p.climb(4);
    await p.climb(5);
    let read = (await readSaveCode(before)) as { save: Save };
    let back = new Player(read.save, 'amazon', p.id);
    back.svc = svc;
    back.imported = true;
    expect(verified(await back.climb(4))).toEqual(OK);
    // A death in tier 5, sent at once, then a code from before it: its next run is `restored`.
    const beforeDeath = await saveCode(back.save);
    expect((await back.die(5)).status).toBe(201);
    read = (await readSaveCode(beforeDeath)) as { save: Save };
    back = new Player(read.save, 'amazon', p.id);
    back.svc = svc;
    back.imported = true;
    const scummed = verified(await back.climb(5));
    expect(scummed.status).toBe(201);
    expect(scummed.unverified).toContain('restored');
  });
});

describeReal('(A) no Terror run from a build before the waves', () => {
  test('tier runs of record versions 4, 3, 2 and 1 are refused as build; a Hell run of version 4 is gone (HOR-5970), its climb not walked', async () => {
    const svc = service();
    const p = freshPlayer(svc, 'sorceress', 'p_waves_oldbuild_00001');
    p.clear(1);
    const fresh = p.record({ kind: 'tier', tier: 1 }, 400);
    const v4 = { ...fresh, v: 4, build: OLD_BUILD, runId: 'r_waves_old_v4_000001', pace: { ...fresh.pace!, sources: undefined } };
    // Never taken by a later service: 410, which the game drops (HOR-5781).
    expect(await svc.post(JSON.parse(JSON.stringify(v4)))).toMatchObject({ status: 410, json: { error: 'gone', reasons: ['build'] } });
    const v3 = amazonRun({ v: 3, build: OLD_BUILD, board: { kind: 'tier', tier: 5 }, time: 400, act: 2, replay: false, affixes: [], runId: 'r_waves_old_v3_000001', endedAt: iso(T0) });
    expect((await svc.post(v3)).json.reasons).toContain('build');
    const v2 = { ...amazonRun({ build: '20261024.2', board: { kind: 'tier', tier: 5 }, time: 400, act: 2, replay: false, affixes: [], runId: 'r_waves_old_v2_000001', endedAt: iso(T0) }), v: 2 };
    expect((await svc.post(v2)).json.reasons).toContain('build');
    const v1 = { ...amazonRunV1(), build: '20261024.1', board: { kind: 'tier', tier: 5 }, time: 400, act: 2, replay: false, affixes: [], runId: 'r_waves_old_v1_000001', endedAt: iso(T0) };
    expect((await svc.post(v1)).json.reasons).toContain('build');
    // A Hell run from 20261025.1, its climb record with it: no board takes it since the boards are Terror's alone
    // (HOR-5970), and no chain moves.
    const hell = p.record({ kind: 'difficulty', difficulty: 'hell' }, 1900);
    const hellV4 = { ...hell, v: 4, build: OLD_BUILD, runId: 'r_waves_old_hell_0001', pace: { ...hell.pace!, sources: undefined } };
    const taken = await svc.post(JSON.parse(JSON.stringify(hellV4)));
    expect(taken).toMatchObject({ status: 410, json: { error: 'gone', reasons: ['board'] } });
    expect(svc.store.index.chains.size).toBe(0);
    // A death from 20261025.1 (version 1) walks no chain either.
    p.clock += 100;
    keptHero(p.save, 'sorceress')!.time = p.clock;
    climbLost(p.save, 'sorceress', { tier: 2, clock: p.clock, time: 100 }, p.device);
    const dead = climbRecord(p.save, 'sorceress', p.clock, p.device)!;
    expect(dead.steps.at(-1)?.x).toBe(1);
    expect(await svc.post({ v: 1, player: p.id, build: OLD_BUILD, class: 'sorceress', climb: dead }, '/deaths')).toMatchObject({ status: 400, json: { error: 'build' } });
    expect(svc.store.index.chains.size).toBe(0);
    // The new build's own run of the same clear is taken and verified.
    expect(verified(await p.send(fresh))).toEqual(OK);
    expect(fresh.v).toBe(RECORD_VERSION);
  });
});

describe("the walk and the chains, on their own (HOR-3067's review, findings 8 and 9)", () => {
  const hero = 'AAAAAAAAAAAAAAAAAAAAAA';
  const at = (n: number) => 1_790_000_000 + n;

  test('a head holds at least her furthest verified tier: a run restored after the head was made moves her on', () => {
    const chains = new Chains();
    const climb: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
    for (let tier = 1; tier <= 4; tier++) addStep(climb, { t: tier, c: tier * 500, s: 400, a: at(tier * 500) });
    const walked = walk(chains.from('k', 'p', 'amazon', climb.base), climb);
    chains.set('k', 'p', 'amazon', { h: walked.end.h, t: walked.end.reach, c: walked.end.c, a: walked.end.a, dn: 0 }, walked.passed);
    // Her tier 5 run, unverified as it came, restored by the old service's re-check: the store learns it, the head stays at 4.
    chains.learn('p', 'amazon', 5);
    const next: Climb = { hero, base: { h: walked.end.h, t: 4, c: walked.end.c, a: walked.end.a, n: 4 }, steps: [] };
    addStep(next, { t: 6, c: 3500, s: 400, a: at(3500) });
    const from = chains.from('k', 'p', 'amazon', next.base);
    expect(from.reach).toBe(5);
    expect([...walk(from, next).why]).toEqual([]);
  });

  test('a date set back past the leeway is a clock put right: it walks, and the dates go on from it', () => {
    const climb: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
    addStep(climb, { t: 1, c: 500, s: 400, a: at(5 * 86_400) });
    addStep(climb, { t: 2, c: 1000, s: 400, a: at(5 * 86_400 + 500) });
    addStep(climb, { t: 3, c: 1500, s: 400, a: at(500) });
    addStep(climb, { t: 4, c: 2000, s: 400, a: at(1000) });
    expect([...walk({ reach: 0, c: 0, a: 0, h: climb.base.h, dn: 0 }, climb).why]).toEqual([]);
    // Two clears closer together than a tier takes, her clock grown as it should: a clock put right too (HOR-6013).
    addStep(climb, { t: 5, c: 2500, s: 400, a: at(1010) });
    expect([...walk({ reach: 0, c: 0, a: 0, h: climb.base.h, dn: 0 }, climb).why]).toEqual([]);
    // Short by more than CORRECTION (a clear of an older build with no time limit): still `date`.
    addStep(climb, { t: 6, c: 4100, s: 1500, a: at(1040) });
    expect([...walk({ reach: 0, c: 0, a: 0, h: climb.base.h, dn: 0 }, climb).why]).toEqual(['date']);
  });

  // HOR-6013: a device's clock a few minutes fast resynced between two clears lands the next one's date short of its
  // floor (the last date and 90% of its tier's time), not before the last. Read as a clock put right while her world
  // clock grew as it should and the shortfall is within CORRECTION (15 minutes); past it, `date` even so.
  test('a clock put right mid-session: 59 s and 5 minutes back walk and the dates go on; 20 minutes short is still `date`', () => {
    const from = (climb: Climb) => ({ reach: 0, c: 0, a: 0, h: climb.base.h, dn: 0 });
    const twoClears = (back: number, s = 400) => {
      const climb: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
      addStep(climb, { t: 1, c: 500, s: 400, a: at(500) });
      // The second clear s + 20 s of play later on the world clock, its date `back` seconds less on the device's.
      addStep(climb, { t: 2, c: 500 + s + 20, s, a: at(500 + s + 20 - back) });
      return climb;
    };
    // 59 s: within the leeway (SKEW), as before.
    expect([...walk(from(twoClears(59)), twoClears(59)).why]).toEqual([]);
    // 5 minutes: short of the floor by 220 s, `date` before HOR-6013; a clock put right now.
    const five = twoClears(300);
    expect([...walk(from(five), five).why]).toEqual([]);
    expect(walk(from(five), five).end.reach).toBe(2);
    // The dates go on from it: the next clear a tier later walks.
    addStep(five, { t: 3, c: 1400, s: 400, a: at(500 + 420 - 300 + 450) });
    expect([...walk(from(five), five).why]).toEqual([]);
    // 20 minutes short (a long clear of a build with no time limit: its floor 1,290 s on, its date 1,430 s back, still
    // after the last), its clock grown even so: past CORRECTION, `date`.
    const twenty = twoClears(1430, 1500);
    expect(walk(from(twenty), twenty).why.has('date')).toBe(true);
    // Short within CORRECTION but her world clock not grown: `clock`, and `date` too, as before.
    const unclocked: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
    addStep(unclocked, { t: 1, c: 500, s: 400, a: at(500) });
    addStep(unclocked, { t: 2, c: 600, s: 400, a: at(620) });
    expect([...walk(from(unclocked), unclocked).why].sort()).toEqual(['clock', 'date']);
    expect(CORRECTION).toBe(15 * 60);
  });

  test('a fold with the clock put right inside it walks; one whose clears came too fast walks too since HOR-6013, each a correction, its clock grown', () => {
    const climb: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
    for (let tier = 1; tier <= CLIMB_STEPS + 20; tier++) addStep(climb, { t: tier, c: tier * 500, s: 400, a: at(tier * 500 - (tier > 10 ? 3 * 86_400 : 0) + 3 * 86_400) });
    expect(climb.fold?.j).toBe(1);
    expect(climb.fold!.b - climb.fold!.a).toBe((climb.fold!.n - 2) * 500);
    const from = { reach: 0, c: 0, a: 0, h: climb.base.h, dn: 0 };
    expect([...walk(from, climb).why]).toEqual([]);
    expect(walk(from, climb).end.reach).toBe(CLIMB_STEPS + 20);
    const fast: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
    for (let tier = 1; tier <= CLIMB_STEPS + 20; tier++) addStep(fast, { t: tier, c: tier * 500, s: 400, a: at(tier * 10) });
    expect(walk(from, fast).why.has('date')).toBe(false);
    expect(fast.fold!.j).toBe(fast.fold!.n - 1);
    // One whose clock didn't grow is still held, by `clock`.
    const slow: Climb = { hero, base: claim(hero, 0, 0), steps: [] };
    for (let tier = 1; tier <= CLIMB_STEPS + 20; tier++) addStep(slow, { t: tier, c: tier * 100, s: 400, a: at(tier * 10) });
    expect(walk(from, slow).why.has('clock')).toBe(true);
  });

  test("an item found while the device's clock ran ahead fits once it's put right: the service remembers her latest date", () => {
    const chains = new Chains();
    chains.set('k', 'p', 'amazon', { h: '0123456789abcdef', t: 3, c: 1500, a: at(5 * 86_400), dn: 0 }, undefined, at(5 * 86_400));
    expect(chains.chainOf('k')?.ad).toBe(at(5 * 86_400));
    const record = { endedAt: iso(at(2000) * 1000) } as RunRecord;
    // The item dated four days past the run's end: past a day, but no later than her device has shown.
    expect(itemsLatest(record, undefined, chains.chainOf('k')!.ad!, at(2100) * 1000)).toBe(at(5 * 86_400));
    expect(itemsLatest(record, undefined, 0, at(2100) * 1000)).toBe(at(2100));
  });
});
