// HOR-1601: a Terror hero at tier 18 was set aside as unreadable (HOR-1089), and the tiers went on with the
// hero kept for Hell, levels behind her. What refused her was an older version's: 20261020.2 read no history past 2,000
// steps (HOR-1338), which a kept hero's AUTO STATS chests passed at about tier 18-20, and 20261020.2 to 20261021.1 wrote
// a Barbarian's mastery swap the reader refused (HOR-1646). Both read since. But she never came back: the same page that
// set her aside put Hell's kept hero in her empty slot (terror.ts openPastHell), and what was aside came back only into
// an empty slot (meta.ts recoverAside). Now one aside comes back over a kept hero she stands further along than. And
// HOR-1646's repair gave up on a Barbarian of the tiers who had swapped seven to ten times with three masteries held.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { gainExperience, xpForLevel } from '../src/game/experience.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bankHero, keptHero, loadSave, retiredOf, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { captureRun, goOnPastBaal, readSavedRun, readSnapshot, restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';
import { beginTier, freshTierHero, MAX_TIER, openTerror, readTerrorRecord, rollOffers, terrorOf, tierCleared, tierRun, tierStart } from '../src/game/terror.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import { applyChoice, autoAssign, bankPoints, banksPoints, newBuild, openChest, rollChoices, settleBanked, syncPassives, type Build, type Choice } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const KEY = 'd2-survivors/save/v1';
const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** A run's host without Pixi, as tests/longHistory.test.ts has it; `reset` starts a run on `difficulty`. */
function fakeHost(cls: ClassName, difficulty: Difficulty = 'normal') {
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
      if (r.pastBaal) world.pastBaal = r.pastBaal;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty, time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [], belt: newBelt(4), enemies: [], pickups: [] } as unknown as World;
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

/** A level-up's card, as Game.offerLevelUp takes it: one at random, or the level's points banked (HOR-389). */
function pick(host: RunHost, auto: boolean, fill?: 'first' | 'skill' | 'passive') {
  const { world, build } = host;
  const choices = rollChoices(build, 3, fill, world.difficulty);
  if (banksPoints(choices)) {
    bankPoints(build);
    if (auto) autoAssign(build, world.player);
  } else applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
}

/** Experience picked up, as Game.gainXp takes it: each level gained a step, and its card owed. */
function gain(host: RunHost, xp: number) {
  const { world, build } = host;
  const run = host.run();
  run.xp = gainExperience(run.level, run.xp, xp, (level) => {
    run.level = build.level = world.player.level = level;
    (build.history ??= []).push('level');
    settleBanked(build);
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), level - 1);
    run.pendingLevelUps++;
  }).xp;
}

/** Some minutes of an act: experience, the level-ups it gives, and a chest a minute, the last the act boss's. */
function play(host: RunHost, auto: boolean, minutes: number, share: number) {
  for (let m = 0; m < minutes; m++) {
    gain(host, xpForLevel(host.run().level) * share);
    for (; host.run().pendingLevelUps > 0; host.run().pendingLevelUps--) pick(host, auto);
    openChest(host.build, host.world, m === minutes - 1);
    if (auto && host.build.unspent) autoAssign(host.build, host.world.player);
    host.world.time += 60;
    host.world.kills += 150;
  }
}

/**
 * A run from Normal's Act I continued past Baal into Hell (HOR-375), as far as Hell's Baal: the hero kept for Hell
 * (as Nightmare's Baal fell) and the one kept for the tiers (as Hell's did).
 */
function hellsBaal(cls: ClassName, auto: boolean) {
  const host = fakeHost(cls);
  const { world, build } = host;
  pick(host, auto, 'first');
  let hell!: SavedRun;
  for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
    if (difficulty !== 'normal') {
      // Nightmare's Baal has fallen: the hero kept to start Hell.
      if (difficulty === 'hell') hell = plain(takeSnapshot(host));
      const on = goOnPastBaal(world, build)!;
      Object.assign(host.run(), { continuedAt: world.time, pastBaal: world.pastBaal });
      for (const fill of on.picks) pick(host, auto, fill);
    }
    for (let act = 0; act < 5; act++) {
      world.act = act;
      world.actStart = world.time;
      play(host, auto, 6, 0.6);
    }
  }
  return { hell, terror: plain(takeSnapshot(host)) };
}

