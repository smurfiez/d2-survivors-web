// HOR-2544's wares at Charsi's for the mercenary: his life, his four resistances and his Defense. Account-wide, five
// ranks each at rising gold and ranks past the maximum, on whichever hero's merc runs and his panel, never on the hero;
// kept in the save, out of the harness's carried kits, and on her Ranks page beside the rest (HOR-2608).
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { CARRY, MODEST } from '../src/game/carryOver.ts';
import { heroResistance, physicalTaken } from '../src/game/combat.ts';
import { fitStock, pageWares, storePages, storeSpots } from '../src/game/d2screens.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { HirelingRow, HirelingTypeInfo } from '../src/game/hirelingArt.ts';
import type { WareView } from '../src/game/hud.ts';
import { itemSize, type Item } from '../src/game/items.ts';
import { bringMerc, mercLife, mercOf, mercPlayer, mercStats, NO_WARES, reviveMerc, setMercLevel, updateMerc, wareMerc, wearMerc } from '../src/game/merc.ts';
import { mercRows } from '../src/game/mercView.ts';
import { shortNumber } from '../src/game/wareText.ts';
import {
  applyPowerUps,
  buyRank,
  CHARSI_MERC_DEFENSE,
  CHARSI_MERC_LIFE,
  CHARSI_MERC_RESIST,
  debugMercRanks,
  endlessView,
  ENDLESS_IDS,
  extraWorth,
  loadSave,
  MERC_WARES,
  mercWares,
  nextRankCost,
  POWER_UP_IDS,
  POWER_UPS,
  writeSave,
  type Save,
} from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { castWorld } from './castWorld.ts';

vi.mock('../src/game/audio.ts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/game/audio.ts')>()), play: () => {} }));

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

/** Every merc ware at its maximum. */
const FULL = { mercLife: 5, mercResist: 5, mercDefense: 5 };

