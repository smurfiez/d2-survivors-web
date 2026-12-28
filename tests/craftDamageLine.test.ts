// HOR-9198: a Tools of the Trade line on Bolts read "Enhanced Maximum Damage, +300 to Attack Rating", with no number for
// the damage. The line is D2's magic affix group of Attack Rating and Enhanced Damage (magicprefix.txt's att and dmg%
// rows, a quiver's by its crossbow's or bow's): D2's dmg% sets both item_mindamage_percent and item_maxdamage_percent,
// alike, and D2's box words the two as one line, "+N% Enhanced Damage". The craft keeps the group's second stat as the
// max alone (craft.ts affixLine, items.ts affixGroups' `also`), which does what Enhanced Damage does (itemStats.ts:
// enhancedDamage, both ends), but ItemStatCost.txt gives item_maxdamage_percent descval 0, its string with no number.
// It reads as D2's dmg% reads now (itemStats.ts describeStats); the item's stats are as they were, so every crafted item
// made before still matches its recipe (craftMatches) and its replay.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { craftBases, craftedItem, craftLines, craftMatches, lineStats, resetCraftLines, TIERS } from '../src/game/craft.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { describeStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem } from '../src/game/items.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

/** The quivers' Attack Rating line with Enhanced Damage beside it (D2's group of att and dmg% rows). */
const arAndDamage = (base: string) => craftLines(base, 'amazon').find((l) => l.stats.some((s) => s.stat === 'tohit') && l.stats.some((s) => s.stat === 'item_maxdamage_percent'));

describe('a crafted quiver\'s Enhanced Damage beside Attack Rating has its number (HOR-9198)', () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });

  test.skipIf(!tables)('on Bolts and Arrows, at every tier, the line reads "+N% Enhanced Damage" beside its Attack Rating', () => {
    for (const base of ['Bolts', 'Arrows']) {
      const line = arAndDamage(base);
      expect(line, base).toBeDefined();
      for (const tier of TIERS) {
        const stats = lineStats(line!, tier)!;
        const ed = stats.find((s) => s.stat === 'item_maxdamage_percent')!.value;
        const ar = stats.find((s) => s.stat === 'tohit')!.value;
        const text = describeStats(stats, 99).map((l) => l.text);
        expect(text, `${base} tier ${tier}`).toEqual(expect.arrayContaining([`+${ed}% Enhanced Damage`, `+${ar} to Attack Rating`]));
        expect(text.join(' | ')).not.toMatch(/Enhanced Maximum Damage/);
      }
    }
  });

  test.skipIf(!tables)("the crafted item's box says it too, and the item is the one its recipe always made", () => {
    const line = arAndDamage('Bolts')!;
    const item = craftedItem('Bolts', 'amazon', { lines: [[line.key, 3]], seed: 5 }, 'craftboltsaaaaaa', 99)!;
    // Its stats as before the fix: the max alone, so a crafted item made before it still matches its recipe.
    expect(item.stats!.map((s) => s.stat).sort()).toEqual(['item_maxdamage_percent', 'tohit']);
    expect(craftMatches(item, 'amazon')).toBe(true);
    const box = describeItem(item, 'amazon', 99).lines.map((l) => l.text);
    expect(box).toContain('+200% Enhanced Damage');
    expect(box).toContain('+300 to Attack Rating');
    expect(box.join(' | ')).not.toMatch(/Enhanced Maximum Damage/);
  });

  test.skipIf(!tables)("no line any class's craft deals, on any base, at any tier, shows a damage stat without its number", () => {
    // The yes/no lines are words alone in D2's box too.
    const wordsAlone = new Set(['Cannot Be Frozen', "Ignore Target's Defense", 'Knockback']);
    for (const { id: cls } of ROSTER) {
      for (const base of craftBases(cls)) {
        for (const line of craftLines(base, cls)) {
          for (const tier of TIERS) {
            const stats = lineStats(line, tier);
            if (!stats) continue;
            for (const { text } of describeStats(stats, 99)) if (!wordsAlone.has(text)) expect(text, `${cls} ${base} ${line.key} tier ${tier}`).toMatch(/\d/);
          }
        }
      }
    }
  });
});
