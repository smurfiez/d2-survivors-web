/**
 * Records an act's input log and replays it headlessly (HOR-7086, docs/design/2026-11-06-online-heroes.md §6): the
 * balance harness's game in Node (boot.ts), which a server's replay will run.
 *
 * Recording: the harness's bot (driver.ts, through job.ts playJob) plays a fresh run's Act I with ?record and ?lockstep,
 * wearing what it finds (--equip), and the game keeps the act's log (src/game/inputLog.ts): every turn, every command
 * (a card, a potion, gear) and the world's checksum every 30 s.
 *
 * Replaying: a fresh page boots from the log alone (its save, its seed, its view and field, its page's query), plays
 * the act tick by tick from its turns, doing each command where the log has it, and keeps its own checksums. The first
 * boundary where they part from the log's is named, with what parted: the checksum's sections (the clock and generator,
 * the hero, the monsters, the missiles, the floor, the field) and both sides' plain numbers.
 *
 * Usage:
 *   node tools/harness/headless/replay.ts --record --class sorceress [--seconds 300] [--seed 1] [--out act.d2sl]
 *     [--tamper damage|speed|drop|belt]   the recording game cheats from a third of the way in (the replay plays honest code)
 *   node tools/harness/headless/replay.ts --log act.d2sl [--json]    replays a log; --json prints the result as JSON
 *   node tools/harness/headless/replay.ts --check [--seconds 60] [--classes a,b] [--seed 1]
 *     every class recorded and replayed to the same checksums, and a tampered run of each kind refused: a cheat in the
 *     game (damage, speed, an extra drop, a potion in her belt), a move changed in the log, a checksum changed in the
 *     log. Exits 1 otherwise.
 *   node tools/harness/headless/replay.ts --end-loot [--class sorceress] [--seed 1]
 *     Act I from near Andariel into Act II, with two Burning Essences of Terror, Larzuk's Essence, a Key of Terror and
 *     gold laid far off as she falls (in the recording and the replay alike): the act's end pulls them to the hero
 *     (HOR-6887), the run replays to the same checksums, both hold them, and the save read back holds them; and a rare Long
 *     Sword and a chest laid far off land near her, still on the floor, alike in both (HOR-8004). Exits 1 otherwise.
 *   node tools/harness/headless/replay.ts --auto-swap [--set-two arms|golem] [--class sorceress] [--seconds 90] [--seed 1]
 *     GAME OPTIONS' AUTO SWAP on (HOR-6746): the recording's page presses W for her between ticks as its tick does (Game.ts
 *     autoSwapTurn), each swap a logged command, and the replay, which never runs the check, plays to the same checksums.
 *     `arms` (the default) puts Call to Arms on set II: she wears its Battle Orders back on set I and curses monsters with
 *     its Battle Cry. `golem` puts Bloodmoon there: its Blood Golem, raised on set II, fights on while she's back on set I.
 *     Exits 1 otherwise.
 *   node tools/harness/headless/replay.ts --auto-swap --on-two auto|own [--class sorceress] [--seconds 20] [--seed 1]
 *     The run starts on set II, Call to Arms in her hands (HOR-9418). `auto`: AUTO SWAP left her there as the last run
 *     ended (this browser's mark, autoSwap.ts autoSwapLeftOut), so she swaps back to set I on her first free tick. `own`:
 *     she put it on herself, so nothing swaps her. Each run replays to the same checksums. Exits 1 otherwise.
 *   node tools/harness/headless/replay.ts --measure [--seconds 300] [--classes a,b,c] [--query '&t=1450']
 *     each class's log size a minute, and its replay's speed and peak memory, each replay in a process of its own;
 *     --query adds to the recordings' page query (--record's too): &t=1450 starts the run in Act V, its horde thickest.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageQuery, playJob, startRecord, type Job, type Settings } from '../job.ts';
import { boot, loader, type Loader } from './boot.ts';
import type { ActLog, Boundary } from '../../../src/game/inputLog.ts';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
/** The run's view and field, which a replay is told: a 16:9 monitor's view, the whole field, and lockstep (HOR-1650). */
const ROOM = '&record&lockstep&field=whole&view=533x300';

/**
 * How the recording game cheats, from a third of the way in (before a checksum's boundary): what a modded client would do.
 * `belt`: a healing potion in her belt that the honest game never gave her, nothing else changed: a god-mode hero walks
 * onto a potion at full life and keeps it there, where the honest one, hurt, drinks it and is whole again (HOR-7090).
 */
export type Tamper = 'damage' | 'speed' | 'drop' | 'belt';

export interface Recorded {
  log: ActLog;
  /** Real seconds the recording took, its boot apart. */
  seconds: number;
  /** Every log the page recorded, in order (an act a portal led into after the first). */
  logs: ActLog[];
  /** The save as the recording ended, sealed as the game writes it, and its page key: a saved run to CONTINUE from. */
  save: { save: string; key: string };
}

