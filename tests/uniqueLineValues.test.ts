// HOR-2104: every line of a unique's box carries its number where D2 1.14's does, from either install's tables. D2R 3.x
// rewrote sixteen of the stats HOR-866's uniques show to its descfunc 19 (a string with the value in it) and kept 1.14's
// string, which has none, and the extraction's pins (tools/casc/pins.ts) don't put them back: from a D2R install
// Ghoulhide read "Damage to Undead" and "to Attack Rating against Undead", and Hawkmail "to Maximum Cold Resist", bare.
// The game puts 1.14's descfunc and descval back as it takes the tables (itemStats.ts D2R_REWORDED).
//
// D2R's rows below are its itemstatcost.txt (excel/base) after the pins, measured against 1.14's on 21 Oct 2026: each of
// these reads descfunc 19 and an empty descval, but Tomb Reaver's item_reanimate, which keeps 1.14's descfunc 23.
// Ghoulhide's numbers are uniqueitems.txt 1.14d's: item_damage_undead_perlevel and item_tohit_undead_perlevel at par
// 16, the first in eighths a level (op param 3: 2 a level, 154% at 77) and the second in halves (op param 1: 8 a level,
// 616 at 77).
import { drawFrom } from './random.ts';
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { D2R_REWORDED, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { CHARM_LINE, describeItem, ETHEREAL_LINE, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import { ITEM_STATS } from './fixtures.ts';

const BASED = '(Based on Character Level)';
const D2R_FUNC_19 = [
  'maxcoldresist', 'armorclass_vs_hth', 'item_maxhp_percent', 'item_addexperience', 'passive_cold_pierce', 'item_tohit_perlevel',
  'item_tohit_undead_perlevel', 'item_tohit_demon_perlevel', 'item_strength_perlevel', 'item_dexterity_perlevel', 'item_stamina_perlevel',
  'item_absorb_cold_perlevel', 'item_find_gold_perlevel', 'item_damage_undead_perlevel', 'item_maxdamage_percent_perlevel',
  // HOR-174's: the per-level stats only set items carry.
  'item_fire_damagemax_perlevel', 'item_cold_damagemax_perlevel', 'item_ltng_damagemax_perlevel', 'item_regenstamina_perlevel',
  // HOR-5679's: the runewords' Magic Absorb.
  'item_absorbmagic',
  // HOR-6442's: Bramble's and Trang-Oul's Claws' poison mastery.
  'passive_pois_mastery',
];

/** `tables` as an extraction from D2R reads them: those stats reworded through descfunc 19, item_reanimate's descval gone. */
function asD2R(tables: ItemStatData): ItemStatData {
  const stats = { ...tables.stats };
  for (const stat of D2R_FUNC_19) if (stats[stat]) stats[stat] = { ...stats[stat], func: 19, val: 0 };
  if (stats.item_reanimate) stats.item_reanimate = { ...stats.item_reanimate, val: 0 };
  return { ...tables, stats };
}

const perLevel = (stat: string, par: number) => ({ stats: [{ stat, func: 17 }], min: 0, max: 0, par });
const flat = (stat: string, min: number, max = min, func = 1) => ({ stats: [{ stat, func }], min, max });
const desc = (priority: number, func: number, val: number, pos: string, str2 = '', shift?: number) => ({
  priority, func, val, pos, neg: pos, str2, ...(shift !== undefined && { shift }),
});
/** uniqueitems.txt and itemstatcost.txt 1.14d's rows for Ghoulhide and Hawkmail. */
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  uniques: {
    ...ITEM_STATS.uniques,
    Ghoulhide: {
      level: 36,
      props: [
        perLevel('item_tohit_undead_perlevel', 16),
        perLevel('item_damage_undead_perlevel', 16),
        flat('manadrainmindam', 4, 5),
        flat('maxhp', 20),
        flat('item_armor_percent', 150, 190, 2),
      ],
    },
    Hawkmail: { level: 15, props: [flat('maxcoldresist', 15), flat('coldresist', 15)] },
  },
  stats: {
    ...ITEM_STATS.stats,
    item_tohit_undead_perlevel: desc(105, 6, 1, 'to Attack Rating against Undead', BASED, 1),
    item_damage_undead_perlevel: desc(107, 8, 1, 'Damage to Undead', BASED, 3),
    manadrainmindam: desc(89, 2, 1, 'Mana stolen per hit'),
    maxhp: desc(59, 1, 1, 'to Life'),
    maxcoldresist: desc(44, 4, 1, 'to Maximum Cold Resist'),
  },
};

afterEach(() => {
  useItemStats(null);
  vi.restoreAllMocks();
});

/** The unique `name` rolled at the middle of its ranges. */
function unique(name: string): Item {
  const def = uniqueList().find((u) => u.name === name)!;
  drawFrom(Math.random).mockReturnValue(0.5);
  const item = makeUnique(def, 40, 80);
  vi.restoreAllMocks();
  return item;
}
const lines = (item: Item, clvl: number) => describeItem(item, 'paladin', clvl).lines.map((line) => line.text);

describe("a unique's lines from either install's tables (HOR-2104)", () => {
  test.each([
    ['1.14', TABLES],
    ['D2R', asD2R(TABLES)],
  ])("Ghoulhide's undead lines read their number at the hero's level, as D2's box, from %s's", (_, tables) => {
    useItemStats(tables);
    const ghoulhide = unique('Ghoulhide');
    expect(lines(ghoulhide, 77)).toEqual(
      expect.arrayContaining([`+154% Damage to Undead ${BASED}`, `+616 to Attack Rating against Undead ${BASED}`, '+20 to Life']),
    );
    expect(lines(ghoulhide, 1)).toEqual(expect.arrayContaining([`+2% Damage to Undead ${BASED}`, `+8 to Attack Rating against Undead ${BASED}`]));
    expect(lines(unique('Hawkmail'), 1)).toContain('+15% to Maximum Cold Resist');
  });

  test('the game puts back 1.14\'s wording for each stat D2R rewords, and leaves the rest as the tables have them', () => {
    expect(Object.keys(D2R_REWORDED).sort()).toEqual([...D2R_FUNC_19, 'item_reanimate'].sort());
  });
});

// The sweep, over the real tables (public/d2, a 1.14 extraction; absent in a cloud session without `npm run fetch-d2`).
const PATH = 'public/d2/itemstats.json';
describe.skipIf(!existsSync(PATH))("every unique's box, from the real tables (HOR-2104)", () => {
  const real = existsSync(PATH) ? (JSON.parse(readFileSync(PATH, 'utf8')) as ItemStatData) : null;
  const LEVELS = [1, 40, 99];

  /** Every unique's box at each of LEVELS, its ranges rolled at their middle. */
  function boxes(tables: ItemStatData) {
    useItemStats(tables);
    drawFrom(Math.random).mockReturnValue(0.5);
    const out = uniqueList().map((def) => {
      const item = makeUnique(def, 40, 80);
      return { name: def.name, item, at: LEVELS.map((clvl) => lines(item, clvl)) };
    });
    vi.restoreAllMocks();
    return out;
  }

  test('a D2R extraction reads every line as a 1.14 one does', () => {
    const classic = boxes(real!);
    const d2r = boxes(asD2R(real!));
    expect(d2r.map((box) => [box.name, box.at])).toEqual(classic.map((box) => [box.name, box.at]));
  });

  test('no line lacks its number where D2 1.14 words one', () => {
    for (const tables of [real!, asD2R(real!)]) {
      useItemStats(tables);
      for (const { name, item, at } of boxes(tables)) {
        // The lines D2 words with no number: descval 0 (Knockback, Cannot Be Frozen), Hit Blinds Target and Freezes
        // Target at 1 (descfunc 12), and a class item's "(Sorceress Only)".
        const bare = new Set(
          (item.stats ?? []).flatMap((s) => {
            const d = real!.stats[s.stat];
            // And a D2R string with no number in it (HOR-9458's Sunders: "Monster Cold Immunity is Sundered").
            return d && ((d.val === 0 && d.func <= 9) || (d.func === 12 && s.value <= 1) || (d.func === 19 && !d.pos.includes('%'))) ? [d.pos] : [];
          }),
        );
        for (const text of at.flat()) {
          // A charm's "Keep in..." line (HOR-1367), as D2's, has none, nor an ethereal unique's (HOR-5118) or an
          // indestructible one's (HOR-5632).
          if (/\d/.test(text) || bare.has(text) || /^\(\w+ Only\)$/.test(text) || [CHARM_LINE, ETHEREAL_LINE, 'Indestructible'].includes(text)) continue;
          expect.fail(`${name}: "${text}" has no number`);
        }
      }
    }
  });
});
