import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { classSkillStat, treeStat } from '../src/game/classes/trees.ts';
import {
  describeStats,
  hasItemStats,
  itemString,
  procLevel,
  rollDefense,
  rollUniqueStats,
  statClasses,
  statMods,
  useItemStats,
  type ItemStat,
  type ItemStatData,
} from '../src/game/itemStats.ts';
import { baseList, describeItem, enhancedDefenseReduction, gearTotals, makeUnique, readItem, setGearLevelRule, type Item } from '../src/game/items.ts';
import { ITEM_STATS, SKILL } from './fixtures.ts';
import { drawFrom, seedRandom } from './random.ts';

beforeEach(() => useItemStats(ITEM_STATS));
afterEach(() => useItemStats(null));

const lines = (stats: ItemStat[], clvl = 1) => describeStats(stats, clvl).map((l) => l.text);
/** Every roll at its least (0) or its most (just under 1). */
const rollAt = (value: number) => drawFrom(Math.random).mockReturnValue(value);
const find = (stats: ItemStat[] | null, stat: string) => stats?.filter((s) => s.stat === stat);

describe('the tables', () => {
  test('without them a unique has nothing to roll or say', () => {
    useItemStats(null);
    expect(hasItemStats()).toBe(false);
    expect(rollUniqueStats('Nagelring', 10)).toBeNull();
    expect(lines([{ stat: 'item_allskills', value: 1 }])).toEqual([]);
    expect(rollDefense('Dusk Shroud', [])).toBeUndefined();
    expect(itemString('ItemStats1h')).toBe('');
  });

  test('a file without uniques or stats counts as none', () => {
    useItemStats({ ...ITEM_STATS, uniques: undefined } as unknown as ItemStatData);
    expect(hasItemStats()).toBe(false);
    useItemStats({ ...ITEM_STATS, stats: undefined } as unknown as ItemStatData);
    expect(hasItemStats()).toBe(false);
  });

  test("the item box's own strings come from them", () => {
    expect(hasItemStats()).toBe(true);
    expect(itemString('ItemStats1h')).toBe('Defense:');
  });
});

