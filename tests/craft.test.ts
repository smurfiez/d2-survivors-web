// HOR-8111: Tools of the Trade's rules (craft.ts): the tiers' numbers, the odds, the deal from the run's seed, the
// steps (pick, reroll, raise, leave), the handicaps' stack and the crafted item its recipe makes again.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  CRAFT_PICKS,
  craftBases,
  CRAFT_LINES,
  craftedItem,
  craftLines,
  craftFault,
  craftMatches,
  craftRecipe,
  craftStep,
  deal,
  dealCards,
  handicapMods,
  newCraft,
  openLines,
  raiseCost,
  replayCraft,
  resetCraftLines,
  socketsAt,
  stackHandicaps,
  tierOdds,
  tierValue,
  type CraftStep,
  idleFor,
  LINE_MOST,
  CARD_COUNT,
  clashes,
  lineStats,
  TIERS,
} from '../src/game/craft.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { affixGroups, baseOf, classBase, describeItem, larzukSockets, socketRefusal } from '../src/game/items.ts';
import { upgradeCost } from '../src/leaderboard/forge.ts';
import { onlineItemFault } from '../src/game/online/itemCheck.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { CRAFT_GROUPS, craftLineRows } from '../src/wiki/craftLines.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe('the tiers (HOR-8111)', () => {
  test('white the least, unique the most, blue and yellow a third and two thirds; +Life 1-60', () => {
    expect([0, 1, 2, 3].map((t) => tierValue(1, 60, t as 0))).toEqual([1, 21, 40, 60]);
  });

  test('no two tiers alike: a span of three starts at blue, of two at yellow, a yes/no line is unique only', () => {
    expect([0, 1, 2, 3].map((t) => tierValue(1, 3, t as 0))).toEqual([null, 1, 2, 3]);
    expect([0, 1, 2, 3].map((t) => tierValue(1, 2, t as 0))).toEqual([null, null, 1, 2]);
    expect([0, 1, 2, 3].map((t) => tierValue(1, 1, t as 0))).toEqual([null, null, null, 1]);
    for (let max = 4; max < 200; max++) {
      const values = [0, 1, 2, 3].map((t) => tierValue(1, max, t as 0));
      expect(new Set(values).size).toBe(4);
    }
  });

  test("the socket line counts the base's elite: the design's table", () => {
    expect([0, 1, 2, 3].map((t) => socketsAt(6, t as 0))).toEqual([2, 3, 5, 6]);
    expect([0, 1, 2, 3].map((t) => socketsAt(4, t as 0))).toEqual([1, 2, 3, 4]);
    expect([0, 1, 2, 3].map((t) => socketsAt(3, t as 0))).toEqual([null, 1, 2, 3]);
    expect([0, 1, 2, 3].map((t) => socketsAt(2, t as 0))).toEqual([null, null, 1, 2]);
  });

  test('the odds: 50/30/15/5 at 0% Magic Find; a big Magic Find almost never white, never none', () => {
    expect(tierOdds(0).map((p) => Math.round(p * 100))).toEqual([50, 30, 15, 5]);
    const big = tierOdds(1000);
    expect(big[0]).toBeGreaterThan(0.03);
    expect(big[0]).toBeLessThan(0.08);
    expect(big[2] + big[3]).toBeGreaterThan(tierOdds(0)[2] + tierOdds(0)[3]);
  });
});

describe('the handicaps (HOR-8111)', () => {
  test('they stack to their ceilings', () => {
    const h = stackHandicaps([
      { id: 'damage', tier: 3, kind: 'fire' },
      { id: 'damage', tier: 3, kind: 'fire' },
      { id: 'damage', tier: 0, kind: 'cold' },
      { id: 'monsters', tier: 3 },
      { id: 'monsters', tier: 3 },
      { id: 'monsters', tier: 3 },
      { id: 'monsters', tier: 3 },
      { id: 'smiths', tier: 2 },
      { id: 'smiths', tier: 3 },
      { id: 'aura', tier: 2, picks: ['might', 'conviction'] },
      { id: 'aura', tier: 3, picks: ['fanaticism', 'holyFreeze'] },
      { id: 'aura', tier: 3, picks: ['holyFreeze', 'might'] },
    ]);
    expect(h.damage).toMatchObject({ fire: -75, cold: -10 });
    expect(h.monsters).toBe(150);
    expect(h.smiths).toBe(2);
    expect(h.auras).toEqual(['might', 'fanaticism']);
  });

  test("the hero's side as gear mods: -% damage on the element's mastery, all four resistances, regeneration as D2's Heal Stamina", () => {
    const mods = handicapMods(stackHandicaps([{ id: 'damage', tier: 1, kind: 'lightning' }, { id: 'resist', tier: 2 }, { id: 'regen', tier: 3 }]));
    expect(mods).toEqual([
      { stat: 'lightningMastery', value: -15 },
      { stat: 'fireResist', value: -20 },
      { stat: 'coldResist', value: -20 },
      { stat: 'lightningResist', value: -20 },
      { stat: 'poisonResist', value: -20 },
      { stat: 'healStamina', value: -100 },
    ]);
  });
});

