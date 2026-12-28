// The chests audit (docs/audits/2026-10-20-chests.md): what a chest gives, and what the save makes of it. The tests
// that pass hold what's right today (Akara's reset gives back exactly what the chests gave); the `test.fails` ones are
// the findings, each failing until its ticket is fixed.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { applyBuild, readSavedRun, readSnapshot, resetSnapshot, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, applyRedraft, ATTRIBUTE_POINTS, ATTRIBUTES, autoAssign, bankPoints, banksPoints, heldPicks, newBuild, openChest, redraftChoices, rollChoices, spendPoints, type Build, settleBanked } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

/** A run's host without Pixi, as tests/redraft.test.ts has it, in `act` (0-4). */
function fakeHost(cls: ClassName, act = 4) {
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
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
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

/** A level gained as Game.gainXp and offerLevelUp take it: a card at random, or the level's points banked (HOR-389). */
function levelUp(host: RunHost, auto: boolean) {
  const { world, build } = host;
  const run = host.run();
  run.level++;
  build.level = world.player.level = run.level;
  (build.history ??= []).push('level');
  gainLevelLife(world.player);
  gearLevelUp(world.player, host.gearTotals(), run.level - 1);
  // A respecced skill's banked levels come in first, as Game.gainXp has them (HOR-1376).
  settleBanked(build);
  const choices = rollChoices(build);
  if (banksPoints(choices)) {
    bankPoints(build);
    if (auto) autoAssign(build, world.player);
  } else applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
}

/** A chest opened as Game.openNextChest does: AUTO STATS spends its points at once when `auto`. */
function chest(host: RunHost, auto: boolean, actBoss = false) {
  openChest(host.build, host.world, actBoss);
  if (host.build.unspent && auto) autoAssign(host.build, host.world.player);
}

const kept = (host: RunHost): SavedRun => JSON.parse(JSON.stringify({ ...takeSnapshot(host), difficulty: 'hell' }));

describe("Akara's reset of a hero whose chests gave stat points and tree picks (HOR-1127)", () => {
  test('10 levels and 4 chests of spent points come back as exactly the points they gave', () => {
    seedRandom(3);
    const host = fakeHost('sorceress');
    const kit = kitFor('sorceress')!;
    for (let i = 0; i < 10; i++) levelUp(host, false);
    // Act V (act 4): a field chest holds no level-up, only a full build's pick: 5 stat points or +1 to a tree.
    for (let i = 0; i < 4; i++) chest(host, false);
    const { build, world } = host;
    for (const a of ATTRIBUTES) spendPoints(build, world.player, a, 3);
    const hero = kept(host);
    const history = hero.build.history;
    const banks = history.filter((s) => s === 'bank').length;
    const cards = history.filter((s) => s.startsWith('attribute:')).length;
    const reset = resetSnapshot(hero, kit);
    // Every point the history gave, spent or not: a bank's 5 and a card's 5.
    expect(reset.build.unspent ?? 0).toBe(ATTRIBUTE_POINTS * (banks + cards));
    // The attributes back to the class's start (no Charsi ranks here): nothing kept twice.
    expect(reset.build.attributes).toEqual({ strength: 0, dexterity: 0, vitality: 0, energy: 0 });
    // A chest's +1 to a tree comes back to re-draft with the rest.
    expect(reset.run.redraft).toBe(heldPicks(kit, hero.build));
    expect(reset.build.trees).toEqual([0, 0, 0]);
    expect(readSnapshot(JSON.parse(JSON.stringify(reset)), 'sorceress', 'terror')).not.toBeNull();
  });

  test('a reset folds the spent points back into banks, so it shortens the history', () => {
    seedRandom(4);
    const host = fakeHost('sorceress');
    for (let i = 0; i < 30; i++) levelUp(host, true);
    for (let i = 0; i < 40; i++) chest(host, true);
    const hero = kept(host);
    const reset = resetSnapshot(hero, kitFor('sorceress')!);
    expect(reset.build.history.some((s) => s.startsWith('point:'))).toBe(false);
    expect(reset.build.history.length).toBeLessThan(hero.build.history.length / 2);
  });
});

describe("a kept hero's build history (resume.ts MAX_HISTORY 2000)", () => {
  test('a full build writes 6 steps a chest and 7 a level with AUTO STATS: one bank and a step for each point', () => {
    seedRandom(5);
    const host = fakeHost('sorceress');
    for (let i = 0; i < 98; i++) levelUp(host, true);
    const history = host.build.history!;
    const before = history.length;
    chest(host, true);
    // A chest with a tree pick left writes 1 step; past the trees' 3 picks every chest is a bank and its 5 points.
    for (let i = 0; i < 20; i++) chest(host, true);
    const after = history.slice(before);
    const banks = after.filter((s) => s === 'bank').length;
    expect(after.filter((s) => s.startsWith('point:')).length).toBe(ATTRIBUTE_POINTS * banks);
    expect(after.length).toBe(banks * (1 + ATTRIBUTE_POINTS) + after.filter((s) => s.startsWith('tree:')).length);
  });

  test('a level-99 hero who has opened 300 chests since her build filled is still read (HOR-1338, HOR-1352)', () => {
    seedRandom(6);
    const host = fakeHost('sorceress');
    for (let i = 0; i < 98; i++) levelUp(host, true);
    for (let i = 0; i < 300; i++) chest(host, true);
    // Chests past a full build bank no stat points now (HOR-1352), so they no longer lengthen her history.
    expect(host.build.history!.length).toBeLessThanOrEqual(2000);
    const hero = kept(host);
    expect(readSavedRun(hero, 'sorceress')).not.toBeNull();
    expect(readSnapshot(hero, 'sorceress', 'terror')).not.toBeNull();
  });

  test('she is never refused now, however many chests she opens past a full build (HOR-1338, HOR-1352)', () => {
    seedRandom(6);
    const host = fakeHost('sorceress');
    for (let i = 0; i < 98; i++) levelUp(host, true);
    // The audit measured her refused after 250-330 chests; 400 is past that.
    for (let i = 0; i < 400; i++) chest(host, true);
    expect(readSnapshot(kept(host), 'sorceress', 'terror')).not.toBeNull();
    expect(readSavedRun(kept(host), 'sorceress')).not.toBeNull();
  });
});

describe("a re-draft gives back every pick a reset took (HOR-1335)", () => {
  /** A Normal hero kept at Baal after `levels` levels, a chest every fifth, then reset and re-drafted by its first card each time. */
  function redrafted(cls: ClassName, levels: number) {
    seedRandom(7);
    const host = fakeHost(cls);
    for (let i = 0; i < levels; i++) {
      levelUp(host, true);
      if (i % 5 === 4) chest(host, true, i % 10 === 9);
    }
    const kit = kitFor(cls)!;
    const reset = resetSnapshot(kept(host), kit);
    const owed = reset.run.redraft!;
    const build = newBuild(kit, 'normal');
    applyBuild(build, reset.build);
    build.level = reset.run.level;
    let left = owed;
    let respecs = 0;
    for (let screens = 0; left > 0 && screens < 300; screens++) {
      const choices = redraftChoices(build, left);
      if (choices.length === 0) break;
      if (choices[0].choice.type === 'respec') respecs++;
      left -= applyRedraft(build, fakeHost(cls).world, choices[0].choice, choices[0].levels).placed;
    }
    return { owed, held: heldPicks(kit, build), left, respecs };
  }

  test('every pick she held comes back placed (HOR-1335)', () => {
    const results = (['sorceress', 'paladin', 'amazon'] as ClassName[]).map((cls) => redrafted(cls, 74));
    for (const r of results) expect(r.held).toBe(r.owed);
  });
});

// HOR-1376: an Amazon of the chests audit's draw held Valkyrie at 8 with 2 levels banked for good, as if cards had
// raised it past its bank. The draw's levelUp left out Game.gainXp's settleBanked, so the bank never came in and the
// cards took its levels; in the game a banked skill stands at its cap after each level's settle, so no card offers it.
describe("A respecced skill's banked levels (upgrades.ts respecChoice, settleBanked: HOR-154, HOR-1376)", () => {
  test('they come in as she levels, and no card offers the skill while some are banked', () => {
    seedRandom(12);
    const host = fakeHost('amazon', 0);
    const { build, world } = host;
    build.level = world.player.level = 30;
    build.skills = (['magicArrow', 'fireArrow', 'jab', 'powerStrike', 'poisonJavelin', 'coldArrow'] as const).map((id) => ({ id, level: 8, cooldown: 0 }));
    // Valkyrie (required level 30) in Magic Arrow's place: level 1 now and the other 7 banked.
    applyChoice(build, world, { type: 'respec', id: 'valkyrie', replaces: 'magicArrow', level: 1, banked: 7 });
    const valkyrie = build.skills.find((s) => s.id === 'valkyrie')!;
    while (valkyrie.banked) {
      host.run().level++;
      build.level = world.player.level = host.run().level;
      settleBanked(build);
      for (let i = 0; i < 20; i++) {
        const offered = rollChoices(build).some((c) => c.type === 'skill' && c.id === 'valkyrie');
        if (valkyrie.banked) expect(offered).toBe(false);
      }
      expect(host.run().level).toBeLessThanOrEqual(37);
    }
    expect(valkyrie.level).toBe(8);
  });
});