describe("Charsi's three wares for the mercenary", () => {
  test('his life, resistances and Defense: five ranks each at rising gold, with ranks past the maximum, last in her window', () => {
    expect(MERC_WARES).toEqual(['mercLife', 'mercResist', 'mercDefense']);
    expect(POWER_UP_IDS.slice(-3)).toEqual(MERC_WARES);
    for (const id of MERC_WARES) {
      expect(POWER_UPS[id].maxRank, id).toBe(5);
      expect(ENDLESS_IDS, id).toContain(id);
      const s = save({ gold: 1e9 });
      const prices: number[] = [];
      for (let i = 0; i < 7; i++) {
        prices.push(nextRankCost(s, id)!);
        expect(buyRank(s, id), id).toBe(true);
      }
      for (let i = 1; i < prices.length; i++) expect(prices[i], id).toBeGreaterThan(prices[i - 1]);
      expect(s.ranks[id]).toBe(5);
      expect(s.extraRanks?.[id]).toBe(2);
    }
    expect(POWER_UPS.mercLife.describe).toBe(`+${CHARSI_MERC_LIFE}% to your mercenary's life per rank`);
    expect(POWER_UPS.mercResist.describe).toBe(`+${CHARSI_MERC_RESIST} to your mercenary's resistances per rank`);
    expect(POWER_UPS.mercDefense.describe).toBe(`+${CHARSI_MERC_DEFENSE}% to your mercenary's Defense per rank`);
  });

  test('what they add up to, past the maximum a fifth of a rank and less, as hers', () => {
    expect(mercWares(save())).toEqual(NO_WARES);
    expect(mercWares(save({ ranks: { mercLife: 2, mercResist: 3, mercDefense: 1 } }))).toEqual({ life: 2 * CHARSI_MERC_LIFE, resist: 3 * CHARSI_MERC_RESIST, defense: CHARSI_MERC_DEFENSE });
    const past = mercWares(save({ ranks: FULL, extraRanks: { mercLife: 4 } }));
    expect(past.life).toBeCloseTo(CHARSI_MERC_LIFE * (5 + extraWorth(4)));
    expect(endlessView(save({ ranks: FULL }), 'mercResist')?.next).toBe(`+${CHARSI_MERC_RESIST * 0.2} to your mercenary's resistances`);
  });

  test('nothing of them on the hero', () => {
    const plain = newPlayer('amazon', {} as HeroView);
    const ranked = newPlayer('amazon', {} as HeroView);
    applyPowerUps(save({ ranks: FULL, extraRanks: { mercLife: 9 } }), ranked);
    expect(ranked).toEqual(plain);
  });

  test("the harness's ?mercranks: N ranks of each, past 5 as ranks past the maximum", () => {
    const s = save();
    debugMercRanks(s, 8);
    expect(s.ranks).toMatchObject(FULL);
    expect(s.extraRanks).toMatchObject({ mercLife: 3, mercResist: 3, mercDefense: 3 });
    debugMercRanks(s, 2);
    expect(s.ranks).toMatchObject({ mercLife: 2, mercResist: 2, mercDefense: 2 });
    expect(mercWares(s)).toEqual({ life: 2 * CHARSI_MERC_LIFE, resist: 2 * CHARSI_MERC_RESIST, defense: 2 * CHARSI_MERC_DEFENSE });
  });

  test("the carried kits the harness's baselines were measured with buy none of them", () => {
    for (const kit of [CARRY.nightmare, CARRY.hell, MODEST.nightmare, MODEST.hell]) for (const id of MERC_WARES) expect(kit.ranks[id], id).toBeUndefined();
  });

  test("an older save loads with none of them, and a save's ranks of them load back", () => {
    writeSave(save({ ranks: { strength: 10 } }));
    const back = loadSave('amazon');
    for (const id of MERC_WARES) expect(back.ranks[id], id).toBeUndefined();
    expect(mercWares(back)).toEqual(NO_WARES);
    writeSave({ ...back, ranks: { ...back.ranks, mercLife: 5, mercResist: 2, mercDefense: 5 }, extraRanks: { mercDefense: 3 } });
    const again = loadSave('amazon');
    expect(again.ranks).toMatchObject({ mercLife: 5, mercResist: 2, mercDefense: 5 });
    expect(again.extraRanks).toEqual({ mercDefense: 3 });
  });
});