export interface RecordOptions {
  seconds?: number;
  seed?: number;
  tamper?: Tamper;
  /** More of the page's query: `&t=330&god` starts the run near Andariel, `&merc=rogue` brings a hireling. */
  query?: string;
  /** Stops as the run leaves this act through its portal (job.ts Settings.toAct). */
  toAct?: number;
  /** Turns Options' AUTO STATS on this many world seconds in, as a player does from the menu (a logged command). */
  autoStatsAt?: number;
  /** CONTINUE from this save's saved run (Recorded.save: sealed, under its page key), as the campfire's CONTINUE does. */
  fromSave?: { save: string; key: string };
  /**
   * Any other cheat (fuzz.ts): called round every tick the recording steps from `cheatAt` world seconds into the act (a
   * third of `seconds` unless said), before the tick and after it, as a modded game holding a field would.
   */
  cheat?: (game: any, world: any, when: 'before' | 'after', modules: Record<string, any>) => void;
  cheatAt?: number;
  /** The page's modules the cheat reads (its own: each page evaluates the game's modules afresh). */
  cheatModules?: string[];
  /** Called once the page has booted, before the run plays: the same change to the game in a recording and its replay (`--end-loot`). */
  prepare?: (l: Loader) => Promise<void>;
  /** Run before the game is built, on the page's modules (boot.ts BootOptions.before): its save laid in storage (`--auto-swap`). */
  before?: (load: Loader['load']) => Promise<void>;
  /**
   * The page's own tick's AUTO SWAP (HOR-6746, Game.ts autoSwapTurn) before each tick the driver steps, as tick() calls
   * it on a player's page: the driver steps update() itself, which never calls it.
   */
  autoSwap?: boolean;
}

/** Plays a fresh run's first `seconds` with the harness's bot, recording its input log (the module's header). */
export async function recordAct(l: Loader, cls: string, { seconds = 300, seed = 1, tamper, query = '', toAct, fromSave, autoStatsAt, cheat, cheatAt, cheatModules = [], prepare, before, autoSwap }: RecordOptions = {}): Promise<Recorded> {
  const settings: Settings = { minutes: seconds / 60, timeout: 30, cow: false, continueRun: 0, savedStarts: 0, equip: true, afkFrom: 0, bare: false, carryKit: '', replay: '', seed, trace: 0, traceDetail: null, pinMath: false, saveTo: '', stamp: { commit: '', hero: '', world: '' }, ...(toAct && { toAct }) } as Settings;
  const job: Job = { id: `${cls}-record`, cls, build: 'smart', mode: 'kite', difficulty: 'normal', run: 1, saveAs: 'smart' };
  const record: any = startRecord(job, settings);
  // CONTINUE: no ?class= (a new run), the save's saved run gone back into as a lost display's reload does.
  const page = fromSave ? pageQuery(job, settings).replace(/class=[a-z]+&?/, '') : pageQuery(job, settings);
  const booted = await boot(l, { query: page + ROOM + query, seed, ...(fromSave && { storage: { [fromSave.key]: fromSave.save, [RELOAD_CONTINUE]: cls } }), ...(before && { before }) });
  const g = globalThis as any;
  await prepare?.(l);
  const tamperAt = seconds / 3;
  if (tamper) {
    // The cheat goes in before the driver wraps update, so every tick it steps passes through it.
    const { Game } = await l.load('/src/game/Game.ts');
    const update = Game.prototype.update;
    let done = false;
    Game.prototype.update = function (this: any, dt: number) {
      const world = this.world;
      if (world && world.time - world.actStart >= tamperAt && this.director?.ready(world)) {
        const p = world.player;
        if (tamper === 'damage') {
          if (!p.__tampered) {
            p.might *= 1.5;
            p.weaponDamage *= 1.5;
            p.__tampered = true;
          }
        } else if (tamper === 'speed') {
          if (!p.__tampered) {
            p.speed *= 1.1;
            p.__tampered = true;
          }
        } else if (tamper === 'belt') {
          if (!done) {
            done = true;
            if (!world.belt) throw new Error('the recording game has no belt to put a potion in');
            g.__stow(world.belt, 'potion');
          }
        } else if (!done) {
          done = true;
          g.__spawnPickup(world, 'gold', p.x + 20, p.y, 250);
        }
      }
      return update.call(this, dt);
    };
    g.__spawnPickup = (await l.load('/src/game/pickups.ts')).spawnPickup;
    g.__stow = (await l.load('/src/game/belt.ts')).stow;
  }
  if (cheat) {
    const { Game } = await l.load('/src/game/Game.ts');
    const update = Game.prototype.update;
    const from = cheatAt ?? seconds / 3;
    const modules: Record<string, any> = {};
    for (const path of cheatModules) modules[path] = await l.load(path);
    Game.prototype.update = function (this: any, dt: number) {
      const world = this.world;
      const on = world && this.state === 'playing' && world.time - world.actStart >= from && this.director?.ready(world);
      if (on) cheat(this, world, 'before', modules);
      const result = update.call(this, dt);
      if (on && this.world === world) cheat(this, world, 'after', modules);
      return result;
    };
  }
  if (autoStatsAt !== undefined) {
    const { Game } = await l.load('/src/game/Game.ts');
    const { setAutoStats } = await l.load('/src/game/autoStats.ts');
    const update = Game.prototype.update;
    Game.prototype.update = function (this: any, dt: number) {
      if (this.world && this.world.time - this.world.actStart >= autoStatsAt) setAutoStats(true);
      return update.call(this, dt);
    };
  }
  if (autoSwap) {
    const { Game } = await l.load('/src/game/Game.ts');
    const { setAutoSwap } = await l.load('/src/game/autoSwap.ts');
    setAutoSwap(true);
    const update = Game.prototype.update;
    Game.prototype.update = function (this: any, dt: number) {
      if (this.world && this.state === 'playing') this.autoSwapTurn();
      return update.call(this, dt);
    };
  }
  const started = Date.now();
  await booted.play(() => playJob(booted.page, job, settings, record, started));
  if (record.error) throw new Error(`the recorded run failed: ${String(record.error).split('\n')[0]}`);
  const game = g.game;
  game.finishInputLog();
  const logs = [...game.inputLogs] as ActLog[];
  if (!logs.length) throw new Error('the run recorded no log');
  const { sealedJson } = await l.load('/src/game/saveSeal.ts');
  const { saveKeys } = await l.load('/src/game/saveMode.ts');
  return { log: logs[0], logs, save: { save: sealedJson(game.save), key: saveKeys().save }, seconds: (Date.now() - started) / 1000 };
}

