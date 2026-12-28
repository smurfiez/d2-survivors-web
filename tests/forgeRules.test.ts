// HOR-6256: Charsi's Forge's rules (leaderboard/forge.ts) and the game's items with their tempers on (game/forge.ts):
// which lines a temper raises and by how much, its chance, the Hellforge, and every unique's, set item's and runeword's
// lines against the game's own reading of D2's stats (itemStats.ts statMods), where the checkout has the tables.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  AMOUNT_STATS, cappedTempers, cleaned, forgeTry, MOST_ON_A_LINE, TEMPER_MOST, temperCap, upgradeCost, readForge, hellforged, hellforgeOpen, hellforgeOutcome, packedTemperLines, raisedLine, temperChance, temperDraw, temperLines,
  temperedList, withTemper, type ForgeState, type RawLine,
} from '../src/leaderboard/forge.ts';
import { forgeable, itemTemperLines, temperedItem } from '../src/game/forge.ts';
import { statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, gearTotals, itemNeeds, makeRuneword, mostSockets, rollBase, requiredLevel, upgradedBase, withUpgrade, readItem, makeSetItem, makeUnique, runewordBaseNames, uniqueList, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { rollsBetter } from '../src/game/uniquesTab.ts';
import { packItem, readPacked, unpackItem } from '../src/leaderboard/pack.ts';
import { rollFault, type ItemTables } from '../src/leaderboard/rolls.ts';
import { BASE_CHAINS } from '../src/leaderboard/baseChains.ts';
import { SET_ITEMS } from '../src/game/setList.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe("a temper's chance", () => {
  test('is all for the first, then 1 in (1 + n/4): 80% at 1, 50% at 4, a third at 8, 20% at 16, 10% at 36', () => {
    expect([0, 1, 4, 8, 16, 36].map(temperChance)).toEqual([1, 0.8, 0.5, 1 / 3, 0.2, 0.1]);
    expect(temperChance(1000)).toBeGreaterThan(0);
  });

  test('a draw under the chance takes, and the pick names a line, each alike', () => {
    const lines = temperLines([{ stat: 'strength', value: 10 }, { stat: 'dexterity', value: 10 }], true);
    expect(temperDraw(lines, 4, 0.49, 0)?.key).toBe('s0');
    expect(temperDraw(lines, 4, 0.5, 0)).toBeNull();
    expect(temperDraw(lines, 0, 0.99, 0.99)?.key).toBe('s1');
    expect(temperDraw([], 0, 0, 0)).toBeNull();
  });
});

describe('the Hellforge', () => {
  test('bricks under 30% and makes god tier past it, nothing between (the owner, 5 Nov; 30% since HOR-7514, 9 Nov)', () => {
    expect([0, 0.19, 0.29, 0.3, 0.84, 0.99].map(hellforgeOutcome)).toEqual(['brick', 'brick', 'brick', 'god', 'god', 'god']);
  });

  test('takes a 5-line item from 10 tempers, its cap (HOR-7782), a god tier once (HOR-6667, HOR-9015), and leaves it open to the rest of the Forge whatever it does', () => {
    const nine: ForgeState = { t: { s0: 5, s1: 4 } };
    expect(hellforgeOpen(nine, 5)).toBe(false);
    const ten = withTemper(nine, 's1');
    expect(hellforgeOpen(ten, 5)).toBe(true);
    expect(hellforged(ten, 'brick')).toEqual({ hf: 1 });
    expect(hellforged({ ...ten, up: 1 }, 'brick')).toEqual({ up: 1, hf: 1 });
    expect(hellforged(ten, 'god')).toEqual({ t: { s0: 10, s1: 10 }, hf: 1, g: 1 });
    // Never past what a save or a record holds: the item would no longer read.
    expect(hellforged({ t: { s0: 60_000, s1: 3 } }, 'god')).toEqual({ t: { s0: MOST_ON_A_LINE, s1: 6 }, hf: 1, g: 1 });
    expect(withTemper({ t: { s0: MOST_ON_A_LINE } }, 's0')).toEqual({ t: { s0: MOST_ON_A_LINE } });
    // A god tier: not again while it holds its doubling (till a Clean, HOR-9247). A brick tempered back to its cap: again (HOR-9015).
    expect(hellforgeOpen(hellforged(ten, 'god'), 5)).toBe(false);
    expect(hellforgeOpen({ t: { s0: 10 }, hf: 1 }, 5)).toBe(true);
    // Clean takes the Hellforge's mark off with the tempers (HOR-9247; it kept it until then); a save and a record hold it.
    expect(cleaned({ t: { s0: 20 }, hf: 1 })).toEqual({});
    expect(readForge({ t: { s0: 20 }, hf: 1 })).toEqual({ t: { s0: 20 }, hf: 1 });
    expect(readForge({ hf: 2 })).toBeNull();
    expect(readForge({ hf: true })).toBeNull();
  });

  test('Clean takes the tempers off and keeps the upgrade', () => {
    expect(cleaned({ t: { s0: 3 }, up: 1 })).toEqual({ up: 1 });
  });
});

