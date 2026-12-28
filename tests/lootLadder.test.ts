// HOR-220: each difficulty's drops a step up from the one below, the D2 way: item level from the area's monster level
// on the difficulty, bases by their qlvl against the drop's treasure class (since HOR-330 down D2's whole Equip chain),
// affixes by D2's affix level, and the act bosses' Nightmare and Hell treasure classes.
// `LOOT_LADDER=2000 npx vitest run tests/lootLadder.test.ts --silent=false` prints the whole ladder, 2,000 items a cell
// (docs/items/2026-10-15-difficulty-loot.md), with uniques' D2 properties if public/d2 has itemstats.json.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ACT_LENGTH } from '../src/game/acts/index.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import {
  actBossItemLevel,
  actBossTreasureLevel,
  baseCap,
  baseList,
  dropItemLevel,
  gambleOffer,
  groupOdds,
  rollBase,
  rollItem,
  runItemLevel,
  type Difficulty,
  type Item,
  type ItemRarity,
} from '../src/game/items.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { treeStat } from '../src/game/classes/trees.ts';
import { rollStock } from '../src/game/meta.ts';
import { measure, mixScore, SLOTS, SOURCES, type Cell } from '../tools/loot-ladder.ts';
import { seedRandom } from './random.ts';

const BASES = new Map(baseList().map((b) => [b.name, b]));
const base = (item: Item) => BASES.get(item.base)!;
// Rings, amulets and charms (HOR-1367) are no armo or weap group's: D2's Jewelry treasure classes drop them at any level.
const gear = (item: Item) => item.type !== 'ring' && item.type !== 'amulet' && item.type !== 'charm';

/** The item levels drops have over act `act` of `difficulty`, a second apart. */
const actLevels = (act: number, difficulty: Difficulty) => Array.from({ length: ACT_LENGTH }, (_, t) => dropItemLevel(act, t, difficulty));
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

describe("item level: the area's monster level on the difficulty (levels.txt MonLvl1Ex-3Ex)", () => {
  test("a run's first and last areas on each difficulty", () => {
    expect(['normal', 'nightmare', 'hell'].map((d) => dropItemLevel(0, 0, d as Difficulty))).toEqual([1, 36, 67]);
    expect(['normal', 'nightmare', 'hell'].map((d) => dropItemLevel(4, 400, d as Difficulty))).toEqual([43, 66, 85]);
    // Andariel's Catacombs, the Durance, the Chaos Sanctuary.
    expect(dropItemLevel(0, 330, 'nightmare')).toBe(42);
    expect(dropItemLevel(2, 330, 'hell')).toBe(83);
    expect(dropItemLevel(3, 330, 'normal')).toBe(28);
  });

  test("Normal's Act V is mostly below Nightmare's first area, and Nightmare's Act V below Hell's", () => {
    expect(mean(actLevels(4, 'normal'))).toBeLessThan(Math.min(...actLevels(0, 'nightmare')));
    expect(mean(actLevels(4, 'nightmare'))).toBeLessThan(Math.min(...actLevels(0, 'hell')));
    // Every act of a harder difficulty above the same act of the one below.
    for (let act = 0; act < 5; act++) {
      expect(Math.min(...actLevels(act, 'nightmare'))).toBeGreaterThan(Math.max(...actLevels(act, 'normal')));
      expect(Math.min(...actLevels(act, 'hell'))).toBeGreaterThan(Math.max(...actLevels(act, 'nightmare')));
    }
  });

  test("Charsi's and the gamble's level is the area's a run reached at that minute", () => {
    expect(runItemLevel(0, 'nightmare')).toBe(36);
    expect(runItemLevel(29.5, 'hell')).toBe(85);
    expect(runItemLevel(45, 'normal')).toBe(43);
    expect(runItemLevel(6.5, 'normal')).toBe(dropItemLevel(1, 30, 'normal'));
  });
});