describe('rollUniqueStats', () => {
  test('null for a unique the tables lack', () => {
    expect(rollUniqueStats("Tyrael's Might", 87)).toBeNull();
  });

  test("each property rolls in uniqueitems.txt's range, both ends in", () => {
    rollAt(0);
    expect(rollUniqueStats('Nagelring', 10)).toEqual([
      { stat: 'item_magicbonus', value: 15 },
      { stat: 'item_attackertakesdamage', value: 3 },
      { stat: 'item_maxmana_percent', value: 25 },
    ]);
    rollAt(0.999999);
    expect(find(rollUniqueStats('Nagelring', 10), 'item_magicbonus')).toEqual([{ stat: 'item_magicbonus', value: 30 }]);
  });

  test("one roll goes on all four resistances (D2's res-all)", () => {
    for (let seed = 1; seed <= 50; seed++) {
      seedRandom(seed);
      const stats = rollUniqueStats('The Stone of Jordan', 29)!;
      const resists = ['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => find(stats, stat)![0].value);
      expect(new Set(resists).size).toBe(1);
      expect(resists[0]).toBeGreaterThanOrEqual(10);
      expect(resists[0]).toBeLessThanOrEqual(20);
    }
  });

  test('per-level stats take par, an element damage its min and max as given', () => {
    seedRandom(3);
    const stats = rollUniqueStats('The Stone of Jordan', 29);
    expect(find(stats, 'item_hp_perlevel')).toEqual([{ stat: 'item_hp_perlevel', value: 12 }]);
    expect(find(stats, 'lightmindam')).toEqual([{ stat: 'lightmindam', value: 1 }]);
    expect(find(stats, 'lightmaxdam')).toEqual([{ stat: 'lightmaxdam', value: 12 }]);
  });

  test("a proc's level, where uniqueitems.txt gives 0, from the item level: the Rising Sun's Meteor is 13 at 73", () => {
    const proc = (ilvl: number) => find(rollUniqueStats('The Rising Sun', ilvl), 'item_skillongethit')![0];
    expect(proc(73)).toEqual({ stat: 'item_skillongethit', value: 2, param: SKILL.meteor, level: 13 });
    // From the skill's reqlevel (Meteor's 24) to its maxlvl (20) at 99, at least 1.
    expect(proc(24).level).toBe(1);
    expect(proc(10).level).toBe(1);
    expect(proc(99).level).toBe(20);
    expect(proc(120).level).toBe(20);
  });

  test("D2's rule for a level 0 (HOR-2826): a level for every 4 item levels past reqlevel, plus one, never under the old scale", () => {
    // Fire Bolt (reqlevel 1, maxlvl 20), as Stormrider's Charged Bolt: 15 at item level 60 and 19 at 73, where the old
    // scale of 1-99 onto 1-20 gave 12 and 14.
    expect(procLevel(SKILL.fireBolt, 0, 60)).toBe(15);
    expect(procLevel(SKILL.fireBolt, 0, 73)).toBe(19);
    expect(procLevel(SKILL.fireBolt, 0, 85)).toBe(20);
    // Meteor (reqlevel 24): 13 at 73 either way; at 99 D2's 19 would be under the old 20, which it keeps.
    expect(procLevel(SKILL.meteor, 0, 73)).toBe(13);
    expect(procLevel(SKILL.meteor, 0, 99)).toBe(20);
    // A level given stands.
    expect(procLevel(SKILL.fireBolt, 7, 99)).toBe(7);
  });

  test("an element's or a class's skills keep the property's val as their param", () => {
    expect(find(rollUniqueStats('The Rising Sun', 73), 'item_elemskill')).toEqual([{ stat: 'item_elemskill', value: 2, param: 1 }]);
  });

  test('a single skill names it by par; charges are min charges at level max', () => {
    rollAt(0);
    const stats = rollUniqueStats('Bane Ash', 7);
    expect(find(stats, 'item_singleskill')).toEqual([
      { stat: 'item_singleskill', value: 4, param: SKILL.fireBolt },
      { stat: 'item_singleskill', value: 2, param: SKILL.warmth },
    ]);
    expect(find(stats, 'item_charged_skill')).toEqual([{ stat: 'item_charged_skill', value: 30, param: SKILL.fireBolt, level: 3 }]);
  });

  test("Enhanced Damage's one roll goes on the weapon's min and max alike", () => {
    seedRandom(11);
    const stats = rollUniqueStats('Bane Ash', 7)!;
    expect(find(stats, 'item_maxdamage_percent')![0].value).toBe(find(stats, 'item_mindamage_percent')![0].value);
  });

  test('one of a range of skills, at the level par gives (func 12)', () => {
    rollAt(0);
    expect(find(rollUniqueStats("Ormus' Robes", 83), 'item_singleskill')).toEqual([{ stat: 'item_singleskill', value: 3, param: SKILL.fireBolt }]);
    rollAt(0.999999);
    expect(find(rollUniqueStats("Ormus' Robes", 83), 'item_singleskill')).toEqual([{ stat: 'item_singleskill', value: 3, param: SKILL.warmth }]);
  });

  test('the same seed rolls the same unique', () => {
    seedRandom(42);
    const first = rollUniqueStats('The Stone of Jordan', 29);
    seedRandom(42);
    expect(rollUniqueStats('The Stone of Jordan', 29)).toEqual(first);
  });
});

describe('rollDefense', () => {
  test("anywhere in armor.txt's range, or its most plus one with Enhanced Defense", () => {
    for (let seed = 1; seed <= 20; seed++) {
      seedRandom(seed);
      const defense = rollDefense('Dusk Shroud', [])!;
      expect(defense).toBeGreaterThanOrEqual(361);
      expect(defense).toBeLessThanOrEqual(467);
    }
    expect(rollDefense('Dusk Shroud', [{ stat: 'item_armor_percent', value: 80 }])).toBe(468);
  });

  test('none for a base without defense', () => {
    expect(rollDefense('Short Staff', [])).toBeUndefined();
    expect(rollDefense('Ring', [{ stat: 'item_armor_percent', value: 80 }])).toBeUndefined();
    expect(rollDefense('Plate Mail', [])).toBeUndefined();
  });
});

describe('statMods', () => {
  const mods = (stat: string, value: number, param?: number) => statMods([{ stat, value, ...(param !== undefined && { param }) }]);

  test('what each D2 stat does here', () => {
    expect(mods('item_allskills', 2)).toEqual([{ stat: 'allSkills', value: 2 }]);
    expect(mods('item_magicbonus', 23)).toEqual([{ stat: 'magicFind', value: 23 }]);
    // Replenish Life and Damage Reduced by N in D2's points, as a magic affix's; gearTotals makes them a third of a life
    // a second and of a percent of Damage Reduction (HOR-313).
    expect(mods('hpregen', 9)).toEqual([{ stat: 'replenishLife', value: 9 }]);
    expect(mods('item_fasterattackrate', 20)).toEqual([{ stat: 'attackSpeed', value: 20 }]);
    // Enhanced Defense as a magic armour's: gearTotals makes it the item's own Damage Reduction (HOR-312).
    expect(mods('item_armor_percent', 80)).toEqual([{ stat: 'enhancedDefense', value: 80 }]);
    expect(mods('armorclass', 60)).toEqual([{ stat: 'damageReduction', value: 1 }]);
    expect(mods('normal_damage_reduction', 6)).toEqual([{ stat: 'damageReduced', value: 6 }]);
    // As D2 words it, "+100 to Attack Rating"; gearTotals makes it 25% Attack Rating (HOR-230).
    expect(mods('tohit', 100)).toEqual([{ stat: 'attackRatingPoints', value: 100 }]);
    expect(mods('lightmaxdam', 12)).toEqual([{ stat: 'lightningMaxDamage', value: 12 }]);
    expect(mods('magicmaxdam', 12)).toEqual([{ stat: 'magicMaxDamage', value: 12 }]);
    expect(mods('manadrainmindam', 5)).toEqual([{ stat: 'manaLeech', value: 5 }]);
    // HOR-171's: mana as Faster Cast Rate, a quarter percent a point; a shield's block; what a blow does to a monster.
    expect(mods('item_maxmana_percent', 25)).toEqual([{ stat: 'fcr', value: 6.25 }]);
    expect(mods('toblock', 20)).toEqual([{ stat: 'block', value: 20 }]);
    expect(mods('item_freeze', 3)).toEqual([{ stat: 'freezeTarget', value: 3 }]);
    expect(mods('item_howl', 64)).toEqual([{ stat: 'fleeTarget', value: 50 }]);
    expect(mods('item_replenish_durability', 1)).toEqual([]);
  });

  test("Enhanced Damage, a caster's weapon's too (HOR-3074)", () => {
    expect(mods('item_maxdamage_percent', 50)).toEqual([{ stat: 'enhancedDamage', value: 50 }]);
  });

  test("poison as D2's min and max a frame, the length on the min (HOR-235)", () => {
    const stats = [
      { stat: 'poisonmindam', value: 256 },
      { stat: 'poisonlength', value: 75 },
    ];
    expect(statMods(stats)).toEqual([{ stat: 'poisonMinDamage', value: 256, length: 75 }]);
    // Hellplague's: pois-min 48, pois-max 96, pois-len 150 (uniqueitems.txt).
    const hellplague = [
      { stat: 'poisonmindam', value: 48 },
      { stat: 'poisonmaxdam', value: 96 },
      { stat: 'poisonlength', value: 150 },
    ];
    expect(statMods(hellplague)).toEqual([
      { stat: 'poisonMinDamage', value: 48, length: 150 },
      { stat: 'poisonMaxDamage', value: 96 },
    ]);
    // Without a length it lasts no time: no length on its mod.
    expect(statMods([{ stat: 'poisonmindam', value: 48 }])).toEqual([{ stat: 'poisonMinDamage', value: 48 }]);
  });

  test("+skills by D2's element, class and skill tab params", () => {
    expect(mods('item_elemskill', 1, 1)).toEqual([{ stat: 'fireSkills', value: 1 }]);
    expect(mods('item_elemskill', 1, 2)).toEqual([{ stat: 'lightningSkills', value: 1 }]);
    expect(mods('item_elemskill', 1, 4)).toEqual([{ stat: 'coldSkills', value: 1 }]);
    expect(mods('item_elemskill', 1, 3)).toEqual([]);
    expect(mods('item_addclassskills', 2, 1)).toEqual([{ stat: classSkillStat('sorceress'), value: 2 }]);
    expect(mods('item_addclassskills', 2, 7)).toEqual([]);
    expect(mods('item_addskill_tab', 3, 0)).toEqual([{ stat: treeStat('amazon', 1), value: 3 }]);
    expect(mods('item_addskill_tab', 3, 5)).toEqual([{ stat: treeStat('sorceress', 3), value: 3 }]);
    expect(mods('item_addskill_tab', 3, 21)).toEqual([]);
  });

  test("+N to one skill where the class's kit has it, as a skill or a passive (HOR-386)", () => {
    expect(mods('item_singleskill', 4, SKILL.fireBolt)).toEqual([{ stat: 'skill:fireBolt', value: 4 }]);
    // Warmth is a passive here, which gear's levels raise too.
    expect(mods('item_singleskill', 2, SKILL.warmth)).toEqual([{ stat: 'skill:warmth', value: 2 }]);
    expect(mods('item_singleskill', 2, 999)).toEqual([]);
  });

  test('a saved name that is no stat does nothing', () => {
    for (const stat of ['__proto__', 'constructor', 'hasOwnProperty', 'tostring']) expect(mods(stat, 1)).toEqual([]);
  });
});

describe('statClasses', () => {
  test("skill tabs', class skills' and single skills' classes; anything else is anyone's", () => {
    expect(statClasses([{ stat: 'item_addskill_tab', value: 1, param: 3 }])).toEqual(['sorceress']);
    expect(statClasses([{ stat: 'item_addclassskills', value: 1, param: 0 }])).toEqual(['amazon']);
    // Bane Ash's Warmth is the Sorceress's, though it's a passive here.
    expect(statClasses([{ stat: 'item_singleskill', value: 2, param: SKILL.warmth }])).toEqual(['sorceress']);
    expect(statClasses([{ stat: 'item_singleskill', value: 2, param: 999 }])).toEqual([]);
    expect(statClasses([{ stat: 'item_allskills', value: 2 }])).toEqual([]);
  });
});

describe('describeStats', () => {
  // [descfunc, stat, value, param/level, character level, D2's line]
  test.each([
    [1, 'item_allskills', 2, {}, 1, '+2 to All Skills'],
    [2, 'item_magicbonus', 23, {}, 1, '23% Better Chance of Getting Magic Items'],
    [2, 'item_maxmana_percent', 25, {}, 1, 'Increase Maximum Mana 25%'],
    [3, 'item_attackertakesdamage', 3, {}, 1, 'Attacker Takes Damage of 3'],
    [4, 'item_fasterattackrate', 20, {}, 1, '+20% Increased Attack Speed'],
    [4, 'fireresist', 30, {}, 1, 'Fire Resist +30%'],
    [4, 'fireresist', -10, {}, 1, 'Fire Resist -10%'],
    [5, 'item_howl', 64, {}, 1, 'Hit Causes Monster to Flee 50%'],
    [6, 'item_hp_perlevel', 12, {}, 10, '+15 to Life (Based on Character Level)'],
    [6, 'item_hp_perlevel', 12, {}, 1, '+1 to Life (Based on Character Level)'],
    [6, 'item_tohit_perlevel', 5, {}, 10, '+25 to Attack Rating (Based on Character Level)'],
    [7, 'item_deadlystrike_perlevel', 12, {}, 20, 'Deadly Strike 30% (Based on Character Level)'],
    [8, 'item_gold_perlevel', 10, {}, 8, '+10% Extra Gold from Monsters (Based on Character Level)'],
    [9, 'item_thorns_perlevel', 8, {}, 12, 'Attacker Takes Damage of 12 (Based on Character Level)'],
    [11, 'item_replenish_durability', 4, {}, 1, 'Repairs 1 durability in 25 seconds'],
    [12, 'item_freeze', 1, {}, 1, 'Freezes Target'],
    [12, 'item_freeze', 3, {}, 1, 'Freezes Target +3'],
    [13, 'item_addclassskills', 2, { param: 1 }, 1, '+2 to Sorceress Skill Levels'],
    [14, 'item_addskill_tab', 2, { param: 3 }, 1, '+2 to Fire Skills (Sorceress Only)'],
    [15, 'item_skillongethit', 2, { param: SKILL.meteor, level: 13 }, 1, '2% Chance to cast level 13 Meteor when struck'],
    [16, 'item_aura', 4, { param: SKILL.might }, 1, 'Level 4 Might Aura When Equipped'],
    [19, 'item_poisonlengthresist', 25, {}, 1, 'Poison Length Reduced by 25%'],
    [20, 'item_fractionaltargetac', 25, {}, 1, '-25% Target Defense'],
    [21, 'item_damagetargetac', 50, {}, 1, '-50 Monster Defense Per Hit'],
    [24, 'item_charged_skill', 30, { param: SKILL.fireBolt, level: 3 }, 1, 'Level 3 Fire Bolt (30/30 Charges)'],
    [27, 'item_singleskill', 2, { param: SKILL.warmth }, 1, '+2 to Warmth (Sorceress Only)'],
    [28, 'item_nonclassskill', 1, { param: SKILL.fireBolt }, 1, '+1 to Fire Bolt'],
  ] as const)('descfunc %i: %s %i', (_, stat, value, extra, clvl, text) => {
    expect(lines([{ stat, value, ...extra }], clvl)).toEqual([text]);
  });

  test('no line where D2 shows none, or the tables lack the skill, class or stat', () => {
    expect(lines([{ stat: 'item_replenish_durability', value: 0 }])).toEqual([]);
    expect(lines([{ stat: 'item_skillongethit', value: 2, param: 999, level: 1 }])).toEqual([]);
    expect(lines([{ stat: 'item_addclassskills', value: 2, param: 9 }])).toEqual([]);
    expect(lines([{ stat: 'item_addskill_tab', value: 2, param: 30 }])).toEqual([]);
    expect(lines([{ stat: 'item_elemskill', value: 2, param: 1 }])).toEqual([]);
    expect(lines([{ stat: 'poisonmindam', value: 256 }])).toEqual([]);
  });

  test('a saved name that is no stat says nothing', () => {
    expect(lines(['__proto__', 'constructor', 'hasOwnProperty', 'tostring'].map((stat) => ({ stat, value: 1 })))).toEqual([]);
  });

  test("lines for one class carry it, for D2's red on another", () => {
    const line = (stat: ItemStat) => describeStats([stat], 1)[0];
    expect(line({ stat: 'item_addskill_tab', value: 2, param: 3 }).cls).toBe('sorceress');
    expect(line({ stat: 'item_addclassskills', value: 2, param: 0 }).cls).toBe('amazon');
    expect(line({ stat: 'item_singleskill', value: 2, param: SKILL.magicArrow })).toMatchObject({ text: '+2 to Magic Arrow (Amazon Only)', cls: 'amazon' });
    expect(line({ stat: 'item_nonclassskill', value: 1, param: SKILL.fireBolt }).cls).toBeUndefined();
  });

  test("Enhanced Damage on min and max alike is one line; otherwise each is D2's own", () => {
    const ed = (min: number, max: number) =>
      lines([
        { stat: 'item_maxdamage_percent', value: max },
        { stat: 'item_mindamage_percent', value: min },
      ]);
    expect(ed(55, 55)).toEqual(['+55% Enhanced Damage']);
    expect(ed(50, 55)).toEqual(['+50% Enhanced Minimum Damage', '+55% Enhanced Maximum Damage']);
  });

  test("an element's min and max damage are one line", () => {
    const pair = (min: number, max: number) =>
      lines([
        { stat: 'lightmindam', value: min },
        { stat: 'lightmaxdam', value: max },
      ]);
    expect(pair(1, 12)).toEqual(['Adds 1-12 Lightning Damage']);
    expect(pair(5, 5)).toEqual(['+5 Lightning Damage']);
    expect(lines([{ stat: 'lightmaxdam', value: 12 }])).toEqual(['+12 to Maximum Lightning Damage']);
    expect(
      lines([
        { stat: 'coldmindam', value: 4 },
        { stat: 'coldmaxdam', value: 8 },
        { stat: 'coldlength', value: 75 },
      ]),
    ).toEqual(['Adds 4-8 Cold Damage']);
  });

  test("poison as its dose in all and the seconds it lasts (256ths of a point a frame, 25 frames a second)", () => {
    const poison = (min: number, max: number) =>
      lines([
        { stat: 'poisonmindam', value: min },
        { stat: 'poisonmaxdam', value: max },
        { stat: 'poisonlength', value: 75 },
      ]);
    expect(poison(256, 512)).toEqual(['Adds 75-150 Poison Damage over 3 Seconds']);
    expect(poison(256, 256)).toEqual(['+75 Poison Damage over 3 Seconds']);
  });

  test('a whole group alike is one line: all four resistances, all four attributes', () => {
    const resists = (fire: number, light: number, cold: number, poison?: number) =>
      lines([
        { stat: 'fireresist', value: fire },
        { stat: 'lightresist', value: light },
        { stat: 'coldresist', value: cold },
        ...(poison !== undefined ? [{ stat: 'poisonresist', value: poison }] : []),
      ]);
    expect(resists(20, 20, 20, 20)).toEqual(['All Resistances +20']);
    // Unalike, or one missing: each its own, by descpriority (cold, lightning, fire, poison).
    expect(resists(20, 20, 20, 15)).toEqual(['Cold Resist +20%', 'Lightning Resist +20%', 'Fire Resist +20%', 'Poison Resist +15%']);
    expect(resists(20, 20, 20)).toEqual(['Cold Resist +20%', 'Lightning Resist +20%', 'Fire Resist +20%']);
    expect(lines(['strength', 'dexterity', 'vitality', 'energy'].map((stat) => ({ stat, value: 2 })))).toEqual(['+2 to all Attributes']);
  });

  test('highest descpriority first; equals stay in the order they were rolled', () => {
    const fireBolt = { stat: 'item_singleskill', value: 4, param: SKILL.fireBolt };
    const warmth = { stat: 'item_singleskill', value: 2, param: SKILL.warmth };
    const stats = [{ stat: 'item_magicbonus', value: 23 }, fireBolt, { stat: 'item_allskills', value: 1 }, warmth];
    expect(lines(stats)).toEqual([
      '+1 to All Skills',
      '+4 to Fire Bolt (Sorceress Only)',
      '+2 to Warmth (Sorceress Only)',
      '23% Better Chance of Getting Magic Items',
    ]);
    expect(lines([warmth, fireBolt])).toEqual(['+2 to Warmth (Sorceress Only)', '+4 to Fire Bolt (Sorceress Only)']);
  });

  test("HOR-2216: the same stat twice is one line of their sum, as D2 adds them (Swordback Hold's thorns)", () => {
    const thorns = { stat: 'item_attackertakesdamage', value: 5 };
    const stats = [thorns, { stat: 'item_magicbonus', value: 20 }, { ...thorns }];
    expect(lines(stats)).toEqual(['Attacker Takes Damage of 10', '20% Better Chance of Getting Magic Items']);
    // The effect sums too.
    expect(statMods(stats).filter((m) => m.stat === 'thorns').reduce((sum, m) => sum + m.value, 0)).toBe(10);
    // Another skill or another proc is its own line.
    const warmth = { stat: 'item_singleskill', value: 2, param: SKILL.warmth };
    const fireBolt = { stat: 'item_singleskill', value: 1, param: SKILL.fireBolt };
    expect(lines([warmth, fireBolt])).toEqual(['+2 to Warmth (Sorceress Only)', '+1 to Fire Bolt (Sorceress Only)']);
    expect(lines([warmth, { ...warmth }])).toEqual(['+4 to Warmth (Sorceress Only)']);
  });

  test('a property with nothing to do here reads greyed', () => {
    const inert = (stats: ItemStat[]) => describeStats(stats, 1).map((l) => l.inert);
    expect(inert([{ stat: 'item_replenish_durability', value: 1 }])).toEqual([true]);
    expect(inert([{ stat: 'item_maxmana_percent', value: 25 }])).toEqual([false]);
    expect(inert([{ stat: 'item_magicbonus', value: 25 }])).toEqual([false]);
    expect(inert([{ stat: 'item_singleskill', value: 2, param: SKILL.warmth }])).toEqual([false]);
    expect(inert([{ stat: 'item_singleskill', value: 2, param: SKILL.fireBolt }])).toEqual([false]);
    const ed = [
      { stat: 'item_maxdamage_percent', value: 50 },
      { stat: 'item_mindamage_percent', value: 50 },
    ];
    expect(inert(ed)).toEqual([false]);
  });
});

describe("a unique's hover box", () => {
  test("D2's order: defense raised by its properties, its Required Level (HOR-451), then the properties", () => {
    rollAt(0);
    const robes = makeUnique({ name: "Ormus' Robes", base: 'Dusk Shroud' }, 20, 83);
    expect(robes.defense).toBe(468);
    const box = describeItem(robes, 'sorceress', 1);
    // Ormus' Robes ask level 75 (uniqueitems.txt lvl req), in red for a level 1 hero (HOR-451); no item asks Strength
    // or Dexterity (HOR-175), though the Dusk Shroud's row asks 77 Strength.
    expect(box.lines.map((l) => l.text)).toEqual([
      'Defense: 819',
      'Required Level: 75',
      '+3 to Fire Bolt (Sorceress Only)',
      '+75% Enhanced Defense',
    ]);
    // Raised by Enhanced Defense: blue, as a property.
    expect(box.lines[0].implicit).toBe(false);
    // White with the game's rule off (HOR-490); red below 75 when gearLevelRule is on.
    expect(box.lines[1].unusable).toBe(false);
    setGearLevelRule(true);
    expect(describeItem(robes, 'sorceress', 1).lines[1].unusable).toBe(true);
    expect(describeItem(robes, 'sorceress', 75).lines[1].unusable).toBe(false);
    setGearLevelRule(false);
    expect(describeItem(robes, 'amazon', 1).lines.find((l) => l.text.includes('Fire Bolt'))?.unusable).toBe(true);
  });

  test("a caster's weapon: its damage, and its Enhanced Damage not greyed, as it raises its attacks (HOR-3074)", () => {
    rollAt(0);
    const staff = makeUnique({ name: 'Bane Ash', base: 'Short Staff' }, 3, 7);
    const box = describeItem(staff, 'sorceress', 1);
    expect(box.lines.map((l) => [l.text, !!l.inert])).toEqual([
      ['Two-Hand Damage: 1 to 7', false],
      ['Required Level: 5', false],
      ['+20% Increased Attack Speed', false],
      ['+50% Enhanced Damage', false],
      ['+4 to Fire Bolt (Sorceress Only)', false],
      ['+2 to Warmth (Sorceress Only)', false],
      ['Level 3 Fire Bolt (30/30 Charges)', false],
    ]);
  });
});

describe('HOR-312: Enhanced Defense, one rule from any source', () => {
  /** A magic armour of `ed`% Enhanced Defense, with its base's own Damage Reduction (`base`, as a unique's). */
  const magic = (name: string, ed: number, base: number): Item => {
    const { type } = baseList().find((b) => b.name === name)!;
    const mods: Item['mods'] = [{ stat: 'damageReduction', value: base, implicit: true }, { stat: 'enhancedDefense', value: ed }];
    return { id: 'm', base: name, type, rarity: 'magic', name, level: 0, mods };
  };
  const own = (item: Item) => item.mods.find((m) => m.implicit && m.stat === 'damageReduction')?.value ?? 0;

  test("a unique's Enhanced Defense is its own Damage Reduction, 15 × ln(1 + ED%), as a magic armour's", () => {
    rollAt(0);
    // Ormus' Robes roll 75% at their least: 8.4 points, as a magic armour's 75%, where HOR-164's ÷40 made it 1.9.
    const robes = makeUnique({ name: "Ormus' Robes", base: 'Dusk Shroud' }, 20, 83);
    expect(robes.mods.filter((m) => m.stat === 'enhancedDefense')).toEqual([{ stat: 'enhancedDefense', value: 75 }]);
    const withRobes = gearTotals({ body: robes }).damageReduction;
    expect(withRobes).toBeCloseTo(gearTotals({ body: magic('Dusk Shroud', 75, own(robes)) }).damageReduction, 6);
    const bare = gearTotals({ body: { ...robes, mods: robes.mods.filter((m) => m.implicit) } }).damageReduction;
    expect(withRobes - bare).toBeCloseTo(enhancedDefenseReduction(75), 6);
    expect(enhancedDefenseReduction(75)).toBeCloseTo(8.39, 2);
  });

  test('each item its own: a unique beside a magic armour adds up as two magic ones', () => {
    rollAt(0);
    const robes = makeUnique({ name: "Ormus' Robes", base: 'Dusk Shroud' }, 20, 83);
    const both = gearTotals({ body: robes, head: magic('Cap', 75, 2) }).damageReduction;
    expect(both).toBeCloseTo(gearTotals({ body: magic('Dusk Shroud', 75, own(robes)), head: magic('Cap', 75, 2) }).damageReduction, 6);
  });

  test("a saved unique's mods follow from its stats: one saved under HOR-164's ÷40 takes the new rule", () => {
    rollAt(0);
    const robes = makeUnique({ name: "Ormus' Robes", base: 'Dusk Shroud' }, 20, 83);
    const old = { ...robes, mods: robes.mods.map((m) => (m.stat === 'enhancedDefense' ? { stat: 'damageReduction', value: 75 / 40 } : m)) };
    expect(readItem(JSON.parse(JSON.stringify(old)))?.mods).toEqual(robes.mods);
  });
});

// HOR-2216, over the extracted tables where the checkout has them (not a cloud session's).
const TABLES = 'public/d2/itemstats.json';
describe.skipIf(!existsSync(TABLES))("HOR-2216: D2's uniques, each line once", () => {
  beforeEach(() => useItemStats(JSON.parse(readFileSync(TABLES, 'utf8')) as ItemStatData));

  test('Swordback Hold reads Attacker Takes Damage of 10, once', () => {
    const text = lines(rollUniqueStats('Swordback Hold', 20)!, 20);
    expect(text.filter((t) => t.startsWith('Attacker Takes Damage'))).toEqual(['Attacker Takes Damage of 10']);
  });

  test('no unique prints the same line twice', () => {
    const twice: string[] = [];
    for (const name of Object.keys(JSON.parse(readFileSync(TABLES, 'utf8')).uniques as object)) {
      const text = lines(rollUniqueStats(name, 99) ?? [], 50);
      if (new Set(text).size !== text.length) twice.push(`${name}: ${text.join(' / ')}`);
    }
    expect(twice).toEqual([]);
  });
});