describe('a try at the Forge (forgeTry)', () => {
  // Five lines: the item's cap is 10 (HOR-7782's temperCap; tests/forgeLineCap.test.ts holds the rest).
  const lines = temperLines(['strength', 'dexterity', 'maxhp', 'fireresist', 'item_magicbonus'].map((stat, i) => ({ stat, value: 10 + i })), true);
  const draws = (take: number, pick = 0, fate = 0) => ({ take, pick, fate });

  test('a temper takes under its chance on the line it picks, and misses over it, the essence spent either way', () => {
    expect(lines).toHaveLength(5);
    expect(forgeTry('temper', lines, undefined, draws(0.99, 0.3))).toEqual({ outcome: 'took', line: 's1', forge: { t: { s1: 1 } } });
    expect(forgeTry('temper', lines, { t: { s0: 4 } }, draws(0.5))).toEqual({ outcome: 'missed', forge: { t: { s0: 4 } } });
    expect(forgeTry('temper', [], undefined, draws(0))).toEqual({ refused: 'no_lines' });
  });

  test('Clean takes them off, the Hellforge waits for 10, and an item stays open after it', () => {
    expect(forgeTry('clean', lines, { t: { s0: 2 } }, draws(0))).toEqual({ outcome: 'cleaned', forge: {} });
    expect(forgeTry('clean', lines, undefined, draws(0))).toEqual({ refused: 'nothing' });
    expect(forgeTry('hellforge', lines, { t: { s0: 9 } }, draws(0))).toEqual({ refused: 'not_yet' });
    expect(forgeTry('hellforge', lines, { t: { s0: 10 } }, draws(0, 0, 0.9))).toEqual({ outcome: 'god', forge: { t: { s0: 20 }, hf: 1, g: 1 } });
    expect(forgeTry('hellforge', lines, { t: { s0: 10 } }, draws(0, 0, 0.1))).toEqual({ outcome: 'brick', forge: { hf: 1 } });
    // A god tier once an item (the owner, 5 Nov): a second is refused, nothing spent. A brick tempered back up goes
    // again; under its cap it waits for it (HOR-9015, the owner, 3 Dec).
    expect(forgeTry('hellforge', lines, { t: { s0: 20 }, hf: 1 }, draws(0, 0, 0.9))).toEqual({ refused: 'used' });
    expect(forgeTry('hellforge', lines, { t: { s0: 10 }, hf: 1 }, draws(0, 0, 0.9))).toEqual({ outcome: 'god', forge: { t: { s0: 20 }, hf: 1, g: 1 } });
    // The god tier's mark closes it, whatever it holds (HOR-9015): Clean takes the mark off since HOR-9247, and a save
    // from before has it taken off as it comes up to version 25.
    expect(forgeTry('hellforge', lines, { t: { s0: 10 }, hf: 1, g: 1 }, draws(0, 0, 0.9))).toEqual({ refused: 'used' });
    expect(forgeTry('hellforge', lines, { hf: 1 }, draws(0, 0, 0.9))).toEqual({ refused: 'not_yet' });
  });

  test('Temper stops at 10 tempers on a 5-line item (HOR-6667, HOR-7782): past them only the Hellforge raises it, and a clean or a brick opens it again', () => {
    expect(TEMPER_MOST).toBe(10);
    expect(temperCap(lines.length)).toBe(TEMPER_MOST);
    expect(forgeTry('temper', lines, { t: { s0: 9 } }, draws(0, 0))).toMatchObject({ outcome: 'took', forge: { t: { s0: 10 } } });
    expect(forgeTry('temper', lines, { t: { s0: 6, s1: 4 } }, draws(0, 0))).toEqual({ refused: 'full' });
    expect(forgeTry('temper', lines, { t: { s0: 20 }, hf: 1 }, draws(0, 0))).toEqual({ refused: 'full' });
    expect(forgeTry('temper', lines, {}, draws(0, 0))).toMatchObject({ outcome: 'took' });
    // After a brick: back to 100%, up to 10 again, its Hellforge's mark kept.
    expect(forgeTry('temper', lines, { hf: 1 }, draws(0.99, 0))).toEqual({ outcome: 'took', line: 's0', forge: { hf: 1, t: { s0: 1 } } });
    expect(forgeTry('temper', lines, { t: { s0: 10 }, hf: 1 }, draws(0, 0))).toEqual({ refused: 'full' });
    // The most any item reaches now: 10 tempered, doubled once.
    let most: ForgeState = {};
    for (let k = 0; k < 10; k++) most = (forgeTry('temper', lines, most, draws(0, 0)) as { forge: ForgeState }).forge;
    most = (forgeTry('hellforge', lines, most, draws(0, 0, 0.9)) as { forge: ForgeState }).forge;
    expect(most).toEqual({ t: { s0: 20 }, hf: 1, g: 1 });
    for (const act of ['temper', 'hellforge'] as const) expect(forgeTry(act, lines, most, draws(0, 0, 0.9))).toHaveProperty('refused');
    expect(cappedTempers(most)).toBeNull();
  });
});

