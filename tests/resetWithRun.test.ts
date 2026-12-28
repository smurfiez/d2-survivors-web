// HOR-2241, within the one-hero model (HOR-2240): Akara's reset of a hero with a saved run was undone by it: the camp
// stood the run's old build, CONTINUE played it and its next bank wrote it back over the re-draft, the free reset or the
// gold spent for nothing. HOR-2241 refused the reset while a run was saved, which left players who didn't know they had
// one no way out but a death (HOR-2387). The user: "the point is to be able to respec always". Now the reset takes her
// saved run too, at its own level (meta.ts resetHero), and she re-drafts it where she stands (Game.redraftKept): CONTINUE
// plays the new build, and nothing is undone. A start over still replaces her: it ends the saved run first (endHeroRun).
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import {
  bankHero,
  bankSavedRun,
  campSelf,
  canRestart,
  endHeroRun,
  freeReset,
  keepRun,
  keptHero,
  loadSave,
  redraftBuild,
  redraftTarget,
  resetHero,
  resetPrice,
  restartHero,
  retiredOf,
  savedRun,
  swapRetired,
  trainingRedraft,
  writeSave,
  type Save,
} from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { apply } from '../src/game/saveActions.ts';
import { bankAsStands, redraftWritten, restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { beginTier, openTerror, terrorOf, tierStart } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, applyRedraft, difficultySlots, heldPicks, newBuild, openChest, redraftChoices, redraftRoom, rollChoices, skillSlots, type Build } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const CLS: ClassName = 'sorceress';

/** A run's host without Pixi, as tests/redraft.test.ts has it. */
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

/** `host`'s hero `levels` levels on, a card at random each, a chest now and then. */
function level(host: RunHost, levels: number) {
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
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
  }
}

/** Her bank at level 60 (Normal's Baal fell), and her saved run on from it: level 64 in Nightmare's Act III. */
function heroWithRun(): { save: Save; bank: SavedRun; run: SavedRun } {
  seedRandom(11);
  const host = fakeHost(CLS);
  level(host, 59);
  host.world.time = 1800;
  const bank: SavedRun = JSON.parse(JSON.stringify(takeSnapshot(host)));
  level(host, 4);
  const run: SavedRun = { ...JSON.parse(JSON.stringify(takeSnapshot(host))), difficulty: 'nightmare', act: 3 };
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' } };
  bankHero(save, bank);
  keepRun(save, run);
  return { save, bank, run };
}

/** `hero` re-drafted as Game.redraftKept does, the first card of each hand, written back as it writes it. */
function redrafted(save: Save, hero: SavedRun): SavedRun {
  const build = redraftBuild(save, kitFor(CLS)!, hero, hero.difficulty);
  const world = fakeHost(CLS).world;
  let owed = hero.run.redraft ?? 0;
  for (let hand = 0; owed > 0 && redraftRoom(build) > 0 && hand < 300; hand++) {
    const choices = redraftChoices(build, owed, hero.difficulty);
    if (choices.length === 0) break;
    owed -= applyRedraft(build, world, choices[0].choice, choices[0].levels).placed;
  }
  return redraftWritten(hero, build, owed);
}

const skills = (hero: SavedRun) => hero.build.skills.map((s) => `${s.id} ${s.level}`).join(', ');

beforeEach(() => localStorage.clear());

