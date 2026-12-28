// Legit lives (HOR-4831): no change to the game or the service refuses a legit player's run, or sends it to the
// unverified list. Saves played as players play them, seeded: heroes of two classes climbing the tiers in turns, finding
// items where they clear and passing them through the shared stash, dying (in Hardcore, for good), Akara restarting
// one, the device's clock ahead and put right, SEND MY RUNS off and on, on the website and in the desktop app. Their runs
// leave by the game's own sending (leaderboardSend.ts queueRun and flushRuns, hcLife.ts's calls, the desktop app's
// asarIntegrity.ts runToSend) and reach the real service (server/leaderboard.ts on a file store, the real item tables)
// as Game.ts sends them; its answers come back through the game's listeners. Every answer must take the run whole:
// HOR-4730's dead hero's finds read as impossible, HOR-3095's items from before an update and HOR-4673's lost
// check-ins were each found by players first. Each tier sends its checkpoints on the game's schedule (HOR-5971, checks.ts checkDue),
// the first arming the service, so every clear is held to them: none may come back `unseen`, 410 or 422 (the old
// service's handler, server/leaderboard.ts, retired on the VPS on 19 Dec 2026, plays them). Needs public/d2/itemstats.json (the real tables), as tests/wavesLeaderboard.test.ts.
import { simRandom } from '../src/game/simRandom.ts';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { climbCleared, climbConfirmed, climbLost, climbRecord } from '../src/game/climb.ts';
import { deathSeams, fallenOf, hardcoreDeath } from '../src/game/hardcoreDeath.ts';
import { installHcLife, lifeAct, lifeCall, lifeCallsWaiting, lifeCheckIn, lifeConfirmed, lifeEnd, lifeRecord, resetHcLife, sendAct, sendCheckIn } from './oldBuild/hcLife.ts';
import { priceLevel, rollBase, type EquipSlot, type Item } from '../src/game/items.ts';
import { forgeable } from '../src/game/forge.ts';
import { lookForge, sendForge, takeForge } from './oldBuild/forgeSend.ts';
import { anvilView } from '../src/game/forgeView.ts';
import type { ForgeAct, ForgeState } from '../src/leaderboard/forge.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { makeRecord } from '../src/game/leaderboard.ts';
import { flushRuns, holdHcRunsWhile, holdRuns, lbRequest, onClimbConfirmed, onLifeConfirmed, playerId, queueRun, sendCheck, sendDeath } from './oldBuild/leaderboardSend.ts';
import { bankHero, canRestart, heroOf, keptHero, loadSave, restartHero, writeSave, type Save } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { openTerror, terrorOf, tierCleared, tierLost } from '../src/game/terror.ts';
import { API_BASE } from '../src/leaderboard/api.ts';
import { checkDue } from '../src/leaderboard/checks.ts';
import { heroKey } from '../src/leaderboard/climb.ts';
import type { Release } from '../src/leaderboard/legit.ts';
import { DEATH_WAVES } from '../src/leaderboard/record.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { runToSend } from './oldBuild/asar.ts';
import { leaderboardHandler } from '../server/leaderboard.ts';
import { FileStore } from '../server/leaderboardStore.ts';
import { seedRandom } from './random.ts';
import { bankAt, idAt, modsOf } from './tierHeroes.ts';

const REAL_TABLES = 'public/d2/itemstats.json';
const describeReal = describe.skipIf(!existsSync(REAL_TABLES));
const DAY = 86_400_000;
/** The service's clock as a life starts: past HOR-4673's grace, where an unseen check-in unranks a Hardcore hero. */
const T0 = Date.parse('2026-11-20T12:00:00Z');
const BUILD = '20261119.1 ·0a1b2c3d';
const RELEASES: Release[] = [{ id: '20261119.1', date: '2026-11-19', line: BUILD }];
/**
 * Two classes a save: the first, the main, plays most and starts AHEAD tiers up with a long clock; the second, an alt,
 * starts at tier 1 with a short one, so the main's finds are past what the alt's own climb and clock allow (chains.ts
 * itemsFit), as HOR-4730's tier-40 Paladin and his Necromancer.
 */