describe('an item tempered past 10 before the cap (HOR-6667, cappedTempers)', () => {
  const sum = (f: ForgeState) => Object.values(f.t ?? {}).reduce((a, b) => a + b, 0);

  test('one the rules reach is left as it is: 10 or fewer, or 20 with its Hellforge used', () => {
    expect(cappedTempers(undefined)).toBeNull();
    expect(cappedTempers({})).toBeNull();
    expect(cappedTempers({ t: { s0: 6, s1: 4 } })).toBeNull();
    expect(cappedTempers({ t: { s0: 6, s1: 4 }, up: 2 })).toBeNull();
    expect(cappedTempers({ t: { s0: 12, s1: 8 }, hf: 1 })).toBeNull();
    expect(cappedTempers({ hf: 1 })).toBeNull();
  });

  test('past 10 and under 20 it keeps 10, each line its share; its Hellforge still to use', () => {
    // 12 and 6: 6.67 and 3.33, the larger remainder rounds up.
    expect(cappedTempers({ t: { s0: 12, m1: 6 } })).toEqual({ t: { s0: 7, m1: 3 } });
    expect(cappedTempers({ t: { s0: 15 } })).toEqual({ t: { s0: 10 } });
    expect(cappedTempers({ t: { s0: 11 } })).toEqual({ t: { s0: 10 } });
    // Its upgrade and its head's place stay; a line whose share rounds to nothing goes.
    // 15, 1, 1, 1: 8.33 and 0.56 each, the two first 0.56s round up, the last goes.
    expect(cappedTempers({ t: { s0: 15, s1: 1, s2: 1, s3: 1 }, up: 1 })).toEqual({ t: { s0: 8, s1: 1, s2: 1 }, up: 1 });
    // Remainders alike: the line holding more, then the key.
    expect(cappedTempers({ t: { m0: 5, s1: 5, s2: 5 } })).toEqual({ t: { m0: 4, s1: 3, s2: 3 } });
  });

  test('20 or more keeps 20, as one god tier gives, its Hellforge counted used', () => {
    // A god tier from 10, then tempered on (old rules): 24, back to 20.
    expect(cappedTempers({ t: { s0: 14, s1: 10 } })).toEqual({ t: { s0: 12, s1: 8 }, hf: 1 });
    // Exactly 20 from Temper alone, and 40 or 80 from god tiers: 20, used.
    expect(cappedTempers({ t: { s0: 20 } })).toEqual({ t: { s0: 20 }, hf: 1 });
    expect(cappedTempers({ t: { s0: 24, s1: 16 } })).toEqual({ t: { s0: 12, s1: 8 }, hf: 1 });
    expect(cappedTempers({ t: { s0: 64, s1: 16 }, up: 2 })).toEqual({ t: { s0: 16, s1: 4 }, up: 2, hf: 1 });
    // A record at the per-line ceiling still trims.
    expect(cappedTempers({ t: { s0: MOST_ON_A_LINE, s1: 3 } })).toEqual({ t: { s0: 20 }, hf: 1 });
  });

  test('any state comes out one the rules reach, holding no more than it did, and is never trimmed twice', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 5000; k++) {
      const t: Record<string, number> = {};
      const lines = 1 + Math.floor(random() * 6);
      for (let i = 0; i < lines; i++) t[`${random() < 0.5 ? 's' : 'm'}${i}`] = 1 + Math.floor(random() * (random() < 0.2 ? 500 : 30));
      const before: ForgeState = { t, ...(random() < 0.3 && { up: 1 }) };
      const after = cappedTempers(before);
      if (!after) {
        expect(sum(before)).toBeLessThanOrEqual(TEMPER_MOST);
        continue;
      }
      expect(cappedTempers(after)).toBeNull();
      expect(readForge(after)).toEqual(after);
      expect(sum(after)).toBe(sum(before) >= 2 * TEMPER_MOST ? 2 * TEMPER_MOST : TEMPER_MOST);
      expect(!!after.hf).toBe(sum(before) >= 2 * TEMPER_MOST);
      expect(after.up).toBe(before.up);
      for (const [key, n] of Object.entries(after.t!)) {
        expect(n).toBeGreaterThan(0);
        expect(n).toBeLessThanOrEqual(t[key]);
      }
    }
  });
});

