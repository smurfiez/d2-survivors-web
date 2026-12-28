// HOR-2607 (and HOR-2658, its duplicate): two players went back to Hell after Terror runs, for Cain's Hell quests, and
// the replay started them about ten levels lower (a Druid at 86 after about 95, a Barbarian at 88). The user's rule
// (HOR-2275) is one hero per class, whose level and build are hers on any difficulty, and both players asked that only
// Akara ever set her back. Every start reads her bank (meta.ts heroStart), and her bank stood at her last tier clear:
// a Terror death took a tenth of a level's experience off it and dropped what she had gained in the tier (the death
// screen said only the tenth), and a waypoint row that ended her saved tier run did the same. Now a tier death banks her
// as she fell before the tenth (terror.ts tierLost's `stands`), and a start that ends a saved tier run banks her as it
// stands first (meta.ts bankSavedRun). A death from Normal to Hell still sends her back to her last Baal (the user's
// rule, HOR-2240), and so does a start that ends a Normal to Hell run (HOR-7682, the owner's of 11 Nov): banked as it
// stood, Save and Exit then any waypoint row kept its levels, and a death after cost none of them.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import { xpForLevel } from '../src/game/experience.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import {
  addRetired,
  bankHero,
  bankSavedRun,
  campSelf,
  dropRun,
  endHeroRun,
  heroStart,
  keepRun,
  keptHero,
  loadSave,
  restartHero,
  retiredOf,
  runEndBack,
  savedRun,
  standingBank,
  standingHero,
  swapRetired,
  writeSave,
  type Save,
} from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { beginReplay, beginTier, openTerror, terrorOf, tierCleared, TIER_DEATH_XP, tierLeft, tierLost, tierStart } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, difficultySlots, newBuild, rollChoices, skillSlots, type Build } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const CLS: ClassName = 'druid';
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** A run's host without Pixi, as tests/resetWithRun.test.ts has it. */
function fakeHost(cls: ClassName) {
  const kit = kitFor(cls)!;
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
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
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

/** `host`'s hero `levels` levels on, a card at random each, and `xp` into the last. */
function level(host: RunHost, levels: number, xp = 0) {
  const { world, build } = host;
  for (let i = 0; i < levels; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
  }
  host.run().xp = xp;
}

const skills = (hero: SavedRun) => hero.build.skills.map((s) => `${s.id} ${s.level}`).join(', ');

/**
 * The reporter's save: a Druid banked at level 85 as Hell's Baal fell (Hell's slots, the tiers open, three cleared),
 * Charsi's ranks bought and gear worn, and the host playing her.
 */
function reporter() {
  seedRandom(7);
  const host = fakeHost(CLS);
  level(host, 84, 1000);
  host.world.difficulty = 'hell';
  host.build.slots = difficultySlots('hell');
  host.world.time = 3000;
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' }, baalSlain: { [CLS]: 'hell' }, ranks: { strength: 10, magicFind: 10 }, gold: 5000 };
  save.equippedByClass = { [CLS]: { weapon: { code: 'eld', quality: 'unique', name: "Ondal's Wisdom" } } } as unknown as Save['equippedByClass'];
  bankHero(save, clone(takeSnapshot(host)));
  openTerror(save, CLS);
  for (let tier = 1; tier <= 3; tier++) tierCleared(save, CLS, tier);
  return { host, save };
}

/** A tier run from her bank, as Game.startTerror plays it, ten levels on in it. */
async function tierRun(host: RunHost, save: Save) {
  // An act's offer, not the Moo Moo Farm's, as the players' were.
  const offer = beginTier(save, CLS, terrorOf(save, CLS)!.offers.findIndex((o) => !o.cow))!;
  await restoreRun(host, tierStart(keptHero(save, CLS)!, offer, 0), { newRun: true });
  level(host, 10, 2000);
  expect(host.run().level).toBe(95);
  return offer;
}

/** The tier run as Save and Exit keeps it (runSave.ts): at its act's start, on Hell, its tier and continued counters. */
function savedTier(host: RunHost, offer: { act: number; tier: number }): SavedRun {
  const run = clone(takeSnapshot(host));
  return { ...run, difficulty: 'hell', act: offer.act + 1, run: { ...run.run, terror: offer.tier, continuedAt: 3000, pastBaal: 1 } };
}

/** What the account owns, which no start or death touches: gear, Charsi's ranks, gold. */
const account = (save: Save) => clone({ equipped: save.equippedByClass, ranks: save.ranks, gold: save.gold });

beforeEach(() => localStorage.clear());

describe('a Terror death banks her as she fell, less a tenth of a level (HOR-2607)', () => {
  test("the reporter's way: tier runs to 95, a death, then Hell from the waypoint starts her at 95, not 85", async () => {
    const { host, save } = reporter();
    const owned = account(save);
    await tierRun(host, save);
    const fell = clone(takeSnapshot(host));
    // Game.die: the saved run goes, then the tier is lost with her as she fell.
    dropRun(save, CLS);
    tierLost(save, CLS, simRandom, 'hero', fell);
    const bank = keptHero(save, CLS)!;
    expect(bank.run.level).toBe(95);
    expect(bank.run.xp).toBeCloseTo(Math.max(0, 2000 - TIER_DEATH_XP * xpForLevel(95)), 6);
    expect(skills(bank)).toBe(skills(fell));
    // The death's tier cost stands: the tier open down one, the best kept.
    expect(terrorOf(save, CLS)).toMatchObject({ open: 3, best: 3, cleared: 3 });
    // Hell from the waypoint: herself, at 95, in Act I on a continued run's rules, her Hell slots kept.
    const start = heroStart(save, CLS, 'hell')!;
    expect(start.onward).toBe(false);
    expect(start.run).toMatchObject({ difficulty: 'hell', act: 1, run: { level: 95 } });
    expect(start.run.run.continuedAt).toBeDefined();
    expect(skillSlots(start.run.build)).toBe(difficultySlots('hell'));
    expect(account(save)).toEqual(owned);
  });

  test('before the fix: the tier death took the tier and what she gained in it, the bank left at 85', async () => {
    const { host, save } = reporter();
    await tierRun(host, save);
    dropRun(save, CLS);
    // No `stands`: what a start that ends a saved tier run without banking it first would do.
    tierLost(save, CLS);
    expect(heroStart(save, CLS, 'hell')!.run.run.level).toBe(85);
  });

  test("a replay's death (HOR-1333) banks her too, the tier open and its offers staying", async () => {
    const { host, save } = reporter();
    const offers = clone(terrorOf(save, CLS)!.offers);
    const replay = beginReplay(save, CLS, 2)!;
    await restoreRun(host, tierStart(keptHero(save, CLS)!, replay, 0), { newRun: true });
    level(host, 10, 2000);
    const fell = clone(takeSnapshot(host));
    dropRun(save, CLS);
    tierLost(save, CLS, simRandom, 'hero', fell);
    expect(keptHero(save, CLS)!.run.level).toBe(95);
    expect(terrorOf(save, CLS)).toMatchObject({ open: 4, best: 3, offers });
  });

  test('Game.die passes her as she fell, on a tier run alone: a death from Normal to Hell still sends her back to her bank', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('if (tier && !this.terrorDebug) tierLost(this.save, this.kit.id, simRandom, this.whose, takeSnapshot(this.runHost()));');
  });
});

