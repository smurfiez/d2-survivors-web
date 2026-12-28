// HOR-1269's wares at Charsi's: Faster Run/Walk, Faster Cast Rate, Sell Price, Potion Healing, Experience and -% to
// Enemy Resistance of each element and physical. Each a nudge a rank, with ranks past the maximum, and each reaching
// what it says: her run speed, her recharges and the cap on them, Charsi's gold for an item, a healing potion's life,
// the experience a pickup gives, and a monster's resistance by HOR-2408's one rule (a fifth of it on an immune).
import { describe, expect, test, vi } from 'vitest';
import { isImmune, resistance } from '../src/game/combat.ts';
import { experienceGained, gainExperience } from '../src/game/experience.ts';
import { addFcr, castRateCap, castShare, FCR_RATE_CAP, fcrSpeed } from '../src/game/fcr.ts';
import { speedPercent } from '../src/game/frw.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { healingPotion, HIRELING_POTION_LIFE, POTION_LIFE } from '../src/game/belt.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { sellPrice, type Item } from '../src/game/items.ts';
import {
  applyBoughtRank,
  applyPowerUps,
  buyPrice,
  buyRank,
  CHARSI_EXPERIENCE,
  CHARSI_FCR,
  CHARSI_FRW,
  CHARSI_PIERCE,
  CHARSI_POTIONS,
  CHARSI_SELL,
  charsiPays,
  endlessView,
  ENDLESS_IDS,
  extraRankWorth,
  loadSave,
  POWER_UPS,
  rankState,
  sellTo,
  writeSave,
  type PowerUpId,
  type RunAllowance,
  type Save,
} from '../src/game/meta.ts';
import { drink } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Element, Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/audio.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/game/audio.ts')>()), play: () => {} }));

const PIERCES = { fire: 'firePierce', cold: 'coldPierce', lightning: 'lightningPierce', poison: 'poisonPierce', physical: 'physicalPierce' } as const;
const NEW: PowerUpId[] = ['frw', 'fcr', 'sellPrice', 'potions', 'experience', ...Object.values(PIERCES)];

/** A monster of D2's `resists`. */
const monster = (resists: Partial<Record<Element, number>>) => ({ dead: false, rank: 'normal', type: { immune: [], resists } }) as unknown as Enemy;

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

const hero = () => newPlayer('sorceress', {} as HeroView);
const ranked = (id: PowerUpId, rank = POWER_UPS[id].maxRank, extra = 0) => {
  const p = hero();
  applyPowerUps(save({ ranks: { [id]: rank }, ...(extra && { extraRanks: { [id]: extra } }) }), p);
  return p;
};