describe('on his body (merc.ts setMercLevel)', () => {
  const wares = { life: 30, resist: 25, defense: 50 };

  test('+% to his own life, and his regeneration with it', () => {
    const bare = mercPlayer('rogue', 60, undefined, {}, 1);
    const p = mercPlayer('rogue', 60, undefined, {}, 1, wares);
    expect(p.maxLife).toBeCloseTo(bare.maxLife * 1.3, 6);
    expect(p.life).toBe(p.maxLife);
    expect(p.regen).toBeCloseTo(bare.regen * 1.3, 6);
  });

  test('+% to his own Defense: more of a physical blow turned away', () => {
    const bare = mercPlayer('desert', 86, undefined, {}, 1);
    const p = mercPlayer('desert', 86, undefined, {}, 1, wares);
    expect(p.damageReduced).toBeCloseTo(Math.floor(mercStats('desert', 86).defense * 1.5) / 60, 6);
    expect(physicalTaken(p)).toBeLessThan(physicalTaken(bare));
  });

  test("+ to each of his four resistances, under combat's cap of 75 (HOR-2250)", () => {
    const p = mercPlayer('rogue', 86, undefined, {}, 1, wares);
    const row = mercStats('rogue', 86).resist;
    for (const element of ['fire', 'cold', 'lightning', 'poison'] as const) expect(p.resist?.[element]).toBe(row + 25);
    // Hell's -100: what he had under the cap gains every point, and no more than 75 stands.
    expect(heroResistance(p, 'fire', -100)).toBe(Math.min(75, row + 25 - 100));
    const lots = mercPlayer('rogue', 86, undefined, {}, 1, { ...NO_WARES, resist: 500 });
    expect(heroResistance(lots, 'cold', -100)).toBe(75);
  });

  test('kept through a level, his gear changing and his stage changing, never counted twice', () => {
    const p = mercPlayer('barbarian', 60, undefined, {}, 1, wares);
    setMercLevel(p, 'barbarian', 61);
    setMercLevel(p, 'barbarian', 61, undefined, {}, 1);
    expect(p.maxLife).toBeCloseTo(mercPlayer('barbarian', 61, undefined, {}, 1, wares).maxLife, 6);
    expect(p.resist?.fire).toBe(mercStats('barbarian', 61).resist + 25);
  });

  test('a run brings him with them, a purchase after Baal goes on him at once, and a resurrection keeps them', () => {
    const world = castWorld('amazon');
    world.player.level = 40;
    bringMerc(world, { type: 'rogue', name: 0, wares, onDeath: () => {} });
    const merc = mercOf(world)!;
    const bare = mercPlayer('rogue', 40);
    expect(merc.player.maxLife).toBeCloseTo(bare.maxLife * 1.3, 6);
    // Half his life, then Baal's wares: his share of it kept.
    merc.player.life = merc.player.maxLife / 2;
    wareMerc(world, { ...wares, life: 60 });
    expect(merc.player.maxLife).toBeCloseTo(bare.maxLife * 1.6, 6);
    expect(merc.player.life / merc.player.maxLife).toBeCloseTo(0.5, 6);
    // His level rising and his gear changing keep them.
    world.player.level = 41;
    updateMerc(world, 0.01);
    wearMerc(world, {});
    expect(merc.player.maxLife).toBeCloseTo(mercPlayer('rogue', 41).maxLife * 1.6, 6);
    // Fallen and resurrected, still.
    merc.player.life = 0;
    updateMerc(world, 0.01);
    expect(reviveMerc(world)).toBe(true);
    expect(merc.player.maxLife).toBeCloseTo(mercPlayer('rogue', 41).maxLife * 1.6, 6);
  });

  test('between runs, his pool (his portrait and panel) has them', () => {
    const bare = mercLife(null, 'desert', 50, {}, { difficulty: 'hell' });
    const ranked = mercLife(null, 'desert', 50, { wares }, { difficulty: 'hell' });
    expect(ranked.maxLife).toBeCloseTo(bare.maxLife * 1.3, 6);
  });
});

describe('his panel (O) shows them', () => {
  const row: HirelingRow = {
    hireling: 'Rogue Scout', subType: 'Fire - Normal', id: 0, look: 'roguehire', act: 1, difficulty: 1, level: 3, gold: 100, expPerLevel: 100,
    hp: 45, hpPerLevel: 9, defense: 15, defensePerLevel: 8, str: 35, strEighthsPerLevel: 10, dex: 45, dexEighthsPerLevel: 16, ar: 10, arPerLevel: 12,
    dmgMin: 1, dmgMax: 3, dmgEighthsPerLevel: 2, resist: 0, resistQuartersPerLevel: 8, weaponTypes: ['bow'], defaultChance: 75, skills: [],
    head: 2, torso: 1, weapon: 2, shield: 0, nameFirst: 'merc01', nameLast: 'merc41',
  };
  const info: HirelingTypeInfo = { name: 'Rogue Scout', hireling: 'Rogue Scout', act: 1, looks: ['roguehire'], portrait: '', sounds: {}, hitDelay: 0, deathDelay: 0, names: ['Paige'], rows: [row] };
  const pool = { life: 0, maxLife: 0 };
  const view = (wares = NO_WARES, penalty = 0) => mercRows('rogue', info, { name: 0, picks: [] }, 23, penalty, pool, {}, undefined, wares).stats;

  test('his Defense with her +%, his resistances with her points, capped as combat caps them', () => {
    // At 23: Defense 15 + 8 × 20 = 175, resistances 0 + 2 × 20 = 40.
    expect(view().defense).toBe(175);
    expect(view({ life: 0, resist: 15, defense: 50 }).defense).toBe(262);
    expect(view().resist.fire).toBe(40);
    expect(view({ life: 0, resist: 15, defense: 0 }).resist).toEqual({ fire: 55, cold: 55, lightning: 55, poison: 55 });
    expect(view({ life: 0, resist: 60, defense: 0 }).resist.fire).toBe(75);
    expect(view({ life: 0, resist: 60, defense: 0 }, -100).resist.fire).toBe(0);
  });

  test('a whole number, as D2 shows it, with ranks past the maximum worth a fraction (HOR-2746: "64.10510641940")', () => {
    expect(view({ life: 0, resist: 24.1051064194, defense: 0 }).resist).toEqual({ fire: 64, cold: 64, lightning: 64, poison: 64 });
    // Under Hell's penalty too, rounded down as D2's stats are.
    expect(view({ life: 0, resist: 24.1051064194, defense: 0 }, -100).resist.fire).toBe(-36);
  });
});

