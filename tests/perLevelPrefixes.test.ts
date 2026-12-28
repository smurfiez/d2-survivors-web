// HOR-1023: D2 1.14's five spawnable per-level prefixes (magicprefix.txt, version 100), in their groups: Gritty (105,
// dmg/lvl 6), Trump (111, dmg/lvl 4 and att/lvl 33), Hawkeye (111, att/lvl 12, magic only), Visionary (111, att%/lvl
// 2) and Paleocene (101, ac/lvl 24 on body armour, 4 on gloves, boots, belts and shields). Maximum Damage and Defense
// grow an eighth of their value a level (itemstatcost.txt op param 3), the Attack Ratings half of it (op param 1).
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { untranslated } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { affixWeights, applyGear, describeItem, gearLevelUp, gearTotals, itemAffixes, levelledTotals, rollBase, type Item } from '../src/game/items.ts';
import { seedRandom } from './random.ts';

/** The first `base` of `rolls` rolls that has `name` among its affixes. */
function rolledWith(name: string, base: string, rarity: 'magic' | 'rare', ilvl: number, rolls = 20000): Item {
  seedRandom(name.length * 101 + ilvl);
  for (let i = 0; i < rolls; i++) {
    const item = rollBase(base, rarity, 30, ilvl, 'barbarian');
    if (itemAffixes(item).includes(name)) return item;
  }
  throw new Error(`no ${rarity} ${base} with ${name}`);
}

const weights = (base: string, rarity: 'magic' | 'rare', ilvl = 85) => new Map(affixWeights(base, 'prefix', ilvl, rarity).map((r) => [r.name, r.weight]));

describe("D2's per-level prefixes roll where magicprefix.txt puts them", () => {
  test('Gritty, Trump and Hawkeye on a striking weapon, at their frequency; Hawkeye on magic items only', () => {
    const magic = weights('Phase Blade', 'magic');
    expect([magic.get('Gritty'), magic.get('Trump'), magic.get('Hawkeye')]).toEqual([7, 7, 7]);
    const rare = weights('Phase Blade', 'rare');
    expect([rare.get('Gritty'), rare.get('Trump'), rare.has('Hawkeye')]).toEqual([7, 7, false]);
    // Not on a caster's weapon, and not below their level (Hawkeye 35, Gritty and Trump 50).
    expect(weights('Eagle Orb', 'magic').has('Gritty')).toBe(false);
    expect(weights('Grim Wand', 'magic').has('Trump')).toBe(false);
    expect(weights('Short Sword', 'magic', 40).has('Gritty')).toBe(false);
    expect(weights('Short Sword', 'magic', 40).has('Hawkeye')).toBe(true);
  });

  test('Visionary on helms and missile weapons, Paleocene on armour by its two rows', () => {
    expect(weights('Shako', 'rare').get('Visionary')).toBe(1);
    expect(weights('Hydra Bow', 'magic').get('Visionary')).toBe(1);
    expect(weights('Phase Blade', 'magic').has('Visionary')).toBe(false);
    expect(weights('Archon Plate', 'rare').get('Paleocene')).toBe(4);
    expect(weights('Vampirefang Belt', 'magic').get('Paleocene')).toBe(3);
    expect(weights('Diadem', 'magic').has('Paleocene')).toBe(false);
  });

  test('one affix of a group: Trump never beside an Attack Rating with Enhanced Damage, Gritty beside Enhanced Damage', () => {
    seedRandom(1023);
    for (let i = 0; i < 4000; i++) {
      const names = itemAffixes(rollBase('Phase Blade', 'rare', 30, 85, 'barbarian'));
      // (Master's is also the Barbarian's +3 Combat Skills: left out.)
      if (names.includes('Trump')) expect(names.filter((n) => ['Sharp', 'Fine', "Knight's", "Lord's", "King's", 'Hawkeye', 'Visionary'].includes(n))).toEqual([]);
      if (names.includes('Gritty')) expect(names.filter((n) => ['Ferocious', 'Cruel', 'Merciless'].includes(n))).toEqual([]);
    }
  });
});