describe('the craft (HOR-8111)', () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });

  test.skipIf(!tables)('the weak lines are never dealt (the owner, 26 Nov: "drop 1-7"), the single skills are', () => {
    const stats = (base: string, cls: 'sorceress' | 'barbarian' = 'sorceress') => new Set(craftLines(base, cls).flatMap((l) => l.stats.map((s) => s.stat)));
    for (const [base, cls] of [['Swirling Crystal', 'sorceress'], ['Mage Plate', 'sorceress'], ['Tiara', 'sorceress'], ['Executioner Sword', 'barbarian'], ['Mesh Belt', 'barbarian']] as const) {
      const all = stats(base, cls);
      for (const weak of ['item_skillongethit', 'item_skillonkill', 'item_lightradius', 'item_attackertakesdamage', 'item_poisonlengthresist', 'magic_damage_reduction', 'hpregen']) expect(all.has(weak), `${base} ${weak}`).toBe(false);
    }
    // Flat and percent damage: gone from armour, kept on weapons.
    for (const dmg of ['coldmindam', 'firemindam', 'lightmindam', 'mindamage', 'maxdamage', 'item_maxdamage_percent']) {
      expect(stats('Tiara').has(dmg), `Tiara ${dmg}`).toBe(false);
      expect(stats('Mesh Belt', 'barbarian').has(dmg), `belt ${dmg}`).toBe(false);
    }
    expect(stats('Executioner Sword', 'barbarian').has('item_maxdamage_percent')).toBe(true);
    expect(stats('Swirling Crystal').has('coldmindam')).toBe(true);
    // The single skills stay (the owner: "keep the single skills").
    expect(craftLines('Swirling Crystal', 'sorceress').filter((l) => l.stats.some((s) => s.stat === 'item_singleskill')).length).toBeGreaterThan(10);
  });

  test("the first pick deals four of the class's exceptional bases (the owner, 26 Nov: four cards), a class base only to its class", () => {
    expect(craftBases('sorceress')).toContain('Swirling Crystal');
    expect(craftBases('barbarian')).not.toContain('Swirling Crystal');
    const cards = dealCards(newCraft('sorceress', 7, 0));
    expect(CARD_COUNT).toBe(4);
    expect(cards).toHaveLength(CARD_COUNT);
    expect(new Set(cards.map((c) => c.line)).size).toBe(CARD_COUNT);
    expect(cards.every((c) => c.handicap === null && craftBases('sorceress').includes(c.line))).toBe(true);
  });

  test("the bases follow the class (the owner, 26 Nov, HOR-8682): armour, its class's items, the weapons it wields", () => {
    const kind = (name: string) => baseOf(name)?.kind;
    // A Sorceress is never dealt a sword, a javelin or a polearm; her orbs and staves, and armour, she is.
    const sorc = craftBases('sorceress');
    expect(sorc.filter((n) => baseOf(n)?.type === 'weapon').every((n) => ['orb', 'staff'].includes(kind(n) ?? ''))).toBe(true);
    expect(sorc).not.toContain('Executioner Sword');
    expect(sorc).not.toContain('War Javelin');
    expect(sorc.some((n) => baseOf(n)?.type === 'body')).toBe(true);
    // Every class gets weapons of its own and armour, and every base it gets is one it finds as its own.
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const) {
      const bases = craftBases(cls);
      expect(bases.every((n) => classBase(cls, n)), cls).toBe(true);
      expect(bases.some((n) => baseOf(n)?.type === 'weapon'), cls).toBe(true);
      expect(bases.some((n) => baseOf(n)?.type === 'head'), cls).toBe(true);
    }
    expect(craftBases('barbarian')).toContain('Executioner Sword');
  });

  test.skipIf(!tables)('Faster Cast Rate up to 40 at the unique tier, as the type\'s best unique, never two lines of it (the owner, 26 Nov)', () => {
    const fcr = (base: string, cls: 'sorceress' | 'barbarian' = 'sorceress') =>
      craftLines(base, cls).filter((l) => l.stats.some((s) => s.stat === 'item_fastercastrate')).map((l) => [l.key, l.stats.find((s) => s.stat === 'item_fastercastrate')!.max] as const);
    // The orb's magic affix stays at 20; its unique line reaches 40 (Wizardspike's 50 held to the owner's 40).
    expect(fcr('Swirling Crystal')).toEqual([['a:g9:fcr', 20], ['u:item_fastercastrate|', LINE_MOST.item_fastercastrate]]);
    expect(LINE_MOST.item_fastercastrate).toBe(40);
    // Every other slot its best unique's: body armour Vipermagi's 30, gloves Magefist's 20, a circlet Griffon's Eye's 25.
    expect(fcr('Mage Plate')).toEqual([['u:item_fastercastrate|', 30]]);
    expect(fcr('Sharkskin Gloves')).toEqual([['u:item_fastercastrate|', 20]]);
    expect(fcr('Tiara').map(([, max]) => max)).toEqual([20, 25]);
    // The affix and the unique line share their stat: once one is taken the other is never dealt.
    const orb = craftLines('Swirling Crystal', 'sorceress');
    const affix = orb.find((l) => l.key === 'a:g9:fcr')!;
    const unique = orb.find((l) => l.key === 'u:item_fastercastrate|')!;
    expect(affix.stats[0].stat).toBe(unique.stats[0].stat);
  });

  test.skipIf(!tables)('each base once, +class and +tree skills on one item, no weapon procs for a class with no blow (HOR-8682 review)', () => {
    // The Circlet's and Coronet's chains both give the Tiara: dealt once.
    for (const cls of ['sorceress', 'barbarian'] as const) expect(new Set(craftBases(cls)).size).toBe(craftBases(cls).length);
    // This game's own affixes are a group each: a Tiara takes +Sorceress Skills and +Cold Skills together.
    const tiara = craftLines('Tiara', 'sorceress');
    const classLine = tiara.find((l) => l.key.startsWith('a:s:') && l.stats.some((s) => s.stat === 'item_addclassskills'));
    const treeLine = tiara.find((l) => l.key.startsWith('a:s:') && l.stats.some((s) => s.stat === 'item_addskill_tab'));
    expect(classLine && treeLine && classLine.group !== treeLine.group).toBe(true);
    // Procs on striking and on attack roll on a weapon blow alone: none on her staff, still on his sword.
    const procs = (cls: 'sorceress' | 'barbarian', base: string) => craftLines(base, cls).filter((l) => l.stats.some((s) => s.stat === 'item_skillonhit' || s.stat === 'item_skillonattack'));
    expect(procs('sorceress', 'Swirling Crystal')).toEqual([]);
    expect(procs('barbarian', 'Executioner Sword').length).toBeGreaterThan(0);
  });

  test.skipIf(!tables)('no line that does nothing for the class (the owner, 26 Nov, HOR-8682): a Sorceress lands no physical hit', () => {
    const stats = (cls: 'sorceress' | 'barbarian', base: string) => new Set(craftLines(base, cls).flatMap((l) => l.stats.map((s) => s.stat)));
    // Her orb is never dealt Ignore Target's Defense, Crushing Blow, Life Stolen or Open Wounds: they act on blows alone.
    const orb = stats('sorceress', 'Swirling Crystal');
    for (const stat of ['item_ignoretargetac', 'item_crushingblow', 'lifedrainmindam', 'item_openwounds']) expect(orb.has(stat), stat).toBe(false);
    // What works for her still is: Faster Cast Rate, her skills, resistances.
    expect(orb.has('item_fastercastrate')).toBe(true);
    expect(craftLines('Swirling Crystal', 'sorceress').some((l) => idleFor(l, 'sorceress'))).toBe(false);
    // A Barbarian's sword keeps them all: his blows land.
    const sword = stats('barbarian', 'Executioner Sword');
    for (const stat of ['item_ignoretargetac', 'item_crushingblow', 'lifedrainmindam']) expect(sword.has(stat), stat).toBe(true);
    // Every class but the Sorceress has physical skills, so only she loses lines.
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin'] as const) {
      const line = { key: 'x', kind: 'unique' as const, group: 'x', stats: [{ stat: 'item_ignoretargetac', min: 1, max: 1 }] };
      expect(idleFor(line, cls), cls).toBe(false);
    }
  });

  test('a deal is the seed, the pick and the deal: the same anywhere, another on a reroll', () => {
    const a = newCraft('amazon', 1234, 100);
    const b = newCraft('amazon', 1234, 100);
    deal(a);
    deal(b);
    expect(a.offer).toEqual(b.offer);
    craftStep(a, { kind: 'reroll' }, { hatred: 1, destruction: 0 });
    expect(a.offer).not.toEqual(b.offer);
    expect(a.spent.hatred).toBe(1);
  });

  test('a reroll and a raise spend their essences; none held, refused with nothing changed', () => {
    const state = newCraft('paladin', 99, 0);
    deal(state);
    const before = JSON.stringify(state);
    expect(craftStep(state, { kind: 'reroll' }, { hatred: 0, destruction: 0 })).toBe('essence');
    expect(craftStep(state, { kind: 'raise', card: 0 }, { hatred: 0, destruction: 5 })).toBe('base');
    expect(JSON.stringify(state)).toBe(before);
    expect(craftStep(state, { kind: 'leave' }, { hatred: 0, destruction: 0 })).toBe('no_base');
  });

  test('a raise costs 1, 2 and 3 Festering Essences by the tier it leaves (the economy, decided 17 Nov); too few, refused', () => {
    expect([0, 1, 2, 3].map((t) => raiseCost(t as 0 | 1 | 2 | 3))).toEqual([1, 2, 3, Infinity]);
    const state = newCraft('paladin', 99, 0);
    state.picks = [{ line: 'Base', tier: 0, handicap: null }];
    state.offer = [{ line: 'a', tier: 0, handicap: { id: 'monsterLife', tier: 0 } }];
    const raise: CraftStep = { kind: 'raise', card: 0 };
    // White to blue for 1, blue to yellow for 2, yellow to unique for 3: 6 a line taken from white to unique.
    expect(craftStep(state, raise, { hatred: 0, destruction: 1 })).toBeNull();
    expect(craftStep(state, raise, { hatred: 0, destruction: 1 })).toBe('essence');
    expect(craftStep(state, raise, { hatred: 0, destruction: 2 })).toBeNull();
    expect(craftStep(state, raise, { hatred: 0, destruction: 2 })).toBe('essence');
    expect(craftStep(state, raise, { hatred: 0, destruction: 3 })).toBeNull();
    expect(state.offer[0].tier).toBe(3);
    expect(state.spent.destruction).toBe(6);
    expect(craftStep(state, raise, { hatred: 0, destruction: 9 })).toBe('top');
    // A reroll costs one Charged Essence of Hatred.
    expect(craftStep(state, { kind: 'reroll' }, { hatred: 1, destruction: 0 })).toBeNull();
    expect(state.spent.hatred).toBe(1);
  });

  test.skipIf(!tables)('a whole craft: base, six lines, none of one group, each with its handicap; raised a tier, its handicap with it', () => {
    const steps: CraftStep[] = [{ kind: 'pick', card: 0 }];
    const state = newCraft('sorceress', 4242, 0);
    deal(state);
    craftStep(state, steps[0], { hatred: 0, destruction: 0 });
    deal(state);
    const card = state.offer![1];
    if (card.tier < 3) {
      expect(craftStep(state, { kind: 'raise', card: 1 }, { hatred: 0, destruction: 3 })).toBeNull();
      steps.push({ kind: 'raise', card: 1 });
      expect(state.offer![1].tier).toBe(card.tier + 1);
      expect(state.offer![1].handicap!.tier).toBe(card.tier + 1);
    }
    while (state.picks.length < CRAFT_PICKS) {
      const step: CraftStep = { kind: 'pick', card: 0 };
      expect(craftStep(state, step, { hatred: 0, destruction: 0 })).toBeNull();
      steps.push(step);
      deal(state);
    }
    expect(state.picks.slice(1).every((p) => p.handicap)).toBe(true);
    const groups = state.picks.slice(1).map((p) => craftLines(state.picks[0].line, 'sorceress').find((l) => l.key === p.line)!.group);
    expect(new Set(groups).size).toBe(groups.length);
    // The same steps from the same seed make the same craft.
    const again = replayCraft('sorceress', 4242, 0, steps);
    expect('state' in again && again.state.picks).toEqual(state.picks);
    // Its item: orange, named from D2's rare words, its lines its recipe's; made again the same.
    const item = craftedItem(state.picks[0].line, 'sorceress', craftRecipe(state), 'craftaaaaaaaaaaa', 99)!;
    expect(item.rarity).toBe('crafted');
    expect(item.name.split(' ')).toHaveLength(2);
    expect(craftMatches(item, 'sorceress')).toBe(true);
    expect(describeItem(item, 'sorceress', 99).lines.length).toBeGreaterThan(2);
    // A line edited isn't its recipe's.
    const forged = { ...item, stats: item.stats!.map((s, i) => (i === 0 ? { ...s, value: s.value + 1 } : s)) };
    expect(craftMatches(forged, 'sorceress')).toBe(false);
  });

  test.skipIf(!tables)("D2's uniques' lines are offered on the types their uniques carry them on, a class's own only to it", () => {
    const sword = craftLines('Dimensional Blade', 'barbarian');
    const helm = craftLines('Grand Crown', 'barbarian');
    expect(sword.some((l) => l.key === 'u:item_crushingblow|')).toBe(true);
    expect(helm.some((l) => l.kind === 'unique')).toBe(true);
    expect(sword.find((l) => l.key === 's')).toBeTruthy();
    // No Barbarian's +skills for a Sorceress.
    expect(sword.some((l) => l.cls && l.cls !== 'barbarian')).toBe(false);
  });

  test.skipIf(!tables)("a unique line's most is its type's best unique's, its least any unique's, every weapon one type (HOR-8619)", () => {
    const span = (base: string, key: string) => {
      const s = craftLines(base, 'barbarian').find((l) => l.key === key)?.stats[0];
      return s ? [s.min, s.max] : null;
    };
    // One span across every unique gave a Mage Plate a staff's +5 to All Skills, 18% Life Leech, 100% Mana Leech and
    // 75% Crushing Blow, and Demonhide Boots 100% Deadly Strike: their most is now body armour's and boots' own best.
    expect(span('Mage Plate', 'u:item_allskills|')).toEqual([1, 2]);
    expect(span('Mage Plate', 'u:lifedrainmindam|')![1]).toBeLessThan(18);
    expect(span('Mage Plate', 'u:manadrainmindam|')![1]).toBeLessThan(100);
    expect(span('Demonhide Boots', 'u:item_deadlystrike|')![1]).toBeLessThan(100);
    // Its least stays the least any unique rolls, so a line one body armour carries (Crushing Blow, 25) still climbs
    // from white to unique rather than coming at the unique tier only.
    expect(span('Mage Plate', 'u:item_crushingblow|')).toEqual([5, 25]);
    // Every weapon is one type, as the design has it: a sword takes a staff's lines, up to the best weapon's (Mang
    // Song's +5 to All Skills, Serpent Lord's 100% Mana Leech, a staff's in D2).
    expect(span('Dimensional Blade', 'u:item_allskills|')).toEqual([1, 5]);
    expect(span('Dimensional Blade', 'u:manadrainmindam|')![1]).toBe(100);
    const weaponLines = (base: string) => craftLines(base, 'barbarian').filter((l) => l.kind === 'unique').map((l) => l.key).sort();
    expect(weaponLines('Arbalest')).toEqual(weaponLines('Gothic Staff'));
  });

  test.skipIf(!tables)("Larzuk's socket on a crafted item with none is its own, legit; any more isn't (HOR-8620)", () => {
    const item = craftedItem('Mage Plate', 'barbarian', { lines: [['u:item_allskills|', 3]], seed: 5 }, 'craftlarzukaaaaa', 905)!;
    expect(item.sockets ?? 0).toBe(0);
    // Larzuk's Essence takes it, as a rare: one socket.
    expect(socketRefusal(item)).toBeNull();
    expect(larzukSockets(item)).toBe(1);
    const socketed = { ...item, sockets: larzukSockets(item) };
    expect(craftMatches(socketed, 'barbarian')).toBe(true);
    expect(craftFault(packItem(socketed)!)).toBeNull();
    expect(onlineItemFault(socketed)).toBeNull();
    // Two sockets are neither its recipe's nor Larzuk's.
    const two = { ...item, sockets: 2 };
    expect(craftMatches(two, 'barbarian')).toBe(false);
    expect(craftFault(packItem(two)!)).toMatch(/recipe/);
    // A socket line's item keeps its own count: Larzuk never sockets it (socketed already), and one more isn't legit.
    const lined = craftedItem('Mage Plate', 'barbarian', { lines: [['s', 3]], seed: 5 }, 'craftlinedaaaaaa', 905)!;
    expect(lined.sockets).toBeGreaterThan(0);
    expect(socketRefusal(lined)).toBe('socketed');
    expect(craftMatches(lined, 'barbarian')).toBe(true);
    expect(craftMatches({ ...lined, sockets: lined.sockets! + 1 }, 'barbarian')).toBe(false);
  });

  test.skipIf(!tables)("the wiki's list of lines is every line the craft deals, at each tier as its card says it (HOR-8848)", () => {
    for (const [base, cls] of [['Ring', 'sorceress'], ['Amulet', 'barbarian'], ['Swirling Crystal', 'sorceress'], ['Mage Plate', 'paladin'], ['Dimensional Blade', 'barbarian']] as const) {
      const lines = craftLines(base, cls);
      const rows = craftLineRows(base, cls);
      expect(rows.map((r) => r.key)).toEqual(lines.map((l) => l.key));
      for (const r of rows) {
        expect(r.tiers).toHaveLength(4);
        // Every line comes at the unique tier at least, and once it has a number every tier above has one.
        expect(r.tiers[3]?.length, `${base} ${r.key}`).toBeGreaterThan(0);
        const first = r.tiers.findIndex((t) => t !== null);
        expect(r.tiers.slice(first).every((t) => t !== null && t.length > 0)).toBe(true);
      }
    }
    // A socket line where the base takes sockets, never on jewellery.
    expect(craftLineRows('Mage Plate', 'paladin').find((r) => r.kind === 'socket')!.tiers[3]![0]).toMatch(/\(\d\)/);
    expect(craftLineRows('Ring', 'sorceress').some((r) => r.kind === 'socket')).toBe(false);
  });

  test.skipIf(!tables)("the wiki's unique line names the uniques its most is (HOR-8848: a Ring's Mana stolen read 7% where its affix stops at 6%)", () => {
    // Diablo II's magicsuffix.txt: a Ring's Mana stolen rolls 2-6% (of the Bat, Wraith, Vampire), Gloves' 3% (of the
    // Bat). The unique lines go to that kind of item's best unique: Manald Heal's 7%, Carrion Wind's 9% Life stolen,
    // Soul Drainer's 7% Mana and Dracul's Grasp's 10% Life on Gloves. Both rows are dealt; an item takes one of them.
    const row = (base: string, key: string) => craftLineRows(base, 'barbarian').find((r) => r.key === key)!;
    expect(row('Ring', 'a:g28:manaLeech').tiers[3]).toEqual(['6% Mana stolen per hit']);
    expect(row('Ring', 'a:g28:manaLeech').from).toBeUndefined();
    expect(row('Ring', 'u:manadrainmindam|')).toMatchObject({ tiers: [expect.anything(), expect.anything(), expect.anything(), ['7% Mana stolen per hit']], from: ['Manald Heal'] });
    expect(row('Ring', 'u:lifedrainmindam|')).toMatchObject({ tiers: [expect.anything(), expect.anything(), expect.anything(), ['9% Life stolen per hit']], from: ['Carrion Wind'] });
    expect(row('Sharkskin Gloves', 'a:g27:lifeLeech').tiers).toEqual([null, null, null, ['3% Life stolen per hit']]);
    expect(row('Sharkskin Gloves', 'u:lifedrainmindam|')).toMatchObject({ tiers: [expect.anything(), expect.anything(), expect.anything(), ['10% Life stolen per hit']], from: ["Dracul's Grasp"] });
    expect(row('Sharkskin Gloves', 'u:manadrainmindam|')).toMatchObject({ tiers: [expect.anything(), expect.anything(), expect.anything(), ['7% Mana stolen per hit']], from: ['Soul Drainer'] });
    // Every unique line names at least one, and no other line any.
    for (const [base, cls] of [['Ring', 'sorceress'], ['Amulet', 'barbarian'], ['Swirling Crystal', 'sorceress'], ['Mage Plate', 'paladin'], ['Dimensional Blade', 'barbarian']] as const) {
      for (const r of craftLineRows(base, cls)) {
        if (r.kind === 'unique') expect(r.from?.length, `${base} ${r.key}`).toBeGreaterThan(0);
        else expect(r.from, `${base} ${r.key}`).toBeUndefined();
      }
    }
  });

  test.skipIf(!tables)('a Ring and an Amulet are dealt as bases to every class, with six lines and no socket line (HOR-8847)', () => {
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const) {
      expect(craftBases(cls)).toEqual(expect.arrayContaining(['Ring', 'Amulet']));
    }
    for (const base of ['Ring', 'Amulet']) {
      const lines = craftLines(base, 'sorceress');
      expect(lines.some((l) => l.kind === 'socket')).toBe(false);
      expect(lines.some((l) => l.kind === 'unique')).toBe(true);
      // Six lines, each at the unique tier: made, checked online and packed as any crafted item.
      const picked = ['a:g115:mana', 'a:g26:life', 'a:g31:strength', 'a:g17:dexterity', 'a:g9:fcr', 'u:item_allskills|'];
      expect(picked.every((key) => lines.some((l) => l.key === key))).toBe(true);
      expect(picked).toHaveLength(CRAFT_LINES);
      const item = craftedItem(base, 'sorceress', { lines: picked.map((key) => [key, 3] as [string, 3]), seed: 7 }, 'craftjewelaaaaaa', 99)!;
      expect(item.rarity).toBe('crafted');
      expect(item.type).toBe(base === 'Ring' ? 'ring' : 'amulet');
      expect(craftMatches(item, 'sorceress')).toBe(true);
      expect(craftFault(packItem(item)!)).toBeNull();
      expect(onlineItemFault(item)).toBeNull();
      expect(describeItem(item, 'sorceress', 99).lines.length).toBeGreaterThanOrEqual(CRAFT_LINES);
      // Jewellery holds no socket: Larzuk's Essence refuses it.
      expect(larzukSockets(item)).toBe(0);
    }
  });

  test.skipIf(!tables)('two different single skills share an item, the same one never twice (HOR-8928)', () => {
    // A Sorceress belt: D2's Mesh Belt carries +Blizzard and +Glacial Spike, both "+X to one skill" (item_singleskill).
    const blizzard = 'u:item_singleskill|59';
    const glacial = 'u:item_singleskill|55';
    const lines = craftLines('Mesh Belt', 'sorceress');
    expect([blizzard, glacial].every((key) => lines.some((l) => l.key === key))).toBe(true);
    // After +Blizzard the deal still offers +Glacial Spike, never +Blizzard again.
    const state = newCraft('sorceress', 7, 0);
    state.picks.push({ line: 'Mesh Belt', tier: 0, handicap: null }, { line: blizzard, tier: 3, handicap: null });
    const open = openLines(state).map((l) => l.key);
    expect(open).toContain(glacial);
    expect(open).not.toContain(blizzard);
    // The same line twice never: after All Skills, no All Skills.
    const ring = newCraft('sorceress', 7, 0);
    ring.picks.push({ line: 'Ring', tier: 0, handicap: null }, { line: 'u:item_allskills|', tier: 3, handicap: null });
    expect(openLines(ring).some((l) => l.stats.some((s) => s.stat === 'item_allskills'))).toBe(false);
    // A recipe holding both is an item, checked online and packed as any crafted item.
    const both = craftedItem('Mesh Belt', 'sorceress', { lines: [[blizzard, 3], [glacial, 3]], seed: 7 }, 'craftskillsaaaaa', 99)!;
    expect(both).not.toBeNull();
    expect((both.stats ?? []).filter((s) => s.stat === 'item_singleskill').map((s) => s.param).sort()).toEqual([55, 59]);
    expect(craftMatches(both, 'sorceress')).toBe(true);
    expect(craftFault(packItem(both)!)).toBeNull();
    expect(onlineItemFault(both)).toBeNull();
    // The same skill twice is no recipe.
    expect(craftedItem('Mesh Belt', 'sorceress', { lines: [[blizzard, 3], [blizzard, 3]], seed: 7 }, 'craftskillsaaaab', 99)).toBeNull();
  });

  test('two lines block each other only when they say the same thing, or are the D2 affixes sharing one stat, marked in the list (HOR-8928)', () => {
    // Every class, every base, every pair of its lines: dealt together unless one says what the other does (the same
    // D2 stat with the same param), the only others the affixes sharing one stat of several, which the list marks.
    const said = (l: { stats: { stat: string; param?: number }[] }) => l.stats.map((s) => `${s.stat}|${s.param ?? ''}`);
    const marked = new Set<string>();
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const) {
      for (const base of craftBases(cls)) {
        const lines = craftLines(base, cls);
        const rows = craftLineRows(base, cls);
        for (const a of lines) {
          // A line's block: the lines the deal no longer offers once it's taken.
          const state = newCraft(cls, 7, 0);
          state.picks.push({ line: base, tier: 0, handicap: null }, { line: a.key, tier: 3, handicap: null });
          const open = new Set(openLines(state).map((l) => l.key));
          for (const b of lines) {
            const mine = new Set(said(a));
            const same = said(b).some((s) => mine.has(s));
            const blocked = !open.has(b.key);
            if (b.kind === 'socket' || a.kind === 'socket') {
              expect(blocked, `${base} ${a.key} ${b.key}`).toBe(a.key === b.key);
              continue;
            }
            expect(blocked, `${cls} ${base}: ${a.key} blocks ${b.key}`).toBe(a.key === b.key || same);
            expect(clashes(a, b), `${base} ${a.key} ${b.key}`).toBe(same && said(a).sort().join() !== said(b).sort().join());
            if (clashes(a, b)) marked.add([a.key, b.key].sort().join(' + '));
          }
          expect(rows.find((r) => r.key === a.key)!.clash, `${base} ${a.key}`).toBe(lines.some((b) => clashes(a, b)));
        }
      }
    }
    // The marked pairs: All Resistances and each single one, Enhanced Damage and Attack Rating and the affix giving both.
    expect([...marked].sort()).toEqual([
      'a:g105:enhancedDamage + a:g111:attackRatingPoints',
      'a:g110:attackRatingPoints + a:g111:attackRatingPoints',
      'a:g116:fireResist + a:g117:coldResist',
      'a:g116:fireResist + a:g118:fireResist',
      'a:g116:fireResist + a:g119:lightningResist',
      'a:g116:fireResist + a:g120:poisonResist',
    ]);
    // Two skill trees and two chances to cast share an item.
    const sorc = craftLines('Swirling Crystal', 'sorceress').filter((l) => l.stats.some((s) => s.stat === 'item_addskill_tab'));
    expect(new Set(sorc.map((l) => l.stats[0].param)).size).toBeGreaterThan(1);
  }, 60_000);

  test.skipIf(!tables)("Arrows and Bolts are dealt to the classes whose drops favour their weapon, on a bow's and a crossbow's rows (HOR-8963)", () => {
    // The owner, 2 Dec: "i think there's no quivers in ToT", then "Yes, add them". Who gets one is the drops' rule
    // (items.ts classBase): Arrows a bow's, Bolts a crossbow's.
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const) {
      for (const quiver of ['Arrows', 'Bolts']) expect(craftBases(cls).includes(quiver), `${cls} ${quiver}`).toBe(classBase(cls, quiver));
    }
    expect(craftBases('amazon')).toEqual(expect.arrayContaining(['Arrows', 'Bolts']));
    expect(craftBases('sorceress')).not.toContain('Arrows');
    expect(craftBases('barbarian')).not.toContain('Bolts');
    // The wiki's and the website's base picker list every base dealt under a group: the quivers under their own.
    for (const cls of ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const) {
      for (const base of craftBases(cls)) expect(CRAFT_GROUPS.some((g) => g.types.includes(baseOf(base)!.type)), `${cls} ${base}`).toBe(true);
    }
    for (const base of ['Arrows', 'Bolts']) {
      const lines = craftLines(base, 'amazon');
      // A dropped quiver's magic rows (affixGroups goes by its weapon's, items.ts affixType); D2 has no unique quiver and a
      // quiver holds no socket, so neither line comes.
      expect(lines.every((l) => l.kind === 'affix')).toBe(true);
      const groups = new Set(affixGroups(base, 'amazon').map((g) => `a:${g.key}`));
      expect(lines.every((l) => groups.has(l.key))).toBe(true);
      // The bow's damage lines are a quiver's point: gearTotals counts its Enhanced Damage and added damage with the
      // rest of her gear at the weapon rows' spans, so they stay, as on a weapon. Its other weak lines go, as anywhere.
      const stats = new Set(lines.flatMap((l) => l.stats.map((s) => s.stat)));
      for (const stat of ['item_maxdamage_percent', 'item_mindamage_percent', 'maxdamage', 'coldmindam', 'firemindam', 'lightmindam']) expect(stats.has(stat), `${base} ${stat}`).toBe(true);
      expect(stats.has('item_lightradius')).toBe(false);
      expect(stats.has('item_fasterattackrate')).toBe(true);
      expect(stats.has('item_addclassskills')).toBe(true);
      // Six lines at the unique tier, no two of a group or a stat: made, checked online and packed as any crafted item.
      const picked: string[] = [];
      const taken = new Set<string>();
      for (const line of lines) {
        const keys = [line.group, ...line.stats.map((s) => s.stat)];
        if (picked.length === CRAFT_LINES || keys.some((k) => taken.has(k))) continue;
        picked.push(line.key);
        keys.forEach((k) => taken.add(k));
      }
      expect(picked).toHaveLength(CRAFT_LINES);
      const item = craftedItem(base, 'amazon', { lines: picked.map((key) => [key, 3] as [string, 3]), seed: 11 }, 'craftquiveraaaaa', 99)!;
      expect(item.rarity).toBe('crafted');
      expect(item.type).toBe('quiver');
      expect(craftMatches(item, 'amazon')).toBe(true);
      expect(craftMatches(item, 'sorceress')).toBe(false);
      expect(craftFault(packItem(item)!)).toBeNull();
      expect(onlineItemFault(item)).toBeNull();
      expect(describeItem(item, 'amazon', 99).lines.length).toBeGreaterThanOrEqual(CRAFT_LINES);
      // No socket (misc.txt gemsockets 0) and no stronger base: Larzuk's Essence and the Forge's Upgrade refuse it.
      expect(larzukSockets(item)).toBe(0);
      expect(upgradeCost(item.base, item.forge, 'crafted')).toBeNull();
    }
  });
});