describe("bases by their qlvl against the drop's treasure class (TreasureClassEx Equip A-C)", () => {
  test("the highest weapN / armoN group of the Equip treasure class a level reaches", () => {
    // Act 1 Equip A (no level: weap3), Act 1 Equip C (9: weap12), Act 5 Equip C (36: weap39), Act 1 (N) Equip A (38:
    // weap42), Act 4 (H) Equip A (80: weap78), Act 5 (H) Equip C (85: weap87).
    expect([1, 4, 9, 36, 37, 38, 80, 85, 99].map(baseCap)).toEqual([3, 3, 12, 39, 39, 42, 78, 87, 87]);
  });

  test('no drop is a base above its cap; Normal drops no elite base, and each difficulty more of the higher tiers', () => {
    const tiers: Record<Difficulty, number[]> = { normal: [0, 0, 0], nightmare: [0, 0, 0], hell: [0, 0, 0] };
    for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
      for (let i = 0; i < 3000; i++) {
        seedRandom(i + 1);
        const act = i % 5;
        const itemLevel = dropItemLevel(act, (i * 7) % ACT_LENGTH, difficulty);
        const item = rollItem(act * 6, 0, { minRarity: 'magic', difficulty, itemLevel, cls: 'barbarian' });
        if (item.rarity === 'unique' || !gear(item)) continue;
        expect(base(item).qlvl, `${item.base} at ${itemLevel}`).toBeLessThanOrEqual(baseCap(itemLevel));
        if (act === 4) tiers[difficulty][base(item).tier]++;
      }
    }
    const share = (d: Difficulty, tier: number) => tiers[d][tier] / tiers[d].reduce((a, b) => a + b, 0);
    expect(tiers.normal[2]).toBe(0);
    expect(share('nightmare', 1)).toBeGreaterThan(share('normal', 1));
    expect(share('hell', 2)).toBeGreaterThan(share('nightmare', 2));
    // HOR-330: D2's Equip chain falls back to every treasure class below, so Hell drops normal bases too, most of all.
    expect(share('hell', 0)).toBeGreaterThan(0.5);
  });

  test("HOR-330: D2's Equip chain, each group by its Prob and the treasure class below by its own", () => {
    for (const level of [0, 9, 34, 38, 64, 68, 85]) {
      for (const kind of ['weap', 'armo'] as const) {
        const odds = groupOdds(level, kind);
        expect([...odds.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
        expect(Math.max(...odds.keys())).toBe(baseCap(level));
      }
    }
    // Act 1 Equip A: weap3 and armo3 alone. Act 1 Equip C (9): armo3 1, armo6 3, armo9 7, armo12 1, no fallback.
    expect([...groupOdds(0, 'armo')]).toEqual([[3, 1]]);
    expect(groupOdds(9, 'armo').get(9)).toBeCloseTo(7 / 12, 9);
    // Act 5 (H) Equip C: its own armo groups (12 in all) against Act 5 (H) Equip B's 1530, so about half of Hell's top
    // armour comes from groups 3 to 12, as in D2.
    const low = [...groupOdds(85, 'armo')].filter(([group]) => group <= 12).reduce((sum, [, p]) => sum + p, 0);
    expect(low).toBeGreaterThan(0.4);
    expect(low).toBeLessThan(0.55);
  });

  test('HOR-330: a base by its armor.txt rarity within its group: a Leather Armor (2) twice as often as a Quilted Armor (1)', () => {
    const bodies = (itemLevel: number, difficulty: Difficulty, n: number) => {
      const counts: Record<string, number> = {};
      for (let i = 0; i < n; i++) {
        seedRandom(i + 330);
        const item = rollItem(30, 0, { minRarity: 'magic', difficulty, itemLevel });
        if (item.type === 'body' && item.rarity !== 'unique') counts[item.base] = (counts[item.base] ?? 0) + 1;
      }
      return counts;
    };
    // Both are armo3's (qlvl 1 and 3), which Act 1 Equip A alone picks from. Hell's top spreads its body armour over
    // too many bases (HOR-259) to measure two of its lowest this way.
    const first = bodies(1, 'normal', 12000);
    const ratio = first['Leather Armor'] / first['Quilted Armor'];
    expect(ratio).toBeGreaterThan(1.6);
    expect(ratio).toBeLessThan(2.5);
    // Hell's top reaches Archon Plate (84) among every tier's body armour.
    const top = bodies(85, 'hell', 20000);
    expect(top['Archon Plate']).toBeGreaterThan(0);
    expect(Object.keys(top).length).toBeGreaterThanOrEqual(12);
  }, 60_000);

  // HOR-866's Sacred Armor (qlvl 85) is now the highest body armour, above Archon Plate (84) and Kraken Shell (81).
  test("Charsi's stock and carried gear keep HOR-220's pick: a body armour at Hell's top is a Sacred Armor or an Archon Plate", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      seedRandom(i + 1);
      const item = rollItem(30, 0, { minRarity: 'magic', difficulty: 'hell', itemLevel: 85, bestBases: true });
      if (item.type === 'body' && item.rarity !== 'unique') seen.add(item.base);
    }
    expect([...seen].sort()).toEqual(['Archon Plate', 'Sacred Armor']);
    seedRandom(330);
    const stock = rollStock('barbarian', 30, 'hell').filter(gear);
    expect(stock.every((item) => base(item).tier === 2), stock.map((item) => item.base).join(', ')).toBe(true);
  });

  test('HOR-330: the affix level steps up with the difficulty, as D2\'s does: elite bases no longer halve Hell\'s back', () => {
    seedRandom(330);
    const cells = [...measure(1200, ['normal'], ['plain'], [4]), ...measure(1200, ['nightmare'], ['plain'], [0, 4]), ...measure(1200, ['hell'], ['plain'], [0])];
    const [normal5, nightmare1, nightmare5, hell1] = cells.map((c) => c.alvl);
    // About 29, 32, 57 and 61 (23, 24, 42 and 45 with a kind's two highest bases).
    expect(nightmare1).toBeGreaterThan(normal5 + 2);
    expect(nightmare5).toBeGreaterThan(nightmare1 + 15);
    expect(hell1).toBeGreaterThan(nightmare5 + 2);
    expect(hell1).toBeGreaterThan(55);
  }, 120_000);

  test("a sword at item level 24 and at 36: any up to the cap, Nightmare's first exceptional ones among them", () => {
    const swords = (itemLevel: number) => {
      const out: string[] = [];
      for (let i = 0; i < 3000; i++) {
        seedRandom(i + 1);
        const item = rollItem(0, 0, { minRarity: 'magic', itemLevel, cls: 'barbarian' });
        if (base(item).kind === 'sword' && item.rarity !== 'unique') out.push(item.base);
      }
      return out;
    };
    // Normal's Bloody Foothills (24, cap 30): up to the Gladius (30); the Great Sword (33) is past it.
    const normal = swords(24);
    expect(Math.max(...normal.map((name) => BASES.get(name)!.qlvl))).toBeLessThanOrEqual(30);
    expect(normal).toContain('Short Sword');
    // Nightmare's Blood Moor (36, cap 39): past Normal's cap (the Espandon and Dimensional Blade are 37), and more of the
    // exceptional tier.
    const nightmare = swords(36);
    const qlvls = nightmare.map((name) => BASES.get(name)!.qlvl);
    expect(Math.max(...qlvls)).toBeGreaterThan(30);
    expect(Math.max(...qlvls)).toBeLessThanOrEqual(39);
    const exceptional = (list: string[]) => list.filter((name) => BASES.get(name)!.tier === 1).length / list.length;
    expect(exceptional(nightmare)).toBeGreaterThan(exceptional(normal));
  });

  test("act bosses drop from their difficulty's treasure class: Baal's Normal bases stop at 42, Andariel's Nightmare ones at 45", () => {
    expect([0, 1, 2, 3, 4].map((act) => actBossTreasureLevel(act, 'nightmare'))).toEqual([44, 50, 56, 62, 68]);
    for (const [act, difficulty, cap] of [[4, 'normal', 42], [0, 'nightmare', 45], [4, 'hell', 87]] as const) {
      expect(baseCap(actBossTreasureLevel(act, difficulty))).toBe(cap);
      for (let i = 0; i < 600; i++) {
        seedRandom(i + 1);
        const options = { minRarity: 'rare' as const, uniqueBoost: 40, itemLevel: actBossItemLevel(act, difficulty), treasureLevel: actBossTreasureLevel(act, difficulty) };
        const item = rollItem(30, 0, options);
        if (gear(item)) expect(base(item).qlvl, `${item.name}, ${item.base}`).toBeLessThanOrEqual(cap);
        // A unique on a base beyond its treasure class never comes: Que-Hegan's Wisdom is a Mage Plate (qlvl 60).
        if (difficulty === 'normal') expect(item.name).not.toBe("Que-Hegan's Wisdom");
      }
    }
  });

  test("a gamble offers normal bases a gamble's item level reaches, 4 over the class's level at most, upgraded no further (HOR-5561)", () => {
    for (const clvl of [20, 43, 85]) {
      seedRandom(clvl);
      for (const item of gambleOffer(0, clvl, 'paladin', 12)) {
        const from = base({ ...item, base: item.gambleRoll!.from });
        expect(from.qlvl, from.name).toBeLessThanOrEqual(clvl + 4);
        expect(from.tier, from.name).toBe(0);
        expect(base(item).qlvl, item.base).toBeLessThanOrEqual(item.gambleRoll!.ilvl);
      }
    }
  });
});