describe("Akara's re-draft with a saved run (HOR-2241, HOR-2387)", () => {
  test('both her bank and her saved run are reset at their own levels, their picks owed; the price charged once', () => {
    const { save, bank, run } = heroWithRun();
    save.gold = 5000;
    // Her free resets taken: the next is paid, at the price it would be with no run.
    save.resets = { [CLS]: ['nightmare', 'hell'] };
    const price = resetPrice(save, CLS);
    expect(resetHero(save, CLS)).toBe('paid');
    expect(save.gold).toBe(5000 - price);
    expect(save.paidResets?.[CLS]).toBe(1);
    const kit = kitFor(CLS)!;
    const keptNow = keptHero(save, CLS)!;
    const runNow = savedRun(save, CLS)!;
    expect(keptNow.build.skills).toEqual([]);
    expect(keptNow.run.redraft).toBe(heldPicks(kit, newBuildOf(bank)));
    expect(runNow.build.skills).toEqual([]);
    expect(runNow.run.redraft).toBe(heldPicks(kit, newBuildOf(run)));
    // The run stays where it was: Nightmare's Act III, level 64.
    expect(runNow).toMatchObject({ difficulty: 'nightmare', act: 3, run: { level: 64 } });
  });

  test("the run re-drafted: the camp stands it, a reload keeps it, CONTINUE plays the new build, nothing undoes it", async () => {
    const { save, run } = heroWithRun();
    expect(resetHero(save, CLS)).toBe('free');
    const drafted = redrafted(save, savedRun(save, CLS)!);
    keepRun(save, drafted);
    expect(skills(drafted)).not.toBe(skills(run));
    writeSave(save);
    const loaded = loadSave(CLS);
    expect(skills(savedRun(loaded, CLS)!)).toBe(skills(drafted));
    expect(campSelf(loaded, CLS)?.build.skills).toEqual(drafted.build.skills);
    // CONTINUE: the run restored with the re-drafted build, not the old one (HOR-2241's undo).
    const host = fakeHost(CLS);
    await restoreRun(host, savedRun(loaded, CLS)!);
    expect(host.build.skills.map((s) => `${s.id} ${s.level}`).join(', ')).toBe(skills(drafted));
    // No free reset was spent twice.
    expect(loaded.resets?.[CLS]).toEqual(['nightmare']);
  });

  test("a Terror tier run is re-drafted in Hell's slots, its tier kept", () => {
    const { save, bank } = heroWithRun();
    openTerror(save, CLS);
    const offer = beginTier(save, CLS, 0)!;
    keepRun(save, { ...tierStart(bank, offer, 0), act: offer.act + 1 });
    expect(resetHero(save, CLS)).toBe('free');
    const run = savedRun(save, CLS)!;
    expect(run.run.terror).toBe(offer.tier);
    expect(run.run.redraft).toBeGreaterThan(0);
    expect(terrorOf(save, CLS)?.playing).toBe(0);
    const drafted = redrafted(save, run);
    expect(drafted.build.skills.length).toBeGreaterThan(0);
  });

  test('a re-draft already owed is carried into the new one', () => {
    const { save, run } = heroWithRun();
    keepRun(save, { ...run, run: { ...run.run, redraft: 3 } });
    resetHero(save, CLS);
    expect(savedRun(save, CLS)!.run.redraft).toBe(heldPicks(kitFor(CLS)!, newBuildOf(run)) + 3);
  });

  test("a retired copy's run playing out isn't the hero's: untouched, and it blocks nothing", () => {
    const { save, run } = heroWithRun();
    delete save.heroes![CLS]!.run;
    const theirs = { ...run, act: 2 };
    save.retired = { [CLS]: [{ run: theirs, reached: { unlocked: 'nightmare', baalSlain: 'normal' }, why: 'migration', playOut: true }] };
    expect(savedRun(save, CLS)).toBeNull();
    expect(resetHero(save, CLS)).toBe('free');
    expect(retiredOf(save, CLS)[0].run).toBe(theirs);
    expect(endHeroRun(save, CLS)).toBe(false);
  });

  test('without a saved run the re-draft is as it was', () => {
    const { save } = heroWithRun();
    delete save.heroes![CLS]!.run;
    expect(resetHero(save, CLS)).toBe('free');
    expect(savedRun(save, CLS)).toBeNull();
    expect(freeReset(save, CLS)).toBe('hell');
  });
});