describe('what they do, at the hero level', () => {
  test("a magic Trump weapon: half a Maximum Damage and 16.5 Attack Rating a level, read back as Trump", () => {
    const weapon = rolledWith('Trump', 'Phase Blade', 'magic', 85);
    expect(weapon.mods.filter((m) => !m.auto && !m.implicit).slice(0, 2)).toEqual([
      { stat: 'maxDamagePerLevel', value: 4 },
      { stat: 'attackRatingPerLevel', value: 33 },
    ]);
    const t = levelledTotals(gearTotals({ weapon }), 60);
    expect(t.maxDamage).toBe(30);
    expect(t.attackRatingPoints).toBe(990);
    // A quarter of a percent a point, as gearTotals takes tohit (AR_PER_POINT).
    expect(t.attackRating - gearTotals({ weapon }).attackRating).toBe(247.5);
    const lines = describeItem(weapon, 'barbarian', 60).lines.map((l) => l.text);
    expect(lines).toContain('+30 to Maximum Damage (Based on Character Level)');
    expect(lines).toContain('+990 to Attack Rating (Based on Character Level)');
  });

  test('Visionary and Hawkeye; Paleocene as Defense, three a level on a body armour', () => {
    const helm = rolledWith('Visionary', 'Shako', 'rare', 85);
    expect(levelledTotals(gearTotals({ head: helm }), 40).attackRating - gearTotals({ head: helm }).attackRating).toBe(40);
    expect(describeItem(helm, 'barbarian', 40).lines.map((l) => l.text)).toContain('+40% Bonus to Attack Rating (Based on Character Level)');
    const hawkeye = rolledWith('Hawkeye', 'Phase Blade', 'magic', 85);
    expect(levelledTotals(gearTotals({ weapon: hawkeye }), 41).attackRatingPoints - gearTotals({ weapon: hawkeye }).attackRatingPoints).toBe(246);
    const armor = rolledWith('Paleocene', 'Archon Plate', 'magic', 85);
    const plain = gearTotals({ body: armor });
    expect(levelledTotals(plain, 20).damageReduction - plain.damageReduction).toBe(1); // 60 Defense, ÷60
  });

  test('worn, the Attack Rating a level raises her crit chance as she levels', () => {
    const weapon = rolledWith('Trump', 'Phase Blade', 'magic', 85);
    const p = newPlayer('barbarian', {} as HeroView);
    const t = gearTotals({ weapon });
    applyGear(p, t, 1);
    const at1 = strikeStats(p).crit;
    p.level = 50;
    gearLevelUp(p, t, 1);
    // 33 × 49 / 2 more points, a quarter of a percent each, at Blessed Aim's 6% for 75%.
    expect(strikeStats(p).crit - at1).toBeCloseTo((Math.floor((33 * 50) / 2) - Math.floor(33 / 2)) * 0.25 * (0.06 / 75), 6);
  });

  test('their lines read in Korean', () => {
    const translator = new Translator([ko as Record<string, string>]);
    for (const [name, base, rarity] of [
      ['Trump', 'Phase Blade', 'magic'],
      ['Gritty', 'Phase Blade', 'rare'],
      ['Hawkeye', 'Phase Blade', 'magic'],
      ['Visionary', 'Shako', 'rare'],
      ['Paleocene', 'Archon Plate', 'magic'],
    ] as const) {
      const item = rolledWith(name, base, rarity, 85);
      for (const line of describeItem(item, 'barbarian', 30).lines) expect(untranslated(translator, line.text), line.text).toBeNull();
      expect(untranslated(translator, name), name).toBeNull();
    }
    // Their lines a level, as statText words them.
    for (const line of ['+16.5 to Attack Rating per Level', '+1% Bonus to Attack Rating per Level']) expect(untranslated(translator, line), line).toBeNull();
  });
});

describe("every item box reads them at the hero's level (HOR-2151)", () => {
  test('each describeItem call outside items.ts passes a level', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const files = walk('src').filter((f) => f.endsWith('.ts') && !f.endsWith('/items.ts'));
    const calls = files.flatMap((f) => [...new TextDecoder().decode(readFileSync(f)).matchAll(/describeItem\(([^()]*)\)/g)].map((m) => [f, m[1]] as const));
    // The inventory's and the stash's, the vendor's wares and the menus' plain boxes (d2screens.ts, hud.ts itemBox).
    expect(calls.length).toBeGreaterThanOrEqual(3);
    for (const [file, args] of calls) expect(args.split(',').length, `${file}: describeItem(${args})`).toBeGreaterThanOrEqual(3);
  });
});