describe("Charsi's pages still fit (HOR-2537, HOR-2608)", () => {
  /** A rank's ware at its icon's size, as Game.ts draws it: the item's inventory cells, a gold pile or charm one. */
  const rankWare = (id: (typeof POWER_UP_IDS)[number]): WareView => {
    const [w, h] = itemSize({ base: POWER_UPS[id].ware } as Item);
    return { name: id, describe: '', rank: 0, maxRank: 5, cost: 1, canBuy: true, base: POWER_UPS[id].ware, icon: { url: '', width: 28 * w, height: 28 * h } } as WareView;
  };
  const gear = (base: string, imbue = false): WareView =>
    ({ name: base, describe: '', rank: 0, maxRank: 1, cost: 1, canBuy: true, base, icon: null, item: { base } as Item, ...(imbue ? { imbue: true } : {}) }) as WareView;

  test('every rank on her Ranks page, and all six of her stock beside her imbue on hers', () => {
    const ranks = POWER_UP_IDS.map(rankWare);
    // Her imbue's base at its largest, as the report's Archon Plate, and a Hell hero's stock of body armour.
    const imbue = gear('Archon Plate', true);
    const stock = Array.from({ length: 6 }, () => gear('Archon Plate'));
    const shelf = fitStock([imbue], stock);
    expect(shelf).toHaveLength(6);
    const wares = [...ranks, ...shelf, imbue];
    const pages = storePages('store', wares, true);
    for (const page of ['ranks', 'store'] as const) {
      const listed = pageWares(wares, page, pages).map(({ ware }) => ware);
      expect(storeSpots(listed).every((spot) => spot !== null), page).toBe(true);
    }
    // Her three take ten cells: a belt and two 2x2s.
    expect(MERC_WARES.map((id) => itemSize({ base: POWER_UPS[id].ware } as Item))).toEqual([
      [2, 1],
      [2, 2],
      [2, 2],
    ]);
  });
});

// HOR-4801: the website's run page wrote a record's wares as stored, "+104.12326318636997% life"; it rounds them now as
// Charsi's box does, so records already stored read right too.
describe("the website's run page writes his wares as Charsi's box does", () => {
  test('whole past 10, one decimal under it, two under 1', () => {
    expect([104.12326318636997, 86.76938598864163, 173.53877197728326].map(shortNumber)).toEqual(['104', '87', '174']);
    expect([7.26, 0.126, 0].map(shortNumber)).toEqual(['7.3', '0.13', '0']);
    expect(readFileSync('src/landing/leaderboards.ts', 'utf8')).toMatch(/mercWaresLine', \.\.\.\[w\.life, w\.resist, w\.defense\]\.map\(shortNumber\)/);
  });
});