describe("a new start's re-draft of her bank (HOR-4717)", () => {
  // A player re-drafted his Nightmare Amazon at Akara, then started Nightmare anew: the start banked her as her run
  // stood (bankAsStands, Nightmare), and the re-draft it asked was drawn for the start past that bank, Hell's 10 and 10.
  // A start no longer banks a Nightmare run (HOR-7682), but a bank an older version banked so is still in saves.
  test("a Nightmare start re-drafts in Nightmare's slots, a tier's in Hell's", () => {
    const { save } = heroWithRun();
    // Hell not open yet: her Nightmare run hasn't killed Baal.
    save.unlocked = { [CLS]: 'nightmare' };
    expect(resetHero(save, CLS)).toBe('free');
    expect(bankSavedRun(save, CLS)).toBe(false);
    bankHero(save, bankAsStands(keptHero(save, CLS)!, savedRun(save, CLS)!));
    const bank = keptHero(save, CLS)!;
    expect(bank.difficulty).toBe('nightmare');
    expect(bank.run.redraft).toBeGreaterThan(0);
    const kit = kitFor(CLS)!;
    const nightmare = redraftTarget(save, CLS, false, 'nightmare')!;
    expect(nightmare.playing).toBe('nightmare');
    expect(skillSlots(redraftBuild(save, kit, nightmare.hero, nightmare.playing))).toBe(difficultySlots('nightmare'));
    expect(redraftTarget(save, CLS, false, 'hell')!.playing).toBe('hell');
    // Akara's, no start chosen and no run saved (the start ended it): Hell, the start past her bank, isn't open, so
    // Nightmare's too.
    delete save.heroes![CLS]!.run;
    expect(redraftTarget(save, CLS, true)!.playing).toBe('nightmare');
    save.unlocked = { [CLS]: 'hell' };
    expect(redraftTarget(save, CLS, true)!.playing).toBe('hell');
  });

  test('a bank kept at Normal\'s Baal still re-drafts in Nightmare\'s slots (HOR-2066)', () => {
    const { save } = heroWithRun();
    delete save.heroes![CLS]!.run;
    expect(resetHero(save, CLS)).toBe('free');
    expect(redraftTarget(save, CLS, true)!.playing).toBe('nightmare');
    expect(redraftTarget(save, CLS, false, 'nightmare')!.playing).toBe('nightmare');
  });
});

describe('the start over with a saved run (HOR-2387)', () => {
  test('ends the saved run first, then starts over; it sticks after a reload', () => {
    const { save } = heroWithRun();
    expect(canRestart(save, CLS)).toBe(false);
    expect(endHeroRun(save, CLS)).toBe(true);
    expect(restartHero(save, CLS)).toBe(true);
    writeSave(save);
    const loaded = loadSave(CLS);
    expect(savedRun(loaded, CLS)).toBeNull();
    expect(campSelf(loaded, CLS)).toBeNull();
    // She retires as her bank stood, at Normal's Baal: a Nightmare run's levels go with its end (HOR-7682; HOR-2607
    // banked it as it stood, at 64, till then).
    expect(retiredOf(loaded, CLS)[0].kept?.run.level).toBe(60);
  });

  test("a saved tier run's end costs a tier death, as the waypoint's (HOR-2243)", () => {
    const { save, bank } = heroWithRun();
    openTerror(save, CLS);
    terrorOf(save, CLS)!.open = 5;
    const offer = beginTier(save, CLS, 0)!;
    keepRun(save, { ...tierStart(bank, offer, 0), act: offer.act + 1 });
    expect(endHeroRun(save, CLS)).toBe(true);
    expect(terrorOf(save, CLS)).toMatchObject({ open: 4 });
    expect(terrorOf(save, CLS)?.playing).toBeUndefined();
  });

  test('a swap ends it too', () => {
    const { save } = heroWithRun();
    const run = savedRun(save, CLS)!;
    delete save.heroes![CLS]!.run;
    restartHero(save, CLS);
    keepRun(save, { ...run, difficulty: 'normal', act: 2 });
    expect(endHeroRun(save, CLS)).toBe(true);
    expect(swapRetired(save, CLS, 0)).toBe(true);
    expect(keptHero(save, CLS)?.run.level).toBe(60);
  });
});