describe("this game's own affixes by item level, D2's by affix level", () => {
  const names = (minute: number, ilvl: number, base = 'Broad Sword', cls: ClassName = 'barbarian') => {
    const out = new Set<string>();
    for (let i = 0; i < 1500; i++) {
      seedRandom(i + 1);
      out.add(rollBase(base, 'magic', minute, ilvl, cls).name);
    }
    return [...out].join('|');
  };

  test("+3 to a class's tree from Normal's 22nd minute, item level 32: on Normal as before, and on Nightmare's first drops", () => {
    // The Barbarian's Master's (+3 Combat Skills) is this game's own, by the item level its minute has.
    const combat = (minute: number, ilvl: number) => {
      const out = new Set<number>();
      for (let i = 0; i < 1500; i++) {
        seedRandom(i + 1);
        for (const mod of rollBase('Broad Sword', 'magic', minute, ilvl, 'barbarian').mods) if (mod.stat === treeStat('barbarian', 1)) out.add(mod.value);
      }
      return Math.max(0, ...out);
    };
    expect(combat(21, 30)).toBe(2);
    expect(combat(22, 32)).toBe(3);
    expect(combat(6, 36)).toBe(3);
  });

  test("HOR-232: King's is D2's (magicprefix.txt group 111, level 56), from affix level 56 whatever the minute", () => {
    // A Short Sword (qlvl 1): its affix level is its item level. Not at 55, even in a run's last minute; at 56, even in
    // its first.
    expect(names(30, 55, 'Short Sword')).not.toMatch(/King's Short/);
    expect(names(0, 56, 'Short Sword')).toMatch(/King's Short/);
  });
});

/**
 * A ladder of the acts the bar compares: Normal's last, Nightmare's first and last, Hell's first. Its kills' drops are
 * at least `floor` (measure).
 */
function ladder(n: number, floor: ItemRarity = 'magic'): Cell[] {
  const kills = SOURCES.filter((s) => s !== 'gamble' && s !== 'charsi');
  return [
    ...measure(n, ['normal'], kills, [4], floor),
    ...measure(n, ['nightmare'], kills, [0, 4], floor),
    ...measure(n, ['hell'], kills, [0], floor),
  ];
}

/** Each slot's mean worth over the seeds' ladders, by difficulty and act; NaN for a slot one of them dropped none of. */
function slotMeans(ladders: Cell[][], rarity: string, difficulty: Difficulty, act: number) {
  return SLOTS.map((slot) => mean(ladders.map((cells) => mixScore(cells, difficulty, act, slot, rarity) ?? NaN)));
}

/** The slots both sides have, and each side's mean over them. */
function common(lower: number[], higher: number[]) {
  const both = SLOTS.flatMap((_, i) => (Number.isNaN(lower[i]) || Number.isNaN(higher[i]) ? [] : [i]));
  return { both, lower: mean(both.map((i) => lower[i])), higher: mean(both.map((i) => higher[i])) };
}

// HOR-9283: the bar's samples are seeded, so its means are the same on every run. The ladder drew a drop's second in the
// act, an act boss's treasure class and Charsi's and Gheed's picks from Math.random, which seedRandom doesn't answer for:
// Hell I's rare body armour came out 0.03 under Nightmare V's in one full run (40.92 to 40.95) and over it in the next.
test("HOR-9283: one seed rolls one ladder, every source's", () => {
  const roll = () => {
    seedRandom(220);
    return measure(60, ['nightmare'], SOURCES, [4], 'magic').map((cell) => cell.scores);
  };
  expect(roll()).toEqual(roll());
});

describe('the bar: a drop of a harder difficulty beats one of the act before it, slot for slot', () => {
  // 4,000 items a cell on each of eight seeds (four before HOR-973; HOR-258): with D2's affix rows on armour and
  // jewellery a slot's step is a point or two (they go by D2's affix level, which an elite base halves), so one seed's
  // sample, whose act means move by 3 or so for weapons, can't tell one apart from the noise. Hell I's magic weapons
  // over Nightmare V's are 1.8 ± 0.5 over sixteen seeds: four seeds' mean was within two of its noise of nothing.
  //
  // The rares are rolled as rares (each kill's drop at least rare, four seeds): since HOR-973 a drop's quality goes by
  // its base (items.ts rollQuality, D2's itemratio.txt), and a field's rare is 1 drop in 15 to 25 where every act
  // boss's is rare or better. So an act's own rares weigh mostly its boss's: Normal V's are mostly Baal's (item level
  // 60 and up), and beat Nightmare I's by up to 2 points a slot (sixteen seeds), as Baal's beat its field in D2. The bar
  // is each difficulty's step in bases and affixes, which a rare on every base shows.
  let ladders: Cell[][] = [];
  let rareLadders: Cell[][] = [];
  // Whichever test runs first plays all sixteen ladders: 217 s on one of GitHub's small machines, 333 s on a slow one.
  const ladderOf = (rarity: string) => {
    if (ladders.length === 0) {
      ladders = [220, 221, 222, 223, 224, 225, 226, 227].map((seed) => {
        seedRandom(seed);
        return ladder(4000);
      });
      rareLadders = [220, 221, 222, 223, 224, 225, 226, 227].map((seed) => {
        seedRandom(seed);
        return ladder(4000, 'rare');
      });
    }
    return rarity === 'rare' ? rareLadders : ladders;
  };

  test("Nightmare's Act I over Normal's Act V (Baal's drops in it)", () => {
    for (const rarity of ['magic', 'rare']) {
      const [normal5, nightmare1] = [slotMeans(ladderOf(rarity), rarity, 'normal', 4), slotMeans(ladderOf(rarity), rarity, 'nightmare', 0)];
      // Weapons and body armour step up: their bases do.
      for (const slot of ['weapon', 'body'] as const) {
        const i = SLOTS.indexOf(slot);
        expect(nightmare1[i], `${rarity} ${slot}: Normal V ${normal5[i]}`).toBeGreaterThan(normal5[i]);
      }
      // Every slot, within the sampling's noise, and on the whole clearly.
      const { both, lower, higher } = common(normal5, nightmare1);
      for (const i of both) expect(nightmare1[i], `${rarity} ${SLOTS[i]}: Normal V ${normal5[i]}`).toBeGreaterThan(normal5[i] - 1.5);
      // 2% (3% before HOR-232 and HOR-258): affixes go by D2's affix level, which since HOR-330 (bases down D2's Equip
      // chain) steps from about 29 to 32; the bases step a little (exceptional 7% of Normal V's, 8% of Nightmare I's).
      expect(higher, rarity).toBeGreaterThan(lower * 1.02);
    }
  }, 600_000);

  test("HOR-258: Hell's Act I over Nightmare's Act V, every slot: helms, gloves, belts, boots, rings and amulets too", () => {
    for (const rarity of ['magic', 'rare']) {
      const [nightmare5, hell1] = [slotMeans(ladderOf(rarity), rarity, 'nightmare', 4), slotMeans(ladderOf(rarity), rarity, 'hell', 0)];
      for (const slot of ['weapon', 'body'] as const) {
        const i = SLOTS.indexOf(slot);
        expect(hell1[i], `${rarity} ${slot}: Nightmare V ${nightmare5[i]}`).toBeGreaterThan(nightmare5[i]);
      }
      // Every other slot up, or level within the noise: the affix level steps from about 57 to 61 (HOR-330), where D2's
      // tables add little, and the bases a little (elite 1% of Nightmare V's, 2% of Hell I's). 1% on the whole: over
      // eight seeds the step is about 3% for magic and 1.5% for rare since HOR-866's lines (3.8% and 1.8% before), as
      // Hell I's weapons, half of them normal bases, now spread over all of D2's lines.
      const { both, lower, higher } = common(nightmare5, hell1);
      expect(both.length).toBe(SLOTS.length);
      for (const i of both) expect(hell1[i], `${rarity} ${SLOTS[i]}: Nightmare V ${nightmare5[i]}`).toBeGreaterThan(nightmare5[i] - 1);
      expect(higher, rarity).toBeGreaterThan(lower * 1.01);
    }
  }, 600_000);

  test.skipIf(!process.env.LOOT_LADDER)('prints the ladder', () => {
    const tables = 'public/d2/itemstats.json';
    if (existsSync(tables)) useItemStats(JSON.parse(new TextDecoder().decode(readFileSync(tables))));
    seedRandom(220);
    const cells = measure(Math.max(100, Number(process.env.LOOT_LADDER) || 0));
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const f = (x: number | null | undefined) => (x === null || x === undefined ? '-' : x.toFixed(0));
    const lines = ['| Difficulty, act | Source | ilvl | affix lvl | base qlvl | normal / exc / elite | rare | unique | magic | rare | unique |', '|---|---|---|---|---|---|---|---|---|---|---|'];
    // A cell's worth averages the nine item types.
    const slotMean = (c: Cell, r: string) => {
      const v = SLOTS.map((s) => c.scores[`${s}/${r}`]).filter((s) => s && s.n >= 10);
      return v.length ? mean(v.map((s) => s!.mean)) : null;
    };
    for (const c of cells) {
      const name = `${{ normal: 'N', nightmare: 'NM', hell: 'H' }[c.difficulty]} ${['I', 'II', 'III', 'IV', 'V'][c.act]}`;
      const tiers = c.tiers.map((t) => Math.round(t * 100)).join(' / ');
      lines.push(`| ${name} | ${c.source} | ${f(c.ilvl)} | ${f(c.alvl)} | ${f(c.qlvl)} | ${tiers} | ${pct(c.rarity.rare ?? 0)} | ${((c.rarity.unique ?? 0) * 100).toFixed(1)}% | ${f(slotMean(c, 'magic'))} | ${f(slotMean(c, 'rare'))} | ${f(slotMean(c, 'unique'))} |`);
    }
    lines.push('', '| Slot, rarity | N V | NM I | NM V | H I | H V |', '|---|---|---|---|---|---|');
    for (const rarity of ['magic', 'rare', 'unique']) {
      for (const slot of SLOTS) {
        const at = (d: Difficulty, a: number) => f(mixScore(cells, d, a, slot, rarity));
        lines.push(`| ${slot}, ${rarity} | ${at('normal', 4)} | ${at('nightmare', 0)} | ${at('nightmare', 4)} | ${at('hell', 0)} | ${at('hell', 4)} |`);
      }
    }
    console.log(lines.join('\n'));
  }, 900_000);
});