describe('a start that ends a saved tier run takes her as it stands (HOR-2607)', () => {
  test('Save and Exit in a tier at 95, then the Hell row: Hell at 95, the tier lost as a death, a tenth off', async () => {
    const { host, save } = reporter();
    const owned = account(save);
    const offer = await tierRun(host, save);
    // Save and Exit: the run kept at its act's start, as runSave.ts keeps it.
    const saved = savedTier(host, offer);
    keepRun(save, saved);
    tierLeft(save, CLS);
    writeSave(save, true);
    expect(savedRun(loadSave(CLS), CLS)).toEqual(saved);
    // The camp stands her at 95, and the Hell row names her so.
    expect(campSelf(save, CLS)!.run.level).toBe(95);
    expect(standingBank(save, CLS)!.run.level).toBe(95);
    expect(keptHero(save, CLS)!.run.level).toBe(85);
    // Game.startRun: banked as the run stands, then her start, then startClass's tier death, the run gone with it.
    expect(bankSavedRun(save, CLS)).toBe(true);
    const start = heroStart(save, CLS, 'hell')!;
    tierLost(save, CLS);
    dropRun(save, CLS);
    expect(start.run.run.level).toBe(95);
    expect(skills(start.run)).toBe(skills(saved));
    expect(keptHero(save, CLS)!.run.xp).toBeCloseTo(Math.max(0, 2000 - TIER_DEATH_XP * xpForLevel(95)), 6);
    expect(terrorOf(save, CLS)).toMatchObject({ open: 3, best: 3 });
    // Nothing banks it again: the tenth stays taken.
    const once = clone(keptHero(save, CLS));
    expect(bankSavedRun(save, CLS)).toBe(false);
    expect(keptHero(save, CLS)).toEqual(once);
    expect(account(save)).toEqual(owned);
  });

  test("another tier's offer while a tier run is saved: she plays it at 95, the offer clicked kept (HOR-2394)", async () => {
    const { host, save } = reporter();
    const offer = await tierRun(host, save);
    keepRun(save, savedTier(host, offer));
    tierLeft(save, CLS);
    const clicked = terrorOf(save, CLS)!.offers[2];
    // Game.startTerror: banked first, then the offer (terror.ts beginTier loses the saved run as a death).
    bankSavedRun(save, CLS);
    const played = beginTier(save, CLS, 2)!;
    expect(played.act).toBe(clicked.act);
    expect(tierStart(keptHero(save, CLS)!, played, 0).run.level).toBe(95);
  });


  test('a run started where Cain\'s quests don\'t count taints the bank it\'s kept in; a clean one leaves it clean', async () => {
    const { host, save } = reporter();
    const offer = await tierRun(host, save);
    const saved = savedTier(host, offer);
    keepRun(save, saved);
    expect(standingBank(save, CLS)!.run.tainted).toBeUndefined();
    keepRun(save, { ...saved, run: { ...saved.run, tainted: true } });
    expect(standingBank(save, CLS)!.run.tainted).toBe(true);
  });

  test('a first climb, with no bank: nothing to bank her in, and a new start is a new climb', () => {
    seedRandom(5);
    const host = fakeHost(CLS);
    level(host, 29);
    const save: Save = { ...loadSave(CLS), unlocked: {} };
    keepRun(save, clone({ ...takeSnapshot(host), act: 3 }));
    expect(standingBank(save, CLS)).toBeNull();
    expect(bankSavedRun(save, CLS)).toBe(false);
    expect(heroStart(save, CLS, 'normal')).toBeNull();
  });

  test('a saved run no further along than her bank leaves the bank as it is', () => {
    const { host, save } = reporter();
    keepRun(save, clone({ ...takeSnapshot(host), act: 2 }));
    const bank = keptHero(save, CLS);
    expect(standingBank(save, CLS)).toBe(bank);
    expect(bankSavedRun(save, CLS)).toBe(false);
  });

  test('CONTINUE plays the saved run as it is: banking never touches it', async () => {
    const { host, save } = reporter();
    const offer = await tierRun(host, save);
    const saved = savedTier(host, offer);
    keepRun(save, saved);
    bankSavedRun(save, CLS);
    expect(savedRun(save, CLS)).toEqual(saved);
  });
});