const CLASSES: [ClassName, ClassName][] = [
  ['sorceress', 'barbarian'],
  ['necromancer', 'paladin'],
  ['amazon', 'druid'],
  ['assassin', 'sorceress'],
];
/** The main's head start, cleared and sent as any clear, and each hero's clock as the life starts (seconds). */
const AHEAD = 25;
const MAIN_CLOCK = 30_000;
const ALT_CLOCK = 9_000;
/** Where a find is worn. */
const SLOTS: EquipSlot[] = ['ring1', 'ring2', 'amulet'];
const BASES: Record<string, string> = { ring1: 'Ring', ring2: 'Ring', amulet: 'Amulet' };

let tables: ItemStatData | null = null;
beforeAll(() => {
  if (!existsSync(REAL_TABLES)) return;
  tables = JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData;
  useItemStats(tables);
});
afterAll(() => useItemStats(null));

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  localStorage.clear();
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  // The device's clock, and timers that wait for it: a flush or a call's retry never fires on its own between steps.
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  resetHcLife();
  // The grave beside the save is graves.ts's own (tests/hardcoreGraves.test.ts); the life and service seams are the game's.
  deathSeams.grave = () => {};
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetHcLife();
  holdHcRunsWhile(() => false);
  holdRuns(false);
  delete (globalThis as { d2app?: unknown }).d2app;
});

/** What the service answered a call: its path, status, and body. */
interface Heard {
  path: string;
  status: number;
  body: Record<string, unknown>;
}

/** The real service on a file store of its own, its clock the life's, and every answer kept. */
function service() {
  const dir = mkdtempSync(join(tmpdir(), 'd2s-lb-lives-'));
  dirs.push(dir);
  const store = new FileStore(dir);
  const clock = { now: T0 };
  const handle = leaderboardHandler(
    { origins: ['https://d2survivors.example'], acceptDev: false },
    { store, now: () => clock.now, log: () => {}, site: () => ({ releases: RELEASES, tables: tables as unknown as ItemTables }) },
  );
  const heard: Heard[] = [];
  let n = 0;
  /** A POST as it arrives: from the website's page (its origin, same-origin) or the desktop app's main process (none). */
  const post = async (path: string, text: string, desktop: boolean) => {
    const r = await handle({
      method: 'POST',
      url: `/api/leaderboard${path}`,
      address: `203.0.113.${++n % 250}`,
      headers: desktop ? { contentType: 'application/json' } : { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin' },
      body: (async function* () {
        yield new TextEncoder().encode(text);
      })(),
    });
    heard.push({ path, status: r.status, body: JSON.parse(r.body) as Record<string, unknown> });
    return r;
  };
  return { store, clock, heard, post };
}
type Service = ReturnType<typeof service>;

/** The game's way out to `svc`: the website's fetch, or the desktop app's bridge (its main process's runToSend). */
function connect(svc: Service, desktop: boolean) {
  if (desktop) {
    (globalThis as { d2app?: unknown }).d2app = {
      leaderboard: async (method: string, path: string, body?: string) => {
        if (method !== 'POST') return { status: 404, body: null };
        const sent = path === '/runs' || path === '/hc/runs' ? runToSend(body!, { state: 'ok' }) : body!;
        if (sent === null) return { status: null, body: null };
        const r = await svc.post(path, sent, true);
        return { status: r.status, body: r.body, retryAfter: null };
      },
    };
    return;
  }
  vi.stubGlobal('fetch', async (url: string, init: { body?: string }) => {
    const r = await svc.post(url.slice(API_BASE.length), init.body ?? '', false);
    return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json' } });
  });
}

/** A small seeded generator for a life's choices (simRandom is the game's, seeded on its own). */
function chooser(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)] };
}

