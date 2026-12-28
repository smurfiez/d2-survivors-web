// The rule checks on a save (HOR-2866, src/game/saveCheck.ts): a save of what the game rolls passes every one, and each
// rule catches what no play gives: gold, an item's mod outside its base's rolls, a stat no item has, an affix on a
// white item, too many affixes, a unique outside its row or not what its seed rolls, and a hero's level, skills,
// passives, tree picks or stat points.
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { makeUnique, rollBase, rollItem, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import type { Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { heroProblem, itemProblem, MAX_GOLD, saveProblems } from '../src/game/saveCheck.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

afterAll(() => useItemStats(null));
// The game's rolls, each from a seed of its own (tests/setup.ts turns them off for every other test).
beforeEach(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
});

const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
const save = (changes: Partial<Save> = {}) => ({ version: 11, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {}, ...changes }) as Save;
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));
/** A legit item, edited: its stamp taken off, so only the rules hold it (an item from before the seeds). */
const unstamped = (item: Item): Item => ({ ...copy(item), roll: undefined });

test('a save of what the game rolls passes: drops, stock and uniques for every class', () => {
  useItemStats(ITEM_STATS);
  const stash: Item[] = [];
  for (const cls of CLASSES) {
    for (const difficulty of ['normal', 'nightmare', 'hell'] as const) for (let i = 0; i < 60; i++) stash.push(rollItem(30, 400, { cls, difficulty, minRarity: i % 2 ? 'rare' : 'magic' }));
    stash.push(rollBase('Amulet', 'rare', 60, 85, cls), rollBase('Cap', 'normal', 3, 5, cls));
  }
  stash.push(makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 40, 60));
  // Unstamped, as an item from before the seeds: the rules alone.
  const old = stash.map(unstamped);
  expect(saveProblems(save({ gold: 5_000_000, stashTabs: { shared1: stash, shared2: old } }), 50)).toEqual([]);
});

describe('items', () => {
  const rare = (mods: Item['mods'], base = 'Ring'): Item => ({ id: 'x', base, type: base === 'Ring' ? 'ring' : 'weapon', rarity: 'rare', name: 'Bone Band', level: 40, mods });

  test("a mod past the most its base rolls, or a stat its base never rolls, or one no item has", () => {
    expect(itemProblem(rare([{ stat: 'strength', value: 999 }]))).toMatch(/^Bone Band: strength 999 past its most on Ring/);
    expect(itemProblem(rare([{ stat: 'life', value: 10 }], 'Short Bow'))).toBe("Bone Band: life: no affix stat of Short Bow's");
    expect(itemProblem(rare([{ stat: 'allSkills' as never, value: 2 }]))).toBe("Bone Band: allSkills: no affix stat of Ring's");
  });

  test('an affix on a white item, and more affixes than a rare holds', () => {
    expect(itemProblem({ ...rare([{ stat: 'strength', value: 5 }]), rarity: 'normal', base: 'Cap', type: 'head', name: 'Cap' })).toBe('Cap: an affix on a white item');
    // Three rare rings' affixes on one: each within its roll, more of them than a rare holds.
    seedRandom(7);
    const affixes = (item: Item) => item.mods.filter((m) => !m.implicit && !m.auto);
    const merged = rare([1, 2, 3].flatMap(() => affixes(rollBase('Ring', 'rare', 60, 85))));
    expect(merged.mods.length).toBeGreaterThan(9);
    expect(itemProblem(merged)).toBe('Bone Band: more affixes than a rare item holds');
  });

  test("a unique outside its row, and a stamped item that isn't what its seed rolls", () => {
    useItemStats(ITEM_STATS);
    const soj = makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 40, 60);
    expect(itemProblem(soj)).toBeNull();
    const outside = copy(soj);
    outside.stats![0].value = 20;
    expect(itemProblem({ ...outside, roll: undefined })).toMatch(/outside its row/);
    // Within its row, but not the roll its seed makes. The sword from a seed (HOR-7840): rolled from the test's own draws,
    // about 1 run in 750 made one whose first affix mod leads a group (Attack Rating with its Enhanced Damage), which
    // the +1 below takes out of its row, so its partner counts as an affix of its own and the check says "more affixes
    // than a rare item holds" first (13 Nov, the beta update's gate 1c: "Dire Hew"). Each sword as rolled passes.
    seedRandom(1);
    const sword = rollBase('Long Sword', 'rare', 30, 60, 'barbarian');
    expect(itemProblem(sword)).toBeNull();
    const edited = copy(sword);
    const mod = edited.mods.find((m) => !m.implicit && !m.auto)!;
    // One more, which always edits it (one less left a 1 as it was) and stays within ROLL_MARGIN.
    mod.value += 1;
    expect(itemProblem(edited)).toBe(`${sword.name}: not what its roll makes`);
  });
});

describe('heroes', () => {
  const run = (build: Partial<SavedRun['build']> = {}) =>
    ({ build: { level: 90, skills: [{ id: 'magicArrow', level: 8, cooldown: 0 }], passives: { dodge: 5, telekinesis: 3 }, trees: [3, 3, 0], history: [], unspent: 0, slots: 10, ...build } }) as unknown as SavedRun;

  test("her own skills and passives within their maximum levels, her slots, three picks a tree, her level", () => {
    expect(heroProblem('amazon', run())).toBeNull();
    expect(heroProblem('amazon', run({ skills: [{ id: 'whirlwind', level: 1, cooldown: 0 }] as never }))).toBe("amazon: whirlwind, not her class's");
    expect(heroProblem('amazon', run({ skills: [{ id: 'magicArrow', level: 20, cooldown: 0 }] as never }))).toBe('amazon: magicArrow at level 20');
    expect(heroProblem('amazon', run({ passives: { telekinesis: 6 } as never }))).toBe('amazon: telekinesis at level 6');
    expect(heroProblem('amazon', run({ passives: { ironSkin: 1 } as never }))).toBe("amazon: ironSkin, not her class's");
    expect(heroProblem('amazon', run({ slots: undefined, skills: Array.from({ length: 7 }, () => ({ id: 'magicArrow', level: 1, cooldown: 0 })) as never }))).toBe('amazon: more skills or passives than her 6 slots');
    expect(heroProblem('amazon', run({ trees: [4, 0, 0] }))).toBe('amazon: more than 3 picks on a tree');
    expect(heroProblem('amazon', run({ level: 120 }))).toBe('amazon: level 120');
  });

  test("stat points: D2's for her level and a pre-cap hero's allowance pass, past them don't", () => {
    expect(heroProblem('amazon', run({ history: Array(2000).fill('attribute:dexterity') }))).toBeNull();
    expect(heroProblem('amazon', run({ history: Array(4000).fill('attribute:dexterity') }))).toMatch(/^amazon: 20000 stat points at level 90$/);
  });

  test("a save's heroes: each class's bank and run under way, and the retired", () => {
    const bad = run({ level: 0 });
    expect(saveProblems(save({ heroes: { amazon: { kept: bad } } }))).toEqual(['amazon: level 0']);
    expect(saveProblems(save({ retired: { amazon: [{ run: bad, reached: {}, why: 'swap' }] } }))).toEqual(['amazon: level 0']);
  });
});

test('gold past any play', () => {
  expect(saveProblems(save({ gold: MAX_GOLD }))).toEqual([]);
  expect(saveProblems(save({ gold: MAX_GOLD + 1 }))).toEqual([`gold ${MAX_GOLD + 1}`]);
});