// HOR-7682: a Discord player's Amazon, kept at Normal's Baal, died in Nightmare's Act IV at level 80 and Play again
// started her at 80, Hell still shut: a waypoint start had banked her Nightmare run as it stood. The owner's rule (11
// Nov): only a tier run's end banks her; a Normal to Hell run's levels go, as a death's do.
describe('a start that ends a Normal to Hell run leaves her bank as it is (HOR-7682)', () => {
  /** A Druid banked at 70 as Normal's Baal fell, and her Nightmare run gone on from it saved in Act IV at 80. */
  function nightmareRun() {
    seedRandom(3);
    const host = fakeHost(CLS);
    level(host, 69);
    host.world.time = 2000;
    const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'nightmare' }, baalSlain: { [CLS]: 'normal' } };
    bankHero(save, clone(takeSnapshot(host)));
    host.build.slots = difficultySlots('nightmare');
    level(host, 10, 500);
    host.world.difficulty = 'nightmare';
    host.world.time = 4000;
    const stands = takeSnapshot(host);
    keepRun(save, clone({ ...stands, act: 4, run: { ...stands.run, continuedAt: 2000, pastBaal: 1 } }) as SavedRun);
    return save;
  }

  test("the Nightmare row ends it: back to Normal's Baal at 70, on past him into Nightmare, as a death there does", () => {
    const save = nightmareRun();
    const bank = keptHero(save, CLS)!;
    expect(bank).toMatchObject({ difficulty: 'normal', run: { level: 70 } });
    expect(savedRun(save, CLS)!.run.level).toBe(80);
    // Game.startRun: nothing banked, so the start and the rows' lines are her bank's.
    expect(standingBank(save, CLS)).toBe(bank);
    expect(bankSavedRun(save, CLS)).toBe(false);
    expect(keptHero(save, CLS)).toBe(bank);
    expect(heroStart(save, CLS, 'nightmare')).toMatchObject({ onward: true, run: { run: { level: 70 } } });
    expect(heroStart(save, CLS, 'normal')!.run.run.level).toBe(70);
    // The row's second click says what it costs.
    expect(runEndBack(savedRun(save, CLS)!, standingBank(save, CLS))).toBe(70);
    dropRun(save, CLS);
    writeSave(save, true);
    expect(keptHero(loadSave(CLS), CLS)!.run.level).toBe(70);
  });

  test("Akara's start over and swap end it the same: her bank at 70, not the run's 80", () => {
    const save = nightmareRun();
    expect(endHeroRun(save, CLS)).toBe(true);
    expect(savedRun(save, CLS)).toBeNull();
    expect(keptHero(save, CLS)!.run.level).toBe(70);
  });

  test('CONTINUE, the camp and the training ground still take her as she stands, at 80', () => {
    const save = nightmareRun();
    expect(campSelf(save, CLS)!.run.level).toBe(80);
    expect(standingHero(save, CLS)!.run.level).toBe(80);
    expect(readFileSync('src/game/Game.ts', 'utf8')).toContain('const hero = record ? standingHero(this.save, kit.id) : null;');
  });

  test('the second click costs no level for a tier run, or a run no higher than her bank; 1 on a first climb', () => {
    const save = nightmareRun();
    const bank = keptHero(save, CLS)!;
    const run = savedRun(save, CLS)!;
    expect(runEndBack({ ...run, run: { ...run.run, terror: 3 } }, bank)).toBeNull();
    expect(runEndBack({ ...run, run: { ...run.run, level: 70 } }, bank)).toBeNull();
    expect(runEndBack(run, null)).toBe(1);
  });
});