/** resume.ts's word to a reloaded page to go back into a hero's saved run, as CONTINUE does. */
const RELOAD_CONTINUE = 'd2s:continue-after-reload';

export interface Replayed {
  /** The first boundary where the replay parts from the log, or null where it never does. */
  parted: { tick: number; sections: string[]; logged: Boundary['seen'] | null; played: Boundary['seen'] | null; note?: string } | null;
  ticks: number;
  /** Real seconds of the replay's play, its boot apart. */
  seconds: number;
  bootSeconds: number;
}

/** A page's query for a replay: the log's own, its view, field and lockstep set as the log says. */
function replayQuery(log: ActLog) {
  const params = new URLSearchParams(log.header.start.query);
  for (const key of ['view', 'field', 'lockstep', 'record']) params.delete(key);
  if (log.header.start.kind === 'continue') params.delete('class');
  const { halfW, halfH } = log.header.view;
  params.set('view', `${halfW}x${halfH}`);
  params.set('field', log.header.field);
  return `?${params}&record${log.header.lockstep ? '&lockstep' : ''}`;
}

/** Replays `log` from its start in a fresh page (the module's header). */
/**
 * How a replay's page gets its files: `late`, every file after a random delay of up to that many ms (as a browser on a
 * slow line gets them), and `burst`, its ticks stepped back to back with no page time between them (as a server would).
 */
export interface ReplayPace {
  late?: number;
  burst?: boolean;
  /** Called after every tick the replay steps (fuzz.ts and the like, to read the world as it goes). */
  onTick?: (game: any) => void;
  /** As RecordOptions.prepare: once the page has booted, before the run plays. */
  prepare?: (l: Loader) => Promise<void>;
}