describe('Upgrade (HOR-6256)', () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  test('climbs a weapon or armour up its chain, 3 essences to exceptional and 6 to elite, every temper kept', () => {
    expect(upgradeCost('Cap', undefined, 'magic')).toBe(3);
    expect(upgradeCost('Cap', { up: 1 }, 'rare')).toBe(6);
    expect(upgradeCost('Cap', { up: 2 }, 'magic')).toBeNull();
    expect(upgradeCost('War Hat', undefined, 'runeword')).toBe(6);
    expect(upgradeCost('Shako', undefined, 'rare')).toBeNull();
    // A unique or a set item keeps its base (a normal one too, which the game never drops) (the owner, 5 Nov: "not unique and sets, as those are predefined").
    for (const kept of ['normal', 'unique', 'set'] as const) expect(upgradeCost('Cap', undefined, kept), kept).toBeNull();
    for (const none of ['Ring', 'Amulet', 'Grand Charm', 'Jewel', 'Wirt\'s Leg']) expect(upgradeCost(none, undefined, 'rare'), none).toBeNull();
    const draws = { take: 0, pick: 0, fate: 0 };
    expect(forgeTry('upgrade', [], { t: { s0: 4 }, h: '0123456789abcdef' }, draws, 'Cap', 'unique')).toEqual({ refused: 'no_upgrade' });
    expect(forgeTry('upgrade', [], { t: { s0: 4 }, h: '0123456789abcdef' }, draws, 'Cap', 'rare')).toEqual({ outcome: 'upgraded', forge: { t: { s0: 4 }, h: '0123456789abcdef', up: 1 } });
    expect(forgeTry('upgrade', [], { up: 1 }, draws, 'Cap', 'magic')).toEqual({ outcome: 'upgraded', forge: { up: 2 } });
    expect(forgeTry('upgrade', [], { up: 2 }, draws, 'Cap', 'magic')).toEqual({ refused: 'no_upgrade' });
    expect(forgeTry('upgrade', [], undefined, draws, 'Ring', 'rare')).toEqual({ refused: 'no_upgrade' });
  });

  test.skipIf(!tables)("an upgraded item is read on its new base: its name, defense and own mod; its roll as it dropped", () => {
    const bonnet = makeUnique({ name: "Biggin's Bonnet", base: 'Cap' }, 30, 30);
    const up = withUpgrade({ ...bonnet, forge: { up: 2 } });
    expect(up.base).toBe('Shako');
    expect(bonnet.base).toBe('Cap');
    expect(up.defense!).toBeGreaterThan(bonnet.defense! * 3);
    expect(describeItem({ ...bonnet, forge: { up: 2 } }).base).toBe('Shako');
    expect(describeItem({ ...bonnet, forge: { up: 1 } }).base).toBe('War Hat');
    expect(gearTotals({ head: { ...bonnet, forge: { up: 2 } } }).damageReduction).toBeGreaterThan(gearTotals({ head: bonnet }).damageReduction);
    // A white or magic item's name says its base.
    const cap: Item = { id: 'c', base: 'Cap', type: 'head', rarity: 'magic', name: 'Sturdy Cap', level: 30, mods: [...bonnet.mods.filter((m) => m.implicit), { stat: 'enhancedDefense', value: 15 }] };
    const hat = withUpgrade({ ...cap, forge: { up: 1 } });
    expect(hat).toMatchObject({ base: 'War Hat', name: 'Sturdy War Hat' });
    expect(hat.mods.filter((m) => !m.implicit)).toEqual(cap.mods.filter((m) => !m.implicit));
    expect(upgradedBase({ base: 'Shako', forge: { up: 1 } })).toBe('Shako');
    // Read once: the copy is on its new base with its upgrade off, so what it asks is the new base's, the same as the item's.
    const once = { ...bonnet, forge: { up: 1 } };
    expect(withUpgrade(once).forge?.up).toBeUndefined();
    expect(itemNeeds(withUpgrade(once))).toEqual(itemNeeds(once));
    expect(requiredLevel(withUpgrade(once))).toBe(requiredLevel(once));
    expect(itemNeeds(once).str).toBeGreaterThan(itemNeeds(bonnet).str);
  });

  test.skipIf(!tables)("Larzuk's sockets go by the upgraded base, in the game and on the service alike", () => {
    // A chain whose elite takes more sockets than its normal base, as the tables say.
    const chain = BASE_CHAINS.find(([normal, , elite]) => {
      const [a, b] = [normal, elite].map((name) => mostSockets(rollBase(name, 'normal', 0, 99, 'barbarian')));
      return b > a;
    })!;
    const raw = rollBase(chain[0], 'normal', 0, 99, 'barbarian');
    const up = { ...raw, forge: { up: 2 } };
    expect(mostSockets(up)).toBeGreaterThan(mostSockets(raw));
    const packed = packItem({ ...up, sockets: mostSockets(up) })!;
    expect(rollFault(packed, tables as unknown as ItemTables)).toBeNull();
    const { f: _f, ...plain } = packed;
    expect(rollFault(plain, tables as unknown as ItemTables)?.why).toMatch(/sockets past its most/);
  });
});

