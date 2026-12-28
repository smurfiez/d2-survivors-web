// Charsi's endless gold sink (HOR-380): ranks past each ware's maximum, small and diminishing at a steep price, and
// D2's Imbue, a white base made a rare for gold that rises with each one. Saved, and read strictly.
import { readFileSync } from 'node:fs';
import { physicalPool, physicalTaken } from '../src/game/combat.ts';
import { describe, expect, test } from 'vitest';
import { CARRY } from '../src/game/carryOver.ts';
import { CLASS_TREES } from '../src/game/classes/trees.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { INVENTORY, put } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import {
  applyPowerUps,
  buyRank,
  ENDLESS_IDS,
  endlessView,
  extraRankCost,
  extraRankWorth,
  extraWorth,
  imbueCost,
  imbueFor,
  imbueOn,
  loadSave,
  MAX_EXTRA_RANKS,
  nextRankCost,
  POWER_UP_IDS,
  POWER_UPS,
  powerUpCost,
  readSaveCode,
  restock,
  saveCode,
  writeSave,
  type PowerUpId,
  type Save,
} from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));
const stored = () => JSON.parse(localStorage.getItem(KEY)!);

const save = (changes: Partial<Save> = {}): Save => ({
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
const ALL = Object.fromEntries(POWER_UP_IDS.map((id) => [id, POWER_UPS[id].maxRank])) as Record<PowerUpId, number>;
const maxed = (changes: Partial<Save> = {}) => save({ ranks: { ...ALL }, ...changes });
const CLASSES = Object.keys(CLASS_TREES) as ClassName[];

let ids = 0;
const ring = (): Item => ({ id: `r${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 3, mods: [] });

describe('ranks past the maximum', () => {
  test("the four attributes, Gold and Magic Find, Damage Reduced, Replenish Life, HOR-1269's ten and the mercenary's three have them; the allowances and Resurrect stop", () => {
    expect(ENDLESS_IDS.sort()).toEqual(
      [
        'coldPierce',
        'damageReduced',
        'dexterity',
        'energy',
        'experience',
        'fcr',
        'firePierce',
        'frw',
        'goldFind',
        'lightningPierce',
        'magicFind',
        'mercDefense',
        'mercLife',
        'mercResist',
        'physicalPierce',
        'poisonPierce',
        'potions',
        'replenish',
        'sellPrice',
        'strength',
        'vitality',
      ],
    );
    const s = maxed({ gold: 1e9 });
    for (const id of ['rerolls', 'skips', 'banishes', 'resurrect'] as PowerUpId[]) {
      expect(nextRankCost(s, id)).toBeNull();
      expect(buyRank(s, id)).toBe(false);
    }
    expect(s.gold).toBe(1e9);
  });

  test('each is worth a fifth of a rank and less after; the price climbs from the last rank, steeply', () => {
    expect(extraRankWorth(1)).toBeCloseTo(0.2);
    for (let k = 1; k < 200; k++) expect(extraRankWorth(k + 1)).toBeLessThan(extraRankWorth(k));
    expect(extraWorth(10)).toBeCloseTo(1, 1);
    expect(extraWorth(100)).toBeCloseTo(3.72, 2);
    const last = powerUpCost('strength', 9);
    expect(extraRankCost('strength', 1)).toBe(Math.round((last * 1.25 ** 2) / 10) * 10);
    expect(extraRankCost('strength', 12)).toBe(Math.round((last * 16) / 10) * 10);
    // Gold per normal rank of power climbs some 2.5 powers of the rank.
    const perRank = (k: number) => extraRankCost('vitality', k) / extraRankWorth(k);
    expect(perRank(20) / perRank(1)).toBeGreaterThan(100);
  });

  test('bought past the maximum, with the gold, one at a time; the normal ranks first', () => {
    const s = save({ ranks: { ...ALL, goldFind: 9 }, gold: 1_000_000 });
    expect(nextRankCost(s, 'goldFind')).toBe(powerUpCost('goldFind', 9));
    expect(buyRank(s, 'goldFind')).toBe(true);
    expect(s.ranks.goldFind).toBe(10);
    expect(s.extraRanks).toBeUndefined();
    const gold = s.gold;
    expect(buyRank(s, 'goldFind')).toBe(true);
    expect(buyRank(s, 'goldFind')).toBe(true);
    expect(s.ranks.goldFind).toBe(10);
    expect(s.extraRanks).toEqual({ goldFind: 2 });
    expect(s.gold).toBe(gold - extraRankCost('goldFind', 1) - extraRankCost('goldFind', 2));
    s.gold = extraRankCost('goldFind', 3) - 1;
    expect(buyRank(s, 'goldFind')).toBe(false);
    expect(s.extraRanks).toEqual({ goldFind: 2 });
  });

  test('her box says what they give in all and what the next gives, in the ware\'s own words', () => {
    expect(endlessView(save({ ranks: { goldFind: 9 } }), 'goldFind')).toBeNull();
    expect(endlessView(maxed(), 'resurrect')).toBeNull();
    expect(endlessView(maxed(), 'goldFind')).toEqual({ extra: 0, whole: null, total: null, next: '+2% gold' });
    const s = maxed({ extraRanks: { goldFind: 7, dexterity: 3 } });
    expect(endlessView(s, 'goldFind')).toEqual({
      extra: 7,
      whole: `+${Number((10 * (10 + extraWorth(7))).toFixed(0))}% gold`,
      total: `+${Number((10 * extraWorth(7)).toFixed(1))}% gold`,
      next: '+0.71% gold',
    });
    expect(endlessView(s, 'dexterity')!.next).toBe('+0.1% critical strike chance\n+0.3% damage with a bow or claws');
  });

  test('a run gets what they are worth: a share of a rank on the hero, and no starting attribute points', () => {
    const hero = (s: Save) => {
      const p = newPlayer('barbarian', {} as HeroView);
      applyPowerUps(s, p);
      return p;
    };
    const plain = hero(maxed());
    const more = hero(maxed({ extraRanks: { strength: 1, goldFind: 10, damageReduced: 4, vitality: 1 } }));
    expect(more.mastery.physical - plain.mastery.physical).toBeCloseTo(0.05 * 0.2);
    expect(more.goldGain - plain.goldGain).toBeCloseTo(0.1 * extraWorth(10));
    expect(physicalTaken(more)).toBeCloseTo(1 - 0.02 * (5 + extraWorth(4)));
    // A Barbarian's 8 life a point: a fifth of a rank is a point.
    expect(more.maxLife - plain.maxLife).toBeCloseTo(8);
    // Whole ranks still apply exactly as before.
    const before = newPlayer('barbarian', {} as HeroView);
    for (let i = 0; i < 10; i++) {
      before.mastery.physical += 0.05;
    }
    expect(plain.mastery.physical).toBeCloseTo(before.mastery.physical, 10);
  });

  /**
   * The hero's power from Charsi's ranks: damage (the best of physical, its pool with Dexterity's (HOR-748) and crits, and
   * the spells' elements) times life over damage taken, with what Replenish Life heals in a minute.
   */
  const power = (cls: ClassName, s: Save) => {
    const p = newPlayer(cls, {} as HeroView);
    applyPowerUps(s, p);
    const crit = 1 + strikeStats(p).crit;
    const damage = Math.max(physicalPool(p) * p.weaponDamage * crit, p.mastery.fire);
    return (damage * (p.maxLife + p.regen * 60)) / p.damageTaken;
  };

  test('a hundred of them, put where they help most, are about half a difficulty\'s step in Charsi\'s ranks', () => {
    // The step: the ranks a class carries into Hell over those it carries into Nightmare (carryOver.ts CARRY), without
    // the Resurrect it adds, so the step is the smaller.
    const into = (ranks: Partial<Record<PowerUpId, number>>) => save({ ranks: { ...ranks, resurrect: CARRY.nightmare.ranks.resurrect } });
    for (const cls of CLASSES) {
      const step = power(cls, into(CARRY.hell.ranks)) / power(cls, into(CARRY.nightmare.ranks));
      // Greedy: each extra rank where it adds the most power.
      const s = into(CARRY.hell.ranks);
      s.extraRanks = {};
      for (let i = 0; i < 100; i++) {
        let best: PowerUpId = ENDLESS_IDS[0];
        let gain = 0;
        for (const id of ENDLESS_IDS) {
          const trial = { ...s, extraRanks: { ...s.extraRanks, [id]: (s.extraRanks[id] ?? 0) + 1 } };
          const g = power(cls, trial);
          if (g > gain) [best, gain] = [id, g];
        }
        s.extraRanks[best] = (s.extraRanks[best] ?? 0) + 1;
      }
      const extra = power(cls, s) / power(cls, into(CARRY.hell.ranks));
      // About half the step's, in log space: 1.35-1.38 times the power, against the step's 1.85-1.98. Since Strength's
      // and Dexterity's damage go by the weapon (HOR-1068: her starting bow takes no Strength, a staff, a wand, an axe
      // or a sword no Dexterity), the carried ranks of the one a class's weapon doesn't take count for less, and the
      // step is the smaller: 0.51-0.60 of it, where it was 0.47-0.55.
      expect(Math.log(extra), cls).toBeLessThan(0.61 * Math.log(step));
    }
  });
});

describe('saves', () => {
  test('kept as bought, and read back', () => {
    const s = maxed({ extraRanks: { vitality: 12, replenish: 1 }, imbues: 4 });
    store(s);
    const read = loadSave('amazon');
    expect(read.extraRanks).toEqual({ vitality: 12, replenish: 1 });
    expect(read.imbues).toBe(4);
  });

  test('hostile values are dropped: not whole, out of range, on a ware below its maximum or with none, unknown', () => {
    store({
      ...maxed({ ranks: { ...ALL, energy: 3 } }),
      extraRanks: { strength: 2.5, dexterity: -1, vitality: MAX_EXTRA_RANKS + 1, energy: 4, rerolls: 3, flying: 2, goldFind: '9', magicFind: 1e400, replenish: 5 },
      imbues: -3,
    });
    const read = loadSave('amazon');
    expect(read.extraRanks).toEqual({ replenish: 5 });
    expect(read.imbues).toBeUndefined();
    for (const imbues of [2.5, 'x', 1e9, null]) {
      store({ ...maxed(), extraRanks: [], imbues });
      expect(loadSave('amazon').imbues).toBeUndefined();
      expect(loadSave('amazon').extraRanks).toBeUndefined();
    }
  });

  test('a save code carries them, read the same way; no prototype gets through', async () => {
    const s = maxed({ gold: 5, extraRanks: { strength: 3 }, imbues: 2 });
    let read = (await readSaveCode(await saveCode(s))) as { save: Save };
    expect(read.save.extraRanks).toEqual({ strength: 3 });
    expect(read.save.imbues).toBe(2);
    const raw = JSON.parse(JSON.stringify(s));
    raw.extraRanks = JSON.parse('{"__proto__":{"polluted":true},"strength":3,"vitality":"7","magicFind":0}');
    raw.imbues = '9';
    read = (await readSaveCode(await saveCode(raw))) as { save: Save };
    expect(read.save.extraRanks).toEqual({ strength: 3 });
    expect(read.save.imbues).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("Charsi's Imbue", () => {
  test('she shows a white base of the class\'s own, kept until it\'s imbued or the class runs again', () => {
    seedRandom(380);
    const s = save({ bestTimes: { normal: 1500, nightmare: 0, hell: 0 } });
    const base = imbueFor(s, 'amazon');
    expect(base.rarity).toBe('normal');
    expect(['ring', 'amulet']).not.toContain(base.type);
    expect(imbueFor(s, 'amazon')).toBe(base);
    expect(stored().imbueByClass.amazon).toEqual(base);
    restock(s, 'amazon', 'normal', 20);
    expect(s.imbueByClass).toBeUndefined();
    expect(imbueFor(s, 'amazon')).not.toBe(base);
  });

  test('imbued: a unique of the same base (HOR-5887; a rare where it has none) into the inventory, for gold that rises with each one, and another base', () => {
    seedRandom(7);
    const s = save({ gold: 1_000_000, bestTimes: { normal: 1500, nightmare: 0, hell: 0 } });
    const costs: number[] = [];
    const rarities: string[] = [];
    for (let i = 0; i < 4; i++) {
      const base = imbueFor(s, 'sorceress');
      const cost = imbueCost(s, 'sorceress', base);
      costs.push(cost);
      const gold = s.gold;
      const item = imbueOn(s, 'sorceress')!;
      expect(['unique', 'rare']).toContain(item.rarity);
      rarities.push(item.rarity);
      expect(item.base).toBe(base.base);
      expect(s.gold).toBe(gold - cost);
      expect(s.inventoryByClass.sorceress).toContain(item);
      expect(imbueFor(s, 'sorceress')).not.toBe(base);
    }
    expect(rarities).toContain('unique');
    expect(s.imbues).toBe(4);
    for (let i = 1; i < costs.length; i++) expect(costs[i]).toBeGreaterThan(costs[i - 1]);
  });

  test('nothing changes without the gold or the room', () => {
    const s = save({ gold: 0 });
    const base = imbueFor(s, 'paladin');
    expect(imbueOn(s, 'paladin')).toBeNull();
    s.gold = 1_000_000;
    const bag: Item[] = [];
    for (let x = 0; x < INVENTORY.columns; x++) for (let y = 0; y < INVENTORY.rows; y++) put(bag, ring(), { x, y });
    s.inventoryByClass.paladin = bag;
    expect(imbueOn(s, 'paladin')).toBeNull();
    expect(s.gold).toBe(1_000_000);
    expect(s.imbues).toBeUndefined();
    expect(imbueFor(s, 'paladin')).toBe(base);
  });

  test('her bases are read back only if she could have shown them, and a save code leaves them behind', async () => {
    const s = save();
    const base = imbueFor(s, 'druid');
    store({ ...s, imbueByClass: { druid: base, amazon: ring(), tyrael: base, necromancer: { ...base, rarity: 'rare' } } });
    expect(loadSave('druid').imbueByClass).toEqual({ druid: base });
    writeSave(s);
    const read = (await readSaveCode(await saveCode(s))) as { save: Save };
    expect(read.save.imbueByClass).toBeUndefined();
  });
});

// HOR-2072: past Strength's 10 ranks a player read the extra ranks' few per cent as his whole bonus falling to it (HOR-2033).
test("past the maximum, her box gives the ware's whole bonus first, then what the ranks past it add", () => {
  const view = endlessView(maxed({ extraRanks: { strength: 23 } }), 'strength')!;
  // 10 ranks' +50% and the 23 past them, worth 0.2/√k of a rank each.
  expect(10 + extraWorth(23)).toBeCloseTo(11.65, 2);
  expect(view.whole).toBe('+58% physical damage, none with a bow');
  expect(view.total).toBe('+8.2% physical damage, none with a bow');
  const store = new TextDecoder().decode(readFileSync('src/game/d2screens.ts'));
  expect(store.indexOf("endlessSection('In all:', endless.whole)")).toBeGreaterThan(store.indexOf('{ text: `Rank ${rankText(ware)}`'));
  expect(store.indexOf("endlessSection('In all:', endless.whole)")).toBeLessThan(store.indexOf('endlessSection(`Past rank ${ware.maxRank}:`'));
  const card = new TextDecoder().decode(readFileSync('src/game/hud.ts'));
  expect(card.indexOf("tag('em', '', 'In all')")).toBeLessThan(card.indexOf('tag(\'em\', \'\', `Past rank ${ware.maxRank}`)'));
});
