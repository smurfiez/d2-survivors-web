// D2's Required Level (HOR-451, the user's design of 2026-10-17): any item can be worn at any level, since every run
// starts the hero at level 1, but one above her level is worn inactive, red in its box and its cell, and gives nothing
// until she reaches it. Its level is D2's: the highest of its base's, its affixes' and automagic's, a unique's and a
// +skill's. No item asks Strength or Dexterity (HOR-175). The levels below are the extracted tables', as the hand-written
// rows in items.ts and the fixture carry them.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import {
  activeGear,
  affixLevel,
  applyGear,
  baseList,
  canEquip,
  describeItem,
  gearTotals,
  isActive,
  makeUnique,
  readItem,
  requiredLevel,
  rollBase,
  rollItem,
  setGearLevelRule,
  uniqueList,
  type Item,
} from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { ITEM_STATS, SKILL } from './fixtures.ts';
import { seedRandom } from './random.ts';

// The rule is off in the game since 17 Oct (HOR-490, items.ts gearLevelRule); these tests keep its path checked.
beforeEach(() => {
  useItemStats(ITEM_STATS);
  setGearLevelRule(true);
});
afterEach(() => {
  useItemStats(null);
  setGearLevelRule(false);
});

describe('with the rule off, as the game plays (HOR-490)', () => {
  test('an item above her level works at level 1, and its Required Level reads white', () => {
    setGearLevelRule(false);
    const robes = makeUnique({ name: "Ormus' Robes", base: 'Dusk Shroud' }, 1, 99);
    expect(requiredLevel(robes)).toBe(75);
    expect(isActive(robes, 1, 'sorceress')).toBe(true);
    expect(activeGear({ body: robes }, 1, 'sorceress').body).toBe(robes);
    expect(reqLine(robes, 'sorceress', 1)?.unusable).toBe(false);
  });
});

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
let ids = 0;
const item = (base: string, type: Item['type'], rarity: Item['rarity'], name: string, mods: Item['mods'], extra: Partial<Item> = {}): Item => ({
  id: `r${++ids}`,
  base,
  type,
  rarity,
  name,
  level: 10,
  mods,
  ...extra,
});
/** Every line of the item's box for `cls` at character level `clvl`. */
const box = (it: Item, cls: ClassName, clvl = 1) => describeItem(it, cls, clvl).lines;
const reqLine = (it: Item, cls: ClassName, clvl = 1) => box(it, cls, clvl).find((line) => line.text.startsWith('Required Level'));