describe("HOR-1269's wares", () => {
  test('five ranks each at rising gold, with ranks past the maximum', () => {
    for (const id of NEW) {
      expect(POWER_UPS[id].maxRank, id).toBe(5);
      expect(ENDLESS_IDS, id).toContain(id);
    }
  });

  test('Faster Run/Walk: +5% a rank into her one pool, through D2\'s diminishing returns', () => {
    expect(CHARSI_FRW).toBe(5);
    const base = hero();
    const p = ranked('frw');
    expect(p.frw).toBe(25);
    // 150 × 25 / 175: 21% faster.
    expect(speedPercent(p)).toBe(121);
    expect(p.speed / base.speed).toBeCloseTo(1.21);
    expect(POWER_UPS.frw.describe).toBe('+5% Faster Run/Walk per rank');
  });

  test('Faster Cast Rate: +4% a rank on her base cast rate, and the cap rises by as much (the user, 22 Oct)', () => {
    expect(CHARSI_FCR).toBe(4);
    const p = ranked('fcr');
    expect(p.castBase).toBe(20);
    expect(castShare(p)).toBeCloseTo(1 / 1.2);
    expect(castRateCap(p)).toBeCloseTo(FCR_RATE_CAP * 1.2);
    // A caster past the cap with gear's: 221 before (its rate of 243 at half past 200, HOR-4166), 1.2 times that with
    // her five ranks, in full.
    const capped = hero();
    addFcr(capped, 1000);
    expect(castShare(capped)).toBeCloseTo(100 / (200 + (100 / fcrSpeed(1000) - 200) / 2));
    const both = ranked('fcr');
    addFcr(both, 1000);
    expect(castShare(both)).toBeCloseTo(castShare(capped) / 1.2);
    // Under the cap it adds to the pool's: gear's 20% and her 20%.
    const geared = hero();
    addFcr(geared, 20);
    const geared2 = ranked('fcr');
    addFcr(geared2, 20);
    expect(castShare(geared2)).toBeCloseTo(castShare(geared) / 1.2);
    // Gear taken off again leaves hers as it was.
    addFcr(geared2, -20);
    expect(castShare(geared2)).toBeCloseTo(1 / 1.2);
    expect(POWER_UPS.fcr.note).toBe('Raises the cast rate cap by the same amount');
  });

  test('Sell Price: +10% gold a rank for what she buys, never as much as her Buy Back asks', () => {
    expect(CHARSI_SELL).toBe(10);
    const item = { id: 'x', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [] } as unknown as Item;
    const plain = save();
    expect(charsiPays(plain, item)).toBe(sellPrice(item));
    const five = save({ ranks: { sellPrice: 5 } });
    expect(charsiPays(five, item)).toBe(Math.round(sellPrice(item) * 1.5));
    expect(sellTo(five, 'amazon', item)).toBe(Math.round(sellPrice(item) * 1.5));
    expect(five.gold).toBe(Math.round(sellPrice(item) * 1.5));
    // Every rank past the maximum there can be still pays under four times the plain price.
    const all = save({ ranks: { sellPrice: 5 }, extraRanks: { sellPrice: 999 } });
    expect(charsiPays(all, item)).toBeLessThan(buyPrice(item));
  });

  test('Potion Healing: a healing potion heals 10% more a rank, her mercenary too', () => {
    expect(CHARSI_POTIONS).toBe(10);
    const p = ranked('potions');
    expect(p.potionHealing).toBe(50);
    p.maxLife = 2000;
    p.life = 100;
    const merc = { ...hero(), maxLife: 5000, life: 100 };
    const world = { player: p, difficulty: 'hell', act: 0, merc: { standing: true, player: merc } } as unknown as World;
    drink(world, 'potion');
    const points = healingPotion('hell', 0).life * 1.5;
    // Her class's D2 share at LIFE_SCALE, and his a hireling's (HOR-2869).
    expect(p.life).toBeCloseTo(100 + points * POTION_LIFE[p.cls] * LIFE_SCALE);
    expect(merc.life).toBeCloseTo(100 + points * HIRELING_POTION_LIFE * LIFE_SCALE);
    // A rejuvenation already gives all.
    drink(world, 'rejuvenation');
    expect(p.life).toBe(2000);
  });

  test("Experience: +2% to Experience Gained a rank, D2's one stat with gear's and the shrine's, still under ExpRatio", () => {
    expect(CHARSI_EXPERIENCE).toBe(2);
    const p = ranked('experience');
    expect(p.addExperience).toBe(10);
    expect(experienceGained(100, 1, p)).toBeCloseTo(110);
    // Beside the Experience Shrine: 1.5 + 0.1, not 1.5 × 1.1.
    expect(experienceGained(100, 1.5, p)).toBeCloseTo(160);
    // At 85 D2's ExpRatio still cuts what it adds (256/1024).
    expect(gainExperience(85, 0, experienceGained(1000, 1, p), () => {}).xp).toBeCloseTo(1100 * (256 / 1024));
  });

  for (const [element, id] of Object.entries(PIERCES) as [Element, PowerUpId][]) {
    test(`-% to Enemy ${element} Resistance: -2% a rank, in full under 100 and a fifth on an immune (HOR-2408's rule)`, () => {
      expect(CHARSI_PIERCE).toBe(2);
      const p = ranked(id);
      expect(p.pierce?.[element]).toBe(10);
      const world = { time: 0, player: p };
      expect(resistance(world, monster({ [element]: 50 }), element)).toBe(40);
      // A 100% immune to 98: broken. A 110% one to 108: still immune.
      expect(resistance(world, monster({ [element]: 100 }), element)).toBe(98);
      expect(isImmune(world, monster({ [element]: 100 }), element)).toBe(false);
      expect(isImmune(world, monster({ [element]: 110 }), element)).toBe(true);
      // With gear's -20%, the fifth is of the sum: 110 - 6.
      (p.pierce ??= {})[element]! += 20;
      expect(resistance(world, monster({ [element]: 110 }), element)).toBe(104);
      // Only its own element.
      const other = element === 'fire' ? 'cold' : 'fire';
      expect(resistance(world, monster({ [other]: 50 }), other)).toBe(50);
      expect(POWER_UPS[id].describe).toMatch(/^-2% to Enemy \w+ Resistance per rank$/);
    });
  }

  test('a rank past the maximum is worth a fifth of one, its box scaled', () => {
    const p = ranked('frw', 5, 1);
    expect(p.frw).toBeCloseTo(25 + CHARSI_FRW * extraRankWorth(1));
    expect(endlessView(save({ ranks: { experience: 5 } }), 'experience')?.next).toBe('+0.4% to Experience Gained');
  });

  test('bought mid-run (Baal\'s wares), each adds what the rank gives', () => {
    for (const id of NEW) {
      const s = save({ gold: 1e9 });
      const p = hero();
      applyPowerUps(s, p);
      const before = rankState(s, id);
      expect(buyRank(s, id), id).toBe(true);
      const run: RunAllowance = { rerolls: 0, skips: 0, banishes: 0, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 } };
      applyBoughtRank(s, id, before, p, run);
      const fresh = hero();
      applyPowerUps(s, fresh);
      expect([p.frw, p.castBase, p.castSpeed, p.potionHealing, p.addExperience, p.pierce], id).toEqual([fresh.frw, fresh.castBase, fresh.castSpeed, fresh.potionHealing, fresh.addExperience, fresh.pierce]);
    }
  });

  test("an older save loads with none of them, and a save's ranks of them load back", () => {
    const old = save({ ranks: { strength: 10, vitality: 3 } });
    writeSave(old);
    const back = loadSave('amazon');
    for (const id of NEW) expect(back.ranks[id], id).toBeUndefined();
    expect(back.ranks.strength).toBe(10);
    writeSave({ ...back, ranks: { ...back.ranks, frw: 5, fcr: 2, sellPrice: 5, potions: 1, experience: 5 }, extraRanks: { frw: 3, sellPrice: 2 } });
    const again = loadSave('amazon');
    expect(again.ranks).toMatchObject({ frw: 5, fcr: 2, sellPrice: 5, potions: 1, experience: 5 });
    expect(again.extraRanks).toEqual({ frw: 3, sellPrice: 2 });
  });
});