/**
 * A save played as a player plays it: `mode`'s, on the website or the desktop app, two classes in the tiers. Each step
 * is what Game.ts does at that moment, with the device's clock `skew` past the service's.
 */
class Life {
  readonly save: Save;
  readonly log: string[] = [];
  skew = 0;
  private finds = 0;
  private clocks: Partial<Record<ClassName, number>> = {};

  readonly svc: Service;
  readonly mode: 'softcore' | 'hardcore';
  readonly classes: readonly ClassName[];
  readonly desktop: boolean;

  constructor(svc: Service, mode: 'softcore' | 'hardcore', classes: readonly ClassName[], desktop: boolean) {
    this.svc = svc;
    this.mode = mode;
    this.classes = classes;
    this.desktop = desktop;
    resetSaveMode();
    resetModeSwitch();
    settleMode(true, `?mode=${mode}`, true);
    this.at();
    const save = loadSave(classes[0]);
    this.save = save;
    save.leaderboard = { ...save.leaderboard, name: 'Lives' };
    for (const [i, cls] of classes.entries()) {
      const clock = i === 0 ? MAIN_CLOCK : ALT_CLOCK;
      bankHero(save, bankAt(cls, 90, clock));
      this.clocks[cls] = clock;
      save.unlocked = { ...save.unlocked, [cls]: 'hell' };
      save.baalSlain = { ...save.baalSlain, [cls]: 'hell' };
      openTerror(save, cls);
      // Hell's gear, found days before.
      save.equippedByClass = { ...save.equippedByClass, [cls]: { ring1: this.found(cls, priceLevel('hell', 85), svc.clock.now - 2 * DAY) } };
    }
    writeSave(save, true);
    connect(svc, desktop);
    // The game's listeners and Hardcore's host, as Game.ts installs them.
    onClimbConfirmed((confirmed) => {
      if (climbConfirmed(this.save, confirmed)) writeSave(this.save);
    });
    installHcLife({
      save: () => this.save,
      write: (urgent) => void writeSave(this.save, urgent),
      dead: () => {},
      facts: (s) => (s.mode === 'hc' ? { player: playerId(s), name: 'Lives', build: BUILD } : null),
      request: (path, body, keepalive) => lbRequest('POST', path, body, keepalive),
      drained: () => void flushRuns(),
    });
    holdHcRunsWhile(() => lifeCallsWaiting(this.save));
    onLifeConfirmed((c) => {
      if (lifeConfirmed(this.save, c.key, c.head, c.why)) writeSave(this.save);
    });
  }

  /** The main's head start: AHEAD clears, each sent, finding as she goes. */
  async start() {
    for (let i = 0; i < AHEAD; i++) await this.clear(this.classes[0], i % 3 === 0);
    return this;
  }

  /** The device's clock: the service's, `skew` past it. */
  get device() {
    return this.svc.clock.now + this.skew;
  }
  /** The device's clock set for what the game does next. */
  private at() {
    vi.setSystemTime(this.svc?.clock.now ?? T0);
    if (this.svc) vi.setSystemTime(this.device);
  }
  /** Time going by, on both clocks. */
  private pass(seconds: number) {
    this.svc.clock.now += Math.round(seconds * 1000);
    this.at();
  }

  /** Tries at Charsi's Forge done (HOR-6256), each the service's answer. */
  forged = 0;

  /**
   * Charsi's Forge between clears (HOR-6256), as Game.ts forgeTry does: one of `cls`'s worn items to the service with
   * `act`, `tries` times, and each answer's state on the item; Hardcore's on its own save.
   */
  async forge(cls: ClassName, act: ForgeAct, tries: number, pick: number) {
    const worn = Object.values(this.save.equippedByClass[cls] ?? {}).filter((it): it is Item => !!it && forgeable(it));
    const item = worn[Math.floor(pick * worn.length)];
    if (!item) return;
    this.at();
    for (let k = 0; k < tries; k++) {
      // Only what the anvil lets a player press: its greyed buttons send nothing.
      if (!anvilView(item, 99, cls, 90)[act].open) break;
      const reply = await sendForge(this.save, this.mode === 'hardcore', item, act);
      if (reply.kind === 'done' || reply.kind === 'stale') takeForge(item, reply.forge);
      if (reply.kind === 'done') this.forged++;
    }
    writeSave(this.save);
    this.log.push(`${cls} ${act} ${tries}× on ${item.name}: ${JSON.stringify(item.forge ?? null)}`);
  }