describe("an item's Required Level is D2's", () => {
  test("a plain item asks only its base's (armor.txt levelreq), and no affix: D2's normal quality reads none", () => {
    // The fixture's Targe asks level 3; a Short Staff 1, which D2 doesn't list.
    expect(requiredLevel(item('Targe', 'shield', 'normal', 'Targe', []))).toBe(3);
    expect(requiredLevel(item('Short Staff', 'weapon', 'normal', 'Short Staff', []))).toBe(1);
    expect(reqLine(item('Short Staff', 'weapon', 'normal', 'Short Staff', []), 'sorceress')).toBeUndefined();
  });

  test("a magic item asks its prefix's and suffix's highest (magicprefix.txt and magicsuffix.txt levelreq)", () => {
    // Merciless (level 32, levelreq 24) and of the Leech (6, 4).
    const sword = item('Short Sword', 'weapon', 'magic', 'Merciless Short Sword of the Leech', [
      { stat: 'attackDamage', value: 10, implicit: true },
      { stat: 'enhancedDamage', value: 90 },
      { stat: 'lifeLeech', value: 4 },
    ]);
    expect(requiredLevel(sword)).toBe(24);
    // A name on two D2 rows: Cruel at level 51 asks 43, at 56 48; the item could be either, so it asks the lower.
    const cruel = item('Short Sword', 'weapon', 'magic', 'Cruel Short Sword', [{ stat: 'enhancedDamage', value: 250 }]);
    expect(requiredLevel(cruel)).toBe(43);
  });

  test("a rare asks its every affix's highest: rareprefix.txt and raresuffix.txt are only names", () => {
    // King's (Attack Rating with Enhanced Damage, levelreq 48) beside of Readiness (3).
    const rare = item('Long Sword', 'weapon', 'rare', 'Doom Bite', [
      { stat: 'attackDamage', value: 20, implicit: true },
      { stat: 'attackRatingPoints', value: 130 },
      { stat: 'enhancedDamage', value: 90 },
      { stat: 'attackSpeed', value: 10 },
    ]);
    expect(requiredLevel(rare)).toBe(48);
  });

  test("a class's +skills ask what D2's rows ask on that item type, +1 to a tree 15", () => {
    // Angel's (+1 to Sorceress Skill Levels): magicprefix.txt levelreq 27 on an amulet, 22 on her staff.
    const amulet = item('Amulet', 'amulet', 'magic', "Angel's Amulet", [{ stat: 'classskills1', value: 1 }]);
    const staff = item('Short Staff', 'weapon', 'magic', "Angel's Short Staff", [{ stat: 'classskills1', value: 1 }]);
    expect(requiredLevel(amulet)).toBe(27);
    expect(requiredLevel(staff)).toBe(22);
    const burning = item('Amulet', 'amulet', 'magic', 'Burning Amulet', [{ stat: 'skilltab3', value: 1 }]);
    expect(requiredLevel(burning)).toBe(15);
  });

  test("an automagic mod asks its automagic.txt row's levelreq, on a magic or rare item only", () => {
    // An orb's +25 to Life is of the Tiger's row (21-30, levelreq 35).
    const mods: Item['mods'] = [{ stat: 'damage', value: 5, implicit: true }, { stat: 'life', value: 25, auto: true }];
    expect(requiredLevel(item('Eagle Orb', 'weapon', 'magic', 'Eagle Orb', mods))).toBe(35);
    expect(requiredLevel(item('Eagle Orb', 'weapon', 'normal', 'Eagle Orb', mods))).toBe(0);
  });

  test("a unique asks its uniqueitems.txt lvl req, and a +N to a skill that skill's reqlevel (6 more for another class's)", () => {
    seedRandom(1);
    expect(requiredLevel(makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 1, 99))).toBe(29);
    expect(requiredLevel(makeUnique({ name: "Ormus' Robes", base: 'Dusk Shroud' }, 1, 99))).toBe(75);
    // Meteor's skills.txt reqlevel is 24: a single skill asks it of anyone, a non-class skill 30 of another class.
    const single = item('Ring', 'ring', 'unique', 'A Ring', [], { stats: [{ stat: 'item_singleskill', param: SKILL.meteor, value: 1 }] });
    const oskill = item('Ring', 'ring', 'unique', 'A Ring', [], { stats: [{ stat: 'item_nonclassskill', param: SKILL.meteor, value: 1 }] });
    expect(requiredLevel(single, 'amazon')).toBe(24);
    expect(requiredLevel(oskill, 'sorceress')).toBe(24);
    expect(requiredLevel(oskill, 'amazon')).toBe(30);
  });

  test("a magic or rare drop never asks more than its affix level, as D2 rolls an affix only at its level, never under its levelreq", () => {
    const bases = baseList();
    for (let seed = 1; seed <= 300; seed++) {
      seedRandom(seed);
      const ilvl = 1 + (seed % 85);
      const base = bases.find((b) => b.name === (seed % 2 ? 'Long Sword' : 'Amulet'))!;
      const drop = rollBase(base.name, seed % 3 ? 'rare' : 'magic', 10, ilvl);
      expect(requiredLevel(drop), drop.name).toBeLessThanOrEqual(affixLevel(base, ilvl));
    }
  });

  test('it survives a save: the level comes from the item, not from anything stored', () => {
    for (let seed = 1; seed <= 60; seed++) {
      seedRandom(seed);
      const drop = rollItem(40, 200, { cls: 'barbarian', itemLevel: 70, minRarity: seed % 3 === 0 ? 'unique' : seed % 2 ? 'rare' : 'magic' });
      const loaded = readItem(JSON.parse(JSON.stringify(drop)));
      expect(loaded).not.toBeNull();
      expect(requiredLevel(loaded!, 'barbarian')).toBe(requiredLevel(drop, 'barbarian'));
    }
  });
});

