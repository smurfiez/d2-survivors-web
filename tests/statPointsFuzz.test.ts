// No legit hero ever holds more stat points than D2 gives at her level, and none loses a point she's owed (HOR-1487,
// HOR-2926, HOR-2972, HOR-2988, HOR-2900, HOR-2679, HOR-3128). Each fix of the false "Stat points over" closed one
// path and the flag came back down another, so this drives the real functions through randomised, legit sequences of
// every path points flow through, the way Game.ts strings them together:
// - a run's levels, their cards (rollLevelUp) and their banked points (bankPoints), chests (openChest), in either order;
// - points spent with the "+" (spendPoints, RunSaver.pointsPlaced) and by AUTO STATS (autoAssign, autoAssignChest,
//   RunSaver.autoPlaced), and placed in the camp (meta.ts spendCampPoints);
// - acts begun and won (RunSaver.actBegan, actWon, chestOpened), Save and Exit and CONTINUE (checkpoint, restoreRun),
//   a death, Baal's fall (win.ts winAtFall, winAtPortal) and the run going on into the next difficulty (goOnPastBaal,
//   a re-draft's owed picks as level-ups), Charsi's attribute ranks bought between difficulties (applyBoughtRank);
// - the waypoint's starts from her bank (heroStart: snapshotStart, replayStart; bankSavedRun, standingBank), the Terror
//   tiers and their replays (takeOffer, beginReplay, tierStart, tierLost);
// - Akara's free and paid re-drafts (resetHero, legitMost, redraftBuild, redraftChoices, applyRedraft, redraftWritten),
//   left half done and finished later, her start over and swaps (restartHero, swapRetired, endHeroRun);
// - Cain's Tomes and Books earned, handed over and read (cainRewards.ts handOver, useQuestItem), given back by every
//   re-draft (returnChoices); a Token of Absolution's free re-draft in the camp (meta.ts absolve) and in the middle of a
//   run (absolveInRun: resume.ts resetRun, RunSaver.redrafted), finished there and then or its tab closed half way
//   (HOR-3213);
// - the save written and read back (writeSave, loadSave: readSavedRun, readKept, foldHistory).
// After every step: each of the hero's builds (the run's, her saved run, her bank, every retired copy) within
// d2StatPointsAtClear, standing() never 'points', and the leaderboard's own count (historyCounts, integrity.ts
// historyPoints and overPoints) the same as the game's. And nothing she's owed goes: a run's points never fall, Save and
// Exit never hands placed points back to place again, and Akara's re-draft gives back what she had, or legitMost's
// where that's less. A hero from before the chest cap (or an older bug) is over until Akara's re-draft, free for her
// then, and legit after. Every re-draft holds her picks exactly (those placed and those still owed add up to what the
// reset gave back), charges a Token's nothing, and leaves each Tome and Book she earned landing once: read, in her bag
// to read, or owed with Cain, never twice and never lost (HOR-3213). A Token's mid-run re-draft ends in a record the
// service takes (src/leaderboard/record.ts validateRecord, legit.ts breaches).
// What it found (HOR-3128): the report's Paladin went over on 20261024.2 (a new difficulty's slot cards and a re-draft's
// owed picks as points past the cap, closed by HOR-2972, held below), and nothing of today's play passes D2's; Akara's
// re-draft took a Nightmare Tome's five from a hero banked as she stood past its Act III and replaying it (meta.ts
// tomesReached); and a Hell hero's Nightmare replay gone on into Hell was saved past Baal three times, which no save
// reads (resume.ts goOnPastBaal).
import { simRandom } from '../src/game/simRandom.ts';
import { writeFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { newBelt } from '../src/game/belt.ts';
import { kitFor, type ClassName, type Kit } from '../src/game/classes/index.ts';
import { booksRead, handOver, useQuestItem } from '../src/game/cainRewards.ts';
import { takeOffer } from '../src/game/cowLevel.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { historyCounts } from '../src/game/leaderboard.ts';
import { gainLevelLife } from '../src/game/life.ts';
import {
  absolve,
  absolveInRun,
  applyBoughtRank,
  applyRunPowerUps,
  bankSavedRun,
  campSelf,
  canRestart,
  endHeroRun,
  freeReset,
  heroOf,
  heroStart,
  keepRedraft,
  keepRun,
  keptHero,
  legitAgain,
  legitMost,
  loadSave,
  pointsOver,
  rankState,
  redraftBuild,
  redraftTarget,
  resetHero,
  resetPrice,
  restartHero,
  retiredOf,
  runUnderway,
  savedRun,
  spendCampPoints,
  swapRetired,
  tomesReached,
  unlockedDifficulties,
  writeSave,
  type Save,
} from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Item } from '../src/game/items.ts';
import { questItemKind } from '../src/game/questItems.ts';
import { cainGifts, QUEST_IDS, questDef, type QuestId } from '../src/game/quests.ts';
import { captureRun, foldHistory, goOnPastBaal, readKept, readSavedRun, redraftWritten, restoreRun, takeSnapshot, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { standing } from '../src/game/saveCheck.ts';
import { beginReplay, terrorOf, tierLost, tierStart } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import {
  applyChoice,
  applyRedraft,
  ATTRIBUTE_POINTS,
  ATTRIBUTES,
  autoAssign,
  autoAssignChest,
  bankPoints,
  banksPoints,
  heldPicks,
  newBuild,
  openChest,
  redraftChoices,
  rollLevelUp,
  settleBanked,
  spendPoints,
  statPoints,
  statPointsRoom,
  type Build,
  type Fill,
} from '../src/game/upgrades.ts';
import { winAtFall, winAtPortal, type WinRun } from '../src/game/win.ts';
import { historyPoints, overPoints } from '../src/leaderboard/integrity.ts';
import { d2StatPointsAtClear, legitStatPoints, MAX_LEVEL } from '../src/leaderboard/rules.ts';
import { seedRandom } from './random.ts';
import { refusedFor } from './recordOf.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

type Points = Pick<Build, 'level' | 'history' | 'unspent'>;

/** The most a build of `level` may hold: the leaderboard's, all three of Lam Esen's Tomes. */
const most = (b: Points) => d2StatPointsAtClear(b.level);
const over = (b: Points) => statPoints(b) > legitStatPoints(b.level);

/** The leaderboard's count of `b`'s points (leaderboard.ts makeRecord's `points`, integrity.ts historyPoints). */
function boardPoints(b: Points) {
  const { cards, spent } = historyCounts(b.history ?? []);
  const zero = { strength: 0, dexterity: 0, vitality: 0, energy: 0 };
  return { cards, spent, unspent: b.unspent ?? 0, charsi: zero, tomes: 0 };
}

/** How often each path ran, as it ran (not as it was tried): what the fuzz covered. */
const SEEN = new Map<string, number>();
const cover = (path: string) => SEEN.set(path, (SEEN.get(path) ?? 0) + 1);

/** A failure: what broke, and the steps that led there. */
class Broke extends Error {}

/**
 * One hero's life on a save, as Game.ts strings the real functions together: in a run (`host`, a run without Pixi, and
 * its RunSaver) or between runs in the camp.
 */
class Sim {
  readonly kit: Kit;
  save: Save;
  readonly host: RunHost;
  readonly saver: RunSaver;
  inRun = false;
  resuming = false;
  /** Game's own run state: the counters setRun reads, the level-ups and chests owed, the slot cards, the re-draft's. */
  xp = 0;
  level = 1;
  pendingLevelUps = 0;
  pendingChests: boolean[] = [];
  slotPicks: Fill[] = [];
  redraftOwed = 0;
  continuedAt: number | null = null;
  autoStats: boolean;
  /** Baal has fallen this run: Charsi's wares sell between difficulties (Game.ts applyBoughtRank). */
  baalSlain = false;
  /** The hero is one from before the chest cap (or an older bug): over until Akara's re-draft. */
  legacy = false;
  /** Warming up: bigger level gains, so most sequences play a level-99 hero. */
  warm = false;
  /** The run's points as last checked: they never fall within a run. */
  runPoints = 0;
  log: string[] = [];
  private world!: World;
  private build!: Build;

  readonly cls: ClassName;
  readonly random: () => number;

  constructor(cls: ClassName, random: () => number) {
    this.cls = cls;
    this.random = random;
    this.kit = kitFor(cls)!;
    localStorage.clear();
    this.save = { ...loadSave(cls), gold: 0 };
    // Cain freed, his quests to earn (HOR-3213): the Tomes, Books and Tokens a re-draft gives back or is.
    this.save.cain = { freed: cls, quests: {} };
    this.autoStats = random() < 0.5;
    const sim = this;
    this.host = {
      get world() {
        return sim.world;
      },
      get build() {
        return sim.build;
      },
      cls: () => cls,
      difficulty: () => sim.world.difficulty,
      run: () => ({
        xp: sim.xp,
        level: sim.level,
        pendingLevelUps: sim.pendingLevelUps + sim.slotPicks.length,
        pendingChests: [...sim.pendingChests],
        buildFullAt: null,
        ...(sim.continuedAt !== null && { continuedAt: sim.continuedAt, pastBaal: sim.world.pastBaal ?? 1 }),
        ...(sim.world.terror && { terror: sim.world.terror.tier }),
        ...(sim.redraftOwed > 0 && { redraft: sim.redraftOwed }),
      }),
      setRun: (r) => {
        sim.xp = r.xp;
        sim.level = r.level;
        sim.pendingLevelUps = r.pendingLevelUps;
        sim.redraftOwed = r.redraft ?? 0;
        sim.slotPicks = [];
        sim.pendingChests = [...r.pendingChests];
        sim.continuedAt = r.continuedAt ?? null;
        if (r.pastBaal) sim.world.pastBaal = r.pastBaal;
      },
      gearTotals: () => gearTotals({}),
      reset: () => this.reset(),
      hold: () => {},
      loadSkillArt: async () => {},
      settle: () => {
        if (this.autoStats && this.build.unspent) this.autoPlace(() => autoAssign(this.build, this.world.player));
      },
      travel: async () => {},
    };
    this.saver = new RunSaver(() => this.save, this.host);
    this.reset('normal');
  }

  /** The act the run is in, 0-4. */
  act() {
    return this.world.act;
  }

  note(step: string) {
    this.log.push(step);
    if (this.log.length > 400) this.log.shift();
    if (ONLY) console.log(step, this.inRun ? `run L${this.level} ${statPoints(this.build)}p act ${this.world.act} ${this.world.difficulty}` : 'camp', 'kept', keptHero(this.save, this.cls)?.run.level, keptHero(this.save, this.cls) && statPoints(keptHero(this.save, this.cls)!.build), keptHero(this.save, this.cls)?.difficulty, 'run', savedRun(this.save, this.cls)?.run.level, savedRun(this.save, this.cls) && statPoints(savedRun(this.save, this.cls)!.build), savedRun(this.save, this.cls)?.difficulty, savedRun(this.save, this.cls)?.act, 'tomes', tomesReached(this.save, this.cls));
  }

  // ——— A run ———

  /** Game.reset: a new world and build for the class, Charsi's ranks on it, the saver told. */
  private reset(difficulty: Difficulty = this.world?.difficulty ?? 'normal') {
    const player = newPlayer(this.cls, {} as HeroView);
    this.world = {
      difficulty,
      tomesReached: tomesReached(this.save, this.cls),
      time: 0,
      kills: 0,
      gold: 0,
      act: 0,
      actStart: 0,
      player,
      events: [],
      belt: newBelt(2),
      enemies: [],
      pickups: [],
    } as unknown as World;
    this.build = newBuild(this.kit, difficulty);
    applyRunPowerUps(this.save, this.build);
    this.xp = 0;
    this.level = 1;
    this.pendingLevelUps = 0;
    this.pendingChests = [];
    this.slotPicks = ['first'];
    this.redraftOwed = 0;
    this.continuedAt = null;
    this.baalSlain = false;
    this.saver.started(this.cls, this.resuming);
  }

  /** Game.autoPlace: AUTO STATS's spend, the saved run told what it placed. */
  private autoPlace<T>(spend: () => T): T {
    const before = { ...this.build.attributes };
    const spent = spend();
    this.saver.autoPlaced(before);
    return spent;
  }

  /** startClass and resumeRun: a run from `saved` (a new one unless `resume`), into its act, saved as it begins. */
  private async enter(saved: SavedRun | null, difficulty: Difficulty, mode: 'fresh' | 'resume' | 'start' | 'onward' | 'terror') {
    if (mode === 'fresh' || mode === 'onward' || mode === 'start') tierLost(this.save, this.cls, this.random);
    if (mode !== 'resume' && savedRun(this.save, this.cls)) {
      const { run: _, ...hero } = heroOf(this.save, this.cls)!;
      this.save.heroes = { ...this.save.heroes, [this.cls]: hero };
    }
    this.resuming = mode === 'resume';
    if (!saved) {
      this.reset(difficulty);
    } else {
      await restoreRun(this.host, saved, { onward: mode === 'onward', newRun: mode !== 'resume' });
      this.world.difficulty = saved.difficulty;
      this.world.act = saved.act - 1;
      if (saved.run.terror) this.world.terror = { tier: saved.run.terror, level: 0, affixes: [] };
    }
    this.resuming = false;
    this.inRun = true;
    cover(`run: ${mode}${saved?.run.terror ? ' (tier)' : ''}`);
    this.runPoints = statPoints(this.build);
    if (mode === 'onward') this.goOn();
    else if (saved) this.saver.actBegan(this.world.act + 1, this.pendingChests.length);
  }

  /** Game.enterNextDifficulty: past Baal into the next difficulty's Act I, its slot cards and a re-draft's owed picks. */
  private goOn() {
    const on = goOnPastBaal(this.world, this.build);
    if (!on) return;
    cover(this.redraftOwed > 0 ? 'next difficulty, re-draft picks owed' : 'next difficulty');
    this.continuedAt = this.world.time;
    this.slotPicks.push(...on.picks);
    this.pendingLevelUps += this.redraftOwed;
    this.redraftOwed = 0;
    runUnderway(this.save, this.cls, on.next, this.world.time / 60);
    this.world.act = 0;
    this.saver.actBegan(1, this.pendingChests.length);
  }

  /** Experience for `n` levels, up to 99: each a level-up owed, as Game.gainXp gives them. */
  gainLevels(n: number) {
    const { build, world } = this;
    for (let i = 0; i < n && this.level < MAX_LEVEL; i++) {
      this.level++;
      build.level = world.player.level = this.level;
      (build.history ??= []).push('level');
      settleBanked(build);
      gainLevelLife(world.player);
      gearLevelUp(world.player, gearTotals({}), this.level - 1);
      this.pendingLevelUps++;
    }
    world.time += 30;
  }

  /** Game.offerLevelUp, a card picked (or the hand skipped) at random; a hand of attribute points banks. */
  private offerLevelUp() {
    const fill = this.slotPicks.shift();
    if (!fill) this.pendingLevelUps--;
    const { build, world } = this;
    let choices = rollLevelUp(build, world, fill);
    if (!statPointsRoom(build, world)) cover(fill ? 'level-up, capped, slot card' : `level-up, capped${build.level >= MAX_LEVEL ? ' at 99' : ''}`);
    if (banksPoints(choices)) {
      cover('level-up banked');
      bankPoints(build);
      if (this.autoStats) this.autoPlace(() => autoAssign(build, world.player));
      return;
    }
    if (build.rerolls > 0 && this.random() < 0.1) {
      build.rerolls--;
      choices = rollLevelUp(build, world, fill);
    }
    if (build.skips > 0 && this.random() < 0.05) {
      build.skips--;
      return;
    }
    applyChoice(build, world, choices[Math.floor(this.random() * choices.length)]);
  }

  /** Game.openNextChest: a chest's picks, AUTO STATS on its points, the saved run told it's opened. */
  private openNextChest() {
    const actBoss = this.pendingChests.shift()!;
    cover(statPointsRoom(this.build, this.world) ? 'chest' : `chest, capped${this.build.level >= MAX_LEVEL ? ' at 99' : ''}`);
    let lines = openChest(this.build, this.world, actBoss);
    if (this.build.unspent && this.autoStats) lines = this.autoPlace(() => autoAssignChest(this.build, this.world.player, lines));
    this.saver.chestOpened();
  }

  /** What waits: level-ups and chests, in any order (Game opens a waiting chest first; either order must hold). */
  settle() {
    while (this.pendingLevelUps + this.slotPicks.length > 0 || this.pendingChests.length > 0) {
      const ups = this.pendingLevelUps + this.slotPicks.length > 0;
      if (ups && (this.pendingChests.length === 0 || this.random() < 0.5)) this.offerLevelUp();
      else this.openNextChest();
      this.checkRun('settle');
    }
  }

  /** The "+" on the character screen: some of her banked points on an attribute. */
  spend() {
    const { build, world } = this;
    if (!build.unspent) return;
    const attribute = ATTRIBUTES[Math.floor(this.random() * 4)];
    cover('"+" in a run');
    const placed = spendPoints(build, world.player, attribute, this.random() < 0.3 ? build.unspent : 1 + Math.floor(this.random() * 7));
    if (placed) this.saver.pointsPlaced(attribute, placed);
  }

  /** AUTO STATS turned on or off: on, her banked points go at once (Game.update). */
  toggleAuto() {
    this.autoStats = !this.autoStats;
    if (this.inRun && this.autoStats && this.build.unspent) this.autoPlace(() => autoAssign(this.build, this.world.player));
  }

  /** A field chest picked up, or the act's boss down (his chest, the run saved past him, the next act begun). */
  chest(actBoss: boolean) {
    this.pendingChests.push(actBoss);
    if (actBoss && this.world.act < 4) {
      this.saver.actWon(this.world.act + 2);
      this.settle();
      this.world.act++;
      this.world.actStart = this.world.time;
      this.saver.actBegan(this.world.act + 1, this.pendingChests.length);
    }
  }

  /** A checkpoint (a hidden page, the Esc menu, the periodic one). */
  checkpoint() {
    if (this.saver.checkpoint()) writeSave(this.save);
  }

  /** Charsi's attribute rank bought between difficulties (Baal's wares): onto the run's hero, outside her points. */
  buyRank() {
    if (!this.baalSlain) return;
    const id = ATTRIBUTES[Math.floor(this.random() * 4)];
    if ((this.save.ranks[id] ?? 0) >= 10) return;
    const before = rankState(this.save, id);
    this.save.ranks = { ...this.save.ranks, [id]: (this.save.ranks[id] ?? 0) + 1 };
    applyBoughtRank(this.save, id, before, this.world.player, this.build);
    cover('charsi rank');
  }

  /** Save and Exit: the run kept at its act's start, to the camp. Afterwards the live run is gone. */
  saveAndExit() {
    this.checkpoint();
    const live = { unspent: this.build.unspent ?? 0, points: statPoints(this.build) };
    writeSave(this.save);
    this.inRun = false;
    const kept = savedRun(this.save, this.cls);
    if (kept) {
      cover('save and exit, run kept');
      // What CONTINUE gives back: no more points than she stood with, none handed back to place again.
      this.expect(statPoints(kept.build) <= live.points, `Save and Exit kept ${statPoints(kept.build)} points, more than her ${live.points}`);
      this.expect((kept.build.unspent ?? 0) <= live.unspent, `Save and Exit handed back points to place: ${kept.build.unspent ?? 0} unspent, she had ${live.unspent}`);
    }
  }

  /** A death: a tier's costs the tier and a tenth of a level, banking her as she fell. */
  die() {
    this.saver.ended(this.cls);
    if (this.world.terror) tierLost(this.save, this.cls, this.random, 'hero', takeSnapshot(this.host));
    writeSave(this.save);
    this.inRun = false;
  }

  private winRun(): WinRun {
    const tier = this.world.terror?.tier ?? null;
    return { cls: this.cls, difficulty: this.world.difficulty, time: this.world.time, continuedAt: this.continuedAt, tier, replay: !!this.world.terror?.replay, counts: true, snapshot: () => takeSnapshot(this.host), whose: 'hero' };
  }

  /** The last boss falls (Baal, or a tier's): she's banked; past Baal on Normal or Nightmare she may go on in the run. */
  bossFalls() {
    this.settle();
    this.world.act = 4;
    const won = winAtFall(this.save, this.winRun());
    this.saver.ended(this.cls);
    writeSave(this.save);
    this.baalSlain = won.kind === 'baal';
    cover(won.kind === 'baal' ? `baal falls (${this.world.difficulty})` : 'tier cleared');
    if (won.kind === 'baal' && won.kept && this.random() < 0.5) {
      // CONTINUE TO NIGHTMARE: the same run goes on.
      this.buyRank();
      this.goOn();
      return;
    }
    this.settle();
    winAtPortal(this.save, this.winRun(), won);
    writeSave(this.save);
    this.inRun = false;
  }

  // ——— Between runs ———

  /** A waypoint row: a new start from her bank (or a fresh run with none), her saved run banked first. */
  async startFrom(difficulty: Difficulty) {
    if (bankSavedRun(this.save, this.cls)) writeSave(this.save);
    if (keptHero(this.save, this.cls)?.run.redraft) this.redraft(false, 1);
    const start = heroStart(this.save, this.cls, difficulty);
    await this.enter(start?.run ?? null, difficulty, start ? (start.onward ? 'onward' : 'start') : 'fresh');
  }

  /** CONTINUE: her saved run, a half-done re-draft of it finished first. */
  async continueRun() {
    const saved = savedRun(this.save, this.cls);
    if (!saved) return;
    if ((saved.run.redraft ?? 0) > 0) this.redraft(true, 1);
    await this.enter(savedRun(this.save, this.cls)!, saved.difficulty, 'resume');
  }

  /** The Terror tiers: an offer, or a replay of a cleared tier. */
  async terror(replay: boolean) {
    const record = terrorOf(this.save, this.cls);
    if (!record) return;
    bankSavedRun(this.save, this.cls);
    const hero = keptHero(this.save, this.cls);
    if (!hero) return;
    const offer = replay ? (record.cleared >= 1 ? beginReplay(this.save, this.cls, 1 + Math.floor(this.random() * record.cleared), this.random) : null) : takeOffer(this.save, this.cls, Math.floor(this.random() * record.offers.length), this.random);
    if (!offer) return;
    writeSave(this.save);
    await this.enter(tierStart(hero, offer, this.save.ranks.resurrect ?? 0), 'hell', 'terror');
    this.world.terror = { tier: offer.tier, level: 0, affixes: offer.affixes, ...(replay && { replay: true }) } as World['terror'];
  }

  /**
   * Game.redraftKept: her saved run (`onRun`) or her bank re-drafted on the level-up's screens, a card at random each,
   * written at each; `finish` the chance she goes through to the end rather than closing the tab half way.
   */
  redraft(onRun: boolean, finish: number) {
    const target = redraftTarget(this.save, this.cls, onRun);
    if (!target) return;
    const { hero, playing } = target;
    const run = target.onRun;
    const build = redraftBuild(this.save, this.kit, hero, playing);
    let owed = hero.run.redraft ?? 0;
    const world = { ...this.world, player: newPlayer(this.cls, {} as HeroView) } as World;
    const keep = (drafted: SavedRun) => (run ? keepRun(this.save, drafted) : keepRedraft(this.save, this.cls, drafted));
    const write = () => {
      keep(redraftWritten(hero, build, owed));
      writeSave(this.save);
    };
    const passed = new Set<string>();
    // Her picks, placed and still owed: what the reset gave back, exactly, at every card (HOR-3213).
    const picks = heldPicks(this.kit, build) + owed;
    for (let hand = 0; hand < 400; hand++) {
      const choices = redraftChoices(build, owed, playing, passed);
      if (choices.length === 0) break;
      if (this.random() > finish && this.random() < 0.15) {
        cover('re-draft left half done');
        return write();
      }
      const i = Math.floor(this.random() * choices.length);
      if (choices[i].choice.type !== 'evolve') for (const { choice } of choices) if (choice.type === 'evolve') passed.add(`${choice.type}:${choice.id}`);
      owed -= applyRedraft(build, world, choices[i].choice, choices[i].levels).placed;
      this.expect(heldPicks(this.kit, build) + owed === picks, `a re-draft's picks went from ${picks} to ${heldPicks(this.kit, build) + owed}`);
      write();
      if (choices.every(({ choice }) => choice.type === 'evolve')) break;
    }
    legitAgain(this.save);
    write();
    cover(onRun && run ? 're-draft of her saved run' : 're-draft of her bank');
  }

  /** Akara's re-draft: free while she has one, else paid; her bank and saved run reset, and she re-drafts where she stands. */
  akara() {
    if (!keptHero(this.save, this.cls)) return;
    const overNow = pointsOver(this.save, this.cls);
    if (!overNow && !freeReset(this.save, this.cls)) this.save.gold += resetPrice(this.save, this.cls);
    const paid = { gold: this.save.gold, resets: JSON.stringify(this.save.resets ?? {}), count: JSON.stringify(this.save.paidResets ?? {}) };
    const before = { kept: keptHero(this.save, this.cls)!, run: savedRun(this.save, this.cls) };
    const owed = (hero: SavedRun) => legitMost(this.save, this.kit, hero).points;
    const want = { kept: owed(before.kept), run: before.run && owed(before.run) };
    const free = !!freeReset(this.save, this.cls);
    const chosen = this.chosenQuests();
    this.expect(resetHero(this.save, this.cls) !== null, 'Akara refused a re-draft she could pay for');
    // Cain's Tomes and Books back to read again (HOR-3213), handed over as Game.cainHandOver hands them.
    handOver(this.save, this.cls);
    this.expect(this.chosenQuests() === 0, `Akara's re-draft left ${this.chosenQuests()} Tomes and Books read`);
    if (chosen) cover('akara, Tomes and Books back');
    // An older build's points over D2's cost her neither gold nor a free reset to clear.
    if (overNow) this.expect(this.save.gold === paid.gold && JSON.stringify(this.save.resets ?? {}) === paid.resets && JSON.stringify(this.save.paidResets ?? {}) === paid.count, 'a re-draft to clear points over D2\'s cost her');
    cover(`akara: ${overNow ? 'over, free' : free ? 'free' : 'paid'}${before.run ? ', with a run' : ''}${this.legacy ? ', an older build\'s hero' : ''}${before.kept.run.level >= MAX_LEVEL ? ', level 99' : ''}`);
    // Each gives back what she had, or a legit hero's where that's less: never less for a legit one.
    for (const [key, was] of [['kept', before.kept], ['run', before.run]] as const) {
      if (!was) continue;
      const now = key === 'kept' ? keptHero(this.save, this.cls)! : savedRun(this.save, this.cls)!;
      const limit = Math.floor(want[key]! / ATTRIBUTE_POINTS) * ATTRIBUTE_POINTS;
      this.expect(limit <= most(was.build), `legitMost ${want[key]} past D2's ${most(was.build)} at level ${was.run.level}`);
      // What she had, or legitMost's where that's less; and a legit hero never has more than legitMost's.
      if (!this.legacy) this.expect(statPoints(was.build) <= limit, `Akara's re-draft took points from a legit ${key}: ${statPoints(was.build)}, legitMost ${want[key]} at level ${was.run.level}`);
      const back = Math.min(statPoints(was.build), limit);
      this.expect(statPoints(now.build) === back, `Akara's re-draft gave back ${statPoints(now.build)} points of her ${key}'s ${statPoints(was.build)} (legitMost ${want[key]}, level ${was.run.level})`);
    }
    writeSave(this.save);
    this.legacy = false;
    this.redraft(true, 0.8);
  }

  // ——— Cain's quests (HOR-3213) ———

  /** The Tomes and Books she has read: each a choice a re-draft gives back. */
  chosenQuests() {
    const marks = this.save.cain?.quests?.[this.cls] ?? {};
    return QUEST_IDS.filter((id) => ['tome', 'book'].includes(questDef(id).reward) && marks[id] && marks[id] !== 'o' && marks[id] !== 'g').length;
  }

  /** Her bag's quest items of `kind`, hers to use (their quests at given). */
  private questItems(kind: 'tome' | 'book' | 'token'): Item[] {
    const marks = this.save.cain?.quests?.[this.cls] ?? {};
    return (this.save.inventoryByClass[this.cls] ?? []).filter((item) => questItemKind(item) === kind && !!item.quest && marks[item.quest] === 'g');
  }

  /**
   * A quest of Cain's done: a Tome, a Book or a Token owed, then handed over. A hero earns two Tokens; the fuzz hands a
   * spent one back now and then (resetting its mark, which no play does) so the Token's paths run often enough.
   */
  earnQuest() {
    const marks = ((this.save.cain!.quests ??= {})[this.cls] ??= {});
    const ids = QUEST_IDS.filter((id) => ['tome', 'book', 'token'].includes(questDef(id).reward));
    const id = ids[Math.floor(this.random() * ids.length)] as QuestId;
    if (marks[id] && !(questDef(id).reward === 'token' && marks[id] === 'u')) return;
    marks[id] = 'o';
    handOver(this.save, this.cls);
    writeSave(this.save);
    cover(`quest earned (${questDef(id).reward})`);
  }

  /** A Tome or a Book in her bag read, in the camp or a run: its gift once, its mark the choice. */
  readQuest() {
    const tomes = this.questItems('tome');
    const books = this.questItems('book');
    const all = [...tomes, ...books];
    if (!all.length) return;
    const item = all[Math.floor(this.random() * all.length)];
    const before = JSON.stringify(cainGifts(this.save, this.cls));
    if (questItemKind(item) === 'tome') {
      this.expect(useQuestItem(this.save, this.cls, item, ATTRIBUTES[Math.floor(this.random() * 4)]).kind === 'used', 'a Tome of hers was refused');
    } else {
      const free = [1, 2, 3].filter((tree) => !booksRead(this.save, this.cls).includes(tree));
      if (!free.length) return;
      this.expect(useQuestItem(this.save, this.cls, item, free[Math.floor(this.random() * free.length)]).kind === 'used', 'a Book of hers was refused');
    }
    this.expect(JSON.stringify(cainGifts(this.save, this.cls)) !== before, 'a Tome or Book read gave nothing');
    writeSave(this.save);
    cover(`${questItemKind(item) === 'tome' ? 'tome' : 'book'} read${this.inRun ? ' in a run' : ''}`);
  }

  /** What a Token's re-draft must not touch: her gold, her free resets, her paid count. */
  private purse() {
    return JSON.stringify([this.save.gold, this.save.resets ?? {}, this.save.paidResets ?? {}]);
  }

  /** A Token of Absolution used in the camp (meta.ts absolve): Akara's re-draft, free, and re-drafted where she stands. */
  tokenCamp() {
    const [token] = this.questItems('token');
    const bank = keptHero(this.save, this.cls);
    if (!token || !bank) return;
    const purse = this.purse();
    const before = { kept: bank, run: savedRun(this.save, this.cls) };
    const want = (hero: SavedRun) => Math.floor(legitMost(this.save, this.kit, hero).points / ATTRIBUTE_POINTS) * ATTRIBUTE_POINTS;
    const picks = (hero: SavedRun) => Math.min(legitMost(this.save, this.kit, hero).picks, heldPicks(this.kit, hero.build) + (hero.run.redraft ?? 0));
    const use = absolve(this.save, this.cls, token);
    this.expect(use?.kind === 'used', 'a Token of hers was refused in the camp');
    this.expect(this.purse() === purse, "a Token's re-draft cost her gold or a free reset");
    this.expect(this.questItems('token').every((t) => t.id !== token.id), 'a Token used is still in her bag');
    this.expect(this.chosenQuests() === 0, `a Token's re-draft left ${this.chosenQuests()} Tomes and Books read`);
    for (const [key, was] of [['kept', before.kept], ['run', before.run]] as const) {
      if (!was) continue;
      const now = key === 'kept' ? keptHero(this.save, this.cls)! : savedRun(this.save, this.cls)!;
      this.expect(statPoints(now.build) === Math.min(statPoints(was.build), want(was)), `a Token gave back ${statPoints(now.build)} points of her ${key}'s ${statPoints(was.build)}`);
      this.expect((now.run.redraft ?? 0) === picks(was) && now.build.skills.length === 0, `a Token gave her ${key} ${now.run.redraft ?? 0} picks to re-draft, she held ${picks(was)}`);
    }
    cover(`token in the camp${before.run ? ', with a run' : ''}${this.legacy ? ", an older build's hero" : ''}`);
    writeSave(this.save);
    this.legacy = false;
    this.redraft(true, 0.8);
  }

  /**
   * A Token of Absolution used in a run (Game.useToken, redraftLive): absolveInRun, the run's counter of owed picks
   * folded in, checkpointed; then the level-up's screens, a card at random each, or the tab closed half way.
   */
  tokenRun() {
    const [token] = this.questItems('token');
    if (!token || !keptHero(this.save, this.cls)) return;
    const purse = this.purse();
    const { build, world } = this;
    const most = legitMost(this.save, this.kit, captureRun(this.host));
    const points = Math.min(statPoints(build), Math.floor(most.points / ATTRIBUTE_POINTS) * ATTRIBUTE_POINTS);
    const picks = Math.min(most.picks, heldPicks(this.kit, build) + this.redraftOwed);
    const result = absolveInRun(this.save, this.cls, token, this.host, this.saver);
    this.expect(result?.use.kind === 'used', 'a Token of hers was refused in a run');
    let owed = result!.owed;
    this.redraftOwed = 0;
    this.checkpoint();
    writeSave(this.save);
    this.expect(this.purse() === purse, "a Token's re-draft in a run cost her gold or a free reset");
    this.expect(this.chosenQuests() === 0, `a Token's re-draft in a run left ${this.chosenQuests()} Tomes and Books read`);
    this.expect(statPoints(build) === points, `a Token in a run gave back ${statPoints(build)} points, she held ${points}`);
    this.expect(owed === picks && build.skills.length === 0, `a Token in a run gave ${owed} picks to re-draft, she held ${picks}`);
    const saved = savedRun(this.save, this.cls);
    this.expect(!saved || saved.build.skills.length === 0, 'the act start her saved run keeps carries her old build over a Token');
    this.runPoints = statPoints(build);
    this.legacy = false;
    // The re-draft's own Reroll, Skip and Banish, a new run's (Game.redraftLive); hers back after.
    const kept = { rerolls: build.rerolls, skips: build.skips, banishes: build.banishes };
    const fresh = newBuild(this.kit, 'normal');
    applyRunPowerUps(this.save, fresh);
    Object.assign(build, { rerolls: fresh.rerolls, skips: fresh.skips, banishes: fresh.banishes });
    const passed = new Set<string>();
    for (let hand = 0; hand < 400; hand++) {
      const choices = redraftChoices(build, owed, world.difficulty, passed);
      if (choices.length === 0) break;
      if (this.random() < 0.03) {
        // The tab closed half way: what pagehide keeps, then the run is gone.
        cover('token in a run, its tab closed half way');
        this.saveAndExit();
        return;
      }
      const i = Math.floor(this.random() * choices.length);
      if (choices[i].choice.type !== 'evolve') for (const { choice } of choices) if (choice.type === 'evolve') passed.add(`${choice.type}:${choice.id}`);
      owed -= applyRedraft(build, world, choices[i].choice, choices[i].levels).placed;
      this.expect(heldPicks(this.kit, build) + owed === picks, `a Token's re-draft in a run holds ${heldPicks(this.kit, build) + owed} picks, she had ${picks}`);
      if (choices.every(({ choice }) => choice.type === 'evolve')) break;
    }
    Object.assign(build, kept);
    build.banished.clear();
    this.redraftOwed = owed;
    legitAgain(this.save);
    if (this.autoStats && build.unspent) this.autoPlace(() => autoAssign(build, world.player));
    writeSave(this.save);
    this.expect(statPoints(build) === points, `a Token's re-draft in a run ended with ${statPoints(build)} points, she held ${points}`);
    const refused = refusedFor(this.save, this.cls, build);
    this.expect(refused.every((reason) => !['points', 'attributes', 'skills', 'edited'].includes(reason)), `the service refuses her clear after a Token: ${refused.join(', ')}`);
    cover(`token in a run${world.terror ? ' (tier)' : ''}`);
  }

  /** Each Tome and Book she earned lands once: read (none in her bag), in her bag to read (one), or owed with Cain (none). */
  checkQuests(step: string) {
    const marks = this.save.cain?.quests?.[this.cls] ?? {};
    const bag = [...(this.save.inventoryByClass[this.cls] ?? []), ...(this.save.stashTabs[this.cls] ?? [])];
    let tomes = 0;
    let books = 0;
    for (const id of QUEST_IDS) {
      const reward = questDef(id).reward;
      const mark = marks[id];
      if (!mark || (reward !== 'tome' && reward !== 'book' && reward !== 'token')) continue;
      const items = bag.filter((item) => item.quest === id).length;
      this.expect(items === (mark === 'g' ? 1 : 0), `${id} (${mark}) has ${items} items in her bag (${step})`);
      if (mark !== 'o' && mark !== 'g' && mark !== 'u') reward === 'tome' ? tomes++ : books++;
    }
    const gifts = cainGifts(this.save, this.cls);
    this.expect(ATTRIBUTES.reduce((n, a) => n + gifts.attributes[a], 0) === 5 * tomes && gifts.trees.reduce((n, t) => n + t, 0) === books, `her Tomes and Books give ${JSON.stringify(gifts)}, ${tomes} and ${books} read (${step})`);
  }

  /** The camp's "+" (HOR-2900): points on the hero the camp stands, and her bank as far as it has them. */
  campPlace() {
    const self = campSelf(this.save, this.cls);
    if (!self?.build.unspent) return;
    const before = statPoints(self.build);
    cover(self === savedRun(this.save, this.cls) ? 'camp "+", her saved run' : 'camp "+", her bank');
    spendCampPoints(this.save, this.cls, ATTRIBUTES[Math.floor(this.random() * 4)], 1 + Math.floor(this.random() * self.build.unspent));
    writeSave(this.save);
    this.expect(statPoints(campSelf(this.save, this.cls)!.build) === before, 'the camp\'s "+" changed her points');
  }

  /** Akara's start over: she's retired whole, and a new hero starts at level 1 (her saved run ended first). */
  restart() {
    if (this.legacy) return;
    endHeroRun(this.save, this.cls);
    if (canRestart(this.save, this.cls) && restartHero(this.save, this.cls)) cover('start over');
    writeSave(this.save);
  }

  /** Akara's swap: a retired hero back in (her saved run ended first). */
  swap() {
    const list = retiredOf(this.save, this.cls);
    if (this.legacy || list.length === 0) return;
    endHeroRun(this.save, this.cls);
    if (swapRetired(this.save, this.cls, Math.floor(this.random() * list.length))) cover('swap');
    writeSave(this.save);
  }

  /** The game closed and opened again: the save read back (its histories folded, its runs and banks checked). */
  reload() {
    writeSave(this.save);
    const at = (s: Save) => [keptHero(s, this.cls), savedRun(s, this.cls)].map((h) => h && statPoints(h.build));
    const was = at(this.save);
    const long = [keptHero(this.save, this.cls), savedRun(this.save, this.cls)].some((h) => (h?.build.history.length ?? 0) > 2000);
    cover(long ? 'reload, a history folded' : 'reload');
    const quests = (s: Save) => JSON.stringify([Object.entries(s.cain?.quests?.[this.cls] ?? {}).sort(), (s.inventoryByClass[this.cls] ?? []).filter((i) => i.type === 'quest').map((i) => i.quest).sort()]);
    const had = quests(this.save);
    this.save = loadSave(this.cls);
    this.expect(JSON.stringify(at(this.save)) === JSON.stringify(was), `the save read back holds ${at(this.save)} points, it was written with ${was}`);
    this.expect(quests(this.save) === had, `the save read back changed Cain's quests or her quest items: ${had} → ${quests(this.save)}`);
  }

  // ——— The checks ———

  expect(ok: boolean, why: string) {
    if (!ok) throw new Broke(`${this.cls}: ${why}\n  after: ${this.log.slice(-25).join(' → ')}`);
  }

  /** One build's points: within D2's (unless she's a hero from before the cap), the leaderboard's count the same. */
  private checkBuild(where: string, b: Points | null | undefined, legit: boolean) {
    if (!b) return;
    const points = statPoints(b);
    this.expect(historyPoints(boardPoints(b)) === points, `${where}: the leaderboard counts ${historyPoints(boardPoints(b))} points, the game ${points}`);
    this.expect(overPoints({ hero: { level: b.level, points: boardPoints(b) } } as never) === over(b), `${where}: the leaderboard's points flag and the game's disagree`);
    const folded = foldHistory(b.history ?? []);
    this.expect(statPoints({ history: folded, unspent: b.unspent }) === points, `${where}: folding her history changed her points`);
    if (legit) this.expect(points <= most(b), `${where}: ${points} stat points at level ${b.level}, D2 gives ${most(b)}`);
  }

  /** The run's hero as she stands, and her points never fall within the run. */
  checkRun(step: string) {
    if (!this.inRun) return;
    this.checkBuild(`the run (${step})`, this.build, !this.legacy);
    const points = statPoints(this.build);
    this.expect(points >= this.runPoints, `the run's points fell from ${this.runPoints} to ${points} (${step})`);
    this.runPoints = points;
    const shown = standing(this.save, this.cls, this.build);
    // A legit hero's runs count, whatever she has re-drafted (HOR-3213): never flagged, for points or anything else.
    if (!this.legacy) this.expect(shown.counts, `the run's standing says ${JSON.stringify(shown)} (${step})`);
  }

  /** Every build the save holds of her: her bank, her saved run, each retired copy; and the standing the camp shows. */
  check(step: string) {
    this.checkRun(step);
    this.checkQuests(step);
    const hero = heroOf(this.save, this.cls);
    this.checkBuild('her bank', hero?.kept?.build, !this.legacy);
    this.checkBuild('her saved run', hero?.run?.build, !this.legacy);
    for (const [i, copy] of retiredOf(this.save, this.cls).entries()) {
      this.checkBuild(`retired ${i}'s bank`, copy.kept?.build, true);
      this.checkBuild(`retired ${i}'s run`, copy.run?.build, true);
    }
    const self = campSelf(this.save, this.cls);
    const shown = standing(this.save, this.cls, this.inRun ? this.build : (self?.build ?? null));
    if (!this.legacy) this.expect(shown.counts, `the character screen says her runs don't count: ${JSON.stringify(shown)} (${step})`);
    // A hero from before the chest cap is told so while she is over, and only then.
    else if (self && over(self.build) && !this.inRun) this.expect(!shown.counts && shown.why === 'points', 'an over hero is not told so');
  }
}

/** The hero's bank and saved run made as an older build left them: `extra` more banked points than D2 gives. */
function makeLegacy(sim: Sim, extra: number, spendSome: boolean) {
  const add = (hero: SavedRun | null | undefined) => {
    if (!hero) return hero;
    const build = { ...hero.build, history: [...hero.build.history] };
    for (let i = 0; i < extra / ATTRIBUTE_POINTS; i++) build.history.push('bank');
    build.unspent = (build.unspent ?? 0) + extra;
    let out: SavedRun = { ...hero, build };
    if (spendSome) {
      // Spent one at a time with the "+", as an older build's history has them (long: folded as it's written).
      let left = Math.floor(build.unspent * 0.8);
      for (const a of ATTRIBUTES) {
        const n = Math.floor(left / (4 - ATTRIBUTES.indexOf(a)));
        left -= n;
        out = { ...out, build: { ...out.build, attributes: { ...out.build.attributes, [a]: out.build.attributes[a] + n }, history: [...out.build.history, ...Array.from({ length: n }, () => `point:${a}`)], unspent: (out.build.unspent ?? 0) - n } };
      }
      if (!out.build.unspent) {
        const { unspent: _, ...rest } = out.build;
        out = { ...out, build: rest };
      }
    }
    return out;
  };
  const hero = heroOf(sim.save, sim.cls)!;
  sim.save.heroes = { ...sim.save.heroes, [sim.cls]: { ...hero, ...(hero.kept && { kept: add(hero.kept) }), ...(hero.run && { run: add(hero.run) }) } };
  sim.legacy = true;
  const long = [heroOf(sim.save, sim.cls)?.kept, heroOf(sim.save, sim.cls)?.run].some((h) => (h?.build.history.length ?? 0) > 2000);
  cover(long ? 'an older build\'s hero, her history folded' : 'an older build\'s hero');
  writeSave(sim.save);
  sim.save = loadSave(sim.cls);
}

const DIFFS: Difficulty[] = ['normal', 'nightmare', 'hell'];

/** One random step, in the run or between runs. */
async function step(sim: Sim) {
  const r = sim.random();
  if (sim.inRun) {
    if (r < 0.3) {
      const n = sim.random() < (sim.warm ? 0.5 : 0.15) ? 10 + Math.floor(sim.random() * 30) : 1 + Math.floor(sim.random() * 4);
      sim.note(`levels+${n}`);
      sim.gainLevels(n);
    } else if (r < 0.45) {
      sim.note('chest');
      sim.chest(false);
    } else if (r < 0.55) {
      sim.note('act boss');
      sim.chest(true);
    } else if (r < 0.62) {
      sim.note('+');
      sim.spend();
    } else if (r < 0.65) {
      sim.note('auto stats');
      sim.toggleAuto();
    } else if (r < 0.7) {
      sim.note('checkpoint');
      sim.checkpoint();
    } else if (r < 0.75) {
      sim.note('charsi rank');
      sim.buyRank();
    } else if (r < 0.84) {
      sim.note('save and exit');
      sim.settle();
      sim.saveAndExit();
    } else if (r < 0.89) {
      sim.note('death');
      sim.die();
    } else if (r < 0.905) {
      sim.note('read a quest item');
      sim.readQuest();
    } else if (r < 0.935) {
      sim.note('token in a run');
      sim.tokenRun();
    } else if (sim.act() >= 3 || sim.random() < (sim.warm ? 0.6 : 0.3)) {
      sim.note('boss falls');
      sim.bossFalls();
    }
    if (sim.inRun && sim.random() < 0.7) sim.settle();
    return;
  }
  const open = unlockedDifficulties(sim.save, sim.cls);
  if (r < 0.3) {
    const d = open[Math.floor(sim.random() * open.length)];
    sim.note(`start ${d}`);
    await sim.startFrom(d);
  } else if (r < 0.45) {
    sim.note('continue');
    await sim.continueRun();
  } else if (r < (terrorOf(sim.save, sim.cls) ? 0.62 : 0.55)) {
    const replay = sim.random() < 0.3;
    sim.note(replay ? 'tier replay' : 'tier');
    await sim.terror(replay);
  } else if (r < 0.64) {
    sim.note('akara');
    sim.akara();
  } else if (r < 0.7) {
    sim.note('akara redraft');
    sim.redraft(true, 1);
  } else if (r < 0.8) {
    sim.note('camp +');
    sim.campPlace();
  } else if (r < 0.84) {
    sim.note('reload');
    sim.reload();
  } else if (r < 0.87) {
    sim.note('auto stats');
    sim.toggleAuto();
  } else if (r < 0.9) {
    sim.note('start over');
    sim.restart();
  } else if (r < 0.93) {
    sim.note('swap');
    sim.swap();
  } else if (r < 0.96) {
    sim.note('quest earned');
    sim.earnQuest();
  } else if (r < 0.975) {
    sim.note('read a quest item');
    sim.readQuest();
  } else if (r < 0.995) {
    sim.note('token in the camp');
    sim.tokenCamp();
  } else {
    sim.note('start normal');
    await sim.startFrom(DIFFS[0]);
  }
}

/** A sequence from `seed`: a hero played on from level 1 (or her bank at some level, legit or an older build's). */
async function sequence(cls: ClassName, seed: number, steps: number) {
  seedRandom(seed);
  const sim = new Sim(cls, simRandom);
  // Most sequences start from a hero already some way up, played there by the same steps.
  const warm = simRandom() < 0.8 ? 20 + Math.floor(simRandom() * 120) : 0;
  sim.warm = true;
  for (let i = 0; i < warm; i++) {
    await step(sim);
    sim.check('warm-up');
  }
  sim.warm = false;
  if (simRandom() < 0.25 && keptHero(sim.save, cls)) {
    if (sim.inRun) {
      sim.settle();
      sim.saveAndExit();
    }
    // A few points over (an older build's level-up after a chest, HOR-2972), or hundreds to thousands (before the cap).
    const extra = ATTRIBUTE_POINTS * (1 + Math.floor(simRandom() * (simRandom() < 0.5 ? 3 : simRandom() < 0.7 ? 400 : 1000)));
    sim.note(`older build: +${extra}`);
    makeLegacy(sim, extra, simRandom() < 0.5);
    sim.check('older build');
  }
  for (let i = 0; i < steps; i++) {
    await step(sim);
    sim.check(sim.log.at(-1) ?? '');
  }
  const top = Math.max(keptHero(sim.save, cls)?.run.level ?? 0, savedRun(sim.save, cls)?.run.level ?? 0);
  cover(top >= MAX_LEVEL ? 'ended at 99' : top >= 80 ? 'ended at 80-98' : 'ended under 80');
  if (terrorOf(sim.save, cls)) cover('ended with the tiers open');
  return sim;
}

beforeEach(() => localStorage.clear());

describe('no legit hero passes D2\'s stat points, nor loses any she\'s owed (HOR-3128)', () => {
  for (const cls of CLASSES) {
    test(`${cls}: seeded sequences of every path`, async () => {
      for (let seed = 1; seed <= SEQUENCES; seed++) {
        const at = CLASSES.indexOf(cls) * 100_000 + seed;
        if (ONLY && ONLY !== at) continue;
        try {
          await sequence(cls, at, 60);
        } catch (error) {
          if (error instanceof Error) error.message = `seed ${at}: ${error.message}`;
          throw error;
        }
      }
    }, 600_000);
  }
});

const ONLY = Number(process.env.FUZZ_ONLY ?? 0);
/**
 * Sequences a class: 60 in the suite (420 in all, some ten seconds); FUZZ_SEQUENCES=600 for thousands, FUZZ_ONLY=<seed>
 * to replay one failure step by step, FUZZ_COVERAGE=<file> for how often each path ran.
 */
const SEQUENCES = Number(process.env.FUZZ_SEQUENCES ?? 60);
afterAll(() => {
  if (process.env.FUZZ_COVERAGE) writeFileSync(process.env.FUZZ_COVERAGE, JSON.stringify(Object.fromEntries([...SEEN].sort()), null, 1));
});

/** A bank as Baal (or a tier) left her: `level`, `banks` level-ups banked as points and none spent, on `difficulty`. */
function bankAt(cls: ClassName, level: number, banks: number, difficulty: Difficulty, act = 5): SavedRun {
  const history = [...Array.from({ length: level - 1 }, () => 'level'), ...Array.from({ length: banks }, () => 'bank')];
  const continued = difficulty !== 'normal';
  return {
    version: 1,
    cls,
    difficulty,
    act,
    time: 1800,
    run: { xp: 0, level, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, ...(continued && { continuedAt: 900, pastBaal: difficulty === 'hell' ? 2 : 1 }) },
    build: { level, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 2, skips: 2, banishes: 2, history, ...(banks > 0 && { unspent: ATTRIBUTE_POINTS * banks }) },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  };
}

describe("the report's Paladin (HOR-3128): level 99, over D2's from an older build, his free re-draft taken", () => {
  // 20261024.2 gave a level-99 hero's new difficulty slot cards as points past the cap: 525 where D2 gives 505. The
  // owner let 20 past count (HOR-4068, 28 Oct): he counts as he is, and owes no re-draft.
  test('at 525 he counts, with no free re-draft owed', () => {
    const save = loadSave('paladin');
    save.heroes = { paladin: { kept: bankAt('paladin', 99, 105, 'hell') } };
    save.unlocked = { paladin: 'hell' };
    writeSave(save);
    const loaded = loadSave('paladin');
    expect(statPoints(keptHero(loaded, 'paladin')!.build)).toBe(525);
    expect(standing(loaded, 'paladin', campSelf(loaded, 'paladin')!.build)).toEqual({ counts: true });
    expect(pointsOver(loaded, 'paladin')).toBe(false);
  });

  test("five more, 530: Akara's re-draft clears it for nothing, his free resets and gold untouched, and his standing counts at once", () => {
    const save = loadSave('paladin');
    save.heroes = { paladin: { kept: bankAt('paladin', 99, 106, 'hell') } };
    save.unlocked = { paladin: 'hell' };
    save.resets = { paladin: ['nightmare', 'hell'] };
    save.redraftsRepaired = true;
    save.redraftEvolutionsRepaired = true;
    save.gold = 0;
    writeSave(save);
    const loaded = loadSave('paladin');
    expect(standing(loaded, 'paladin', campSelf(loaded, 'paladin')!.build)).toMatchObject({ counts: false, why: 'points', points: 530, most: 505 });
    expect(freeReset(loaded, 'paladin')).toBeNull();
    expect(pointsOver(loaded, 'paladin')).toBe(true);
    expect(resetHero(loaded, 'paladin')).toBe('free');
    expect(loaded.gold).toBe(0);
    expect(loaded.resets).toEqual({ paladin: ['nightmare', 'hell'] });
    expect(loaded.paidResets).toBeUndefined();
    expect(statPoints(keptHero(loaded, 'paladin')!.build)).toBe(505);
    // The camp's line reads the save: it counts before any run.
    expect(standing(loaded, 'paladin', campSelf(loaded, 'paladin')!.build)).toEqual({ counts: true });
    expect(pointsOver(loaded, 'paladin')).toBe(false);
    // Legit again, his next re-draft is the paid one it was.
    expect(resetHero(loaded, 'paladin')).toBeNull();
  });
});

describe("Akara's re-draft keeps the Tome of the difficulty she stands in (HOR-3128)", () => {
  test('banked as she stood in Nightmare past its Act III, replaying it from Act I, she keeps its five', () => {
    const save = loadSave('sorceress');
    // Nightmare open, Hell not: her Tomes are Normal's and Nightmare's (400 at level 79), her bank framed as she stood.
    save.unlocked = { sorceress: 'nightmare' };
    const run = bankAt('sorceress', 79, 80, 'nightmare', 1);
    save.heroes = { sorceress: { kept: bankAt('sorceress', 79, 80, 'nightmare'), run } };
    save.gold = 10_000;
    expect(tomesReached(save, 'sorceress')).toBe(2);
    expect(resetHero(save, 'sorceress')).not.toBeNull();
    expect(statPoints(keptHero(save, 'sorceress')!.build)).toBe(400);
    expect(statPoints(savedRun(save, 'sorceress')!.build)).toBe(400);
  });
});

describe("how the report's Paladin went over on 20261024.2 stays closed (HOR-2972, HOR-3128)", () => {
  test("a full level-99 build at D2's 505: a chest before her level-up, a new difficulty's slot cards and a re-draft's owed picks give none past it", () => {
    seedRandom(3);
    const build = newBuild(kitFor('paladin')!, 'hell');
    const world = { difficulty: 'hell', time: 0, kills: 0, gold: 0, act: 2, actStart: 0, tomesReached: 3, player: newPlayer('paladin', {} as HeroView), events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
    for (let level = 2; level <= 98; level++) {
      build.level = level;
      (build.history ??= []).push('level');
    }
    // Every skill, passive and tree at its most, as a level-98 Terror hero's, and her points at D2's.
    for (let i = 0; i < 3000; i++) {
      const pick = rollLevelUp(build, world).find((c) => c.type !== 'attribute' && c.type !== 'potion' && c.type !== 'gold');
      if (!pick) break;
      applyChoice(build, world, pick);
    }
    while (statPoints(build) + ATTRIBUTE_POINTS <= d2StatPointsAtClear(build.level)) bankPoints(build);
    const take = (fill?: Fill) => {
      const choices = rollLevelUp(build, world, fill);
      if (banksPoints(choices)) bankPoints(build);
      else applyChoice(build, world, choices.find((c) => c.type === 'attribute') ?? choices[0]);
    };
    build.level = 99;
    build.history!.push('level');
    for (let i = 0; i < 20; i++) openChest(build, world, false);
    take();
    expect(statPoints(build)).toBe(505);
    // Past a Baal (a replay gone on, a bank's start): yesterday's build gave these four 20 points past D2's.
    goOnPastBaal(Object.assign(world, { difficulty: 'nightmare', act: 4 }), build);
    for (const fill of ['skill', 'skill', 'passive', 'passive'] as const) take(fill);
    for (let owed = 0; owed < 10; owed++) take();
    expect(statPoints(build)).toBe(505);
  });
});

describe('a run goes on past Baal twice at most (HOR-3128)', () => {
  test("a Hell hero's Nightmare replay gone on into Hell is read back, and one a build before wrote at 3", () => {
    const world = { difficulty: 'nightmare', pastBaal: 2 } as World;
    goOnPastBaal(world, newBuild(kitFor('amazon')!, 'nightmare'));
    expect(world.pastBaal).toBe(2);
    // Set aside as unreadable before, the hero comes back (meta.ts recoverAside), read as 2.
    const kept = bankAt('amazon', 90, 0, 'hell');
    const three = { ...kept, run: { ...kept.run, pastBaal: 3 } };
    expect(readKept(JSON.parse(JSON.stringify(three)), 'amazon')?.run.pastBaal).toBe(2);
    expect(readSavedRun(JSON.parse(JSON.stringify({ ...three, act: 2 })), 'amazon')?.run.pastBaal).toBe(2);
  });
});