describe('before her first Baal (the user: neither is offered)', () => {
  test('no bank, a run or not: nothing to re-draft or start over from', () => {
    const { run } = heroWithRun();
    const save: Save = loadSave(CLS);
    keepRun(save, { ...run, difficulty: 'normal', act: 3 });
    expect(resetHero(save, CLS)).toBeNull();
    expect(canRestart(save, CLS)).toBe(false);
    delete save.heroes![CLS]!.run;
    expect(resetHero(save, CLS)).toBeNull();
    expect(canRestart(save, CLS)).toBe(false);
  });

  test('after a start over, the same till she kills Baal again', () => {
    const { save } = heroWithRun();
    delete save.heroes![CLS]!.run;
    expect(restartHero(save, CLS)).toBe(true);
    expect(keptHero(save, CLS)).toBeNull();
    expect(resetHero(save, CLS)).toBeNull();
    expect(canRestart(save, CLS)).toBe(false);
  });
});

test('Game re-drafts where she stands and ends the run only for a start over or a swap', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  expect(game).toContain('const saved = savedRunView(savedRun(this.save, kit.id));');
  expect(game).toContain("if (key === 'redraft') return this.redraftKept(undefined, true);");
  // A start over ends her saved run first, in the same action (HOR-7088, saveActions.ts akaraRestart; the swap's:
  // tests/restartHero.test.ts); the re-draft keeps it, re-drafted where she stands.
  const { save } = heroWithRun();
  const redraft = apply(save, { kind: 'akaraReset', cls: CLS, seed: 1 });
  expect(redraft.ok && savedRun(redraft.save, CLS)).toBeTruthy();
  const over = apply(save, { kind: 'akaraRestart', cls: CLS, seed: 1 });
  expect(over.ok).toBe(true);
  expect(over.ok && savedRun(over.save, CLS)).toBeNull();
  expect(game).toContain('const target = redraftTarget(this.save, cls, onRun, bound);');
  expect(readFileSync('src/game/meta.ts', 'utf8')).toContain('const run = onRun ? savedRun(save, cls) : null;');
});

// HOR-5311: three players found the training ground with 0/10 skills. Their heroes had been reset (Akara's re-draft, a
// Token) and owed its picks; every waypoint start drafts them first, but the training ground went straight in.
describe("The training ground's re-draft (HOR-5311)", () => {
  test('a reset bank owes its picks there; once drafted it owes none', () => {
    const { save } = heroWithRun();
    delete save.heroes![CLS]!.run;
    expect(trainingRedraft(save, CLS)).toBeNull();
    save.gold = 5000;
    expect(resetHero(save, CLS)).not.toBeNull();
    expect(keptHero(save, CLS)!.build.skills).toEqual([]);
    expect(trainingRedraft(save, CLS)).toBe('bank');
    save.heroes![CLS]!.kept = redrafted(save, keptHero(save, CLS)!);
    expect(keptHero(save, CLS)!.build.skills.length).toBeGreaterThan(0);
    expect(trainingRedraft(save, CLS)).toBeNull();
  });

  test('a saved run further on than her bank stands her there, and owes the re-draft where it was left owed', () => {
    const { save } = heroWithRun();
    expect(trainingRedraft(save, CLS)).toBeNull();
    save.gold = 5000;
    expect(resetHero(save, CLS)).not.toBeNull();
    expect(trainingRedraft(save, CLS)).toBe('run');
    keepRun(save, redrafted(save, savedRun(save, CLS)!));
    expect(trainingRedraft(save, CLS)).toBeNull();
  });

  test('Game asks it before the training ground starts', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain("if (owes === 'bank') return this.redraftKept(go, false, 'hell');");
    expect(game).toContain("if (owes === 'run' && this.runRedraftDue(kit.id)) return this.redraftKept(go, true);");
  });
});

/** A saved build as a Build, to count its picks. */
function newBuildOf(hero: SavedRun): Build {
  const build = newBuild(kitFor(CLS)!, 'normal');
  build.skills = hero.build.skills.map((s) => ({ ...s }));
  build.passives = { ...hero.build.passives };
  build.trees = [...hero.build.trees] as Build['trees'];
  return build;
}