describe('worn below its level, an item gives nothing until she reaches it', () => {
  test('it goes on at level 1, gives nothing, and works from its level on', () => {
    seedRandom(2);
    const soj = makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 1, 99);
    expect(canEquip(soj, 'sorceress')).toBe(true);
    const hero = newPlayer('sorceress', {} as HeroView);
    const allSkills = hero.allSkills;
    applyGear(hero, gearTotals(activeGear({ ring1: soj }, 1, 'sorceress')), 1);
    expect(hero.allSkills).toBe(allSkills);
    expect(isActive(soj, 28)).toBe(false);
    expect(isActive(soj, 29)).toBe(true);
    expect(activeGear({ ring1: soj }, 29, 'sorceress')).toEqual({ ring1: soj });
    applyGear(hero, gearTotals(activeGear({ ring1: soj }, 29, 'sorceress')), 1);
    expect(hero.allSkills).toBe(allSkills + 1);
  });

  test('every stat goes: its life, resistances, skills and charges alike', () => {
    seedRandom(3);
    const ash = makeUnique({ name: 'Bane Ash', base: 'Short Staff' }, 1, 7);
    const off = gearTotals(activeGear({ weapon: ash }, 4, 'sorceress')) as Record<string, number>;
    const on = gearTotals(activeGear({ weapon: ash }, 5, 'sorceress')) as Record<string, number>;
    expect(Object.entries(off).filter(([, v]) => typeof v === 'number' && v !== 0)).toEqual([]);
    expect(Object.keys(on).some((stat) => stat.startsWith('charge:'))).toBe(true);
  });

  test("a dual wielder's right-hand weapon that doesn't work yet leaves the left one striking alone", () => {
    const sword = (attack: number, name: string, mods: Item['mods'] = []) =>
      item('Short Sword', 'weapon', 'magic', name, [{ stat: 'attackDamage', value: attack, implicit: true }, ...mods]);
    // Merciless asks 24.
    const right = sword(60, 'Merciless Short Sword', [{ stat: 'enhancedDamage', value: 90 }]);
    const left = sword(35, 'Short Sword');
    const worn = { weapon: right, shield: left };
    const early = gearTotals(activeGear(worn, 10, 'barbarian'));
    expect(early.offhandAttackDamage).toBeUndefined();
    expect(early.attackDamage).toBe(gearTotals({ weapon: left }).attackDamage);
    expect(gearTotals(activeGear(worn, 24, 'barbarian')).offhandAttackDamage).toBeDefined();
  });
});

describe('the box says so in red, as D2 does', () => {
  test('"Required Level: 75" under the class line, red below it and white at it', () => {
    seedRandom(4);
    const robes = makeUnique({ name: "Ormus' Robes", base: 'Dusk Shroud' }, 1, 99);
    expect(reqLine(robes, 'sorceress', 1)).toMatchObject({ text: 'Required Level: 75', unusable: true });
    expect(reqLine(robes, 'sorceress', 75)).toMatchObject({ text: 'Required Level: 75', unusable: false });
  });

  test('no box asks Strength or Dexterity, for any unique or class (HOR-175)', () => {
    seedRandom(5);
    for (const def of uniqueList()) {
      const unique = makeUnique(def, 1, 99);
      for (const cls of CLASSES) expect(box(unique, cls).map((line) => line.text).join('\n'), def.name).not.toMatch(/Required (Strength|Dexterity)/);
    }
  });

  test("a magic or rare drop's box lists the level it asks, when that's more than 1", () => {
    for (let seed = 1; seed <= 200; seed++) {
      seedRandom(seed);
      const cls = CLASSES[seed % CLASSES.length];
      const drop = rollItem(40, 200, { cls, itemLevel: 85, minRarity: seed % 2 ? 'rare' : 'magic', uniqueBoost: 0 });
      const req = requiredLevel(drop, cls);
      const line = reqLine(drop, cls, 99);
      if (req > 1) expect(line?.text).toBe(`Required Level: ${req}`);
      else expect(line).toBeUndefined();
    }
  });
});

describe('uniques drop by item level alone', () => {
  test("a fresh class finds high-level uniques: no drop waits on the hero's level", () => {
    // DropOptions carry nothing about the hero's level: a class that has never left level 1 drops what any other does.
    const found = new Set<string>();
    for (let seed = 1; seed <= 600; seed++) {
      seedRandom(seed);
      const drop = rollItem(1, 0, { cls: 'sorceress', itemLevel: 99, minRarity: 'unique' });
      if (drop.rarity === 'unique') found.add(drop.name);
    }
    const lvl = new Map(uniqueList().map((u) => [u.name, u.lvl]));
    const high = [...found].filter((name) => (lvl.get(name) ?? 0) >= 70);
    expect(high.length).toBeGreaterThan(5);
  });
});
