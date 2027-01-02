// HOR-1367: each hero's Charms window, 5×4, where a charm counts. Only charms go in, one Gheed's Fortune at a time (D2's
// carry1); what lies there is summed into the hero's gear totals (never the mercenary's), and the save keeps it per
// hero, from version 13: a save or a code reads it back, and anything the window can't hold is never lost.
import { beforeEach, describe, expect, test } from 'vitest';
import { CHARMS, roomFor } from '../src/game/itemGrid.ts';
import { charmTotalsLines, gearMana, gearTotals, rollBase, workingCharms, type Item } from '../src/game/items.ts';
import { boughtFor, buyBack, buyPrice, charmRefusal, charmsOf, charsiPays, gridItems, gridSize, hasProgress, imbueCost, imbueFor, loadSave, readSaveCode, saveCode, saveSummary, sellTo, soldItems, vendorDiscount, vendorPrice, writeSave, type Save } from '../src/game/meta.ts';
import { saveItems, wornFaults } from '../src/game/saveCheck.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
let ids = 0;
const charm = (base: 'Small Charm' | 'Large Charm' | 'Grand Charm', mods: Item['mods'], extra: Partial<Item> = {}): Item => ({ id: `charm${++ids}`, base, type: 'charm', rarity: 'magic', name: base, level: 30, mods, ...extra });
const gheed = (): Item => charm('Grand Charm', [{ stat: 'magicFind', value: 30 }, { stat: 'goldFind', value: 100 }], { rarity: 'unique', name: "Gheed's Fortune" });
const ring = (): Item => ({ id: `ring${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 3, mods: [{ stat: 'life', value: 5 }] });

/** A new player's save, written as the game would, and read back. */
const fresh = (): Save => {
  localStorage.removeItem(KEY);
  return loadSave('amazon');
};

beforeEach(() => localStorage.removeItem(KEY));

describe('the Charms window', () => {
  test("is 8 wide by 4 tall (HOR-9458; 5×4 before), each hero's own: eight Grand Charms and eight Small, or thirty-two Small", () => {
    expect(CHARMS).toEqual({ columns: 8, rows: 4 });
    expect(gridSize('charms')).toBe(CHARMS);
    const save = fresh();
    const grid = gridItems(save, 'amazon', 'charms');
    for (let i = 0; i < 8; i++) {
      const g = charm('Grand Charm', []);
      const cell = roomFor(grid, g, CHARMS)!;
      expect(cell).toEqual({ x: i, y: 0 });
      grid.push({ ...g, at: cell });
    }
    expect(roomFor(grid, charm('Large Charm', []), CHARMS)).toBeNull();
    for (let i = 0; i < 8; i++) {
      const s = charm('Small Charm', []);
      const cell = roomFor(grid, s, CHARMS)!;
      expect(cell.y).toBe(3);
      grid.push({ ...s, at: cell });
    }
    expect(roomFor(grid, charm('Small Charm', []), CHARMS)).toBeNull();
    expect(charmsOf(save, 'amazon')).toHaveLength(16);
    expect(charmsOf(save, 'sorceress')).toEqual([]);
  });

  test("takes charms alone, and one Gheed's Fortune: a second only in the first's place", () => {
    const save = fresh();
    expect(charmRefusal(save, 'amazon', ring())).toBe('charm');
    expect(charmRefusal(save, 'amazon', charm('Small Charm', []))).toBeNull();
    const first = gheed();
    gridItems(save, 'amazon', 'charms').push({ ...first, at: { x: 0, y: 0 } });
    expect(charmRefusal(save, 'amazon', gheed())).toBe('one');
    // Swapped for the one there, or into another hero's window, it goes.
    expect(charmRefusal(save, 'amazon', gheed(), charmsOf(save, 'amazon')[0])).toBeNull();
    expect(charmRefusal(save, 'sorceress', gheed())).toBeNull();
  });
});

describe("what the window's charms give", () => {
  test("their mods add to the gear's, as D2 adds a charm's to the character", () => {
    const worn = { ring1: ring() };
    const charms = [charm('Small Charm', [{ stat: 'life', value: 20 }, { stat: 'fireResist', value: 11 }]), charm('Grand Charm', [{ stat: 'life', value: 0 }])];
    const t = gearTotals(worn, charms);
    expect(t.life).toBe(25);
    expect(t.fireResist).toBe(11);
    // Without them, the gear alone.
    expect(gearTotals(worn).life).toBe(5);
  });

  test("one Gheed's Fortune counts, whatever else lies there; anything but a charm counts for nothing", () => {
    const two = [gheed(), gheed()];
    expect(workingCharms(two)).toHaveLength(1);
    expect(gearTotals({}, two).magicFind).toBe(30);
    expect(gearTotals({}, [ring()]).life).toBe(0);
  });

  test("a Lizard's charm's mana is the gear's mana, which the globe and the Faster Cast Rate read", () => {
    const lizard = charm('Large Charm', [{ stat: 'mana', value: 13 }]);
    expect(gearMana({}, 1, [lizard]).mana).toBe(13);
    expect(gearMana({}, 1).mana).toBe(0);
  });

  test('a rolled charm adds exactly its mods', () => {
    seedRandom(1367);
    const rolled = rollBase('Grand Charm', 'magic', 30, 85, 'paladin');
    const t = gearTotals({}, [rolled]);
    for (const mod of rolled.mods.filter((m) => m.stat === 'life' || m.stat === 'mana' || m.stat === 'strength')) expect(t[mod.stat as 'life']).toBe(mod.value);
  });
});

describe("what the window says, and Gheed's Fortune at the vendors", () => {
  test('its lower pane: a line a stat, added up over its charms, as D2 words each', () => {
    const lines = charmTotalsLines([charm('Small Charm', [{ stat: 'life', value: 20 }]), charm('Small Charm', [{ stat: 'life', value: 15 }]), charm('Grand Charm', [{ stat: 'fhr', value: 12 }])], 'amazon');
    expect(lines.map((l) => l.text)).toEqual(['+12% Faster Hit Recovery', '+35 to Life']);
    expect(charmTotalsLines([])).toEqual([]);
  });

  test("Gheed's Fortune in the window takes its share off what Charsi and Gheed ask the hero; in the inventory, nothing", () => {
    const save = fresh();
    const g = { ...gheed(), mods: [...gheed().mods, { stat: 'reducedPrices' as const, value: 12 }] };
    expect(vendorDiscount(save, 'amazon')).toBe(0);
    const full = imbueCost(save, 'amazon', imbueFor(save, 'amazon'));
    (save.charmsByClass ??= {}).amazon = [{ ...g, at: { x: 0, y: 0 } }];
    expect(vendorDiscount(save, 'amazon')).toBe(12);
    expect(vendorPrice(save, 'amazon', 1000)).toBe(880);
    expect(vendorPrice(save, 'sorceress', 1000)).toBe(1000);
    expect(imbueCost(save, 'amazon', imbueFor(save, 'amazon'))).toBe(Math.round((full * 88) / 100));
    // Two count as one.
    save.charmsByClass.amazon.push({ ...g, id: 'second', at: { x: 1, y: 0 } });
    expect(vendorDiscount(save, 'amazon')).toBe(12);
  });
});

describe('the save keeps it, from version 13', () => {
  test('written and read back, each charm on its cell', () => {
    const save = fresh();
    const small = { ...charm('Small Charm', [{ stat: 'life', value: 20 }]), at: { x: 4, y: 2 } };
    (save.charmsByClass ??= {}).necromancer = [small];
    writeSave(save);
    const back = loadSave('amazon');
    expect(back.version).toBe(27);
    expect(charmsOf(back, 'necromancer').map((i) => [i.id, i.at])).toEqual([[small.id, { x: 4, y: 2 }]]);
    expect(hasProgress(back)).toBe(true);
    expect(saveSummary(back).gear).toBe(1);
    expect(saveItems(back).map((i) => i.id)).toContain(small.id);
  });

  test("what the window can't hold goes to the hero's personal tab: gear, a second Gheed's Fortune", () => {
    const save = fresh();
    const [one, two, boots] = [gheed(), gheed(), { ...ring(), at: { x: 1, y: 0 } }];
    writeSave(save);
    const raw = JSON.parse(localStorage.getItem(KEY)!);
    raw.charmsByClass = { amazon: [{ ...one, at: { x: 0, y: 0 } }, { ...two, at: { x: 2, y: 0 } }, boots] };
    delete raw.seal;
    localStorage.setItem(KEY, JSON.stringify(raw));
    const back = loadSave('amazon');
    expect(charmsOf(back, 'amazon').map((i) => i.id)).toEqual([one.id]);
    expect(back.stashTabs.amazon?.map((i) => i.id).sort()).toEqual([two.id, boots.id].sort());
  });

  test('a save code carries the window; one that says it has one before version 13, or holds gear in it, is no code', async () => {
    const save = fresh();
    (save.charmsByClass ??= {}).paladin = [{ ...charm('Large Charm', [{ stat: 'coldResist', value: 12 }]), at: { x: 0, y: 1 } }];
    const read = (await readSaveCode(await saveCode(save))) as { save: Save };
    expect(charmsOf(read.save, 'paladin').map((i) => i.base)).toEqual(['Large Charm']);
    const bad = async (raw: unknown) => 'error' in (await readSaveCode(await saveCode(raw as Save)));
    expect(await bad({ ...save, version: 12 })).toBe(true);
    expect(await bad({ ...save, charmsByClass: { paladin: [ring()] } })).toBe(true);
    expect(await bad({ ...save, charmsByClass: { paladin: [gheed(), gheed()] } })).toBe(true);
    expect(await bad({ ...save, charmsByClass: { paladin: Array.from({ length: 33 }, () => charm('Small Charm', [])) } })).toBe(true);
  });

  test("a charm in the window that no play gives keeps her runs off the board, as worn gear does", () => {
    const save = fresh();
    (save.charmsByClass ??= {}).amazon = [{ ...charm('Small Charm', [{ stat: 'life', value: 999 }]), at: { x: 0, y: 0 } }];
    const faults = wornFaults(save, 'amazon');
    expect(faults).toHaveLength(1);
    expect(faults[0]).toMatchObject({ charm: true, merc: false });
  });
});

// HOR-4744's follow-up (the owner): what Charsi pays never tops what the item cost. Worn gear's Reduces all Vendor Prices
// counts now, and with enough of it and her Sell Price ranks a buy and a sale would make gold. A bought item keeps what
// it cost (Item.paid, as a gamble's and an Imbue's since HOR-3533), and she pays no more than that.
describe('no gold from buying and selling back', () => {
  const deep = (save: Save) => {
    save.ranks.sellPrice = 5;
    save.extraRanks = { ...save.extraRanks, sellPrice: 999 };
    // More off than any item gives today (Edge's 15% and Gheed's 15%), so the guard holds whatever comes.
    const off = { ...charm('Grand Charm', [{ stat: 'reducedPrices', value: 60 }]), at: { x: 0, y: 0 } };
    (save.charmsByClass ??= {}).amazon = [off];
    return save;
  };

  test('Buy Back: sold, bought back at a discount, and sold again, the gold never grows', () => {
    const save = deep(fresh());
    const item = charm('Small Charm', [{ stat: 'life', value: 20 }]);
    save.gold = 1_000_000;
    // Found, not bought: its first sale pays the ranks' whole bonus. Buying it back and selling it again adds nothing.
    sellTo(save, 'amazon', item);
    const first = save.gold;
    for (let loop = 0; loop < 3; loop++) {
      expect(buyBack(save, soldItems(save)[0], 'amazon')).toBe(item);
      sellTo(save, 'amazon', item);
    }
    expect(save.gold).toBeLessThanOrEqual(first);
    expect(charsiPays(save, item)).toBeLessThanOrEqual(item.paid!);
  });

  test("her stock: an item bought keeps its cost, and she pays no more for it", () => {
    const save = deep(fresh());
    const item = charm('Small Charm', [{ stat: 'life', value: 20 }]);
    const cost = vendorPrice(save, 'amazon', buyPrice(item));
    expect(charsiPays(save, item)).toBeGreaterThan(cost);
    boughtFor(item, cost);
    expect(charsiPays(save, item)).toBe(cost);
  });
});
