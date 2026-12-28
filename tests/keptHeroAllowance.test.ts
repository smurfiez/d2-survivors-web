// A kept hero's runs and Charsi's Reroll, Skip and Banish (HOR-1015). Her wares give them "per run", and a kept hero's
// start is a new run: the menu's Nightmare and Hell starts as the hero who beat the difficulty below (HOR-465) and every
// Terror tier's (HOR-558) begin with a new run's allowance, newBuild's two of each and her ranks, whatever the hero had
// left as Baal or her last tier fell. The rest of her is kept as it was. A run saved by SAVE AND EXIT and resumed is the
// same run: CONTINUE keeps what it had left.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { applyRunPowerUps, buyRank, heroStart, savedRun, keptHero, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { goOnPastBaal, restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedBuild } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { beginTier, terrorOf, tierStart } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, choiceKey, newBuild, rollChoices, type Build } from '../src/game/upgrades.ts';
import { winAtFall } from '../src/game/win.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

/** A save as this version writes it, with `changes`. */
const current = (changes: Partial<Save> = {}): Save => ({
  version: 8,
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

/** Charsi's three ranks of each. */
const RANKS = { rerolls: 3, skips: 3, banishes: 3 };
/** A new run's allowance with them: newBuild's two of each and her three. */
const FULL = { rerolls: 5, skips: 5, banishes: 5 };
const NONE = { rerolls: 0, skips: 0, banishes: 0 };

const allowance = ({ rerolls, skips, banishes }: Pick<Build, 'rerolls' | 'skips' | 'banishes'>) => ({ rerolls, skips, banishes });

/**
 * Game as a run sees it, without Pixi, as tests/snapshotStart.test.ts has it, its run on `difficulty` (Game.startClass:
 * a saved run's own, so a kept hero's the one Baal fell on). Its reset makes the run's allowance as Game.reset does:
 * newBuild, then Charsi's ranks (meta.ts applyRunPowerUps). A new run replaces the saved one, a resumed one keeps it
 * (runSave.ts), and the run is saved as each act begins, a continued difficulty's Act I too (Game.travel). Its travel is
 * the portal's, or past Baal Game.enterNextDifficulty's.
 */
function fakeGame(save: Save, cls: ClassName, difficulty: Difficulty, { resuming = false } = {}) {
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
      build = newBuild(kit, difficulty);
      applyRunPowerUps(save, build);
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty, time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
      saver.started(cls, resuming);
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async (to = 'act', into) => {
      if (to === 'difficulty') {
        goOnPastBaal(world, build);
        run = { ...run, continuedAt: world.time, pastBaal: world.pastBaal! };
        world.act = 0;
      } else world.act = into ?? world.act + 1;
      world.actStart = world.time;
      saver.actBegan(world.act + 1, 0);
    },
  };
  const saver = new RunSaver(() => save, host);
  host.reset();
  return { host, saver };
}

type Game = ReturnType<typeof fakeGame>;

/**
 * `levels` levels as Game.gainXp gains them, each with its level-up screen (Game.offerLevelUp): her rerolls, skips and
 * banishes spent there first, as the screen spends them, then a card picked at random.
 */
function play({ host }: Game, levels: number, spend = true) {
  const { world, build } = host;
  for (let i = 0; i < levels; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    let choices = rollChoices(build);
    if (spend && build.rerolls > 0) {
      build.rerolls--;
      choices = rollChoices(build);
    }
    if (spend && build.banishes > 0) {
      build.banishes--;
      build.banished.add(choiceKey(choices[0]));
      choices = rollChoices(build);
    }
    if (spend && build.skips > 0) {
      build.skips--;
      continue;
    }
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
  }
}

/** Her last boss falls (Baal, or a tier's, win.ts winAtFall): she's kept for what he opens, and the saved run goes. */
function bossFalls(save: Save, { host, saver }: Game) {
  const { world } = host;
  world.time += 600;
  const { continuedAt, terror } = host.run();
  winAtFall(save, { cls: host.cls(), difficulty: world.difficulty, time: world.time, continuedAt: continuedAt ?? null, tier: terror ?? null, counts: true, snapshot: () => takeSnapshot(host) });
  saver.ended(host.cls());
}

/** Everything of the hero's build but her allowance and her cards banished (HOR-738's), as plain data. */
const hers = (build: Build | SavedBuild) => ({
  level: build.level,
  skills: build.skills.map((s) => ({ ...s, cooldown: 0 })),
  passives: build.passives,
  attributes: build.attributes,
  trees: build.trees,
  history: build.history,
  unspent: build.unspent,
});

/** The kept hero's start of `difficulty` from the menu (Game.startRun, resumeRun's 'onward'). */
async function keptStart(save: Save, cls: ClassName, difficulty: Exclude<Difficulty, 'normal'>) {
  const start = heroStart(save, cls, difficulty)!.run;
  const game = fakeGame(save, cls, start.difficulty);
  await restoreRun(game.host, start, { onward: true });
  return game;
}

/** The campfire's TERROR, offer `index` (Game.startTerror, resumeRun's 'terror'): the kept hero into the offer's act. */
async function tierRun(save: Save, cls: ClassName, index = 0) {
  const offer = beginTier(save, cls, index)!;
  const start = tierStart(keptHero(save, cls)!, offer, save.ranks.resurrect ?? 0);
  const game = fakeGame(save, cls, start.difficulty);
  await restoreRun(game.host, start, { newRun: true });
  return game;
}

/** CONTINUE (Game.continueRun, resumeRun's 'resume'): the saved run started over at its act. */
async function resume(save: Save, cls: ClassName) {
  const saved = savedRun(save, cls)!;
  const game = fakeGame(save, cls, saved.difficulty, { resuming: true });
  await restoreRun(game.host, saved);
  return game;
}

describe("a kept hero's start is a new run, with a new run's Reroll, Skip and Banish (HOR-1015)", () => {
  test('Normal, Nightmare, Hell and the Terror tiers: 5/5/5 at each start, though she spent them all before', async () => {
    seedRandom(1015);
    const save = current({ ranks: { ...RANKS } });
    // A fresh Normal run: newBuild's two of each and Charsi's three ranks.
    const normal = fakeGame(save, 'sorceress', 'normal');
    expect(allowance(normal.host.build)).toEqual(FULL);
    // She spends them all, and Baal falls: Nightmare opens, with her kept for it as she stood.
    play(normal, 30);
    expect(allowance(normal.host.build)).toEqual(NONE);
    bossFalls(save, normal);
    const kept = keptHero(save, 'sorceress')!;
    expect(allowance(kept.build)).toEqual(NONE);

    // The menu's Nightmare start as her: a new run's allowance, the rest of her as she was.
    const nightmare = await keptStart(save, 'sorceress', 'nightmare');
    const { world, build } = nightmare.host;
    expect(world.difficulty).toBe('nightmare');
    expect(allowance(build)).toEqual(FULL);
    expect(hers(build)).toEqual(hers(kept.build));
    expect(nightmare.host.run()).toMatchObject(kept.run);
    // Her cards banished below open again (HOR-738): she's kept with none (HOR-1405), and the hero kept for Nightmare
    // is left as she was.
    expect(kept.build.banished).toEqual([]);
    expect([...build.banished]).toEqual([]);
    expect(allowance(keptHero(save, 'sorceress')!.build)).toEqual(NONE);

    // Spent again, Nightmare's Baal falls: the menu's Hell start as her has a new run's too.
    play(nightmare, 10);
    expect(allowance(build)).toEqual(NONE);
    bossFalls(save, nightmare);
    const hell = await keptStart(save, 'sorceress', 'hell');
    expect(hell.host.world.difficulty).toBe('hell');
    expect(allowance(hell.host.build)).toEqual(FULL);
    expect(hers(hell.host.build)).toEqual(hers(keptHero(save, 'sorceress')!.build));

    // Spent again, Hell's Baal falls and opens the Terror tiers: tier 1 as her has a new run's.
    play(hell, 10);
    bossFalls(save, hell);
    expect(terrorOf(save, 'sorceress')?.open).toBe(1);
    expect(allowance(keptHero(save, 'sorceress')!.build)).toEqual(NONE);
    const tier1 = await tierRun(save, 'sorceress');
    expect(tier1.host.run().terror).toBe(1);
    expect(allowance(tier1.host.build)).toEqual(FULL);
    expect(hers(tier1.host.build)).toEqual(hers(keptHero(save, 'sorceress')!.build));

    // Spent in the tier, its boss falls: she's kept as she stands, and NEXT TIER's run has a new run's again.
    play(tier1, 5);
    expect(allowance(tier1.host.build)).toEqual(NONE);
    bossFalls(save, tier1);
    expect(terrorOf(save, 'sorceress')?.open).toBe(2);
    expect(allowance(keptHero(save, 'sorceress')!.build)).toEqual(NONE);
    const tier2 = await tierRun(save, 'sorceress', 1);
    expect(tier2.host.run().terror).toBe(2);
    expect(allowance(tier2.host.build)).toEqual(FULL);
  });

  test("Charsi's ranks bought since Baal fell reach the kept hero's start", async () => {
    seedRandom(7);
    const save = current();
    const normal = fakeGame(save, 'necromancer', 'normal');
    expect(allowance(normal.host.build)).toEqual({ rerolls: 2, skips: 2, banishes: 2 });
    play(normal, 25);
    bossFalls(save, normal);
    // Between runs, at Charsi's: a rank of Reroll and two of Banish.
    save.gold = 10_000;
    expect([buyRank(save, 'rerolls'), buyRank(save, 'banishes'), buyRank(save, 'banishes')]).toEqual([true, true, true]);
    const nightmare = await keptStart(save, 'necromancer', 'nightmare');
    expect(allowance(nightmare.host.build)).toEqual({ rerolls: 3, skips: 2, banishes: 4 });
  });
});

describe('a run saved by SAVE AND EXIT and resumed is the same run: it keeps what it had left', () => {
  test("the kept hero's Nightmare run, saved at Act II and resumed", async () => {
    seedRandom(31);
    const save = current({ ranks: { ...RANKS } });
    const normal = fakeGame(save, 'amazon', 'normal');
    play(normal, 20);
    bossFalls(save, normal);
    const nightmare = await keptStart(save, 'amazon', 'nightmare');
    expect(allowance(nightmare.host.build)).toEqual(FULL);
    // Two levels in Act I, a reroll, a banish and a skip spent at each; then into Act II, a level there, and SAVE AND
    // EXIT (the Esc menu's checkpoint).
    play(nightmare, 2);
    await nightmare.host.travel('act');
    // As Act II began: what CONTINUE puts back (HOR-2276).
    const begun = { allowance: allowance(nightmare.host.build), hers: JSON.parse(JSON.stringify(hers(nightmare.host.build))) };
    play(nightmare, 1, false);
    nightmare.saver.checkpoint();
    expect(savedRun(save, 'amazon')).toMatchObject({ difficulty: 'nightmare', act: 2, build: begun.allowance });
    // CONTINUE: Act II over, as she stood as it began, with what she had left then, not a new run's.
    const resumed = await resume(save, 'amazon');
    expect(resumed.host.world.act).toBe(1);
    expect(allowance(resumed.host.build)).toEqual(begun.allowance);
    expect(begun.allowance).not.toEqual(FULL);
    expect(hers(resumed.host.build)).toEqual(begun.hers);
  });

  test('a tier run, saved as its act began and resumed', async () => {
    seedRandom(55);
    const save = current({ ranks: { ...RANKS }, unlocked: { barbarian: 'hell' } });
    const fresh = fakeGame(save, 'barbarian', 'hell');
    play(fresh, 20);
    bossFalls(save, fresh);
    const tier = await tierRun(save, 'barbarian');
    expect(allowance(tier.host.build)).toEqual(FULL);
    // A level with a reroll, a banish and a skip spent; SAVE AND EXIT.
    play(tier, 1);
    tier.saver.checkpoint();
    expect(savedRun(save, 'barbarian')?.run.terror).toBe(1);
    // CONTINUE: the same tier run, as its act began (HOR-2276): its allowance then, a new run's.
    const resumed = await resume(save, 'barbarian');
    expect(resumed.host.run().terror).toBe(1);
    expect(allowance(resumed.host.build)).toEqual(FULL);
  });
});
