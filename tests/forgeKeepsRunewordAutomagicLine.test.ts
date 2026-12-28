// HOR-6669: a runeword on an Amazon bow (Faith on a Grand Matron Bow) carries the bow's automagic "+N to Bow and
// Crossbow Skills". A temper on it raised the mod past its automagic.txt row's top, no row fit any more, and the line
// went from the item's box: a player saw the bow's own skill line vanish after tempering it, though the hero kept it.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { itemTemperLines, temperedItem } from '../src/game/forge.ts';
import { anvilView, itemTempersOn } from '../src/game/forgeView.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, makeRuneword, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe.skipIf(!tables)("a tempered runeword's automagic line stays in its box (HOR-6669)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  const faith = () => {
    const rw = makeRuneword(RUNEWORDS.find((r) => r.name === 'Faith')!, 'Grand Matron Bow', false, 90, 90);
    const at = rw.mods.findIndex((mod) => mod.auto && mod.stat === 'skilltab0');
    return { rw, rolled: rw.mods[at].value };
  };

  test("Faith's Bow and Crossbow Skills tempered three times reads 3 more in its box", () => {
    const { rw, rolled } = faith();
    const temper = itemTemperLines(rw).find((l) => l.key.startsWith('m'))!;
    const tempered: Item = { ...rw, forge: { t: { [temper.key]: 3 } } };
    expect(temperedItem(tempered).mods.find((mod) => mod.auto)!.value).toBe(rolled + 3);
    const line = describeItem(tempered, 'amazon', 99).lines.find((l) => l.text === `+${rolled + 3} to Bow and Crossbow Skills (Amazon Only)`);
    expect(line).toBeDefined();
    expect(itemTempersOn(tempered, 'amazon', 99)(line!)).toBe(3);
  });

  test('untempered, its line reads as rolled', () => {
    const { rw, rolled } = faith();
    expect(describeItem(rw, 'amazon', 99).lines.map((l) => l.text)).toContain(`+${rolled} to Bow and Crossbow Skills (Amazon Only)`);
  });
});

// HOR-6788 (the owner, 8 Nov): the four resistances of one all-resistances roll are one temper line. A temper raises all
// four, and the box reads one line, D2's "All Resistances +N"; a temper held on one of them before (HOR-6669's keys)
// counts on the whole, the item's stored Forge state as it was.
describe.skipIf(!tables)("a tempered auric shield's all-resistances automagic stays one line (HOR-6669, HOR-6788)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  const RESISTS = ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'] as const;
  // Spirit on a Sacred Targe, its all-resistances automagic as rolled at 28, on automagic.txt's 16-30 row: a temper adds
  // 6, so one stays in the row and six go past its top.
  const spirit = (): Item => {
    const made = makeRuneword(RUNEWORDS.find((r) => r.name === 'Spirit')!, 'Sacred Targe', false, 90, 90);
    return { ...made, mods: [...made.mods.filter((mod) => !mod.auto), ...RESISTS.map((stat) => ({ stat, value: 28, auto: true as const }))] };
  };
  const autoKey = (item: Item, stat: string) => `m${item.mods.filter((mod) => mod.auto || mod.staff).findIndex((mod) => mod.stat === stat)}`;

  test('its four resistances are one temper line, one lit line on the anvil holding all their tempers', () => {
    const item = spirit();
    const lines = itemTemperLines(item).filter((l) => l.key.startsWith('m'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ key: autoKey(item, 'fireResist'), kind: 'amount' });
    expect(lines[0].at).toHaveLength(4);
    // On the anvil: one line for the four (it listed them one by one, the first alone lit), an old temper on Cold folded in.
    const view = anvilView({ ...item, forge: { t: { [autoKey(item, 'coldResist')]: 2 } } }, 5, 'paladin', 99);
    // Its D2 stats' lines are keyed s; past them, the automagic's: one.
    expect(view.lines.filter((l) => !l.key?.startsWith('s'))).toEqual([{ text: 'All Resistances +50', lit: true, held: 2, key: lines[0].key }]);
  });

  for (const stat of RESISTS) {
    for (const n of [1, 6]) {
      test(`${n} temper${n > 1 ? 's' : ''} held on its ${stat} raise all four to ${28 + 11 * n}, each line what the hero gets`, () => {
        const item = spirit();
        const tempered: Item = { ...item, forge: { t: { [autoKey(item, stat)]: n } } };
        const mods = temperedItem(tempered).mods.filter((mod) => mod.auto);
        expect(mods.map((mod) => mod.value)).toEqual([28 + 11 * n, 28 + 11 * n, 28 + 11 * n, 28 + 11 * n]);
        // Its box sums each resistance with Spirit's own (+35 Cold, Lightning, Poison): each line what the hero gets.
        const lines = describeItem(tempered, 'paladin', 99).lines.map((l) => l.text);
        const all = temperedItem(tempered).mods;
        for (const [s, name] of [['fireResist', 'Fire'], ['coldResist', 'Cold'], ['lightningResist', 'Lightning'], ['poisonResist', 'Poison']]) {
          expect(lines).toContain(`${name} Resist +${all.filter((mod) => mod.stat === s).reduce((sum, mod) => sum + mod.value, 0)}%`);
        }
      });
    }
  }
});

describe.skipIf(!tables)("a tempered voodoo head's poison automagic keeps its own length (HOR-6669)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  // Sanctuary on a Bloodlord Skull with its head's poison as automagic.txt's 64-128 row rolls it, 100 frames (4 s): a
  // temper raises the dose past the length-100 rows' tops, the box falls back to the first row of its stats (8-24 over
  // 75 frames), and its line must still say the 100 frames its poisonMinDamage mod carries, as the hero gets.
  for (const n of [0, 3]) {
    test(`its poison tempered ${n} times reads over 4 seconds`, () => {
      const made = makeRuneword(RUNEWORDS.find((r) => r.name === 'Sanctuary')!, 'Bloodlord Skull', false, 90, 90);
      const auto = [{ stat: 'poisonMinDamage', value: 64, length: 100, auto: true }, { stat: 'poisonMaxDamage', value: 128, auto: true }] as Item['mods'];
      const sanctuary: Item = { ...made, mods: [...made.mods.filter((mod) => !mod.auto), ...auto] };
      const temper = itemTemperLines(sanctuary).find((l) => l.key.startsWith('m') && l.kind === 'amount')!;
      const tempered: Item = n ? { ...sanctuary, forge: { t: { [temper.key]: n } } } : sanctuary;
      const mods = temperedItem(tempered).mods.filter((mod) => mod.auto);
      const [lo, hi] = ['poisonMinDamage', 'poisonMaxDamage'].map((stat) => Math.round((mods.find((mod) => mod.stat === stat)!.value * 100) / 256));
      if (n) expect(mods.find((mod) => mod.stat === 'poisonMinDamage')!.value).toBeGreaterThan(64);
      const lines = describeItem(tempered, 'necromancer', 99).lines.map((l) => l.text);
      // D2's string: "Adds 40-80 poison damage over 4 seconds" (its case is the tables').
      const line = lines.find((text) => /poison damage over/i.test(text));
      expect(line?.match(/(\d+)-(\d+) poison damage over (\d+) seconds/i)?.slice(1).map(Number)).toEqual([lo, hi, 4]);
    });
  }
});