/** A save as this version writes it, with `changes`. */
/** A version 9 save (its kept heroes by start, as it kept them: read through the one-hero migration, HOR-2275). */
const current = (changes: Record<string, unknown> = {}): Save => ({
  version: 9,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

/** `cls` past Hell's Baal: Hell open, the tiers open, both heroes kept. */
function pastHell(cls: ClassName, heroes: { hell: SavedRun; terror: SavedRun }) {
  // One hero (HOR-2240): banked as Hell's Baal fell.
  const save = current({ version: 10, unlocked: { [cls]: 'hell' }, baalSlain: { [cls]: 'hell' }, heroes: { [cls]: { kept: heroes.terror } } });
  openTerror(save, cls);
  return save;
}

/**
 * `tiers` tiers climbed as the game takes them (Game.startTerror, winAtFall): each the kept hero restored on its offer,
 * played, and kept again as its boss falls, the record's tier cleared. At each tier's start, its saved run is read back
 * as CONTINUE would; at each clear, the kept hero is, as an imported one is (strict).
 */
async function climb(save: Save, cls: ClassName, tiers: number, auto: boolean) {
  for (let i = 0; i < tiers; i++) {
    const tier = terrorOf(save, cls)!.open;
    const offer = beginTier(save, cls, i % 3)!;
    const host = fakeHost(cls, 'hell');
    await restoreRun(host, tierStart(keptHero(save, cls)!, offer, 0), { newRun: true });
    host.world.terror = tierRun(tier, offer.affixes);
    host.world.act = offer.act;
    host.world.actStart = host.world.time;
    const saved = plain(captureRun(host));
    expect(readSavedRun(saved, cls), `${cls}'s saved run of tier ${tier}`).toEqual(saved);
    play(host, auto, 8, 0.2);
    const kept = plain(takeSnapshot(host));
    expect(readSnapshot(kept, cls, 'terror', true), `${cls} kept at tier ${tier}`).not.toBeNull();
    bankHero(save, kept);
    tierCleared(save, cls, tier);
  }
}

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

describe('a Terror hero climbs on, and every tier she clears reads back (HOR-1601)', () => {
  test.each(CLASSES)('%s: 30 tiers, her saved runs and the hero kept at each, then the save loaded', async (cls) => {
    seedRandom(CLASSES.indexOf(cls) + 1);
    const auto = CLASSES.indexOf(cls) % 2 === 0;
    const save = pastHell(cls, hellsBaal(cls, auto));
    await climb(save, cls, 30, auto);
    const kept = keptHero(save, cls)!;
    localStorage.setItem(KEY, JSON.stringify(save));
    const loaded = loadSave(cls);
    expect(keptHero(loaded, cls)).toEqual(kept);
    expect(terrorOf(loaded, cls)).toMatchObject({ open: 31, best: 30 });
    expect(takeSaveNote()).toBeNull();
  });

  test('a Sorceress to tier 100: her clock, level and history stay readable', async () => {
    seedRandom(11);
    const save = pastHell('sorceress', hellsBaal('sorceress', true));
    await climb(save, 'sorceress', 100, true);
    const kept = keptHero(save, 'sorceress')!;
    expect(kept.time).toBeGreaterThan(12 * 3600);
    localStorage.setItem(KEY, JSON.stringify(save));
    expect(keptHero(loadSave('sorceress'), 'sorceress')).toEqual(kept);
  });
});

describe('a Terror hero set aside comes back over the hero who stood in for her (HOR-1601)', () => {
  /**
   * The report's Sorceress as 20261020.2 kept her: a level-99 hero of the tiers whose history passed 2,000 steps, every
   * stat point a chest gave past a full build its own step (HOR-1338), which that version refused and set aside.
   */
  function refusedHero(level = 95) {
    seedRandom(6);
    const host = fakeHost('sorceress', 'hell');
    const { world, build } = host;
    while (host.run().level < level) {
      // A level as Game.gainXp gains it, and its card.
      host.run().level++;
      build.level = world.player.level = host.run().level;
      (build.history ??= []).push('level');
      settleBanked(build);
      gainLevelLife(world.player);
      gearLevelUp(world.player, host.gearTotals(), build.level - 1);
      pick(host, true);
    }
    Object.assign(host.run(), { continuedAt: 6000, pastBaal: 2 });
    for (let i = 0; i < 350; i++) {
      bankPoints(host.build);
      autoAssign(host.build, host.world.player);
    }
    host.world.time = 14 * 3600;
    const hero = plain(takeSnapshot(host));
    // Unfolded, as 20261020.2 wrote it.
    hero.build.history = [...host.build.history!];
    expect(hero.build.history.length).toBeGreaterThan(2000);
    return hero;
  }

  /** The save as the page that refused her left it: tier 19 open, her slot given Hell's kept hero (version 9's openPastHell). */
  function afterTheRefusal(hero: SavedRun) {
    seedRandom(7);
    const { hell } = hellsBaal('sorceress', true);
    const standIn = { ...plain(hell), difficulty: 'hell' as const };
    const save = current({ unlocked: { sorceress: 'hell' }, baalSlain: { sorceress: 'hell' }, snapshots: { sorceress: { hell, terror: standIn } } });
    openTerror(save, 'sorceress');
    for (let tier = 1; tier <= 18; tier++) tierCleared(save, 'sorceress', tier);
    expect(standIn.run.level).toBeLessThan(hero.run.level);
    localStorage.setItem(KEY, JSON.stringify(save));
    localStorage.setItem(`${KEY}/unreadable/snapshot/sorceress/terror`, JSON.stringify(hero));
    return standIn;
  }

  test('she is back as the save loads, at her level, every point and pick hers, and out of aside', () => {
    const hero = refusedHero();
    afterTheRefusal(hero);
    const save = loadSave('sorceress');
    const back = keptHero(save, 'sorceress')!;
    expect(back.run).toEqual(hero.run);
    expect({ ...back.build, history: [] }).toEqual({ ...hero.build, history: [] });
    expect(back.build.history.filter((s) => s === 'level')).toHaveLength(94);
    expect(terrorOf(save, 'sorceress')).toMatchObject({ open: 19, best: 18 });
    expect(localStorage.getItem(`${KEY}/unreadable/snapshot/sorceress/terror`)).toBeNull();
    expect(takeSaveNote()?.text).toBe('A Sorceress kept aside by an older version is back now: your hero, or retired at Akara.');
    // Written back: the next load reads her in place.
    resetSaveTrouble();
    expect(keptHero(loadSave('sorceress'), 'sorceress')!.run).toEqual(hero.run);
  });

  test('a hero there who has since gone further than her stays the hero, and she comes back retired beside her (HOR-2240)', () => {
    afterTheRefusal(refusedHero());
    const save = JSON.parse(localStorage.getItem(KEY)!);
    // Kept since at level 97, as this version writes her.
    const further = refusedHero(97);
    further.build.history = plain(readSnapshot(further, 'sorceress', 'terror')!).build.history;
    save.snapshots.sorceress.terror = further;
    localStorage.setItem(KEY, JSON.stringify(save));
    const loaded = loadSave('sorceress');
    expect(keptHero(loaded, 'sorceress')!.run.level).toBe(97);
    expect(retiredOf(loaded, 'sorceress').map((r) => r.kept?.run.level)).toContain(95);
    expect(localStorage.getItem(`${KEY}/unreadable/snapshot/sorceress/terror`)).toBeNull();
  });

  test('a stand-in refused in turn never takes her place aside: she comes back in its', () => {
    const hero = refusedHero();
    const standIn = afterTheRefusal(hero);
    const save = JSON.parse(localStorage.getItem(KEY)!);
    // A hero this version won't start (a tier of the run's in her counters).
    save.snapshots.sorceress.terror = { ...standIn, run: { ...standIn.run, terror: 3 } };
    localStorage.setItem(KEY, JSON.stringify(save));
    const loaded = loadSave('sorceress');
    expect(keptHero(loaded, 'sorceress')!.run).toEqual(hero.run);
  });
});

describe("HOR-1646's repair on a Barbarian of the tiers who swapped often (HOR-1601)", () => {
  type Swap = Extract<Choice, { type: 'mastery' }>;

  /** The swap the cards offer with a weapon of D2 item type `held` in hand, if any (upgrades.ts masteryChoice). */
  function swapFor(build: Build, held: string): Swap | undefined {
    for (let i = 0; i < 300; i++) {
      const swap = rollChoices(build, 3, undefined, 'hell', held).find((c): c is Swap => c.type === 'mastery');
      if (swap) return swap;
    }
    return undefined;
  }

  /**
   * A level-92 Barbarian of the tiers holding Axe, Sword and Pole Arm Mastery 5, then `swaps` weapons found, each mastery
   * swapped in as 20261020.2 to 20261021.1 wrote it (`old`: one step more, the old one's left) or as today does.
   */
  function swapper(swaps: number, old: boolean) {
    seedRandom(3);
    const host = fakeHost('barbarian', 'hell');
    const { build, world } = host;
    build.slots = 10;
    const levelTo = (level: number) => {
      while (build.level < level) {
        host.run().level++;
        build.level = world.player.level = host.run().level;
        (build.history ??= []).push('level');
      }
    };
    const pickTo = (id: PassiveId, level: number) => {
      for (let n = (build.passives[id] ?? 0) + 1; n <= level; n++) applyChoice(build, world, { type: 'passive', id, level: n });
    };
    levelTo(30);
    for (const id of ['axeMastery', 'swordMastery', 'poleArmMastery'] as PassiveId[]) pickTo(id, 5);
    const weapons = ['scep', 'spea', 'axe', 'swor', 'pole'];
    let done = 0;
    for (let i = 0; done < swaps; i++) {
      levelTo(Math.min(92, 30 + i * 3));
      const swap = swapFor(build, weapons[i % weapons.length]);
      if (!swap) continue;
      if (old) {
        (build.history ??= []).push(`passive:${swap.id}`);
        delete build.passives[swap.replaces];
        build.passives[swap.id] = swap.level;
        syncPassives(world.player, build.passives);
      } else applyChoice(build, world, swap);
      done++;
    }
    levelTo(92);
    Object.assign(host.run(), { continuedAt: 6000, pastBaal: 2 });
    host.world.time = 12 * 3600;
    return host;
  }

  test.each([4, 10, 16, 30])('%i swaps: his kept hero and saved run read back as today writes them, at once', (swaps) => {
    const old = swapper(swaps, true);
    const now = swapper(swaps, false);
    expect(old.build.passives).toEqual(now.build.passives);
    const kept = plain(takeSnapshot(old));
    const started = performance.now();
    const read = readSnapshot(kept, 'barbarian', 'terror', true);
    expect(performance.now() - started).toBeLessThan(500);
    expect(read?.build.history).toEqual(now.build.history);
    expect(readSavedRun(plain(captureRun(old)), 'barbarian')?.build.history).toEqual(now.build.history);
  });

  test('set aside by 20261021.1, he comes back over the hero who stood in for him', () => {
    const hero = plain(takeSnapshot(swapper(12, true)));
    // Who stood in: a hero levels behind him (here a level-1 one, terror.ts freshTierHero).
    const save = current({ unlocked: { barbarian: 'hell' }, baalSlain: { barbarian: 'hell' }, snapshots: { barbarian: { terror: freshTierHero('barbarian') } } });
    openTerror(save, 'barbarian');
    for (let tier = 1; tier <= 18; tier++) tierCleared(save, 'barbarian', tier);
    localStorage.setItem(KEY, JSON.stringify(save));
    localStorage.setItem(`${KEY}/unreadable/snapshot/barbarian/terror`, JSON.stringify(hero));
    const loaded = loadSave('barbarian');
    expect(keptHero(loaded, 'barbarian')!.run.level).toBe(92);
    expect(keptHero(loaded, 'barbarian')!.build.history).toEqual(swapper(12, false).build.history);
    expect(localStorage.getItem(`${KEY}/unreadable/snapshot/barbarian/terror`)).toBeNull();
  });
});

describe('the bounds a long climb meets (HOR-1601)', () => {
  test("a kept hero's clock past 1,000 hours, as some 8,000 tiers take, still reads", () => {
    const { terror } = (seedRandom(2), hellsBaal('paladin', true));
    expect(readSnapshot({ ...terror, time: 1500 * 3600 }, 'paladin', 'terror')).not.toBeNull();
  });

  test('the top tier, cleared, still reads: its open tier stays the top', () => {
    const save = current();
    save.terror = { druid: { open: MAX_TIER, best: MAX_TIER - 1, cleared: MAX_TIER - 1, offers: rollOffers(MAX_TIER) } };
    tierCleared(save, 'druid', MAX_TIER);
    expect(terrorOf(save, 'druid')).toMatchObject({ open: MAX_TIER, best: MAX_TIER });
    expect(readTerrorRecord(plain(save.terror.druid), true)).toMatchObject({ open: MAX_TIER, best: MAX_TIER });
    expect(readTerrorRecord({ ...plain(save.terror.druid), best: MAX_TIER + 1 }, true)).toBeNull();
  });

  test("a run owed more level-ups than a level's, as a re-draft's picks that had no slot come past Baal, still reads", () => {
    const { terror } = (seedRandom(5), hellsBaal('necromancer', true));
    expect(readSavedRun({ ...terror, run: { ...terror.run, pendingLevelUps: 140 } }, 'necromancer')).not.toBeNull();
  });
});