describe('the Forge state a save and a record hold (readForge)', () => {
  test('reads tempers by line, the upgrade and the head, and nothing else', () => {
    const state = { t: { s0: 3, m2: 1 }, up: 2, h: '0123456789abcdef' };
    expect(readForge(state)).toEqual(state);
    expect(readForge({})).toEqual({});
    expect(readForge({ t: {} })).toEqual({});
    for (const bad of [null, [], { t: { x0: 1 } }, { t: { s0: 0 } }, { t: { s0: 1.5 } }, { hf: 'held' }, { up: 3 }, { up: 0 }, { up: { from: 'Boots', n: 1 } }, { h: 'xyz' }, { more: 1 }]) expect(readForge(bad)).toBeNull();
  });

  test('a save keeps an item\'s Forge state, and drops one that doesn\'t read but never the item', () => {
    const rare: Item = { id: 'kx1y2z3m0abc', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }], forge: { t: { m0: 2 }, h: '0123456789abcdef' } };
    expect(readItem(JSON.parse(JSON.stringify(rare)))?.forge).toEqual(rare.forge);
    // An unanswered try's held essences keep with it, a few at most, on gear the Forge takes.
    expect(readItem(JSON.parse(JSON.stringify({ ...rare, forgeHeld: 3 })))?.forgeHeld).toBe(3);
    expect(readItem(JSON.parse(JSON.stringify({ ...rare, forgeHeld: 9999 })))?.forgeHeld).toBeUndefined();
    const read = readItem({ ...JSON.parse(JSON.stringify(rare)), forge: { t: { m0: -1 } } });
    expect(read?.name).toBe('Rune Loop');
    expect(read?.forge).toBeUndefined();
  });

  test('the leaderboard\'s record packs it and reads it back, and refuses one that doesn\'t read', () => {
    const rare: Item = { id: 'kx1y2z3m0abc', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }], forge: { t: { m0: 2 }, h: '0123456789abcdef' } };
    const packed = packItem(rare)!;
    expect(packed.f).toEqual({ t: { m0: 2 }, h: '0123456789abcdef' });
    const again = readPacked(JSON.parse(JSON.stringify(packed)))!;
    expect(again.f).toEqual(packed.f);
    expect(unpackItem(again).forge).toEqual(rare.forge);
    expect(readPacked({ ...packed, f: { t: { m0: 'two' } } })).toBeNull();
    expect(packItem({ ...rare, forge: { t: {} } })!.f).toBeUndefined();
  });
});