/** mulberry32, for a replay's own file delays. */
function delays(from: number) {
  let state = from >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function replayAct(l: Loader, log: ActLog, { late = 0, burst = false, onTick, prepare }: ReplayPace = {}): Promise<Replayed> {
  const { header } = log;
  const { start } = header;
  const storage: Record<string, string> = { [start.key]: start.save, ...(start.autoStats && { 'd2s:auto-stats': '1' }), ...(start.endPull === false && { 'd2s:end-pull': '0' }), ...(start.openChests === false && { 'd2s:auto-open-chests': '0' }) };
  // CONTINUE (ActStart 'continue'): the save's saved run gone back into as the page loads, no new run's ?class=.
  if (start.kind === 'continue') {
    if (!start.cls) throw new Error("a CONTINUE's log names no class");
    storage[RELOAD_CONTINUE] = start.cls;
  }
  const started = Date.now();
  const booted = await boot(l, { query: replayQuery(log), seed: header.runSeed, storage });
  if (late) {
    // Every file it fetches from now on comes after a delay of its own, on the page's clock.
    const next = delays(header.runSeed * 7919 + 13);
    const g = globalThis as any;
    const fetchNow = g.fetch;
    g.fetch = async (input: unknown) => {
      await new Promise((done) => setTimeout(done, next() * late));
      return fetchNow(input);
    };
  }
  const bootSeconds = (Date.now() - started) / 1000;
  await prepare?.(l);
  const g = globalThis as any;
  const { TICK } = await l.load('/src/game/config.ts');
  const { firstParted } = await l.load('/src/game/inputLog.ts');
  const { describeCommand } = await l.load('/src/game/commands.ts');
  const { page } = booted;
  let playStart = 0;
  let ticks = 0;
  let note: string | undefined;
  /** Where one of the run's acts before this one parted, if one did (ActLog.prior). */
  let priorParted: Replayed['parted'] = null;
  await booted.play(async () => {
    // Its sleeps are the page's virtual clock's, while its boot waits on real work (a module Vite transforms): a real
    // minute too before it's called stuck, as job.ts playJob's start (HOR-2673). Two replays side by side on a 4-core VM
    // ran its 2400 sleeps out in seconds (the full suite's tests/replay.test.ts beside tests/endLootReplay.test.ts).
    const since = Date.now();
    for (let i = 0; ; i++) {
      if (await page.evaluate(`!!(window.game && window.game.world && ['playing', 'levelUp'].includes(window.game.state))`)) break;
      if (i > 2400 && Date.now() - since > 60_000) throw new Error('the run never started');
      await page.sleep(250);
    }
    const game = g.game;
    game.app.ticker.stop();
    // Node's stand-in DOM has no class list to say the Quest Log is shut (framerate.ts).
    Object.defineProperty(game.hud, 'questLogOpen', { get: () => false });
    // The smith's window on walking up, as the run had it (ActStart.trade: off for the harness's bot).
    if (header.start.trade === false) game.walkUpTrade = false;
    playStart = Date.now();
    // The run's acts before this one first (ActLog.prior), to bring this act's start about, their checksums checked as
    // it passes them (one that parts refuses the whole run); then this act. Between two, the portal's way into the next plays out on the page's clock.
    const acts = [...log.prior, log];
    for (const [index, act] of acts.entries()) {
      const last = index === acts.length - 1;
      for (let w = 0; !(game.inputLog && game.state === 'playing' && !game.actHeld()); w++) {
        if (w > 4000) throw new Error(`act ${index + 1} of the log never began`);
        await page.sleep(50);
      }
      if (last && game.inputLog.header.seed !== header.seed) note = `the act began on another seed (${game.inputLog.header.seed}, the log's ${header.seed})`;
      const turns = act.turns;
      for (ticks = 0; ticks < turns.length; ticks++) {
        const turn = turns[ticks];
        for (const c of turn.commands ?? []) {
          try {
            game.replayCommand(c);
          } catch (e) {
            note = `${last ? '' : `the run's act ${index + 1}, `}tick ${ticks}: ${describeCommand(c)} failed: ${(e as Error).message}`;
            return;
          }
        }
        // The act's art loading holds the run, out of the log: the replay waits as the recording did.
        for (let w = 0; game.actHeld(); w++) {
          if (w > 2400) throw new Error("the act's first monsters never came");
          await page.sleep(50);
        }
        if (game.state !== 'playing') {
          note = `${last ? '' : `the run's act ${index + 1}, `}tick ${ticks}: the log steps a tick where the replay stands in '${game.state}'`;
          return;
        }
        game.intents.push([turn.intent]);
        game.update(TICK);
        onTick?.(game);
        // A tick's time on the page's clock, as play gives it: what the page waits for (a file) comes as it would.
        if (!burst) await page.sleep(TICK * 1000);
      }
      for (const c of act.tail) game.replayCommand(c);
      if (last) break;
      // An act before: through its portal into the next (Game.travel ends its log), its checksums held up to the log's.
      game.finishInputLog();
      const before = firstParted(act.boundaries, game.inputLogs.at(-1)?.boundaries ?? []);
      if (before) {
        priorParted = { ...before, note: `the run's act ${index + 1} of ${acts.length} parted: the whole run is refused` };
        return;
      }
    }
  });
  const seconds = (Date.now() - playStart) / 1000;
  const game = g.game;
  if (priorParted) return { parted: priorParted, ticks, seconds, bootSeconds };
  const played = game.finishInputLog() as ActLog | null;
  const boundaries = played?.boundaries ?? [];
  let parted = firstParted(log.boundaries, boundaries);
  if (note && (!parted || parted.sections[0] === 'missing')) parted = { tick: parted?.tick ?? ticks, sections: parted?.sections ?? ['stopped'], logged: parted?.logged ?? null, played: parted?.played ?? null };
  return { parted: parted && { ...parted, ...(note && { note }) }, ticks, seconds, bootSeconds };
}

/**
 * `--end-loot`'s change to the game (HOR-6887), the same in the recording and its replay: as an act's boss falls, two
 * Burning Essences of Terror, Larzuk's Essence, a Key of Terror and a gold pile land far off round the hero, where the
 * act's end must pull them to her. What comes into her hands is counted as it comes (`globalThis.__endCarried`), and her
 * save as each comes is kept sealed (`__endLoot`): the harness's bot drops what it carries but can't wear every few
 * seconds, so the save as the last piece came could lack an essence that came a moment before it (HOR-8154: a path
 * where the pieces came 0.3 s apart, not 0.06). A rare Long Sword and an elite's chest land far off too: with Options'
 * AUTO OPEN CHESTS on, the chest opens by itself as the portal opens (HOR-8004's pile takes the gear alone, still on the
 * floor for her to pick up).
 */
async function layEndLoot(l: Loader) {
  const { Game } = await l.load('/src/game/Game.ts');
  const { layItem, spawnPickup } = await l.load('/src/game/pickups.ts');
  const { makeEssence, newId, rollBase, ESSENCE, TERROR_ESSENCE } = await l.load('/src/game/items.ts');
  const { pandemoniumItem } = await l.load('/src/game/pandemonium.ts');
  const { sealedJson } = await l.load('/src/game/saveSeal.ts');
  const carry = Game.prototype.carry;
  Game.prototype.carry = function (this: any, item: any) {
    const taken = carry.call(this, item);
    if (taken && this.clearing && (item.type === 'essence' || item.base === 'pk1')) {
      const g = globalThis as any;
      g.__endLoot = { held: heldEndLoot(this.save), sealed: sealedJson(this.save) };
      // What came into her hands, counted as it comes: the bot drops what it can't wear every few seconds (driver.ts
      // wearBest), so an essence taken a moment before the last piece could be on the floor again by then.
      const into = (g.__endCarried ??= { essences: {}, keys: 0 });
      if (item.type === 'essence') into.essences[item.base] = (into.essences[item.base] ?? 0) + (item.count ?? 1);
      else into.keys++;
    }
    return taken;
  };
  const actCleared = Game.prototype.actCleared;
  Game.prototype.actCleared = function (this: any, ...args: unknown[]) {
    const result = actCleared.apply(this, args);
    const { world } = this;
    const { x, y } = world.player;
    layItem(world, makeEssence(30, 2, TERROR_ESSENCE), x + 600, y + 200);
    layItem(world, makeEssence(30, 1, ESSENCE), x - 500, y - 400);
    layItem(world, pandemoniumItem('pk1', newId()), x + 200, y - 600);
    spawnPickup(world, 'gold', x - 700, y + 300, 500);
    // HOR-8004: gear and a chest far off; the portal's opening opens the chest by itself and brings the gear to a pile
    // round her, unpicked.
    const blade = rollBase('Long Sword', 'rare', 1, 1);
    layItem(world, blade, x - 900, y + 700);
    const sword = world.pickups.find((p: any) => p.item === blade);
    const chest = spawnPickup(world, 'chest', x + 1100, y + 500, 0);
    this.__pile = { pieces: [sword, chest], at: null };
    return result;
  };
  // The first tick both have landed (or the chest opened): how far each lies from her, and whether it's still on the floor.
  const waitForPortal = Game.prototype.waitForPortal;
  Game.prototype.waitForPortal = function (this: any, ...args: unknown[]) {
    const pile = this.__pile;
    if (pile && !pile.at && pile.pieces.every((p: any) => p.dead || !p.flight) && this.clearing?.portal) {
      const { x, y } = this.world.player;
      pile.at = pile.pieces.map((p: any) => ({ kind: p.item ? 'gear' : 'chest', d: Math.round(Math.hypot(p.x - x, p.y - y)), lying: !p.dead }));
      (globalThis as any).__endPile = pile.at;
    }
    return waitForPortal.apply(this, args);
  };
}

/**
 * The gear landed near her, still lying on the floor (HOR-8004): within 260 units, past her 44 reach; and the chest
 * opened by itself (AUTO OPEN CHESTS): no longer lying on the floor.
 */
const pileNear = (at: { kind: string; d: number; lying: boolean }[] | null) =>
  !!at && at.length === 2 && at.every((p) => (p.kind === 'chest' ? !p.lying : p.lying && p.d < 260 && p.d >= 44));

/** The essences the save's inventories hold, by base (each stack's count), and its Keys of Terror. */
function heldEndLoot(save: any) {
  const essences: Record<string, number> = {};
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Record<string, unknown>;
    if (o.type === 'essence' && typeof o.base === 'string') essences[o.base] = (essences[o.base] ?? 0) + ((o.count as number) ?? 1);
    for (const w of Object.values(o)) walk(w);
  };
  walk(save.inventoryByClass);
  return { essences, keys: save.pandemonium?.pk1?.length ?? 0 };
}

