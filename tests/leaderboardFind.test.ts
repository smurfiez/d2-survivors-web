// HOR-4487: the character screen's Magic Find and Gold Find against what makes them (src/leaderboard/find.ts, legit.ts
// `find`); HOR-4631: the gold Charsi's ranks on it cost against what play could have earned (`ranks`). Its numbers are the game's; the most it works out from a record's gear is at or over the game's own
// (items.ts gearTotals at her level) for every unique, set and runeword and for random kits; rows edited past what gear
// and ranks give are refused and the live boards' heroes at the measured extremes stand
// (tests/leaderboardFindHeroes.json: their gear and rows as their runs had them, nothing of the player's).
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { gearTotals, levelledTotals, makeRuneword, makeSetItem, makeUnique, priceLevel, readItem, rollItem, runewordList, sellPrice, setItemList, TERROR_PRICE_TOP, uniqueList, type EquipSlot, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { CHARSI_SELL, extraRankCost as gameExtraRankCost, extraWorth as gameExtraWorth, MAX_EXTRA_RANKS as GAME_MAX_EXTRA_RANKS, POWER_UPS } from '../src/game/meta.ts';
import { PAY_PAST_RAMP, PAY_PER_TIER, RAMP_TIER } from '../src/game/terrorAffixes.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { CHARSI_BASE_COST, CHARSI_FIND_MOST, CHARSI_FIND_RANKS, charsiFindPart, CLEAR_GOLD, clearGold, endlessRanksCost, endlessRanksFor, extraRankCost, extraWorth, FIND_MARGIN, FIRST_RELEASE_AT, GOLD_AN_HOUR_MOST, goldAnHourMost, goldByMost, gearFindMost, GOLD_FIND_MOST, GOLD_MEASURED_TIER, GOLD_TIER_MOST, MAGIC_FIND_MOST, MAX_EXTRA_RANKS, shownGoldFind, type Find } from '../src/leaderboard/find.ts';
import { breaches, findPastRanks, findProblem, ranksProblem, refusalLine, refusals } from '../src/leaderboard/legit.ts';
import { packItem, unpackItem, type PackedItem } from '../src/leaderboard/pack.ts';
import type { GearRecord, RunRecord } from '../src/leaderboard/record.ts';
import { CHARM_CEILINGS, MOD_CEILINGS, type ItemTables } from '../src/leaderboard/rolls.ts';
import type { Player } from '../src/game/types.ts';
import { tierRun } from './leaderboardFixture.ts';
import { rolledJewel, socketKit, TOP_JEWELS } from './socketedKits.ts';

const packed = (item: Item) => packItem(JSON.parse(JSON.stringify(item)))!;
afterAll(() => useItemStats(null));

interface Hero {
  class: RunRecord['hero']['class'];
  level: number;
  /** The sheet's Magic Find (numbers.magicFind) and Gold Find row. */
  magicFind: number;
  goldFind: string;
  gear: GearRecord[];
  charms: NonNullable<RunRecord['hero']['charms']>;
}
const HEROES = JSON.parse(readFileSync('tests/leaderboardFindHeroes.json', 'utf8')) as Record<string, Hero>;

/**
 * A tier run carrying `hero` as its run had it, its sheet's Magic Find and Gold Find as given. At tier 90, the deepest the
 * gold allowance is GOLD_AN_HOUR_MOST's (find.ts GOLD_MEASURED_TIER, HOR-5676).
 */
function runOf(hero: Hero, magicFind = hero.magicFind, goldFind = hero.goldFind): RunRecord {
  const run = tierRun(90, 300);
  run.hero = {
    ...run.hero,
    class: hero.class,
    level: hero.level,
    gear: hero.gear,
    charms: hero.charms,
    numbers: { ...run.hero.numbers, magicFind },
    stats: [
      { label: 'Magic Find', value: `${Math.round(magicFind)}%` },
      { label: 'Gold Find', value: goldFind },
    ],
  };
  return run;
}

const REAL_TABLES = 'public/d2/itemstats.json';
const real = existsSync(REAL_TABLES) ? (JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData & ItemTables) : null;
const FINDS: Find[] = ['magicFind', 'goldFind'];

describe("the numbers are the game's", () => {
  test("Charsi's ranks and endless ranks, and what they give the sheet at their most", () => {
    expect([POWER_UPS.magicFind.maxRank, POWER_UPS.goldFind.maxRank]).toEqual([CHARSI_FIND_RANKS, CHARSI_FIND_RANKS]);
    expect(MAX_EXTRA_RANKS).toBe(GAME_MAX_EXTRA_RANKS);
    for (const n of [0, 1, 7, 100, MAX_EXTRA_RANKS]) expect(extraWorth(n)).toBeCloseTo(gameExtraWorth(n), 12);
    const p = { magicFind: 0, goldGain: 1 } as Player;
    const rank = CHARSI_FIND_RANKS + gameExtraWorth(GAME_MAX_EXTRA_RANKS);
    POWER_UPS.magicFind.apply!(p, rank);
    POWER_UPS.goldFind.apply!(p, rank);
    expect(p.magicFind).toBeCloseTo(CHARSI_FIND_MOST, 9);
    expect((p.goldGain - 1) * 100).toBeCloseTo(CHARSI_FIND_MOST, 9);
    expect(Math.round(CHARSI_FIND_MOST)).toBe(224);
  });

  test('the Gold Find row read as the character screen writes it', () => {
    const row = (value: string) => shownGoldFind([{ label: 'Magic Find', value: '89%' }, { label: 'Gold Find', value }]);
    expect([row('+999900%'), row('+999,900%'), row('+9900%'), row('+0%'), row('-5%'), row('')]).toEqual([999900, 999900, 9900, 0, -5, null]);
    expect(shownGoldFind([])).toBeNull();
  });
});

/** The game's Magic Find and Gold Find for `worn` and `charms` at `level` (applyGear's, gearLevelUp's). */
function gameFind(find: Find, worn: Partial<Record<EquipSlot, Item>>, charms: Item[], level: number) {
  return levelledTotals(gearTotals(worn, charms), level)[find] ?? 0;
}

/** `items` in the slots they go in: a second weapon in the left hand, a second ring on the other hand. */
function wear(items: Item[]): Partial<Record<EquipSlot, Item>> {
  const worn: Partial<Record<EquipSlot, Item>> = {};
  for (const item of items) {
    const slot: EquipSlot = item.type === 'ring' ? (worn.ring1 ? 'ring2' : 'ring1') : item.type === 'weapon' && worn.weapon ? 'shield' : (item.type as EquipSlot);
    worn[slot] = item;
  }
  return worn;
}

const atOrOver = (items: Item[], charms: Item[], level: number, tables: ItemTables | null) =>
  FINDS.every((find) => gearFindMost(find, [...items, ...charms].map(packed), level, tables)! >= gameFind(find, wear(items), charms, level) - 1e-9);

describe.skipIf(!real)("the most is at or over the game's own, with the real tables", () => {
  test('every unique, alone, at levels 1 and 99', () => {
    useItemStats(real);
    for (const u of uniqueList())
      for (let i = 0; i < 4; i++) {
        const item = makeUnique(u, 99, 99);
        for (const level of [1, 99]) expect([u.name, level, atOrOver([item], [], level, real)]).toEqual([u.name, level, true]);
      }
  });

  test('every unique and runeword tempered 25 times on its find lines (HOR-6256): the most still holds', () => {
    useItemStats(real);
    const all = [
      ...uniqueList().map((u) => makeUnique(u, 99, 99)),
      ...runewordList().map((r) => makeRuneword(RUNEWORDS.find((d) => d.name === r.name)!, r.base, false, 99, 99)),
    ];
    let raised = 0;
    for (const item of all) {
      // Every temper on its Magic Find and Gold Find lines where it has them, else spread over its lines.
      const lines = itemTemperLines(item);
      const finds = lines.filter((l) => l.at.some((i) => /magicbonus|goldbonus|find_(magic|gold)/.test(item.stats?.[i]?.stat ?? '')));
      const pick = finds.length ? finds : lines;
      const t: Record<string, number> = {};
      for (let i = 0; i < 25 && pick.length; i++) t[pick[i % pick.length].key] = (t[pick[i % pick.length].key] ?? 0) + 1;
      const hot: Item = { ...item, forge: { t } };
      expect([item.name, atOrOver([hot], [], 99, real)]).toEqual([item.name, true]);
      if (finds.length) raised++;
    }
    expect(raised).toBeGreaterThan(20);
  });

  test('every set worn whole, and every runeword on its base, ethereal or not', () => {
    useItemStats(real);
    const sets = new Map<string, Item[]>();
    for (const s of setItemList()) sets.set(s.set, [...(sets.get(s.set) ?? []), makeSetItem(s, 99, 99)]);
    for (const [set, pieces] of sets) for (const level of [30, 99]) expect([set, level, atOrOver(pieces, [], level, real)]).toEqual([set, level, true]);
    for (const r of runewordList()) {
      const def = RUNEWORDS.find((d) => d.name === r.name)!;
      for (const ethereal of [false, true]) {
        const item = makeRuneword(def, r.base, ethereal, 99, 99);
        expect([r.name, ethereal, atOrOver([item], [], 99, real)]).toEqual([r.name, ethereal, true]);
      }
    }
  });

  test('kits with sockets (HOR-4663): every socket filled with the top Magic Find or Gold Find jewels, or with drops', () => {
    useItemStats(real);
    const fills = [TOP_JEWELS.magicFind, TOP_JEWELS.goldFind, (n: number) => rolledJewel(n)];
    for (let kit = 0; kit < 60; kit++) {
      const items = Array.from({ length: 40 }, () => rollItem(30, 400, { cls: 'sorceress', difficulty: 'hell', minRarity: kit % 2 ? 'rare' : 'magic' }));
      const worn: Item[] = [];
      for (const item of items) if (item.type !== 'charm' && item.type !== 'jewel' && worn.filter((o) => o.type === item.type).length < (item.type === 'ring' ? 2 : 1)) worn.push(item);
      expect(atOrOver(socketKit(worn, fills[kit % 3]), [], 99, real)).toBe(true);
    }
  });

  test('random kits of drops, magic and rare, with charms', () => {
    useItemStats(real);
    for (let kit = 0; kit < 150; kit++) {
      const items = Array.from({ length: 40 }, () => rollItem(30, 400, { cls: 'sorceress', difficulty: 'hell', minRarity: kit % 2 ? 'rare' : 'magic' }));
      const worn: Item[] = [];
      for (const item of items) if (item.type !== 'charm' && worn.filter((o) => o.type === item.type).length < (item.type === 'weapon' || item.type === 'ring' ? 2 : 1)) worn.push(item);
      const charms = items.filter((item) => item.type === 'charm').slice(0, 10);
      for (const level of [1, 60, 99]) expect(atOrOver(worn, charms, level, real)).toBe(true);
    }
  });

  test("the live boards' heroes, their sets' bonuses on", () => {
    useItemStats(real);
    for (const [name, hero] of Object.entries(HEROES)) {
      const items = hero.gear.map((g) => readItem(unpackItem(g.item))!);
      const charms = hero.charms.map((c) => readItem(unpackItem(c.item))!);
      expect([name, atOrOver(items, charms, hero.level, real)]).toEqual([name, true]);
    }
  });

  test('each ceiling is past the most any kit gives, with all of Charsi’s ranks', () => {
    // Each slot's best of any unique, set item (its green bonuses every one) and runeword at its rolls' most, or a magic
    // or rare item's two affixes at MOD_CEILINGS; a weapon in each hand; the Charms window's twenty cells of the best
    // charm a cell, with one Gheed's Fortune; and the largest set's own bonuses.
    const atMost = (props: ItemTables['uniques'][string]['props']) => props.flatMap((p) => p.stats.map(({ stat }) => [stat, p.max] as [string, number]));
    const best = new Map<string, Record<Find, number>>();
    const consider = (type: string, item: PackedItem) => {
      const was = best.get(type) ?? { magicFind: 0, goldFind: 0 };
      for (const find of FINDS) was[find] = Math.max(was[find], gearFindMost(find, [{ ...item, r: 'u' }], 99, null)!);
      best.set(type, was);
    };
    for (const u of uniqueList()) if (real!.uniques[u.name]) consider(u.type, { i: '', b: u.base, t: u.type, r: 'u', n: u.name, l: 99, s: atMost(real!.uniques[u.name].props) });
    for (const s of setItemList()) {
      const row = real!.setItems?.[s.name];
      if (row) consider(s.type, { i: '', b: s.base, t: s.type, r: 'u', n: s.name, l: 99, s: [...atMost(row.props), ...(row.bonus ?? []).flatMap(atMost)] });
    }
    for (const r of runewordList()) {
      const def = RUNEWORDS.find((d) => d.name === r.name)!;
      useItemStats(real);
      const item = packed(makeRuneword(def, r.base, false, 99, 99));
      consider(r.type, item);
    }
    const slots = ['weapon', 'weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring', 'ring'];
    const kit = (find: Find) => {
      const affixes = 2 * MOD_CEILINGS[find];
      const worn = slots.reduce((sum, type) => sum + Math.max(affixes, best.get(type === 'weapon' ? 'weapon' : type)?.[find] ?? 0, best.get(type === 'weapon' ? 'shield' : '')?.[find] ?? 0), 0);
      const small = CHARM_CEILINGS['Small Charm'][find];
      const gheed = gearFindMost(find, [{ i: '', b: 'Grand Charm', t: 'charm', r: 'u', n: "Gheed's Fortune", l: 99, s: atMost(real!.uniques["Gheed's Fortune"].props) }], 99, null)!;
      const sets = gearFindMost(find, [{ i: '', b: '', t: '', r: 's', n: '', l: 99 }], 99, real)!;
      return worn + Math.max(20 * small, gheed + 17 * small) + sets;
    };
    const magic = kit('magicFind') + CHARSI_FIND_MOST;
    const gold = kit('goldFind') + CHARSI_FIND_MOST;
    expect([Math.round(magic), MAGIC_FIND_MOST >= 2 * magic]).toEqual([1281, true]);
    expect([Math.round(gold), GOLD_FIND_MOST >= 2 * gold]).toEqual([2732, true]);
  });
});

describe('edited rows are refused; the live extremes stand', () => {
  test('her Magic Find 5000% and Gold Find +9,900% and +999,900%, with or without the item tables', () => {
    const her = HEROES.edited;
    for (const tables of [null, real]) {
      expect(findProblem(runOf(her), tables)).toBe('Magic Find 5,000% past 3,000%');
      expect(findProblem(runOf(her, 89, '+999900%'), tables)).toBe('Gold Find +999,900% past +6,000%');
      expect(findProblem(runOf(her, 89, '+9900%'), tables)).toBe('Gold Find +9,900% past +6,000%');
      const run = runOf(her);
      expect(breaches(run, { releases: null, tables, now: Date.parse('2026-10-29T00:00:00Z'), acceptDev: false })).toContainEqual({ reason: 'find', detail: findProblem(run, tables) });
    }
  });

  test('her gear with all of Charsi’s ranks stands; past them it doesn’t', () => {
    const her = HEROES.edited;
    const gear = gearFindMost('magicFind', her.gear.map((g) => g.item), her.level, null)!;
    expect(gear).toBe(89);
    const most = FIND_MARGIN * (CHARSI_FIND_MOST + gear);
    expect(findProblem(runOf(her, Math.floor(most * 10) / 10, '+224%'), null)).toBeNull();
    expect(findProblem(runOf(her, Math.ceil(most) + 1, '+224%'), null)).toMatch(/^Magic Find \d+% past the ranks' and gear's \d+%$/);
    expect(findProblem(runOf(her, 89, '+700%'), null)).toMatch(/^Gold Find \+700% past the ranks' and gear's \+\d+%$/);
  });

  test("the boards' highest Magic Find and Gold Find stand", () => {
    for (const [name, hero] of Object.entries(HEROES)) if (name !== 'edited') expect([name, findProblem(runOf(hero), null), findProblem(runOf(hero), real)]).toEqual([name, null, null]);
  });

  test('a record with no Gold Find row is checked on its Magic Find alone', () => {
    const run = runOf(HEROES.edited, 89);
    run.hero.stats = [];
    expect(findProblem(run, null)).toBeNull();
  });
});

describe("HOR-4631: Charsi's ranks on the sheet cost no more gold than play can have earned", () => {
  const at = (iso: string) => Date.parse(iso);
  /** A run ended at `ended` showing Charsi's part `part` of each row over `hero`'s gear (Gold Find's row rounded). */
  function sheet(hero: Hero, part: number, ended: string) {
    const items = [...hero.gear.map((g) => g.item), ...hero.charms.map((c) => c.item)];
    const mf = gearFindMost('magicFind', items, hero.level, null)! + part;
    const gf = gearFindMost('goldFind', items, hero.level, null)! + part;
    const run = runOf(hero, Math.round(mf * 10) / 10, `+${Math.round(gf)}%`);
    run.endedAt = ended;
    return run;
  }

  test("the prices are the game's, every rank past the maximum of both wares", () => {
    expect(CHARSI_BASE_COST).toEqual({ magicFind: POWER_UPS.magicFind.baseCost, goldFind: POWER_UPS.goldFind.baseCost });
    let sum = { magicFind: 0, goldFind: 0 };
    for (let k = 1; k <= GAME_MAX_EXTRA_RANKS; k++)
      for (const find of FINDS) {
        expect(extraRankCost(find, k)).toBe(gameExtraRankCost(find, k));
        sum = { ...sum, [find]: sum[find] + gameExtraRankCost(find, k) };
      }
    expect([endlessRanksCost('magicFind', 999), endlessRanksCost('goldFind', 999)]).toEqual([sum.magicFind, sum.goldFind]);
    expect([endlessRanksCost('magicFind', 10), endlessRanksCost('magicFind', 100)]).toEqual([291_840, 112_679_000]);
  });

  test("the ranks read off a part are never more than the game's for it", () => {
    for (const n of [0, 1, 2, 10, 33, 100, 500, 998, 999]) {
      const part = 10 * (10 + gameExtraWorth(n));
      expect(endlessRanksFor(part)).toBeLessThanOrEqual(n);
      expect(endlessRanksFor(part)).toBeGreaterThanOrEqual(Math.floor(n * 0.6));
    }
    expect([endlessRanksFor(0), endlessRanksFor(55), endlessRanksFor(101)]).toEqual([0, 0, 0]);
  });

  test('the gold allowance: from the first release, over ten times the best gold an hour, never a break', () => {
    const changelog = JSON.parse(readFileSync('public/changelog.json', 'utf8')) as { date: string }[];
    expect(FIRST_RELEASE_AT).toBeLessThanOrEqual(Math.min(...changelog.map((e) => Date.parse(`${e.date}T00:00:00Z`))));
    expect(GOLD_AN_HOUR_MOST).toBeGreaterThanOrEqual(10 * 72_000);
    expect(goldByMost(at('2026-10-29T00:00:00Z'))).toBe(336_000_000);
    expect(goldByMost(at('2026-10-01T00:00:00Z'))).toBe(0);
  });

  test("an edited code's ranks (all 999 of both, 165 billion gold) are refused; the same sheet's 10 ranks stand", () => {
    const hero = HEROES.edited;
    const edited = sheet(hero, CHARSI_FIND_MOST, '2026-10-29T12:00:00Z');
    expect(ranksProblem(edited, null, at('2026-10-29T12:00:00Z'))).toMatch(/^Magic Find 10 \+ 9\d\d, Gold Find 10 \+ 9\d\d: 1\d\d,\d{3},\d{3},\d{3} gold past 696,000,000$/);
    expect(breaches(edited, { releases: null, tables: null, now: at('2026-10-29T12:00:00Z'), acceptDev: false }).map((b) => b.reason)).toContain('ranks');
    expect(ranksProblem(sheet(hero, 100, '2026-10-29T12:00:00Z'), null, at('2026-10-29T12:00:00Z'))).toBeNull();
  });

  test("the allowance climbs with the run's end; a time past now counts as now", () => {
    const hero = HEROES.edited;
    // About 150 endless ranks of each, past twice what play can have earned by 20 Oct (RANKS_GOLD_SLACK).
    const part = 10 * (10 + gameExtraWorth(151));
    expect(ranksProblem(sheet(hero, part, '2026-10-20T00:00:00Z'), null, at('2026-10-30T00:00:00Z'))).toMatch(/past 240,000,000$/);
    expect(ranksProblem(sheet(hero, part, '2026-10-29T00:00:00Z'), null, at('2026-10-30T00:00:00Z'))).toBeNull();
    expect(ranksProblem(sheet(hero, part, '2027-06-01T00:00:00Z'), null, at('2026-10-20T00:00:00Z'))).toMatch(/past 240,000,000$/);
  });

  test("the boards' highest Magic Find and Gold Find stand, from the leaderboard's first day", () => {
    for (const name of ['magicFind', 'goldFind']) {
      const run = runOf(HEROES[name]);
      run.endedAt = '2026-10-24T00:00:00Z';
      expect([name, ranksProblem(run, null, at('2026-10-24T00:00:00Z'))]).toEqual([name, null]);
    }
  });
});

/** clearGold as it was before HOR-8136: every clear's piles and drops at the same count. */
function clearGoldBefore(tier: number) {
  const c = CLEAR_GOLD;
  const tierGold = (c.perTier * Math.min(tier, c.rampTier) + c.pastRamp * Math.max(0, tier - c.rampTier)) / 100;
  return c.piles * (c.goldGain + tierGold) + c.drops * (1 + (c.dropsPerTier * tier) / 100) * (c.rarityPrice + c.pricePerLevel * (c.priceFrom + c.pricePerTier * tier)) * c.sellShare;
}

describe('HOR-5676: a deep save earns more gold an hour, and the ranks rule allows it', () => {
  const at = (iso: string) => Date.parse(iso);
  /** A run of the boards' highest Gold Find hero on `board`, ended at `ended`, naming `ranks` of Magic Find and none past Gold Find's ten, its save's deepest tier `deep`. */
  function deepRun(board: RunRecord['board'], ended: string, magicFind: [number, number], deep?: number): RunRecord {
    const run = runOf(HEROES.goldFind);
    run.board = board;
    run.endedAt = ended;
    run.hero.findRanks = { magicFind, goldFind: [10, 0] };
    if (deep !== undefined) run.climb = { deep } as RunRecord['climb'];
    return run;
  }
  const tier = (t: number): RunRecord['board'] => ({ kind: 'tier', tier: t });

  test("a clear's gold is the game's: the tier's gold, its drops and their price, Charsi's Sell Price ranks", () => {
    expect([CLEAR_GOLD.perTier, CLEAR_GOLD.rampTier, CLEAR_GOLD.dropsPerTier]).toEqual([PAY_PER_TIER.gold, RAMP_TIER, PAY_PER_TIER.items]);
    // The bank doesn't say when its gold was earned: the allowance keeps gold's +2% a tier past 40 from before HOR-5676.
    expect(CLEAR_GOLD.pastRamp).toBe(2);
    expect(CLEAR_GOLD.pastRamp).toBeGreaterThanOrEqual(PAY_PAST_RAMP.gold);
    for (const t of [1, 90, TERROR_PRICE_TOP]) expect(priceLevel('hell', 85, t)).toBe(CLEAR_GOLD.priceFrom + CLEAR_GOLD.pricePerTier * t);
    // The game's price stops rising past tier 100 (HOR-5676); the allowance's keeps rising, as a bank doesn't say when its gold was earned.
    for (const t of [TERROR_PRICE_TOP + 1, 190, 300]) expect(priceLevel('hell', 85, t)).toBeLessThan(CLEAR_GOLD.priceFrom + CLEAR_GOLD.pricePerTier * t);
    for (const level of [0, 865, 2505]) {
      const item = { id: 'x', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level, mods: [] } as Item;
      expect(sellPrice(item) - sellPrice({ ...item, level: 0 })).toBe(CLEAR_GOLD.pricePerLevel * level);
    }
    expect(CLEAR_GOLD.sellShare).toBe(1 + (CHARSI_SELL / 100) * POWER_UPS.sellPrice.maxRank);
  });

  // HOR-8136: past tier 100 a clear holds more monsters, and pays as many more piles and drops (2.9 and 6.18 before).
  test("the allowance is GOLD_AN_HOUR_MOST's to tier 90, then grows as a clear's gold: 3.15 times at tier 190, 7.33 at 300, to tier 500's", () => {
    for (const t of [0, 1, 40, GOLD_MEASURED_TIER]) expect(goldAnHourMost(t)).toBe(GOLD_AN_HOUR_MOST);
    expect(goldAnHourMost(190) / GOLD_AN_HOUR_MOST).toBeCloseTo(3.15, 1);
    expect(goldAnHourMost(300) / GOLD_AN_HOUR_MOST).toBeCloseTo(7.33, 1);
    // Up to tier 100 the count is the slow climb's, so a clear pays as it did; past it, by the count's share.
    for (const t of [1, 50, 100]) expect(clearGold(t)).toBe(clearGoldBefore(t));
    expect(clearGold(700) / clearGoldBefore(700)).toBeCloseTo(1.5, 2);
    for (let t = GOLD_MEASURED_TIER; t < GOLD_TIER_MOST; t++) expect(clearGold(t + 1)).toBeGreaterThan(clearGold(t));
    expect(goldAnHourMost(9999)).toBe(goldAnHourMost(GOLD_TIER_MOST));
    expect(goldByMost(at('2026-10-29T00:00:00Z'), 50)).toBe(336_000_000);
  });

  test('a save that climbed to tier 190 and spent what it earned on Charsi stands, on the old gold before the update and the new after', () => {
    // Ten hours a day from the first release, 8 clears an hour, each at tier 190 with no Gold Find from gear: the tier's
    // gold +2% a tier past 40 to 1 Nov, +1% after (PAY_PAST_RAMP.gold), and every drop sold.
    const sales = clearGold(190) - CLEAR_GOLD.piles * (CLEAR_GOLD.goldGain + (3 * 40 + 2 * 150) / 100);
    const clear = (past: number) => CLEAR_GOLD.piles * (CLEAR_GOLD.goldGain + (3 * 40 + past * 150) / 100) + sales;
    const days = (from: string, to: string) => (at(to) - at(from)) / 86_400_000;
    const earned = 10 * 8 * (days('2026-10-15T00:00:00Z', '2026-11-01T00:00:00Z') * clear(2) + days('2026-11-01T00:00:00Z', '2026-11-15T00:00:00Z') * clear(PAY_PAST_RAMP.gold));
    expect(earned).toBeGreaterThan(2e9);
    let n = 0;
    while (endlessRanksCost('magicFind', n + 1) <= earned) n++;
    const run = deepRun(tier(190), '2026-11-15T00:00:00Z', [10, n]);
    expect(ranksProblem(run, null, at('2026-11-15T00:00:00Z'))).toBeNull();
    // Its Hell run stands too, by its climb record's deepest tier; with neither, the allowance is tier 90's and refuses it.
    expect(ranksProblem(deepRun({ kind: 'difficulty', difficulty: 'hell' }, '2026-11-15T00:00:00Z', [10, n], 190), null, at('2026-11-15T00:00:00Z'))).toBeNull();
    expect(ranksProblem(deepRun({ kind: 'difficulty', difficulty: 'hell' }, '2026-11-15T00:00:00Z', [10, n]), null, at('2026-11-15T00:00:00Z'))).toMatch(/past 1,488,000,000$/);
  });

  test("a billion gold's ranks on 1 Nov (211 past Magic Find's ten): refused at tier 90, as before, and stands at tier 190", () => {
    expect(endlessRanksCost('magicFind', 211)).toBeLessThan(1e9);
    expect(endlessRanksCost('magicFind', 212)).toBeGreaterThan(1e9);
    const ended = '2026-11-01T20:00:00Z';
    expect(ranksProblem(deepRun(tier(90), ended, [10, 211]), null, at(ended))).toMatch(/^Magic Find 10 \+ 211: 988,264,000 gold past 856,000,000$/);
    expect(ranksProblem(deepRun(tier(190), ended, [10, 211]), null, at(ended))).toBeNull();
  });

  test("an edited save's 999 ranks are refused however deep it says it went", () => {
    const ended = '2026-11-15T00:00:00Z';
    for (const [board, deep] of [[tier(300), 300], [tier(500), 9999], [{ kind: 'difficulty', difficulty: 'hell' }, 9999]] as [RunRecord['board'], number][]) {
      const run = deepRun(board, ended, [10, 999], deep);
      run.hero.findRanks = { magicFind: [10, 999], goldFind: [10, 999] };
      expect(ranksProblem(run, null, at(ended))).toMatch(/^Magic Find 10 \+ 999, Gold Find 10 \+ 999: 166,317,462,100 gold past \d{1,2},\d{3},\d{3},\d{3}$/);
      expect(breaches(run, { releases: null, tables: null, now: at(ended), acceptDev: false }).map((b) => b.reason)).toContain('ranks');
    }
  });
});

describe("HOR-4797: the ranks the record names hold the sheet's reading to them as the most", () => {
  const at = Date.parse('2026-10-30T00:00:00Z');
  const ctx = { releases: null, tables: null, now: at, acceptDev: false };
  /** A run ended at 30 Oct showing `extra` points past Charsi's part for `ranks` over its gear, naming `named` ranks. */
  function named(ranks: [number, number], extra: number, named: [number, number] | null = ranks) {
    const hero = HEROES.edited;
    const items = [...hero.gear.map((g) => g.item), ...hero.charms.map((c) => c.item)];
    const part = charsiFindPart(ranks) + extra;
    const mf = gearFindMost('magicFind', items, hero.level, null)! + part;
    const gf = gearFindMost('goldFind', items, hero.level, null)! + part;
    const run = runOf(hero, Math.round(mf * 10) / 10, `+${Math.round(gf)}%`);
    run.endedAt = '2026-10-30T00:00:00Z';
    if (named) run.hero.findRanks = { magicFind: named, goldFind: named };
    return run;
  }

  test("a named rank's worth is the game's: ten a rank, then his endless ones", () => {
    for (const [whole, extra] of [[0, 0], [7, 0], [10, 0], [10, 40], [10, 999]] as [number, number][]) expect(charsiFindPart([whole, extra])).toBeCloseTo(10 * (whole + gameExtraWorth(extra)), 9);
  });

  test('a sheet 45 points past its 40 endless ranks: refused read off the sheet, stands when named, and is logged', () => {
    expect(ranksProblem(named([10, 40], 45, null), null, at)).toMatch(/^Magic Find 10 \+ \d+, Gold Find 10 \+ \d+: .* gold past 720,000,000$/);
    const run = named([10, 40], 45);
    expect(ranksProblem(run, null, at)).toBeNull();
    expect(breaches(run, ctx).map((b) => b.reason)).not.toContain('ranks');
    expect(findPastRanks(run, null)).toMatch(/^Magic Find [\d.]+ past [\d.]+ \(ranks 10 \+ 40, gear \d+\); Gold Find \d+ past [\d.]+ \(ranks 10 \+ 40, gear \d+\)$/);
  });

  test('a legit sheet over its named ranks is never logged', () => {
    for (const ranks of [[0, 0], [10, 0], [10, 40], [10, 300]] as [number, number][]) expect([ranks, findPastRanks(named(ranks, 0), null)]).toEqual([ranks, null]);
    expect(findPastRanks(named([10, 40], 25, null), null)).toBeNull();
  });

  test("an edited save's 999 ranks, on its screen and in its record, are refused, and the log says so", () => {
    const run = named([10, 999], 0);
    expect(ranksProblem(run, null, at)).toMatch(/^Magic Find 10 \+ 999, Gold Find 10 \+ 999: 1\d\d,\d{3},\d{3},\d{3} gold past 720,000,000$/);
    const reasons = refusals(run, ctx);
    expect(reasons).toContain('ranks');
    expect(refusalLine(run, ctx, reasons)).toMatch(/^([a-zA-Z]+\+)*ranks(\+[a-zA-Z]+)*; ranks: Magic Find 10 \+ 999, Gold Find 10 \+ 999: /);
    expect(refusalLine(run, ctx, ['build'])).toBe('build');
  });

  test('named ranks are priced as named (HOR-5357): 999 of each on a screen whose reading is 40 is refused', () => {
    // An edited save's record named 999 of each, the screen read about 40 once her gear's most was taken off.
    const run = named([10, 40], 0, [10, 999]);
    expect(ranksProblem({ ...run, hero: { ...run.hero, findRanks: undefined } }, null, at)).toBeNull();
    expect(ranksProblem(run, null, at)).toMatch(/^Magic Find 10 \+ 999, Gold Find 10 \+ 999: .* gold past 720,000,000$/);
    // Today's top players' ranks stand: 20 to 56 of each.
    for (const n of [20, 38, 56]) expect([n, ranksProblem(named([10, 40], 0, [10, n]), null, at)]).toEqual([n, null]);
  });
});