describe("Akara's start over and swap end the saved run as the waypoint does: she's kept at her level (HOR-2607)", () => {
  async function savedAt95() {
    const { host, save } = reporter();
    const offer = await tierRun(host, save);
    keepRun(save, savedTier(host, offer));
    tierLeft(save, CLS);
    return save;
  }

  test('a start over retires her at 95, and only it sets the hero back to level 1', async () => {
    const save = await savedAt95();
    expect(endHeroRun(save, CLS)).toBe(true);
    expect(restartHero(save, CLS)).toBe(true);
    expect(retiredOf(save, CLS)[0].kept?.run.level).toBe(95);
    expect(keptHero(save, CLS)).toBeNull();
  });

  test('a swap keeps her at 95 among the earlier heroes', async () => {
    const save = await savedAt95();
    const other = clone(keptHero(save, CLS)!);
    other.run.level = 40;
    addRetired(save, CLS, [{ kept: other, reached: { unlocked: 'nightmare' }, why: 'swap' }]);
    endHeroRun(save, CLS);
    expect(swapRetired(save, CLS, 0)).toBe(true);
    expect(retiredOf(save, CLS).find((copy) => copy.kept?.run.level === 95)).toBeDefined();
  });

  test("Akara's lines and the waypoint's rows name her as a new start would bank her", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain("back: standingBank(this.save, kit.id)?.run.level ?? 1 },");
    expect(game).toContain("if (start.kind !== 'continue' && start.kind !== 'replays' && bankSavedRun(this.save, kit.id)) writeSave(this.save);");
    expect(game).toContain('if (DEBUG.start === 0 && bankSavedRun(this.save, kit.id)) writeSave(this.save);');
    // A new start drops the run it ends at once, so it's never banked twice over a tier's tenth. The training ground
    // (HOR-3185) ends none.
    expect(game).toContain("if ((!resume || (mode !== 'resume' && mode !== 'training')) && savedRun(this.save, kit.id)) {");
  });
});
