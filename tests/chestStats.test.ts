// A chest's stat points stop at D2's for the hero's level (HOR-1487): 5 a level past the first and Lam Esen's Tome's 5
// a difficulty, 505 at 99. Past them its pick is +1 to a tree while one is open, else gold and an item, and the toast
// says why. HOR-1352 (the chests audit's finding 2) had given a full build none at all: a chest banked 5 a pick with no
// bound, and a kept hero carried them through every tier (720 at level 91, 2,180 by Terror tier 44); but that left a
// hero whose levels went on cards far under D2's, and a build not yet full unbounded. What a chest gives before the
// build is full (an evolution, the field's level-ups by act, an act boss's 1, 3 or 5) is as it was, and a hero keeps
// the points she already has.
import { describe, expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { applyBuild, foldHistory, readSnapshot, resetSnapshot, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import type { World } from '../src/game/types.ts';
import { applyBoughtRank, applyRunPowerUps, rankState, type Save } from '../src/game/meta.ts';
import { applyChoice, type Attribute, ATTRIBUTE_POINTS, ATTRIBUTES, autoAssign, bankPoints, banksPoints, buildComplete, chestCapLine, chestLevelUps, d2StatPoints, MAX_TREE_PICKS, newBuild, offerStatus, openChest, reachedStatPoints, rollChoices, rollLevelUp, type Build, type ChestLine, settleBanked, statPoints } from '../src/game/upgrades.ts';
import { d2StatPointsAtClear } from '../src/leaderboard/rules.ts';
import { DIFFICULTIES } from '../src/game/difficulty.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

/** A run's host without Pixi, as tests/redraft.test.ts has it, in `act` (0-4). */
function fakeHost(cls: ClassName, act = 4, save?: Save) {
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
      // Charsi's attribute ranks, five points a rank on `attributes` as a run starts (Game.startRun).
      if (save) applyRunPowerUps(save, build);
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
function levelUp(host: RunHost) {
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
    autoAssign(build, world.player);
  } else applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
}

/** The item roll Game.openNextChest passes, counted. */
function itemRoll() {
  const rolls: boolean[] = [];
  const roll = (actBoss: boolean): ChestLine => {
    rolls.push(actBoss);
    return { text: 'Jagged Hand Axe of Maiming', rarity: 'magic' };
  };
  return { rolls, roll };
}

/** A chest opened as Game.openNextChest does: AUTO STATS spends what it banked at once. */
function chest(host: RunHost, roll: ReturnType<typeof itemRoll>['roll'], actBoss = false) {
  const lines = openChest(host.build, host.world, actBoss, roll);
  if (host.build.unspent) autoAssign(host.build, host.world.player);
  return lines;
}

const total = (build: Build) => ATTRIBUTES.reduce((sum, a) => sum + build.attributes[a], 0) + (build.unspent ?? 0);
/** `points` more of `attribute` from levels and chests, in the steps her history writes: a card's five, then single points. */
function grant(build: Build, attribute: Attribute, points: number) {
  build.attributes[attribute] += points;
  for (let i = 0; i < Math.floor(points / ATTRIBUTE_POINTS); i++) build.history!.push(`attribute:${attribute}`);
  for (let i = 0; i < points % ATTRIBUTE_POINTS; i++) build.history!.push(`point:${attribute}`);
}
/** Ten ranks of each of Charsi's attributes, 200 starting points (HOR-1648's hero), from a save with only those. */
const charsi = (ranks = 10) => ({ ranks: { strength: ranks, dexterity: ranks, vitality: ranks, energy: ranks } }) as unknown as Save;
/** D2's stat points at `level`: 5 a level past the first and Lam Esen's Tome's 5 on each difficulty. */
const d2Points = (level: number) => ATTRIBUTE_POINTS * (level - 1) + 15;

/** A level-99 hero whose build is full, from her levels alone: her points are her last levels' (55-80), D2's 495. */
function fullHero(cls: ClassName, seed: number, save?: Save) {
  seedRandom(seed);
  const host = fakeHost(cls, 4, save);
  for (let i = 0; i < 98; i++) levelUp(host);
  expect(buildComplete(host.build)).toBe(true);
  return host;
}

const CAP = /^Stat points at the cap for level \d+$/;
/** Act V of Normal, as fakeHost's world: 5 a level past the first and Normal's Lam Esen's Tome. */
const normalCap = (level: number) => d2StatPoints(level, 'normal', 4);

describe("D2's stat points for a level (HOR-1487)", () => {
  test('5 a level past the first, and Lam Esen\'s Tome\'s 5 on each difficulty from its Act III: 505 at 99 in Hell', () => {
    expect(d2StatPoints(1, 'normal', 0)).toBe(0);
    expect(d2StatPoints(20, 'normal', 1)).toBe(95);
    expect(d2StatPoints(25, 'normal', 2)).toBe(125);
    expect(d2StatPoints(50, 'nightmare', 0)).toBe(250);
    expect(d2StatPoints(81, 'nightmare', 3)).toBe(410);
    expect(d2StatPoints(99, 'hell', 4)).toBe(505);
    expect(d2StatPoints(99, 'hell', 0, true)).toBe(505);
    expect(d2StatPoints(99, 'hell', 4)).toBe(d2Points(99));
  });

  test('the toast\'s line for it, in D2R\'s Korean', () => {
    expect(chestCapLine(81)).toEqual({ text: 'Stat points at the cap for level 81', rarity: 'normal' });
    expect(new Translator([ko as Record<string, string>]).translate(chestCapLine(81).text)).toBe('레벨 81의 능력치 포인트 한도에 도달');
  });
});

describe("a chest's stat points stop at D2's for the hero's level (HOR-1487, bounding HOR-1352)", () => {
  test("a full build's chests give stat points again up to D2's for her level, then trees, then an item a chest", () => {
    const host = fullHero('sorceress', 11);
    const { build } = host;
    // HOR-1352's bound gave her none from here: 80 at level 99, against D2's 495.
    expect(total(build)).toBeLessThan(100);
    const { rolls, roll } = itemRoll();
    const lines: ChestLine[] = [];
    for (let i = 0; i < 150; i++) {
      lines.push(...chest(host, roll, i % 15 === 0));
      expect(total(build)).toBeLessThanOrEqual(normalCap(99));
    }
    // Every point D2 gives at 99, not one more.
    expect(total(build)).toBe(normalCap(99));
    expect(build.history!.filter((s) => s === 'bank').length).toBeGreaterThan(80);
    // Every tree she holds a skill on to its 3, then an item from each chest, each with its gold; once at the cap
    // the toast says why, once a run at that level.
    const held = new Set(build.skills.map((s) => SKILLS[s.id].tree));
    for (const page of held) expect(build.trees[page - 1]).toBe(MAX_TREE_PICKS);
    expect(rolls.length).toBeGreaterThan(0);
    expect(lines.filter((l) => CAP.test(l.text))).toHaveLength(1);
    expect(lines.filter((l) => /^\d+ gold$/.test(l.text))).toHaveLength(150);
  });

  test('at the cap with every tree at its 3 (or banished): the cap line, the item and the gold, an act boss\'s chest one item', () => {
    const host = fullHero('sorceress', 12);
    const { build } = host;
    build.trees = [MAX_TREE_PICKS, MAX_TREE_PICKS, MAX_TREE_PICKS];
    grant(build, 'energy', normalCap(99) - total(build));
    // The evolutions still waiting take their chests first, as ever.
    for (let i = 0; i < 10; i++) chest(host, itemRoll().roll);
    const before = total(build);
    let said = 0;
    for (let i = 0; i < 10; i++) {
      const { rolls, roll } = itemRoll();
      const lines = chest(host, roll, i % 2 === 0);
      said += lines.filter((l) => CAP.test(l.text)).length;
      expect(lines.map((l) => l.text).filter((t) => !CAP.test(t))).toEqual(['Jagged Hand Axe of Maiming', expect.stringMatching(/^\d+ gold$/)]);
      expect(rolls).toEqual([i % 2 === 0]);
    }
    // The cap is said once a run at a level, not with every chest (it may have come with the evolutions' chests).
    expect(said).toBeLessThanOrEqual(1);
    expect(host.world.chestCapTold).toBe(99);
    // With a tree open but banished, the same (HOR-823).
    build.trees = [0, 0, 0];
    for (const page of [1, 2, 3]) build.banished.add(`tree:${page}`);
    const { rolls, roll } = itemRoll();
    chest(host, roll);
    expect(rolls).toEqual([false]);
    expect(build.trees).toEqual([0, 0, 0]);
    expect(total(build)).toBe(before);
    // A level on, five more points' room: the next chest's pick can be them again.
    levelUp(host);
    if (total(build) + ATTRIBUTE_POINTS <= normalCap(build.level)) {
      const lines = chest(host, itemRoll().roll);
      expect(lines.some((l) => CAP.test(l.text))).toBe(false);
    }
  });

  test('with no item to give (the run leaving its last floor), the chest at the cap is its line and its gold', () => {
    const host = fullHero('sorceress', 14);
    host.build.trees = [MAX_TREE_PICKS, MAX_TREE_PICKS, MAX_TREE_PICKS];
    grant(host.build, 'vitality', normalCap(99) - total(host.build));
    for (let i = 0; i < 10; i++) chest(host, itemRoll().roll);
    const before = total(host.build);
    // Said once this run at 99 already, so a chest with no item left is its gold alone.
    delete host.world.chestCapTold;
    const lines = openChest(host.build, host.world, true);
    expect(lines.map((l) => l.text)).toEqual(['Stat points at the cap for level 99', expect.stringMatching(/^\d+ gold$/)]);
    expect(openChest(host.build, host.world, true).map((l) => l.text)).toEqual([expect.stringMatching(/^\d+ gold$/)]);
    expect(total(host.build)).toBe(before);
  });

  test("a build not yet full is bounded too: at D2's for her level its pick is +1 to a tree, else the item", () => {
    seedRandom(15);
    for (let i = 0; i < 20; i++) {
      const host = fakeHost('sorceress', 3);
      host.build.level = 40;
      host.build.skills = [{ id: 'fireBolt', level: 3, cooldown: 0 }];
      host.build.passives = { warmth: 1 };
      host.build.history = [];
      grant(host.build, 'energy', d2StatPoints(40, 'normal', 3));
      expect(buildComplete(host.build)).toBe(false);
      const { rolls, roll } = itemRoll();
      const lines = chest(host, roll);
      expect(lines[0].text).toBe('Stat points at the cap for level 40');
      expect(total(host.build)).toBe(d2StatPoints(40, 'normal', 3));
      expect(host.build.trees[0] + rolls.length).toBe(1);
    }
  });

  test("HOR-1444's Sorceress (level 81, Nightmare's Act IV, full, 230 points): her chests' points again, up to D2's 410", () => {
    const host = fullHero('sorceress', 16);
    const { build, world } = host;
    world.difficulty = 'nightmare';
    world.act = 3;
    build.level = 81;
    build.history = build.history!.filter((step) => !/^(attribute|point):|^bank$/.test(step));
    build.attributes = { strength: 0, dexterity: 0, vitality: 0, energy: 0 };
    delete build.unspent;
    grant(build, 'dexterity', 5);
    grant(build, 'vitality', 56);
    grant(build, 'energy', 169);
    const { roll } = itemRoll();
    for (let i = 0; i < 80; i++) chest(host, roll, i % 10 === 0);
    expect(total(build)).toBe(410);
    expect(d2StatPoints(81, 'nightmare', 3)).toBe(410);
  });

  // HOR-1431: "broken for sorcs, works on barb". The same rule for every class: a full build under D2's gets points,
  // and one at it gets none and the line that says why.
  test.each(['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as ClassName[])('%s: the same rule as every class', (cls) => {
    const host = fullHero(cls, 21);
    const { build } = host;
    const { roll } = itemRoll();
    for (let i = 0; i < 150; i++) chest(host, roll);
    expect(total(build)).toBe(normalCap(99));
    // At the cap, said once this run at 99 (HOR-1487), and not again.
    expect(host.world.chestCapTold).toBe(99);
    const lines = chest(host, roll);
    expect(lines.some((l) => CAP.test(l.text))).toBe(false);
    expect(total(build)).toBe(normalCap(99));
  });
});

describe("Charsi's ranks are no part of the cap (HOR-1648)", () => {
  test("a hero with ten ranks of each attribute gets a chest's stat points up to D2's cap, as one without", () => {
    const plain = fullHero('sorceress', 31);
    const ranked = fullHero('sorceress', 31, charsi());
    // The ranks' 200 points are on her attributes from the run's start, and in none of her history's steps.
    expect(total(ranked.build) - statPoints(ranked.build)).toBe(200);
    expect(statPoints(plain.build)).toBe(total(plain.build));
    for (const host of [plain, ranked]) {
      const { roll } = itemRoll();
      for (let i = 0; i < 150; i++) chest(host, roll, i % 15 === 0);
      // Every point D2 gives at 99 from levels and chests, the ranked hero's 200 on top.
      expect(statPoints(host.build)).toBe(normalCap(99));
      expect(host.world.chestCapTold).toBe(99);
    }
    expect(total(plain.build)).toBe(normalCap(99));
    expect(total(ranked.build)).toBe(normalCap(99) + 200);
  });

  test("a level-30 build not yet full, in Normal's Act IV: her chests bank points with Charsi's ranks too (her cap is 150, under the ranks' 200)", () => {
    seedRandom(32);
    let banked = 0;
    for (let i = 0; i < 40; i++) {
      const host = fakeHost('sorceress', 3, charsi());
      host.build.level = 30;
      host.build.skills = [{ id: 'fireBolt', level: 3, cooldown: 0 }];
      host.build.passives = { warmth: 1 };
      expect(total(host.build)).toBeGreaterThan(d2StatPoints(30, 'normal', 3));
      const lines = chest(host, itemRoll().roll);
      expect(lines.some((l) => CAP.test(l.text))).toBe(false);
      if (statPoints(host.build) === ATTRIBUTE_POINTS) banked++;
    }
    expect(banked).toBeGreaterThan(20);
  });

  test("ranks bought mid-run (Baal's wares, HOR-1011) add to her attributes, not to the points the cap counts", () => {
    const host = fullHero('sorceress', 33);
    const { build } = host;
    // Ten of each, bought between difficulties, as Game's wares apply them.
    const save = charsi(0);
    for (const a of ATTRIBUTES) {
      const before = rankState(save, a);
      save.ranks[a] = 10;
      applyBoughtRank(save, a, before, host.world.player, build);
    }
    expect(total(build) - statPoints(build)).toBe(200);
    const { roll } = itemRoll();
    for (let i = 0; i < 150; i++) chest(host, roll);
    expect(statPoints(build)).toBe(normalCap(99));
    expect(total(build)).toBe(normalCap(99) + 200);
  });

  test("the count holds through the fold, the kept hero's next run with other ranks, and Akara's reset", () => {
    const host = fullHero('necromancer', 34, charsi());
    const { roll } = itemRoll();
    for (let i = 0; i < 60; i++) chest(host, roll);
    const points = statPoints(host.build);
    expect(points).toBeGreaterThan(200);
    expect(points).toBeLessThan(normalCap(99));
    // Folded (HOR-1338): five points spent become one card's step, and a bank goes.
    const folded = foldHistory(host.build.history!);
    expect(folded.length).toBeLessThan(host.build.history!.length);
    expect(statPoints({ history: folded, unspent: host.build.unspent })).toBe(points);
    // Kept, then her Nightmare run started with no ranks and with twelve of each: her points are her own either way.
    const kit = kitFor('necromancer')!;
    const saved: SavedRun = JSON.parse(JSON.stringify(takeSnapshot(host)));
    const read = readSnapshot(saved, 'necromancer', 'nightmare')!;
    expect(read).not.toBeNull();
    for (const save of [charsi(0), charsi(12)]) {
      const next = newBuild(kit, 'nightmare');
      applyRunPowerUps(save, next);
      applyBuild(next, read.build);
      expect(statPoints(next)).toBe(points);
      expect(total(next) - points).toBe(ATTRIBUTE_POINTS * 4 * save.ranks.strength!);
    }
    // Akara's reset: every point back as unspent, the ranks still none of them.
    const reset = resetSnapshot(read, kit);
    expect(reset.build.unspent).toBe(points);
    const after = newBuild(kit, 'nightmare');
    applyRunPowerUps(charsi(), after);
    applyBuild(after, reset.build);
    expect(statPoints(after)).toBe(points);
    expect(total(after)).toBe(points + 200);
    // AUTO STATS spends them: still her own.
    autoAssign(after, newPlayer('necromancer', {} as HeroView));
    expect(after.unspent ?? 0).toBe(0);
    expect(statPoints(after)).toBe(points);
  });
});

describe('a kept hero keeps the points she already has (HOR-1352: nothing taken back)', () => {
  test("a hero whose chests banked 600 points before the change is read back with them all, and her chests add none", () => {
    seedRandom(13);
    const host = fakeHost('druid');
    for (let i = 0; i < 98; i++) levelUp(host);
    expect(buildComplete(host.build)).toBe(true);
    // What the old chests gave: 120 banks of 5, spent by AUTO STATS.
    for (let i = 0; i < 120; i++) bankPoints(host.build);
    autoAssign(host.build, host.world.player);
    const had = { ...host.build.attributes };
    const points = total(host.build);
    expect(points).toBeGreaterThan(d2Points(91));

    const saved: SavedRun = JSON.parse(JSON.stringify({ ...takeSnapshot(host), difficulty: 'hell' }));
    const read = readSnapshot(saved, 'druid', 'terror');
    expect(read).not.toBeNull();
    const restored = newBuild(kitFor('druid')!, 'hell');
    applyBuild(restored, read!.build);
    expect(restored.attributes).toEqual(had);
    expect(total(restored)).toBe(points);

    // Her Terror tiers' chests from here on: her points stay what they were, neither more nor fewer.
    const { roll } = itemRoll();
    for (let i = 0; i < 40; i++) chest(host, roll, i % 8 === 0);
    expect(host.build.attributes).toEqual(had);
    expect(total(host.build)).toBe(points);
  });
});

describe('what a chest gives before the build is full is as it was', () => {
  test("Act IV's field chest of a build not yet full: attribute points or +1 to a tree, as before", () => {
    seedRandom(12);
    let banked = 0;
    for (let i = 0; i < 40; i++) {
      const host = fakeHost('sorceress', 3);
      host.build.level = 40;
      host.build.skills = [{ id: 'fireBolt', level: 3, cooldown: 0 }];
      host.build.passives = { warmth: 1 };
      expect(buildComplete(host.build)).toBe(false);
      const { rolls, roll } = itemRoll();
      const lines = openChest(host.build, host.world, false, roll);
      expect(lines).toHaveLength(2);
      expect(rolls).toHaveLength(0);
      if (host.build.unspent === ATTRIBUTE_POINTS) {
        banked++;
        expect(lines[0]).toEqual({ text: '+5 stat points to spend', rarity: 'normal' });
      } else expect(host.build.trees.reduce((a, b) => a + b, 0)).toBe(1);
    }
    // The four attributes and Fire Bolt's tree, one at random: most picks are points.
    expect(banked).toBeGreaterThan(20);
  });

  test("an act boss's 1, 3 or 5 level-ups and the field's by act", () => {
    expect([0, 1, 2, 3, 4].map((act) => chestLevelUps(act, false, 0.1))).toEqual([1, 1, 1, 0, 0]);
    expect([0, 1, 2, 3, 4].map((act) => chestLevelUps(act, false, 0.5))).toEqual([1, 1, 0, 0, 0]);
    for (const act of [0, 1, 2, 3, 4]) expect([0.01, 0.1, 0.5].map((r) => chestLevelUps(act, true, r))).toEqual([5, 3, 1]);
  });

  test("Act I's field chest levels a skill, an act boss's levels the build, and a ready skill evolves", () => {
    for (let i = 0; i < 20; i++) {
      const early = fakeHost('sorceress', 0);
      early.build.level = 10;
      early.build.skills = [{ id: 'fireBolt', level: 3, cooldown: 0 }];
      const { rolls, roll } = itemRoll();
      expect(chest(early, roll)[0].text).toBe('Fire Bolt level 4');

      const late = fakeHost('sorceress', 3);
      late.build.level = 40;
      late.build.skills = [{ id: 'fireBolt', level: 3, cooldown: 0 }];
      chest(late, roll, true);
      expect(late.build.skills[0].level).toBeGreaterThan(3);

      const ready = fakeHost('sorceress', 3);
      ready.build.level = 40;
      ready.build.skills = [{ id: 'fireBolt', level: SKILLS.fireBolt.maxLevel, cooldown: 0 }];
      ready.build.passives = { warmth: 1 };
      expect(chest(ready, roll, true).map((l) => l.text)).toEqual(['Fire Bolt evolved into Fire Ball!', expect.stringMatching(/^\d+ gold$/)]);
      expect(rolls).toHaveLength(0);
      expect([early, late, ready].every((h) => total(h.build) === 0)).toBe(true);
    }
  });
});

// HOR-2972: a level-99 hero at 510 stat points, D2's 505, whose runs the leaderboard refused. A level raises the cap as
// it comes (Game.gainXp) and its card waits, and the run opens a waiting chest first (Game.update): the chest took the
// level's five, and the level-up's hand of attribute points banked five more. A level-up's points stop at the cap too.
describe('A level-up waiting behind a chest (HOR-2972)', () => {
  test("the chest opened first takes the level's five, and the level-up gives none past D2's 505", () => {
    const host = fullHero('sorceress', 41);
    const { build, world } = host;
    world.difficulty = 'hell';
    const cap = (level: number) => d2StatPoints(level, 'hell', 4);
    expect(cap(99)).toBe(505);
    // At the cap for level 98, from her chests.
    build.level = world.player.level = 98;
    const { roll } = itemRoll();
    for (let i = 0; i < 150; i++) chest(host, roll);
    expect(statPoints(build)).toBe(cap(98));
    // Level 99 comes: the level now, its card waiting. A champion's chest opens first and takes its five.
    build.level = world.player.level = 99;
    chest(host, roll);
    expect(statPoints(build)).toBe(505);
    // Before, the level-up's hand was attribute points alone, banked: 510.
    expect(banksPoints(rollChoices(build))).toBe(true);
    for (let i = 0; i < 50; i++) expect(rollLevelUp(build, world).some((c) => c.type === 'attribute')).toBe(false);
    const choices = rollLevelUp(build, world);
    expect(banksPoints(choices)).toBe(false);
    applyChoice(build, world, choices[0]);
    expect(statPoints(build)).toBe(505);
  });

  test('a level with its own room still gives its five', () => {
    const host = fullHero('sorceress', 42);
    const { build, world } = host;
    expect(statPoints(build)).toBeLessThan(d2StatPoints(99, 'normal', 4));
    expect(rollLevelUp(build, world).some((c) => c.type === 'attribute')).toBe(true);
    // Five under the cap: one level's room, and its hand is attribute points still.
    grant(build, 'vitality', d2StatPoints(99, 'normal', 4) - ATTRIBUTE_POINTS - statPoints(build));
    build.trees = [MAX_TREE_PICKS, MAX_TREE_PICKS, MAX_TREE_PICKS];
    expect(banksPoints(rollLevelUp(build, world))).toBe(true);
  });

  test("a pick that's no level (a new difficulty's slot card) gives no points past the cap", () => {
    const host = fullHero('sorceress', 43);
    const { build, world } = host;
    build.trees = [MAX_TREE_PICKS, MAX_TREE_PICKS, MAX_TREE_PICKS];
    grant(build, 'vitality', d2StatPoints(99, 'normal', 4) - statPoints(build));
    // Her slots full, a slot card's new skill has nowhere to go, and its hand falls to the sinks.
    for (const fill of ['skill', 'passive'] as const) expect(rollLevelUp(build, world, fill).some((c) => c.type === 'attribute')).toBe(false);
  });
});

describe("a level-up's stat points stop at the Tomes she has reached, as Akara's re-draft (HOR-2988)", () => {
  /** A full Sorceress at `level` holding `points`, her trees maxed: a level-up's hand is attribute points or none. */
  function heldAt(level: number, points: number) {
    const host = fullHero('sorceress', 44);
    const { build, world } = host;
    build.trees = [MAX_TREE_PICKS, MAX_TREE_PICKS, MAX_TREE_PICKS];
    grant(build, 'vitality', points - statPoints(build));
    build.level = world.player.level = level;
    world.act = 0;
    return host;
  }

  test('a Hell-open hero re-drafted at 80 (405) gets her next levels\' points in Normal\'s Act I', () => {
    const { build, world } = heldAt(81, 405);
    // Normal's Act I alone is 400 at level 81: before, no points for two levels, for good.
    expect(d2StatPoints(81, 'normal', 0)).toBe(400);
    world.tomesReached = 2;
    expect(banksPoints(rollLevelUp(build, world))).toBe(true);
    bankPoints(build);
    build.level = world.player.level = 82;
    expect(banksPoints(rollLevelUp(build, world))).toBe(true);
  });

  test("the ceiling is legitMost's, and never past the leaderboard's", () => {
    for (const level of [1, 2, 20, 50, 81, 99])
      for (const difficulty of DIFFICULTIES)
        for (let act = 0; act < 5; act++)
          for (let reached = 0; reached <= DIFFICULTIES.length; reached++)
            for (const terror of [false, true]) {
              const most = reachedStatPoints(level, difficulty, act, terror, reached);
              expect(most).toBeGreaterThanOrEqual(d2StatPoints(level, difficulty, act, terror));
              expect(most).toBeLessThanOrEqual(d2StatPointsAtClear(level));
            }
  });

  test('a capped hand of a potion and gold says why, as a chest does', () => {
    const { build, world } = heldAt(81, 400);
    const choices = rollLevelUp(build, world);
    expect(choices.map((c) => c.type)).toEqual(['potion', 'gold']);
    const status = offerStatus(build, choices, true);
    expect(status.why).toEqual([chestCapLine(81).text]);
    expect(status.capped).toBe(true);
    // Not capped (every card banished): as before, nothing to say.
    expect(offerStatus(build, choices).why).toEqual([]);
  });
});