  /** Who can play the tiers: a hero of the class, her ladder open. */
  playing() {
    return this.classes.filter((cls) => heroOf(this.save, cls) && terrorOf(this.save, cls));
  }

  /** An item of `cls` at price level `level`, made at `madeAt` on her device (items.ts newId's date). */
  /** Her finds' rarity: magic, or rare where the Forge tempers them (HOR-6743: Temper never takes a magic item). */
  findRarity: 'magic' | 'rare' = 'magic';

  private found(cls: ClassName, level: number, madeAt: number, slot: EquipSlot = 'ring1'): Item {
    const item = rollBase(BASES[slot], this.findRarity, level, 99, cls);
    item.id = idAt(madeAt, ++this.finds);
    return item;
  }

  /** The run's record as Game.ts makes it as its boss falls (makeRecord), her life record with it in Hardcore. */
  private record(cls: ClassName, tier: number, seconds: number, runId = `r_lives_${Math.floor(simRandom() * 1e12).toString(36)}_${++this.finds}`) {
    const hero = keptHero(this.save, cls)!;
    const clock = this.clocks[cls]!;
    const climb = climbRecord(this.save, cls, clock);
    const life = this.mode === 'hardcore' ? this.save.lives?.[cls] : undefined;
    return makeRecord({
      runId,
      player: playerId(this.save),
      name: 'Lives',
      build: BUILD,
      platform: this.desktop ? 'desktop' : 'web',
      lang: 'en',
      endedAt: new Date(this.device).toISOString(),
      board: { kind: 'tier', tier },
      time: seconds,
      continued: true,
      act: 2,
      replay: false,
      affixes: [],
      cls,
      level: hero.run.level,
      xp: hero.run.xp,
      glow: false,
      hero: { ...hero.build, slots: hero.build.slots ?? 10 } as never,
      mods: modsOf(hero.build),
      equipped: (this.save.equippedByClass[cls] ?? {}) as never,
      charms: this.save.charmsByClass?.[cls] ?? [],
      ranks: this.save.ranks,
      // The save's gold (HOR-6054), as Game.ts sends it.
      gold: this.save.gold,
      tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
      stats: [],
      numbers: { life: 3000, strength: 100, dexterity: 100, vitality: 300, energy: 50, fireResist: 75, coldResist: 75, lightningResist: 75, poisonResist: 75, magicFind: 100 },
      pace: { kills: Math.round(seconds * 12), seconds, damage: seconds * 2e6, damageSeconds: seconds },
      imported: false,
      ...(climb && { climb }),
      ...(life && { life: lifeRecord(life) }),
    });
  }

  /** A Hardcore run's start and its first act, as Game.ts checks in and begins an act. */
  private async checkIn(cls: ClassName, tier: number) {
    if (this.mode !== 'hardcore') return;
    const hero = keptHero(this.save, cls)!;
    const { life, ticket } = lifeCheckIn(this.save, cls);
    await sendCheckIn({ ...lifeCall(life, cls, { player: playerId(this.save), name: 'Lives', build: BUILD, level: hero.run.level, xp: hero.run.xp }), ticket });
    const step = lifeAct(this.save, cls, `hc-tier-${tier}:1`);
    if (step) await sendAct(this.save, cls, step);
  }