describe("a temper's lines", () => {
  test('a level rises 1, a chance to cast its level, an amount 40% of its roll (at least 1, HOR-7514)', () => {
    expect(raisedLine({ stat: 'item_allskills', value: 2 }, 'level', 1).value).toBe(3);
    expect(raisedLine({ stat: 'item_skillonattack', value: 20, level: 18 }, 'level', 2)).toEqual({ stat: 'item_skillonattack', value: 20, level: 20 });
    expect(raisedLine({ stat: 'item_maxdamage_percent', value: 350 }, 'amount', 1).value).toBe(490);
    expect(raisedLine({ stat: 'maxmana', value: 20 }, 'amount', 3).value).toBe(44);
    expect(raisedLine({ stat: 'lifedrainmindam', value: 3 }, 'amount', 1).value).toBe(4);
    // A mod's fraction (Defense as Damage Reduced) rises by 40% of itself.
    expect(raisedLine({ stat: 'damageReduction', value: 0.5 }, 'amount', 1).value).toBeCloseTo(0.7, 9);
  });

  test("a range's two ends are one line, and both rise", () => {
    const list: RawLine[] = [{ stat: 'item_maxdamage_percent', value: 350 }, { stat: 'firemindam', value: 10 }, { stat: 'item_mindamage_percent', value: 350 }, { stat: 'firemaxdam', value: 40 }];
    const lines = temperLines(list, true);
    expect(lines.map((l) => [l.key, l.at])).toEqual([['s0', [0, 2]], ['s1', [1, 3]]]);
    expect(temperedList(list, true, { t: { s0: 1, s1: 2 } }).map((l) => l.value)).toEqual([490, 18, 490, 72]);
  });

  test('never a yes/no, sockets, a drawback, the base\'s own mod, or what does nothing', () => {
    const list: RawLine[] = [
      { stat: 'item_cannotbefrozen', value: 1 }, { stat: 'item_numsockets', value: 2 }, { stat: 'fireresist', value: -30 },
      { stat: 'item_lightradius', value: 2 }, { stat: 'maxdurability', value: 20 }, { stat: 'item_fractionaltargetac', value: -25 },
    ];
    expect(temperLines(list, true).map((l) => l.key)).toEqual(['s5']);
    const mods: RawLine[] = [{ stat: 'attackDamage', value: 30, implicit: true }, { stat: 'proc:hit:frostNova:5', value: 10 }, { stat: 'skill:teleport', value: 1 }, { stat: 'knockback', value: 1 }];
    expect(temperLines(mods, false).map((l) => [l.key, l.kind])).toEqual([['m2', 'level']]);
  });
});

