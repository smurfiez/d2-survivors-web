// HOR-5265: D2's mana potions, the Sorceress's (the owner's call of 31 Oct); HOR-5297: monsters drop potions, a quarter
// of D2's share, and Akara sells her mana potions. Her deepest heroes died with her Energy
// Shield dry in 271 of 275 deaths (HOR-5250's probe), where D2's Sorceress keeps it up with mana potions. misc.txt
// mp1-mp5's mana (calc1), by D2's class share (ITEMS_GetBonusManaBasedOnClass), found as D2's potion classes drop them
// beside the healing ones, belted at a full shield and drunk into its pool.
import { drawingFrom } from '../src/game/simRandom.ts';
import { describe, expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { castWorld, dummy } from './castWorld.ts';
import { beltLines, HEALING_POTIONS, MANA_POTIONS, MANA_RULE_LINE, manaPotion, manaShare, newBelt, POTION_MANA } from '../src/game/belt.ts';
import { beltTakes, drink, dropLoot, dropPotion, manaPotionFor, MONSTER_POTION } from '../src/game/pickups.ts';
import { akaraPotionsFor, buyPotion, POTION_PRICE, potionName } from '../src/game/akaraWares.ts';
import type { Enemy } from '../src/game/types.ts';
import type { Difficulty } from '../src/game/items.ts';

describe('D2 1.14d\'s mana potions', () => {
  test("misc.txt mp1-mp5's mana, by their names in the game", () => {
    expect(MANA_POTIONS.map((p) => [p.name, p.mana])).toEqual([
      ['Minor Mana Potion', 20],
      ['Light Mana Potion', 40],
      ['Mana Potion', 80],
      ['Greater Mana Potion', 150],
      ['Super Mana Potion', 250],
    ]);
  });

  test("D2's class share: double for the Sorceress, the Necromancer and the Druid, half again for three, as written for the Barbarian", () => {
    expect(POTION_MANA).toEqual({ sorceress: 2, necromancer: 2, druid: 2, amazon: 1.5, paladin: 1.5, assassin: 1.5, barbarian: 1 });
  });

  test("the grade found is its potion class's nearest on average: Minor in Normal's Act I, Super from Nightmare on", () => {
    expect(manaPotion('normal', 0).name).toBe('Minor Mana Potion');
    expect(manaPotion('normal', 4).name).toBe('Super Mana Potion');
    for (const difficulty of ['nightmare', 'hell'] as Difficulty[]) expect(manaPotion(difficulty, 2).name).toBe('Super Mana Potion');
  });

  test("they come beside the healing potions as D2's potion classes weigh them", () => {
    // Potion 6 (Nightmare, Hell, the tiers): mp4 1 + mp5 5 against hp4 6 + hp5 8.
    expect(manaShare('hell', 0)).toBeCloseTo(6 / 14, 10);
    // Potion 1 (Normal's Act I): mp1 5 + mp2 4 against hp1 12 + hp2 4.
    expect(manaShare('normal', 0)).toBeCloseTo(9 / 16, 10);
  });
});

describe('found, belted and drunk', () => {
  /** A Sorceress in Hell with her shield's pool at `mana` of 2,000 and a belt. */
  const sorceress = (mana: number) => {
    const world = castWorld('sorceress');
    Object.assign(world, { difficulty: 'hell', act: 2, shield: { mana, max: 2000 }, belt: newBelt(4) });
    return world;
  };

  test("drunk, it fills her shield's pool by its mana and her share, never past its maximum", () => {
    const world = sorceress(100);
    drink(world, 'mana');
    expect(world.shield!.mana).toBe(100 + 250 * 2);
    world.shield!.mana = 1900;
    drink(world, 'mana');
    expect(world.shield!.mana).toBe(2000);
    // Not a heal: her life is left as it was.
    world.player.life = 10;
    drink(world, 'mana');
    expect(world.player.life).toBe(10);
  });

  test('one walked onto goes into the belt at a full shield (or none yet), else is drunk', () => {
    expect(beltTakes(sorceress(2000), 'mana')).toBe(true);
    expect(beltTakes(sorceress(1999), 'mana')).toBe(false);
    const fresh = castWorld('sorceress');
    Object.assign(fresh, { belt: newBelt(4) });
    expect(beltTakes(fresh, 'mana')).toBe(true);
    // A healing potion still goes by her life alone.
    const hurt = sorceress(2000);
    hurt.player.life = 1;
    expect(beltTakes(hurt, 'potion')).toBe(false);
    expect(beltTakes(hurt, 'mana')).toBe(true);
  });

  test('her column says what it restores and where it goes, in English and Korean', () => {
    const world = sorceress(0);
    const lines = beltLines(['mana', 'mana'], HEALING_POTIONS[4], 2, false, HEALING_POTIONS[4], manaPotionFor(world)).map((l) => l.text);
    expect(lines.slice(0, 3)).toEqual(['Super Mana Potion (2)', 'Restores 500 Mana', MANA_RULE_LINE]);
    const t = new Translator([ko as Record<string, string>]);
    expect(t.translate('Super Mana Potion')).toBe('최상급 마나 물약');
    expect(t.translate('Restores 500 Mana')).toBe('마나 500 회복');
    expect(t.translate(MANA_RULE_LINE)).toBe('마력 보호막을 채웁니다. 보호막이 가득할 때 주운 물약은 벨트에 들어갑니다');
  });

  test("a barrel drops them for the Sorceress alone, on top of her healing potions", () => {
    const found = (cls: 'sorceress' | 'barbarian', roll: number) => {
      const world = castWorld(cls);
      Object.assign(world, { difficulty: 'hell', act: 2, pickups: [] });
      drawingFrom(() => roll, () => dropLoot(world, 0, 0));
      return world.pickups.map((p) => p.kind);
    };
    // Past the junk's 42%, the next 32% × 6/14 is hers; the rest is gold, as every other class's past the junk.
    expect(found('sorceress', 0.43)).toEqual(['mana']);
    expect(found('sorceress', 0.42 + 0.32 * (6 / 14) + 0.001)).toEqual(['gold']);
    expect(found('barbarian', 0.43)).toEqual(['gold']);
    // Her healing potions are where they were.
    expect(found('sorceress', 0.2)).toEqual(['potion']);
  });
});

describe('monsters drop potions, a quarter of D2\'s share (HOR-5297)', () => {
  const kill = (cls: 'sorceress' | 'barbarian', roll: number, rank: Enemy['rank'] = 'normal') => {
    const world = castWorld(cls);
    Object.assign(world, { difficulty: 'hell', act: 2, pickups: [] });
    const e = Object.assign(dummy(50, 0), { rank });
    drawingFrom(() => roll, () => dropPotion(world, e));
    return world.pickups.map((p) => p.kind);
  };

  test("a quarter of D2's 5.3% of kills at /players 1", () => {
    expect(MONSTER_POTION).toBeCloseTo(0.053 / 4, 10);
  });

  test('healing for every class; mana as D2\'s potion class weighs it, for the Sorceress alone', () => {
    const healing = MONSTER_POTION / (1 + manaShare('hell', 2));
    expect(kill('barbarian', healing * 0.99)).toEqual(['potion']);
    expect(kill('sorceress', healing * 0.99)).toEqual(['potion']);
    expect(kill('sorceress', (healing + MONSTER_POTION) / 2)).toEqual(['mana']);
    expect(kill('barbarian', (healing + MONSTER_POTION) / 2)).toEqual([]);
    expect(kill('sorceress', MONSTER_POTION * 1.01)).toEqual([]);
  });

  test('an act boss drops its own, none of these', () => {
    expect(kill('barbarian', 0, 'actBoss')).toEqual([]);
  });
});

describe("Akara's mana potion (HOR-5297)", () => {
  test('she sells it to the Sorceress alone, beside her other potions, at their price', () => {
    expect(akaraPotionsFor('sorceress')).toEqual(['healing', 'antidote', 'thawing', 'mana']);
    expect(akaraPotionsFor('barbarian')).toEqual(['healing', 'antidote', 'thawing']);
    const save = { gold: 5000, beltBought: undefined } as { gold: number; beltBought?: Record<string, string[]> };
    expect(buyPotion(save as never, 'sorceress', 'mana', 4)).toBe(true);
    expect(save.gold).toBe(5000 - POTION_PRICE);
    expect(save.beltBought).toEqual({ sorceress: ['mana'] });
  });

  test('named by the grade her hardest difficulty finds first, drunk as a found one', () => {
    expect(potionName('mana', HEALING_POTIONS[4], manaPotion('hell', 0))).toBe('Super Mana Potion');
    expect(potionName('mana', HEALING_POTIONS[0], manaPotion('normal', 0))).toBe('Minor Mana Potion');
  });
});