  /**
   * The tier played as Game.ts plays it (HOR-5971): its run id from its start, and a checkpoint each time checkDue says
   * one is due on the hero's clock (Game.ts sendCheck), sent to the service as the game sends it; `seconds` of it.
   */
  private async play(cls: ClassName, tier: number, runId: string, seconds: number) {
    const start = this.clocks[cls]!;
    let next = checkDue(null, start, simRandom).next;
    let t = 0;
    while (next - start < seconds) {
      const at = next - start;
      this.pass(at - t);
      t = at;
      const due = checkDue(next, start + t, simRandom);
      next = due.next;
      if (due.send) await sendCheck(this.record(cls, tier, t, runId));
    }
    this.pass(seconds - t);
  }

  /** `cls` clears her open tier: the ladder, her bank, her climb; maybe a find worn; the run queued and sent. */
  async clear(cls: ClassName, find: boolean) {
    const tier = terrorOf(this.save, cls)!.open;
    await this.checkIn(cls, tier);
    const seconds = 400;
    const runId = `r_lives_${Math.floor(simRandom() * 1e12).toString(36)}_${++this.finds}`;
    await this.play(cls, tier, runId, seconds);
    this.pass(40);
    this.clocks[cls]! += seconds + 20;
    tierCleared(this.save, cls, tier, simRandom, seconds);
    keptHero(this.save, cls)!.time = this.clocks[cls]!;
    climbCleared(this.save, cls, { tier, clock: this.clocks[cls]!, time: seconds });
    if (find) {
      const slot = SLOTS[this.finds % SLOTS.length];
      this.save.equippedByClass[cls] = { ...this.save.equippedByClass[cls], [slot]: this.found(cls, priceLevel('hell', 99, tier), this.device, slot) };
    }
    if (this.mode === 'hardcore') lifeEnd(this.save, cls, 'c');
    queueRun(this.record(cls, tier, seconds, runId), this.device);
    writeSave(this.save, true);
    this.log.push(`${cls} clears tier ${tier}${find ? ', finds an item' : ''}`);
    await flushRuns(this.device);
  }

  /** What `from` wears of her finds, passed through the shared stash to `to`, who wears it. */
  share(from: ClassName, to: ClassName, slot: EquipSlot) {
    const item = this.save.equippedByClass[from]?.[slot];
    if (!item) return;
    const { [slot]: _, ...rest } = this.save.equippedByClass[from]!;
    this.save.equippedByClass[from] = rest;
    this.save.equippedByClass[to] = { ...this.save.equippedByClass[to], [slot]: item };
    writeSave(this.save, true);
    this.log.push(`${from}'s ${slot} (level ${item.level}) to ${to}`);
  }

  /** `cls` dies in her open tier: Softcore's death costs the tier and goes to /deaths; Hardcore's is for good. */
  async die(cls: ClassName) {
    const tier = terrorOf(this.save, cls)!.open;
    await this.checkIn(cls, tier);
    const seconds = 200;
    await this.play(cls, tier, `r_lives_${Math.floor(simRandom() * 1e12).toString(36)}_${++this.finds}`, seconds);
    this.pass(30);
    this.clocks[cls]! += seconds;
    if (this.mode === 'hardcore') {
      const hero = keptHero(this.save, cls)!;
      const fallen = fallenOf(this.save, { cls, level: hero.run.level, xp: hero.run.xp, difficulty: 'hell', tier, act: 1, side: null, time: seconds, by: null, worn: { ...this.save.equippedByClass[cls] }, now: this.device });
      hardcoreDeath(this.save, fallen);
      // The death's call (the service seam's sendDeaths) goes on its own; the test waits for it.
      await vi.waitFor(() => expect(this.save.lifeOut ?? []).toEqual([]));
    } else {
      tierLost(this.save, cls);
      keptHero(this.save, cls)!.time = this.clocks[cls]!;
      climbLost(this.save, cls, { tier, clock: this.clocks[cls]!, time: seconds });
      const climb = climbRecord(this.save, cls, this.clocks[cls]!)!;
      writeSave(this.save, true);
      await sendDeath(JSON.stringify({ v: DEATH_WAVES, player: playerId(this.save), build: BUILD, class: cls, climb }));
    }
    this.log.push(`${cls} dies in tier ${tier}`);
  }

