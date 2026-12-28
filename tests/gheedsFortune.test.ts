// HOR-3222 (desktop, Terror): Gheed's Fortune seemed to change neither Magic Find, Gold Find nor prices. In the Charms window (HOR-1367) it counts with the gear (items.ts gearTotals, workingCharms): the
// hero's Magic Find and Gold Find take its lines, the character screen shows them, and vendor prices take its share off
// (meta.ts vendorDiscount). In the inventory it counts nothing, as D2's charms count only from the inventory and here the
// Charms window is that place (HOR-3454: its box now says so).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { applyGear, gearTotals, makeUnique, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { vendorDiscount, vendorPrice, type Save } from '../src/game/meta.ts';
import { heroStats } from '../src/game/heroStats.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe.skipIf(!tables)("Gheed's Fortune counts from the Charms window (HOR-3222)", () => {
  const gheed = (): Item => makeUnique({ name: "Gheed's Fortune", base: 'Grand Charm' }, 30, 70);
  const stat = (item: Item, name: string) => item.stats!.find((s) => s.stat === name)!.value;

  test('its Magic Find, Gold Find and vendor prices count for her there, and show on her character screen', () => {
    useItemStats(tables);
    try {
      const charm = gheed();
      const [mf, gf, off] = [stat(charm, 'item_magicbonus'), stat(charm, 'item_goldbonus'), stat(charm, 'item_reducedprices')];
      const totals = gearTotals({}, [charm]);
      expect([totals.magicFind, totals.goldFind, totals.reducedPrices]).toEqual([mf, gf, off]);

      const bare = newPlayer('assassin', {} as HeroView);
      const p = newPlayer('assassin', {} as HeroView);
      applyGear(p, totals, 1);
      expect(p.magicFind - bare.magicFind).toBe(mf);
      expect(p.goldGain - bare.goldGain).toBeCloseTo(gf / 100, 6);
      const shown = heroStats(p, { attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, start: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, gear: [], gold: 0 }).find((s) => s.label === 'Magic Find');
      expect(shown?.num).toBe(p.magicFind);

      const save = { charmsByClass: { assassin: [charm] } } as unknown as Save;
      expect(vendorDiscount(save, 'assassin')).toBe(off);
      expect(vendorPrice(save, 'assassin', 1000)).toBe(Math.round(1000 * (1 - off / 100)));
    } finally {
      useItemStats(null);
    }
  });

  test("a worn item's Reduces all Vendor Prices counts too, with Gheed's, never the mercenary's (HOR-4744)", () => {
    useItemStats(tables);
    try {
      // Edge's 15%, on the bow she wears: D2 counts it from any equipped item.
      const edge: Item = { id: 'edge', base: 'Long Bow', type: 'weapon', rarity: 'runeword', name: 'Edge', level: 30, mods: [{ stat: 'reducedPrices', value: 15 }] };
      const save = { charmsByClass: {}, equippedByClass: { assassin: { weapon: edge } } } as unknown as Save;
      expect(vendorDiscount(save, 'assassin')).toBe(15);
      expect(vendorPrice(save, 'assassin', 1000)).toBe(850);
      expect(vendorDiscount(save, 'amazon')).toBe(0);
      const charm = gheed();
      (save.charmsByClass as Record<string, Item[]>).assassin = [charm];
      expect(vendorDiscount(save, 'assassin')).toBe(15 + stat(charm, 'item_reducedprices'));
      const merc = { charmsByClass: {}, equippedByClass: {}, mercs: { assassin: { active: 'rogue', hired: { rogue: { name: 0, picks: [], worn: { weapon: edge } } } } } } as unknown as Save;
      expect(vendorDiscount(merc, 'assassin')).toBe(0);
    } finally {
      useItemStats(null);
    }
  });

  test("in the inventory, or as a second one in the window, it counts nothing", () => {
    useItemStats(tables);
    try {
      const charm = gheed();
      expect(gearTotals({}, []).magicFind).toBe(0);
      const one = gearTotals({}, [charm]).magicFind;
      expect(gearTotals({}, [charm, gheed()]).magicFind).toBe(one);
      expect(vendorDiscount({ charmsByClass: {} } as unknown as Save, 'assassin')).toBe(0);
    } finally {
      useItemStats(null);
    }
  });
});