/**
 * `--auto-swap`'s save (HOR-6746): a fresh one whose `cls` holds Call to Arms (`arms`) or Bloodmoon (`golem`) on set II,
 * laid in the page's storage before the game is built, so the run starts from it and its log's start save holds it (the
 * replay boots from that).
 */
async function lastingOnSetTwo(load: Loader['load'], cls: string, setTwo: 'arms' | 'golem', onTwo?: 'auto' | 'own') {
  const { freshSave } = await load('/src/game/meta.ts');
  const { makeRuneword, makeUnique, rollBase } = await load('/src/game/items.ts');
  const { RUNEWORDS } = await load('/src/game/runewordList.ts');
  const { sealedJson } = await load('/src/game/saveSeal.ts');
  const { saveKeys } = await load('/src/game/saveMode.ts');
  // The runeword's lines come from D2's tables, which the page loads only as it builds the game (assets.ts).
  const { useItemStats } = await load('/src/game/itemStats.ts');
  useItemStats(JSON.parse(readFileSync(join(root, 'public/d2/itemstats.json'), 'utf8')));
  const save = freshSave(false, 0);
  const item = setTwo === 'golem' ? makeUnique({ name: 'Bloodmoon', base: 'Elegant Blade' }, 69, 80) : makeRuneword(RUNEWORDS.find((d: { name: string }) => d.name === 'Call to Arms'), 'Crystal Sword', false, 60, 80);
  // A staff in her hands on set I, as a player's: a swap back to empty hands is refused (weaponSwap.ts swapRefused).
  const staff = rollBase('Short Staff', 'normal', 1, 1);
  // `onTwo` (HOR-9418): the save as a run left it on set II, the staff put away; `auto` with AUTO SWAP's mark beside it.
  save.equippedByClass = { ...save.equippedByClass, [cls]: { ...save.equippedByClass[cls], weapon: onTwo ? item : staff } };
  save.weaponSets = { ...save.weaponSets, [cls]: onTwo ? { active: 2, weapon: staff } : { active: 1, weapon: item } };
  const { setAutoSwapLeftOut } = await load('/src/game/autoSwap.ts');
  setAutoSwapLeftOut(cls, onTwo === 'auto');
  localStorage.setItem(saveKeys().save, sealedJson(save));
}

/**
 * What `--auto-swap`'s recording saw, after each tick on set I (`globalThis.__autoSwap`): Battle Orders' buff from the
 * item on her, a monster under Battle Cry's curse, and a golem standing. Read alone, as the game's own AUTO SWAP reads.
 */
async function watchAutoSwap(l: Loader) {
  const { Game } = await l.load('/src/game/Game.ts');
  const { gearWarcryEnds } = await l.load('/src/game/classes/barbarian.ts');
  const { cursedWith } = await l.load('/src/game/afflictions.ts');
  const { activeSet } = await l.load('/src/game/weaponSwap.ts');
  const { minionsStanding } = await l.load('/src/game/minions.ts');
  const update = Game.prototype.update;
  Game.prototype.update = function (this: any, dt: number) {
    const result = update.call(this, dt);
    const world = this.world;
    if (world && this.state === 'playing' && activeSet(this.save, this.kit.id) === 1) {
      const seen = ((globalThis as any).__autoSwap ??= { orders: false, cursed: false, golem: false });
      if (minionsStanding(world, ['golem']) > 0) seen.golem = true;
      if (gearWarcryEnds(world).battleOrders > world.time) seen.orders = true;
      if ((world.enemies as any[]).some((e) => !e.dead && cursedWith(world, e, 'battlecry'))) seen.cursed = true;
    }
    return result;
  };
}

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;

/** A log's bytes, its turns' bytes and both a minute. */
export async function sizes(l: Loader, log: ActLog) {
  const { encodeLog, turnBytes } = await l.load('/src/game/inputLog.ts');
  const bytes = encodeLog(log).length;
  const turns = turnBytes(log);
  const minutes = log.turns.length / 30 / 60;
  const start = log.header.start.save.length;
  return { bytes, turns, start, minutes, perMinute: (bytes - start) / minutes, turnsPerMinute: turns / minutes };
}