  /** Akara restarts `cls` (Softcore): her hero retired whole, a new one at level 1 who can't reach the tiers today. */
  restart(cls: ClassName) {
    if (!canRestart(this.save, cls)) return;
    restartHero(this.save, cls);
    writeSave(this.save, true);
    this.log.push(`Akara restarts ${cls}`);
  }

  /** The device's clock set `days` ahead of the service's (0: put right). */
  skewed(days: number) {
    this.skew = days * DAY;
    this.at();
    this.log.push(days ? `the device's clock ${days} days off` : "the device's clock put right");
  }

  /** SEND MY RUNS off (runs held) or on again (what waits goes). */
  async sending(on: boolean) {
    const { off: _, ...rest } = this.save.leaderboard ?? {};
    this.save.leaderboard = { ...rest, ...(!on && { off: true as const }) };
    holdRuns(!on);
    writeSave(this.save, true);
    this.log.push(on ? 'SEND MY RUNS on' : 'SEND MY RUNS off');
    if (on) await flushRuns(this.device);
  }

  /** Every answer that didn't take a run whole: a refusal, or a run or call with a reason (a death's own `dead` aside). */
  troubles() {
    const why = (h: Heard) => h.body.why && !(h.path === '/hc/deaths' && h.body.why === 'dead');
    return this.svc.heard.filter((h) => (h.status !== 200 && h.status !== 201) || (Array.isArray(h.body.unverified) && h.body.unverified.length) || why(h));
  }

  /** The living Hardcore heroes the service doesn't rank, and why. */
  unranked() {
    return this.classes.flatMap((cls) => {
      const hero = this.save.lives?.[cls]?.hero;
      const state = hero ? this.svc.store.index.lives.get(heroKey(hero)) : undefined;
      return state?.why ? [`${cls}: ${state.why}`] : [];
    });
  }
}

/** A seeded life of `steps` steps: what a player does, in a random order a player could. */
async function play(life: Life, seed: number, steps: number) {
  const c = chooser(seed);
  seedRandom(seed);
  for (let i = 0; i < steps; i++) {
    const playing = life.playing();
    if (!playing.length) break;
    const main = playing[0];
    const roll = c.next();
    if (roll < 0.55) await life.clear(c.next() < 0.7 ? main : c.pick(playing), c.next() < 0.5);
    else if (roll < 0.7 && playing.length > 1) {
      const [from, to] = c.next() < 0.7 ? [playing[0], playing[1]] : [playing[1], playing[0]];
      life.share(from, to, c.pick(SLOTS));
    } else if (roll < 0.78) life.skewed(c.pick([0, 0, 2, -1, 4]));
    else if (roll < 0.84 && life.mode === 'softcore') await life.sending(!!life.save.leaderboard?.off);
    else if (roll < 0.94 && (life.mode === 'softcore' || playing.length > 1)) await life.die(c.next() < 0.6 ? main : c.pick(playing));
    else if (life.mode === 'softcore' && playing.length > 1) life.restart(c.pick(playing.slice(1)));
  }
  if (life.save.leaderboard?.off) await life.sending(true);
  life.skewed(0);
  // The last clear, after everything: a living hero's run in whatever she wears now.
  const last = life.playing()[0];
  if (last) await life.clear(last, false);
}

/** Why a life failed: its seed, its steps, and the answers that refused or flagged. */
const report = (life: Life, seed: number) => ({
  seed,
  steps: life.log,
  troubles: life.troubles().map((h) => `${h.path} ${h.status} ${JSON.stringify(h.body)}`),
  unranked: life.unranked(),
  // Its tiers sent their checkpoints (HOR-5971), every one answered alike, so the service held each clear to them.
  checks: life.svc.heard.some((h) => h.path === '/checks') && life.svc.heard.filter((h) => h.path === '/checks').every((h) => h.status === 201),
});