describe('the game reads every row alike (HOR-6256)', () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  const rowStats = () => {
    const out = new Map<string, { stat: string; value: number; param?: number }>();
    const props = [tables!.uniques, tables!.setItems ?? {}, tables!.runewords ?? {}].flatMap((rows) => Object.values(rows).flatMap((r) => r.props));
    // A stat better the lower helps negative (-N to Monster Defense per Hit), as its rows roll it.
    const lower = new Set(['item_fractionaltargetac', 'item_damagetargetac']);
    for (const p of props) for (const s of p.stats) if (!out.has(s.stat)) out.set(s.stat, { stat: s.stat, value: (lower.has(s.stat) ? -1 : 1) * Math.max(1, Math.abs(p.max)), param: p.par });
    return [...out.values()];
  };

  test.skipIf(!tables)('a D2 stat is an amount a temper raises exactly where it does something in the game and is no yes/no', () => {
    const flags = new Set(['item_cannotbefrozen', 'item_halffreezeduration', 'item_knockback', 'item_ignoretargetac', 'item_preventheal', 'item_restinpeace', 'item_lightradius']);
    // D2R's Sunder Charms (HOR-9458): an immunity broken or not, whatever the row's number.
    for (const element of ['cold', 'fire', 'light', 'poison', 'damage', 'magic']) flags.add(`item_pierce_${element}_immunity`);
    const levels = /^item_(allskills|elemskill|addclassskills|addskill_tab|singleskill|nonclassskill|aura|magicarrow|explosivearrow|skillon\w+|charged_skill)$/;
    const wrong: string[] = [];
    for (const s of rowStats()) {
      if (levels.test(s.stat) || flags.has(s.stat)) continue;
      const works = statMods([s]).length > 0;
      // D2's min Enhanced Damage is read with its max, as one line.
      if (works !== AMOUNT_STATS.has(s.stat) && s.stat !== 'item_mindamage_percent') wrong.push(`${s.stat}: ${works ? 'works' : 'does nothing'}`);
    }
    expect(wrong).toEqual([]);
  });

  const items = (): Item[] => [
    ...uniqueList().map((u) => makeUnique(u, 99, 99)),
    ...SET_ITEMS.map((s) => makeSetItem(s, 99, 99)),
    ...RUNEWORDS.flatMap((rw) => runewordBaseNames(rw.name, 99, 99).slice(0, 1).map((base) => makeRuneword(rw, base, false, 99, 99))),
  ];

  test.skipIf(!tables)("with no tempers, an item is its own; its mods are its base's, its automagic and its stats' again", () => {
    const off: string[] = [];
    for (const item of items()) {
      expect(temperedItem(item)).toBe(item);
      if (!item.stats) continue;
      // A temper of 0 on its first line rebuilds its mods as a temper would.
      const lines = itemTemperLines(item);
      if (!lines.length) continue;
      const again = temperedItem({ ...item, forge: { t: { [lines[0].key]: 1 } } });
      const sorted = (mods: Item['mods']) => mods.map((m) => JSON.stringify(m)).sort();
      const rebuilt = temperedItem({ ...item, stats: item.stats, forge: { t: { none: 1 } } });
      if (JSON.stringify(sorted(rebuilt.mods)) !== JSON.stringify(sorted(item.mods))) off.push(item.name);
      expect(again.stats).not.toEqual(item.stats);
    }
    expect(off).toEqual([]);
  });

  test.skipIf(!tables)("the leaderboard's record reads every item's lines as the game does, key by key", () => {
    const rare: Item = { id: 'r', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }, { stat: 'fcr', value: 10 }] };
    const off = [...items(), rare].filter((item) => JSON.stringify(packedTemperLines(packItem(item)!)) !== JSON.stringify(itemTemperLines(item))).map((item) => item.name);
    expect(off).toEqual([]);
  });

  test.skipIf(!tables)('every unique, set item and runeword has a line to temper, and a ring or amulet too', () => {
    const none = items().filter((item) => forgeable(item) && !itemTemperLines(item).length).map((item) => item.name);
    expect(none).toEqual([]);
  });

  test('the Uniques tab and BETTER ONLY take a copy with more tempers over a better-rolled twin', () => {
    const kept = { name: 'Wisp Projector', rarity: 'unique' as const, stats: [{ stat: 'item_magicbonus', value: 10 }], forge: { t: { s0: 3 } } };
    const twin = { name: 'Wisp Projector', rarity: 'unique' as const, stats: [{ stat: 'item_magicbonus', value: 20 }] };
    expect(rollsBetter(twin, kept)).toBe(false);
    expect(rollsBetter(kept, twin)).toBe(true);
  });

  test.skipIf(!tables)("Harlequin Crest's +2 to all skills is +3 after a temper on it, and its mods say so", () => {
    const shako = makeUnique({ name: 'Harlequin Crest', base: 'Shako' }, 99, 99);
    const line = itemTemperLines(shako).find((l) => shako.stats![l.at[0]].stat === 'item_allskills')!;
    const tempered = temperedItem({ ...shako, forge: { t: { [line.key]: 1 } } });
    expect(tempered.stats!.find((s) => s.stat === 'item_allskills')!.value).toBe(3);
    expect(tempered.mods.find((m) => m.stat === 'allSkills')!.value).toBe(3);
    expect(shako.stats!.find((s) => s.stat === 'item_allskills')!.value).toBe(2);
  });

  test.skipIf(!tables)('worn, its tempers count in the gear\'s totals, and its box shows them and ends in Tempered (n/cap)', () => {
    const shako = makeUnique({ name: 'Harlequin Crest', base: 'Shako' }, 99, 99);
    const line = itemTemperLines(shako).find((l) => shako.stats![l.at[0]].stat === 'item_allskills')!;
    const tempered: Item = { ...shako, forge: { t: { [line.key]: 2 } } };
    expect(gearTotals({ head: shako }).allSkills).toBe(2);
    expect(gearTotals({ head: tempered }).allSkills).toBe(4);
    const lines = describeItem(tempered, 'sorceress', 99).lines.map((l) => l.text);
    expect(lines).toContain('+4 to All Skills');
    expect(lines.at(-1)).toBe(`Tempered (2/${temperCap(itemTemperLines(shako).length)})`);
    expect(describeItem(shako, 'sorceress', 99).lines.some((l) => l.text.startsWith('Tempered'))).toBe(false);
  });

  test.skipIf(!tables)("a rare's mod rises by 40% of its roll, worn and in its box", () => {
    const rare: Item = { id: 'r', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }, { stat: 'fcr', value: 10 }] };
    const tempered: Item = { ...rare, forge: { t: { m0: 3 } } };
    expect(itemTemperLines(rare).map((l) => l.key)).toEqual(['m0', 'm1']);
    expect(gearTotals({ ring1: tempered }).strength - gearTotals({ ring1: rare }).strength).toBe(18);
    expect(describeItem(tempered, 'sorceress', 99).lines.map((l) => l.text)).toContain('+33 to Strength');
  });
});