function say(parted: Replayed['parted']) {
  if (!parted) return 'the same checksums at every boundary';
  const seen = (s: Boundary['seen'] | null) => (s ? `kills ${s.kills}, level ${s.level}, xp ${s.xp}, gold ${s.gold}, life ${s.life}, at ${s.x},${s.y}, ${s.enemies} monsters, ${s.pickups} on the floor, ${s.missiles} missiles` : 'none');
  return `parts at tick ${parted.tick} (${(parted.tick / 30).toFixed(0)} s), in ${parted.sections.join(', ')}${parted.note ? ` (${parted.note})` : ''}\n    log:    ${seen(parted.logged)}\n    replay: ${seen(parted.played)}`;
}

// ——— The command line ———

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const main = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (main) {
  const seconds = Number(opt('seconds', args.includes('--check') ? '60' : '300'));
  const seed = Number(opt('seed', '1'));
  const classes = opt('classes', CLASSES.join(',')).split(',');
  /** More of the page's query for the recordings: `&t=1450` starts the run in Act V, its horde at its thickest. */
  const query = opt('query', '');
  const l = await loader(root);
  const { encodeLog, decodeLog } = await l.load('/src/game/inputLog.ts');
  if (args.includes('--record')) {
    const cls = opt('class', 'sorceress');
    const tamper = opt('tamper', '') as Tamper | '';
    const { log, seconds: real } = await recordAct(l, cls, { seconds, seed, query, ...(tamper && { tamper }) });
    const out = opt('out', `${cls}-${seed}.d2sl`);
    writeFileSync(out, encodeLog(log));
    const size = await sizes(l, log);
    console.log(`${cls}: ${log.turns.length} ticks recorded in ${real.toFixed(1)} s, ${log.boundaries.length} checksums; ${kb(size.bytes)} (the save ${kb(size.start)}), ${kb(size.perMinute)} a minute without it, the turns ${kb(size.turnsPerMinute)} a minute -> ${out}`);
    process.exit(0);
  }
  if (args.includes('--log')) {
    const log = decodeLog(new Uint8Array(readFileSync(opt('log', ''))));
    const result = await replayAct(l, log, { late: Number(opt('late', '0')), burst: args.includes('--burst') });
    const memory = { maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024), heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) };
    if (args.includes('--json')) process.stdout.write(JSON.stringify({ ...result, ...memory, actSeconds: log.turns.length / 30 }) + '\n');
    else console.log(`${log.turns.length} ticks replayed in ${result.seconds.toFixed(1)} s (${(log.turns.length / 30 / result.seconds).toFixed(1)}× real time), boot ${result.bootSeconds.toFixed(1)} s, peak ${memory.maxRssMB} MB: ${say(result.parted)}`);
    process.exit(result.parted ? 1 : 0);
  }
  if (args.includes('--end-loot')) {
    const cls = opt('class', 'sorceress');
    const g = globalThis as any;
    g.__endCarried = null;
    const recorded = await recordAct(l, cls, { seconds: 330 + 300 + 10, seed, query: '&t=330&god', prepare: layEndLoot });
    const left = g.__endLoot;
    const held = g.__endCarried ?? null;
    g.__endCarried = null;
    const pile = g.__endPile ?? null;
    g.__endPile = null;
    // That save stored and read back as a new page reads it (meta.ts loadSave).
    const { loadSave } = await l.load('/src/game/meta.ts');
    const { saveKeys } = await l.load('/src/game/saveMode.ts');
    if (left) localStorage.setItem(saveKeys().save, left.sealed);
    const back = left ? heldEndLoot(loadSave(cls)) : null;
    g.__endLoot = null;
    const act = recorded.logs.find((x) => x.header.act === 1);
    const result = act ? await replayAct(l, decodeLog(encodeLog(act)), { prepare: layEndLoot }) : null;
    const replayHeld = g.__endCarried ?? null;
    const replayPile = g.__endPile ?? null;
    const want = { essences: { 'Burning Essence of Terror': 2, "Larzuk's Essence": 1 }, keys: 1 };
    // Whatever order they came in.
    const sorted = (a: { essences: Record<string, number>; keys: number } | null) => a && JSON.stringify({ essences: Object.entries(a.essences).sort(), keys: a.keys });
    const same = (a: { essences: Record<string, number>; keys: number } | null) => sorted(a) === sorted(want);
    console.log(`${cls}, the act's end pulls its keys and essences into her hands: recorded ${JSON.stringify(held)}; replayed ${JSON.stringify(replayHeld)}; the save as the last came, read back ${JSON.stringify(back)} (sealed ${JSON.stringify(left?.held ?? null)})`);
    console.log(`${cls}, the portal's opening opens its chest and brings its gear to her, unpicked: recorded ${JSON.stringify(pile)}; replayed ${JSON.stringify(replayPile)}`);
    console.log(`${cls}, Act II through the portal (${act?.prior.length ?? 0} act before it), ${act?.turns.length ?? 0} ticks: ${result ? say(result.parted) : 'NOT REACHED'}`);
    // The save read back holds what it held as it was sealed, the last piece in her hands.
    const kept = !!left && JSON.stringify(back) === JSON.stringify(left.held) && back!.keys === want.keys;
    const ok = !!result && !result.parted && same(held) && kept && same(replayHeld) && pileNear(pile) && JSON.stringify(pile) === JSON.stringify(replayPile);
    console.log(ok ? "the act's end pulled them, the save holds them, and the run replayed to the same checksums" : 'FAILED');
    process.exit(ok ? 0 : 1);
  }
  if (args.includes('--auto-swap') && args.includes('--on-two')) {
    const cls = opt('class', 'sorceress');
    const onTwo = opt('on-two', 'auto') === 'own' ? 'own' : 'auto';
    const recorded = await recordAct(l, cls, { seconds: Number(opt('seconds', '20')), seed, before: (load) => lastingOnSetTwo(load, cls, 'arms', onTwo), autoSwap: true });
    const log = recorded.log;
    const at = log.turns.map((t, i) => ((t.commands ?? []).some((c) => 'game' in c && c.game === 'swap') ? i : -1)).filter((i) => i >= 0);
    const result = await replayAct(l, decodeLog(encodeLog(log)));
    console.log(`${cls}, a run started on set II (${onTwo === 'auto' ? "AUTO SWAP's" : 'her own'}): ${at.length} swaps logged, the first at tick ${at[0] ?? 'none'}`);
    console.log(`${cls}, ${log.turns.length} ticks replayed without AUTO SWAP: ${say(result.parted)}`);
    // Her first free tick: a second's grace for the run's opening.
    const ok = !result.parted && (onTwo === 'auto' ? at.length >= 1 && at[0] <= 30 : at.length === 0);
    console.log(ok ? (onTwo === 'auto' ? 'AUTO SWAP swapped back the set II it left her on, and the run replayed to the same checksums' : 'her own set II stayed, and the run replayed to the same checksums') : 'FAILED');
    process.exit(ok ? 0 : 1);
  }
  if (args.includes('--auto-swap')) {
    const cls = opt('class', 'sorceress');
    const setTwo = opt('set-two', 'arms') === 'golem' ? 'golem' : 'arms';
    const g = globalThis as any;
    g.__autoSwap = null;
    const recorded = await recordAct(l, cls, { seconds: Number(opt('seconds', '90')), seed, before: (load) => lastingOnSetTwo(load, cls, setTwo), autoSwap: true, prepare: watchAutoSwap });
    const seen = g.__autoSwap ?? { orders: false, cursed: false, golem: false };
    g.__autoSwap = null;
    const log = recorded.log;
    const swaps = log.turns.flatMap((t) => t.commands ?? []).filter((c) => 'game' in c && c.game === 'swap').length;
    const result = await replayAct(l, decodeLog(encodeLog(log)));
    if (setTwo === 'golem') console.log(`${cls}, AUTO SWAP with Bloodmoon on set II: ${swaps} swaps logged; its Blood Golem standing while on set I: ${seen.golem}`);
    else console.log(`${cls}, AUTO SWAP with Call to Arms on set II: ${swaps} swaps logged; Battle Orders on her on set I: ${seen.orders}; Battle Cry's curse on a monster while on set I: ${seen.cursed}`);
    console.log(`${cls}, ${log.turns.length} ticks replayed without AUTO SWAP: ${say(result.parted)}`);
    const ok = !result.parted && (setTwo === 'golem' ? swaps >= 2 && seen.golem : swaps >= 4 && seen.orders && seen.cursed);
    console.log(ok ? `AUTO SWAP cast set II's lasting ${setTwo === 'golem' ? 'summon' : 'warcries'} and the run replayed to the same checksums` : 'FAILED');
    process.exit(ok ? 0 : 1);
  }
  if (args.includes('--measure')) {
    const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-'));
    for (const cls of classes) {
      const { log } = await recordAct(l, cls, { seconds, seed, query });
      const file = join(dir, `${cls}.d2sl`);
      writeFileSync(file, encodeLog(log));
      const size = await sizes(l, log);
      let out = '';
      try {
        out = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--log', file, '--json'], { encoding: 'utf8' });
      } catch (e) {
        out = String((e as { stdout?: string }).stdout ?? '');
      }
      const r = JSON.parse(out.trim().split('\n').at(-1) ?? '{}');
      console.log(`${cls}: ${(log.turns.length / 1800).toFixed(1)} min; log ${kb(size.perMinute)} a minute without the save (turns ${kb(size.turnsPerMinute)}), save ${kb(size.start)}; replay ${r.seconds?.toFixed(1)} s = ${(r.actSeconds / r.seconds).toFixed(1)}× real time (boot ${r.bootSeconds?.toFixed(1)} s), peak ${r.maxRssMB} MB resident, heap ${r.heapMB} MB; ${say(r.parted)}`);
    }
    process.exit(0);
  }
  if (args.includes('--check')) {
    let failed = 0;
    for (const cls of classes) {
      const { log } = await recordAct(l, cls, { seconds, seed });
      // Through its bytes, as a server gets it.
      const back = decodeLog(encodeLog(log));
      const result = await replayAct(l, back);
      const size = await sizes(l, log);
      const commands = log.turns.reduce((n, t) => n + (t.commands?.length ?? 0), 0);
      console.log(`${cls}: ${log.turns.length} ticks, ${commands} commands, ${kb(size.turnsPerMinute)} of turns a minute; replay ${(log.turns.length / 30 / result.seconds).toFixed(1)}× real time: ${say(result.parted)}`);
      if (result.parted) failed++;
      // The same log with its ticks back to back, no page time between them (the files never come in time): what plays
      // mustn't wait on a picture.
      const burst = await replayAct(l, back, { burst: true });
      console.log(`${cls}, ticks back to back: ${say(burst.parted)}`);
      if (burst.parted) failed++;
    }
    // AUTO STATS turned on mid-act from the menu: a command in the log, and its setting as the act began in the header.
    {
      const { log } = await recordAct(l, classes[0], { seconds, seed, autoStatsAt: seconds / 4 });
      const on = log.turns.flatMap((t) => t.commands ?? []).filter((c) => 'game' in c && c.game === 'autoStatsOn').length;
      const result = await replayAct(l, decodeLog(encodeLog(log)));
      console.log(`${classes[0]}, AUTO STATS turned on mid-act (${on} logged): ${say(result.parted)}`);
      if (result.parted || on !== 1) failed++;
    }
    // Files up to 3 s late each, at random, as a browser on a slow line gets them.
    {
      const { log } = await recordAct(l, classes[0], { seconds, seed });
      const late = await replayAct(l, log, { late: 3000 });
      console.log(`${classes[0]}, every file up to 3 s late: ${say(late.parted)}`);
      if (late.parted) failed++;
    }
    // A press its page found gear under by the gear's name (HOR-7757): a browser lays names out in its fonts, which a
    // replay's page can't decode, so the replay hit-tested the press against nothing there and walked elsewhere (a player's
    // run went for Waterwalk's name, its replay for Bramble's look). Recorded as a page whose name layout put gear under
    // an empty spot of floor, its turn saying so (Intent.hit): the replay must go there too. Hit-tested by the replay
    // instead, it parts (the log steps a tick where the replay stands elsewhere).
    {
      let pressed = '';
      const { log } = await recordAct(l, classes[0], {
        seconds,
        seed,
        cheatAt: 10,
        cheatModules: ['/src/game/pickups.ts'],
        cheat: (game, world, when, modules) => {
          if (pressed || when !== 'before') return;
          const p = world.player;
          const gear = (world.pickups as any[]).findIndex((k) => !k.dead && k.item && !k.flippy && Math.hypot(k.x - p.x, k.y - p.y) > 120);
          if (gear < 0) return;
          const at = { x: Math.round((p.x + 64) * 8) / 8, y: Math.round(p.y * 8) / 8 };
          if (modules['/src/game/pickups.ts'].floorItemAt(world, at.x, at.y, false)) return;
          game.intents.unshift([{ move: { x: 0, y: 0 }, press: at, hit: { item: gear } }]);
          pressed = `${world.pickups[gear].item.name} ${Math.round(Math.hypot(world.pickups[gear].x - at.x, world.pickups[gear].y - at.y))} away`;
        },
      });
      const result = await replayAct(l, decodeLog(encodeLog(log)));
      console.log(`${classes[0]}, a press its page found gear under by its name (${pressed || 'NONE PRESSED'}): ${say(result.parted)}`);
      if (result.parted || !pressed) failed++;
    }
    // An act a portal led into: Act II after Andariel (from near her, ?t=330&god), a Necromancer's skeletons and a Rogue
    // carried through, its log replayed on its own, the run's Act I played through first (ActLog.prior).
    {
      const cls = classes.includes('necromancer') ? 'necromancer' : classes[0];
      const into = await recordAct(l, cls, { seconds: 330 + 300 + seconds, seed, query: '&t=330&god&merc=rogue' });
      const act = into.logs.find((x) => x.header.act === 1);
      const result = act ? await replayAct(l, decodeLog(encodeLog(act))) : null;
    console.log(`${cls}, Act II through the portal (${act?.prior.length ?? 0} act before it), ${act?.turns.length ?? 0} ticks: ${result ? say(result.parted) : 'NOT REACHED'}`);
      if (!result || result.parted) failed++;
      // The same log with a checksum of Act I's changed: the run before it is checked as it's played through.
      if (act?.prior.length) {
        const forged = decodeLog(encodeLog(act));
        const first = forged.prior[0].boundaries.at(-1)!;
        first.sum = { ...first.sum, heroes: (first.sum.heroes + 1) >>> 0 };
        const refused = await replayAct(l, forged);
        console.log(`${cls}, Act II with a checksum of Act I changed: ${refused.parted ? `refused: ${say(refused.parted)}` : 'NOT REFUSED'}`);
        if (!refused.parted) failed++;
      }
    }
    // CONTINUE: a run into Act II (from near Andariel, ?t=330&god), then its saved run gone back into, recorded, replayed.
    {
      const into = await recordAct(l, classes[0], { seconds: 720, seed, query: '&t=330&god', toAct: 1 });
      const { log } = await recordAct(l, classes[0], { seconds: into.log.turns.length / 30 + 330 + seconds, seed, fromSave: into.save, query: '&god' });
      const result = await replayAct(l, decodeLog(encodeLog(log)));
      console.log(`${classes[0]}, CONTINUE into Act ${log.header.act + 1} (${log.header.start.kind}), ${log.turns.length} ticks: ${say(result.parted)}`);
      if (result.parted || log.header.start.kind !== 'continue') failed++;
    }
    // A tampered run of each kind, on the first class: each must be refused.
    const cls = classes[0];
    const tampered: [string, () => Promise<ActLog>][] = [
      ...(['damage', 'speed', 'drop', 'belt'] as Tamper[]).map((t): [string, () => Promise<ActLog>] => [`a cheat in the game (${t})`, async () => (await recordAct(l, cls, { seconds, seed, tamper: t })).log]),
      [
        'a move changed in the log',
        async () => {
          const { log } = await recordAct(l, cls, { seconds, seed });
          const at = Math.min(log.turns.length - 1, seconds * 10);
          log.turns[at] = { ...log.turns[at], intent: { ...log.turns[at].intent, move: { x: 1, y: 0 } } };
          return log;
        },
      ],
      [
        'a checksum changed in the log',
        async () => {
          const { log } = await recordAct(l, cls, { seconds, seed });
          const last = log.boundaries.at(-1)!;
          last.sum = { ...last.sum, floor: (last.sum.floor + 1) >>> 0 };
          return log;
        },
      ],
    ];
    for (const [what, make] of tampered) {
      const log = decodeLog(encodeLog(await make()));
      const result = await replayAct(l, log);
      console.log(`${cls}, ${what}: ${result.parted ? `refused: ${say(result.parted)}` : 'NOT REFUSED'}`);
      if (!result.parted) failed++;
    }
    console.log(failed ? `${failed} failed` : 'every class replayed to the same checksums; every tampered run refused');
    process.exit(failed ? 1 : 0);
  }
  console.error('Usage: --record | --log FILE | --check | --measure (see the file header)');
  process.exit(2);
}