describeReal('legit lives: every run taken whole (HOR-4831)', () => {
  test("a Hardcore hero dies after her finds went to the alt: the alt's runs in them are taken (HOR-4730)", async () => {
    const svc = service();
    seedRandom(4730);
    const life = await new Life(svc, 'hardcore', ['paladin', 'necromancer'], false).start();
    for (let i = 0; i < 3; i++) await life.clear('paladin', true);
    await life.clear('necromancer', false);
    for (const slot of SLOTS) life.share('paladin', 'necromancer', slot);
    await life.die('paladin');
    await life.clear('necromancer', false);
    await life.clear('necromancer', false);
    expect(report(life, 4730)).toMatchObject({ troubles: [], unranked: [], checks: true });
  });

  test.each([
    ['softcore', false, 6256],
    ['hardcore', true, 6257],
  ] as const)("Charsi's Forge (HOR-6256), %s, desktop %s: worn gear tempered, upgraded, cleaned and Hellforged between clears, every run taken", async (mode, desktop, seed) => {
    seedRandom(seed);
    const life = await new Life(service(), mode, ['barbarian', 'sorceress'], desktop).start();
    life.findRarity = 'rare';
    // Rare, as her finds are magic and Temper never takes a magic item (HOR-6743): the same bases and ids.
    for (const cls of ['barbarian', 'sorceress'] as const) {
      const worn = life.save.equippedByClass[cls] ?? {};
      for (const [slot, it] of Object.entries(worn)) {
        if (!it || it.rarity !== 'magic') continue;
        const rare = rollBase(it.base, 'rare', it.level, 99, cls);
        rare.id = it.id;
        worn[slot as keyof typeof worn] = rare;
      }
    }
    writeSave(life.save);
    const c = chooser(seed);
    for (let i = 0; i < 14; i++) {
      const cls = c.pick(life.playing());
      if (!cls) break;
      const roll = c.next();
      const act: ForgeAct = roll < 0.55 ? 'temper' : roll < 0.75 ? 'upgrade' : roll < 0.88 ? 'clean' : 'hellforge';
      await life.forge(cls, act, act === 'temper' ? 12 : 1, c.next());
      await life.clear(cls, c.next() < 0.5);
    }
    // A save put back (an older copy, another device's): a tempered item's state goes back a try, the camp's sync
    // (Game.ts syncForge) takes the service's again, and the next clear in it is taken.
    const cls = life.playing()[0];
    const item = Object.values(life.save.equippedByClass[cls] ?? {}).find((it): it is Item => !!it?.forge?.t);
    expect(item, 'a tempered worn item to put back').toBeDefined();
    if (cls && item) {
      const now = item.forge;
      item.forge = { t: { ...item.forge!.t }, h: '0123456789abcdef' };
      const synced = await lookForge(life.save, mode === 'hardcore', item);
      expect(synced).toEqual(now);
      takeForge(item, synced as ForgeState);
      writeSave(life.save);
      await life.clear(cls, false);
    }
    expect(report(life, seed)).toMatchObject({ troubles: [], unranked: [], checks: true });
    expect(life.forged).toBeGreaterThan(20);
  });

  describe.each([
    ['softcore', false],
    ['softcore', true],
    ['hardcore', false],
    ['hardcore', true],
  ] as const)('%s, desktop %s', (mode, desktop) => {
    test.each(CLASSES.map((classes, i) => [i, classes] as const))('life %i (%j)', async (i, classes) => {
      const seed = (mode === 'hardcore' ? 1000 : 0) + (desktop ? 500 : 0) + i * 17 + 1;
      seedRandom(seed);
      const life = await new Life(service(), mode, classes, desktop).start();
      await play(life, seed, 30);
      expect(report(life, seed)).toMatchObject({ troubles: [], unranked: [], checks: true });
    });
  });
});
