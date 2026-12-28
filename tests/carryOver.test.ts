import { beforeAll, describe, expect, test } from 'vitest';
import { CARRY, carriedGear, carryOver, ENDGAME, finishedGear, MODEST, ranksBought } from '../src/game/carryOver.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { isTwoHanded, suitsClass } from '../src/game/items.ts';
import { loadSave, unlockedDifficulties } from '../src/game/meta.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

beforeAll(() => useItemStats(ITEM_STATS));

describe('a Nightmare or Hell run carries the difficulty below (HOR-178)', () => {
  test('every slot gets gear that suits the class, rare or better, and no shield beside a two-handed weapon', () => {
    seedRandom(178);
    for (const cls of CLASSES) {
      const gear = finishedGear(cls, 'normal');
      expect(Object.keys(gear).length).toBeGreaterThanOrEqual(9);
      for (const slot of ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] as const) expect(gear[slot], `${cls} ${slot}`).toBeDefined();
      for (const item of Object.values(gear)) {
        expect(suitsClass(item!, cls)).toBe(true);
        expect(['rare', 'unique']).toContain(item!.rarity);
      }
      expect(!!gear.shield && isTwoHanded(gear.weapon!, cls)).toBe(false);
    }
  });

  test("Hell's gear is Nightmare's: later bases and affixes than Normal's", () => {
    seedRandom(7);
    const level = (from: 'normal' | 'nightmare') => Object.values(finishedGear('sorceress', from)).reduce((sum, item) => sum + item!.level, 0);
    expect(level('nightmare')).toBeGreaterThan(level('normal'));
  });

  test('the save opens the difficulty and buys its ranks; Normal stays a fresh profile', () => {
    seedRandom(3);
    const save = carryOver(loadSave('paladin'), 'paladin', 'hell');
    expect(unlockedDifficulties(save, 'paladin')).toEqual(['normal', 'nightmare', 'hell']);
    expect(save.ranks).toMatchObject(CARRY.hell.ranks);
    expect(save.equippedByClass.paladin?.weapon).toBeDefined();
    // Another class keeps what it had.
    expect(save.equippedByClass.sorceress).toBeUndefined();
    const fresh = loadSave('amazon');
    expect(carryOver(fresh, 'amazon', 'normal')).toEqual(loadSave('amazon'));
  });

  test('a rank already bought higher stays', () => {
    const save = loadSave('druid');
    save.ranks.vitality = 10;
    carryOver(save, 'druid', 'nightmare');
    expect(save.ranks.vitality).toBe(10);
    expect(save.ranks.strength).toBe(CARRY.nightmare.ranks.strength);
  });
});

describe("the returning player's kit on Nightmare or Hell (?carry=replay, HOR-483)", () => {
  test("Hell opened, with a finished Normal's ranks and gear: the --replay arm's kit, not Nightmare's", () => {
    seedRandom(483);
    const save = carryOver(loadSave('sorceress'), 'sorceress', 'hell', 'replay');
    expect(unlockedDifficulties(save, 'sorceress')).toEqual(['normal', 'nightmare', 'hell']);
    expect(save.ranks).toEqual({ ...loadSave('sorceress').ranks, ...CARRY.nightmare.ranks });
    const level = (gear: object) => Object.values(gear).reduce((sum, item) => sum + item.level, 0);
    seedRandom(483);
    expect(level(save.equippedByClass.sorceress!)).toBe(level(finishedGear('sorceress', 'normal')));
  });
});

describe("a finished Hell's gear on a fresh run (?carry=endgame, HOR-483)", () => {
  test("every slot filled from Hell's last minutes, and a finished Normal's ranks", () => {
    seedRandom(4483);
    for (const cls of CLASSES) {
      const save = carryOver(loadSave(cls), cls, 'hell', 'endgame');
      const gear = Object.values(save.equippedByClass[cls]!);
      expect(gear.length, cls).toBeGreaterThanOrEqual(9);
      // Hell's last minutes' drops: later than a finished Nightmare's (whose gear the default ?carry gives Hell).
      const level = (items: object) => Object.values(items).reduce((sum, item) => sum + item.level, 0);
      expect(level(gear), cls).toBeGreaterThan(level(finishedGear(cls, 'nightmare')));
      expect(save.ranks).toMatchObject(ENDGAME.ranks);
    }
    expect(ENDGAME.ranks).toEqual(CARRY.nightmare.ranks);
  });
});

describe("a typical player's kit (?carry=modest, HOR-271)", () => {
  test("Charsi's ranks by the gold, cheapest first: 40,000 is the finished Normal class's", () => {
    expect(ranksBought(40_000)).toEqual(CARRY.nightmare.ranks);
    expect(ranksBought(0)).toEqual({});
    expect(MODEST.nightmare.ranks).toMatchObject({ strength: 4, vitality: 4, magicFind: 3, damageReduced: 2 });
    expect(MODEST.nightmare.ranks.resurrect).toBeUndefined();
    expect(MODEST.hell.ranks).toEqual(CARRY.nightmare.ranks);
  });

  test('magic gear that suits the class, with no shield, gloves or second ring', () => {
    seedRandom(271);
    for (const cls of CLASSES) {
      const save = carryOver(loadSave(cls), cls, 'nightmare', 'modest');
      const gear = save.equippedByClass[cls]!;
      expect(gear.weapon, cls).toBeDefined();
      expect(gear.body, cls).toBeDefined();
      for (const slot of ['shield', 'gloves', 'ring2'] as const) expect(gear[slot], `${cls} ${slot}`).toBeUndefined();
      for (const item of Object.values(gear)) {
        expect(item!.rarity).toBe('magic');
        expect(suitsClass(item!, cls)).toBe(true);
      }
      expect(save.ranks).toMatchObject(MODEST.nightmare.ranks);
    }
  });

  test("its gear is from earlier in the run than the finished class's", () => {
    seedRandom(5);
    const levels = (gear: object) => Object.values(gear).map((item) => item.level as number);
    const modest = carriedGear('paladin', 'normal', MODEST.nightmare.gear);
    expect(Math.max(...levels(modest))).toBeLessThan(Math.min(...levels(finishedGear('paladin', 'normal'))));
  });
});