describe("every line's tiers rise, Normal to Unique (HOR-9014)", () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });

  // Players read a Magic card above a Unique one (Discord, 30 Nov): that was two lines of one stat, the magic affix's
  // and the uniques' (a glove's Life Stolen, the affix's 3% at Unique beside Dracul's Grasp's line at 5% Magic). Within
  // a line no tier gives less than the one below it, on any base, for any class.
  test.skipIf(!tables)('on every base for every class, each stat of each line climbs with its tier, and a proc its level', () => {
    let lines = 0;
    for (const { id: cls } of ROSTER) {
      for (const base of craftBases(cls)) {
        for (const line of craftLines(base, cls)) {
          if (line.kind === 'socket') continue;
          lines++;
          const rolled = TIERS.map((tier) => lineStats(line, tier));
          for (let i = 0; i < line.stats.length; i++) {
            const at = rolled.filter((r) => r !== null).map((r) => r![i]);
            for (let t = 1; t < at.length; t++) {
              expect(at[t].value, `${cls} ${base} ${line.key}`).toBeGreaterThan(at[t - 1].value);
              if (at[t].level !== undefined) expect(at[t].level!, `${cls} ${base} ${line.key} level`).toBeGreaterThanOrEqual(at[t - 1].level!);
            }
          }
        }
      }
    }
    expect(lines).toBeGreaterThan(1000);
  });
});

