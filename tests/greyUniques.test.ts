// HOR-754: the grey unique properties with a counterpart here, given D2 1.14's effect (the combat audit's §5 "Inert"
// and summary row 15). The numbers are D2's, by hand: itemstatcost.txt's rows and the uniques that roll them in
// uniqueitems.txt (Dragonscale's +10 Hydra, Wolfhowl's +3-6 Werewolf, Lycanthropy and Feral Rage, Heaven's Light's
// 15-20 Life after each Demon Kill, Woestave's -50 to Monster Defense per Hit, Undead Crown's Half Freeze Duration),
// monlvl.txt's L-AC (6 a level on Normal) and monstats.txt's commonest AC percent (84).
//
// HOR-1019: the twelve more that HOR-866's uniques brought, each by the numbers of uniqueitems.txt 1.14d (the unique's
// property and its par, min and max) and itemstatcost.txt (op, op param, op stat1): Hellslayer's Strength and Enhanced
// Maximum Damage a level, Blackoak Shield's Dexterity, The Vile Husk's Damage and Attack Rating against Undead,
// Guardian Angel's Attack Rating against Demons, Blade of Ali Baba's gold, Doombringer's +20% Life, Ondal's Wisdom's
// experience, Swordguard's Defense vs. Melee and Executioner's Justice's Decrepify on a kill.
import { existsSync, readFileSync } from 'node:fs';
import { Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { experienceGained } from '../src/game/experience.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { withGear } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { AR_PER_POINT, describeStats, statMods, useItemStats, type ItemStat, type ItemStatData } from '../src/game/itemStats.ts';
import { applyGear, describeItem, gearLevelUp, gearTotals, levelledTotals, makeUnique, uniqueList, type EquipSlot, type Item, type StatId, type StatTotals } from '../src/game/items.ts';
import { gainLevelLife, gainVitality, lendLife, lifePerLevel, lifePerVitality } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { afflict, freezePlayer, newPlayerAfflictions } from '../src/game/playerAfflictions.ts';
import { monsterDefense, strike, strikeStats } from '../src/game/strikes.ts';
import type { Player, World } from '../src/game/types.ts';
import { passiveBonus } from '../src/game/upgrades.ts';
import { castWorld, dummy } from './castWorld.ts';
import { ITEM_STATS } from './fixtures.ts';
import { drawFrom } from './random.ts';

/** skills.txt 1.14d's Ids. */
const HYDRA = 62;
const DECREPIFY = 87;
const WEREWOLF = 223;
const LYCANTHROPY = 224;
const FERAL_RAGE = 232;
const BASED = '(Based on Character Level)';
const desc = (priority: number, func: number, val: number, pos: string) => ({ priority, func, val, pos, neg: pos, str2: '' });
/** A per-level stat's description, with its descstr2 and its op param: 3, an eighth a level, or 1, a half. */
const perLevelDesc = (priority: number, func: number, pos: string, shift: 1 | 3) => ({ ...desc(priority, func, 1, pos), str2: BASED, shift });
/** uniqueitems.txt's properties: a per-level one (its par), a plain one (min to max), Enhanced Damage (dmg%). */
const perLevel = (stat: string, par: number) => ({ stats: [{ stat, func: 17 }], min: 0, max: 0, par });
const flatProp = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });
const enhanced = (value: number) => ({ stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min: value, max: value });
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  // HOR-1019's uniques, at their lvl req, with the properties it's about.
  uniques: {
    ...ITEM_STATS.uniques,
    Hellslayer: { level: 66, props: [perLevel('item_strength_perlevel', 4), perLevel('item_maxdamage_percent_perlevel', 24), enhanced(100)] },
    "Messerschmidt's Reaver": { level: 70, props: [perLevel('item_maxdamage_percent_perlevel', 20), enhanced(200)] },
    Eaglehorn: { level: 69, props: [perLevel('item_maxdamage_percent_perlevel', 16), enhanced(200)] },
    'Blackoak Shield': { level: 61, props: [perLevel('item_dexterity_perlevel', 4)] },
    'The Vile Husk': { level: 44, props: [perLevel('item_damage_undead_perlevel', 60), perLevel('item_tohit_undead_perlevel', 20)] },
    'Guardian Angel': { level: 45, props: [perLevel('item_tohit_demon_perlevel', 5)] },
    'Blade of Ali Baba': { level: 35, props: [perLevel('item_find_gold_perlevel', 20)] },
    Doombringer: { level: 69, props: [flatProp('item_maxhp_percent', 20)] },
    "Ondal's Wisdom": { level: 66, props: [flatProp('item_addexperience', 5)] },
    Swordguard: { level: 48, props: [flatProp('armorclass_vs_hth', 200)] },
    // kill-skill: its par the skill, its min the chance and its max the level.
    "Executioner's Justice": { level: 75, props: [{ stats: [{ stat: 'item_skillonkill', func: 11 }], min: 50, max: 6, par: DECREPIFY }] },
  },
  stats: {
    ...ITEM_STATS.stats,
    item_healafterdemonkill: desc(15, 1, 1, 'Life after each Demon Kill'),
    item_damagetargetac: desc(75, 1, 1, 'to Monster Defense Per Hit'),
    item_halffreezeduration: desc(19, 3, 0, 'Half Freeze Duration'),
    // HOR-1019's: descpriority, descfunc, descval and descstrpos's string, and for a per-level one its op param.
    item_strength_perlevel: perLevelDesc(66, 6, 'to Strength', 3),
    item_dexterity_perlevel: perLevelDesc(64, 6, 'to Dexterity', 3),
    item_maxdamage_percent_perlevel: perLevelDesc(128, 8, 'Enhanced Maximum Damage', 3),
    item_damage_undead_perlevel: perLevelDesc(107, 8, 'Damage to Undead', 3),
    item_find_gold_perlevel: perLevelDesc(9, 7, 'Extra Gold from Monsters', 3),
    item_tohit_undead_perlevel: perLevelDesc(105, 6, 'to Attack Rating against Undead', 1),
    item_tohit_demon_perlevel: perLevelDesc(109, 6, 'to Attack Rating against Demons', 1),
    item_maxhp_percent: desc(58, 2, 2, 'Increase Maximum Life'),
    item_addexperience: desc(11, 4, 1, 'to Experience Gained'),
    armorclass_vs_hth: desc(70, 1, 1, 'Defense vs. Melee'),
    item_skillonkill: desc(160, 15, 0, '%d%% Chance to cast level %d %s when you Kill an Enemy'),
  },
  skills: {
    ...ITEM_STATS.skills,
    [HYDRA]: { name: 'Hydra', skill: 'Hydra', cls: 'sor', reqlevel: 30, maxlvl: 20 },
    [DECREPIFY]: { name: 'Decrepify', skill: 'Decrepify', cls: 'nec', reqlevel: 24, maxlvl: 20 },
    [WEREWOLF]: { name: 'Werewolf', skill: 'Wearwolf', cls: 'dru', reqlevel: 1, maxlvl: 20 },
    [LYCANTHROPY]: { name: 'Lycanthropy', skill: 'Shape Shifting', cls: 'dru', reqlevel: 1, maxlvl: 20 },
    [FERAL_RAGE]: { name: 'Feral Rage', skill: 'Feral Rage', cls: 'dru', reqlevel: 12, maxlvl: 20 },
  },
};
beforeEach(() => useItemStats(TABLES));
afterEach(() => useItemStats(null));

const mods = (stats: ItemStat[]) => statMods(stats);
const line = (stat: ItemStat) => describeStats([stat], 1)[0];
const hero = (cls: Parameters<typeof newPlayer>[0]) => newPlayer(cls, {} as HeroView);
const wear = (cls: Parameters<typeof newPlayer>[0], stats: ItemStat[]) => {
  const p = hero(cls);
  applyGear(p, gearTotals({ ring1: { id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test', level: 1, mods: mods(stats) } }), 1);
  return p;
};

describe('+N to another class\'s skill (item_nonclassskill)', () => {
  // HOR-4792 (the owner, 30 Oct: "+N gives N"): an oskill on its own class's skill gives all of it, where D2 holds it to
  // +3 (HOR-1056 had D2's); its line is D2's, the item's +10.
  test("Dragonscale's +10 Hydra raises the Sorceress's Hydra by 10, and its line reads D2's +10, not grey", () => {
    const hydra = { stat: 'item_nonclassskill', value: 10, param: HYDRA };
    expect(mods([hydra])).toEqual([{ stat: 'oskill:hydra', value: 10 }]);
    expect(line(hydra)).toMatchObject({ text: '+10 to Hydra', inert: false });
    expect(wear('sorceress', [hydra]).skillLevels?.hydra).toBe(10);
  });

  test("Wolfhowl's +3 Werewolf, Lycanthropy and Feral Rage reach the Druid's skill and passives", () => {
    const p = wear('druid', [WEREWOLF, LYCANTHROPY, FERAL_RAGE].map((param) => ({ stat: 'item_nonclassskill', value: 3, param })));
    expect(p.skillLevels?.wearwolf).toBe(3);
    expect(passiveBonus(p, 'shapeShifting')).toBe(3);
    expect(passiveBonus(p, 'feralRage')).toBe(3);
  });

  test("the gear's oskills add up whole, beside a single skill's (HOR-4792): +10 and +2 Hydra are 12, +2 to Hydra on top 14, and off is 0", () => {
    const oskill = (value: number) => ({ id: 'o', base: 'Ring', type: 'ring' as const, rarity: 'magic' as const, name: 'Test', level: 1, mods: mods([{ stat: 'item_nonclassskill', value, param: HYDRA }]) });
    const single = { id: 's', base: 'Amulet', type: 'amulet' as const, rarity: 'magic' as const, name: 'Test', level: 1, mods: mods([{ stat: 'item_singleskill', value: 2, param: HYDRA }]) };
    const p = hero('sorceress');
    const two = gearTotals({ ring1: oskill(10), ring2: oskill(2) });
    applyGear(p, two, 1);
    expect(p.skillLevels?.hydra).toBe(12);
    const all = gearTotals({ ring1: oskill(10), ring2: oskill(2), amulet: single });
    applyGear(p, two, -1);
    applyGear(p, all, 1);
    expect(p.skillLevels?.hydra).toBe(14);
    applyGear(p, all, -1);
    expect(p.skillLevels?.hydra).toBe(0);
  });
});

describe('Life after each Demon Kill (item_healafterdemonkill)', () => {
  function kill(demon: boolean) {
    const p = wear('paladin', [{ stat: 'item_healafterdemonkill', value: 15 }]);
    const e = dummy(120, 0);
    Object.assign(e, { summoned: true, type: { ...e.type, demon } });
    const w = castWorld('paladin', [e], p);
    p.life = 10;
    damageEnemy(w, e, 1e9);
    return p.life;
  }

  test("Heaven's Light's 15 heals 15 D2 life (30 here, LIFE_SCALE 2) on a demon's death, and nothing on another's", () => {
    expect(line({ stat: 'item_healafterdemonkill', value: 15 })).toMatchObject({ text: '+15 Life after each Demon Kill', inert: false });
    expect(kill(true)).toBe(40);
    expect(kill(false)).toBe(10);
  });
});

describe('-N to Monster Defense per Hit (item_damagetargetac)', () => {
  test("a level-25 monster's Defense is 6 × 25 × 84% = 126", () => {
    const e = Object.assign(dummy(0, 0), { type: { ...dummy(0, 0).type, level: 25 } });
    expect(monsterDefense(castWorld('barbarian', [e]), e)).toBe(126);
  });

  test("Woestave's -50 takes 50 Defense off each blow, for good: more of its blows land, up to D2's 95%", () => {
    expect(line({ stat: 'item_damagetargetac', value: -50 })).toMatchObject({ text: '-50 to Monster Defense Per Hit', inert: false });
    const blows = (stats: ItemStat[]) => {
      const p = wear('barbarian', stats);
      const e = Object.assign(dummy(120, 0), { type: { ...dummy(0, 0).type, level: 25 } });
      const w: World = castWorld('barbarian', [e], p);
      w.element = 'physical';
      for (let i = 0; i < 4; i++) strike(w, e, 100);
      return e.hits;
    };
    const plain = blows([]);
    const woestave = blows([{ stat: 'item_damagetargetac', value: -50 }]);
    // Defense left 76, 26, then none of 126; a hit lands 1/(1 + Defense/AR) of the time against D2's 3/4 at full Defense.
    const landed = (left: number) => Math.min(0.95, 1 / (1 + (left / 126) / 3)) / 0.75;
    expect(woestave.map((h, i) => h / plain[i])).toEqual([landed(76), landed(26), landed(0), landed(0)].map((r) => expect.closeTo(r, 10)));
  });
});

describe('Half Freeze Duration (item_halffreezeduration)', () => {
  const world = (halfFreeze: number) => ({ difficulty: 'normal', afflictions: newPlayerAfflictions(), player: { halfFreeze }, missiles: [], art: { missiles: {} } }) as unknown as World;

  test("Undead Crown's halves a chill and a freeze on her, and two such items halve it once", () => {
    expect(line({ stat: 'item_halffreezeduration', value: 1 })).toMatchObject({ text: 'Half Freeze Duration', inert: false });
    expect(wear('necromancer', [{ stat: 'item_halffreezeduration', value: 1 }]).halfFreeze).toBe(1);
    for (const half of [1, 2]) {
      const w = world(half);
      afflict(w, { type: 'cold', damage: 10, duration: 4 });
      expect(w.afflictions.chill).toBe(2);
      // A freeze on her is a chill of its length (HOR-8238), halved: 3 s is 1.5, under the 2 s on her, and 6 s is 3.
      freezePlayer(w, 3);
      expect([w.afflictions.frozen, w.afflictions.chill]).toEqual([0, 2]);
      freezePlayer(w, 6);
      expect(w.afflictions.chill).toBe(3);
    }
    const plain = world(0);
    freezePlayer(plain, 3);
    expect([plain.afflictions.frozen, plain.afflictions.chill]).toEqual([0, 3]);
  });
});

// ——— HOR-1019 ———

/** HOR-1019's uniques, each on its D2 base (uniqueitems.txt code) and where it's worn. */
const UNIQUE: Record<string, { base: string; slot: EquipSlot }> = {
  Hellslayer: { base: 'Decapitator', slot: 'weapon' },
  "Messerschmidt's Reaver": { base: 'Champion Axe', slot: 'weapon' },
  Eaglehorn: { base: 'Crusader Bow', slot: 'weapon' },
  'Blackoak Shield': { base: 'Luna', slot: 'shield' },
  'The Vile Husk': { base: 'Tusk Sword', slot: 'weapon' },
  'Guardian Angel': { base: 'Templar Coat', slot: 'body' },
  'Blade of Ali Baba': { base: 'Tulwar', slot: 'weapon' },
  Doombringer: { base: 'Champion Sword', slot: 'weapon' },
  "Ondal's Wisdom": { base: 'Elder Staff', slot: 'weapon' },
  Swordguard: { base: 'Executioner Sword', slot: 'weapon' },
  "Executioner's Justice": { base: 'Glorious Axe', slot: 'weapon' },
};
const unique = (name: string): Item => makeUnique({ name, base: UNIQUE[name].base }, 25, 60);
const worn = (name: string) => gearTotals({ [UNIQUE[name].slot]: unique(name) });
const ring = (stat: StatId, value: number): Item => ({ id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test', level: 1, mods: [{ stat, value }] });
/** A hero of `cls` come to `level`, as a run's hero has when she's there. */
const heroAt = (cls: ClassName, level: number) => Object.assign(hero(cls), { level });
/** A hero leveled from 1 to `level` wearing `t`, a level at a time as Game.gainXp levels her (her life too). */
function leveled(t: StatTotals, level: number, cls: ClassName) {
  const p = hero(cls);
  applyGear(p, t, 1);
  while (p.level < level) {
    p.level++;
    gainLevelLife(p);
    gearLevelUp(p, t, p.level - 1);
  }
  return p;
}
/** The line `name`'s box shows a level-60 hero, the one ending with `words`. */
const boxLine = (name: string, words: string) => describeItem(unique(name), 'barbarian', 60).lines.find((l) => l.text.endsWith(words));

describe("HOR-1019: the grey stats HOR-866's uniques brought, which have a counterpart here", () => {
  // Each as one of its uniques rolls it (item_tohit_perlevel came with HOR-1023).
  test.each([
    ['Hellslayer', 'item_strength_perlevel', { value: 4 }],
    ['Blackoak Shield', 'item_dexterity_perlevel', { value: 4 }],
    ['Hellslayer', 'item_maxdamage_percent_perlevel', { value: 24 }],
    ["Schaefer's Hammer", 'item_tohit_perlevel', { value: 16 }],
    ['The Vile Husk', 'item_tohit_undead_perlevel', { value: 20 }],
    ['The Vile Husk', 'item_damage_undead_perlevel', { value: 60 }],
    ['Guardian Angel', 'item_tohit_demon_perlevel', { value: 5 }],
    ['Blade of Ali Baba', 'item_find_gold_perlevel', { value: 20 }],
    ['Doombringer', 'item_maxhp_percent', { value: 20 }],
    ["Ondal's Wisdom", 'item_addexperience', { value: 5 }],
    ['Swordguard', 'armorclass_vs_hth', { value: 200 }],
    ["Executioner's Justice", 'item_skillonkill', { value: 50, param: DECREPIFY, level: 6 }],
  ] as [string, string, Omit<ItemStat, 'stat'>][])("%s's %s does something here, and its line reads white", (_, stat, rolled) => {
    const s = { stat, ...rolled };
    expect(mods([s]).length).toBeGreaterThan(0);
    expect(line(s).inert).toBe(false);
  });
});

describe('Per-level stats at the hero’s level (itemstatcost.txt op 2: value × character level >> op param, on op stat1)', () => {
  // At character level 60: value × 60 >> 3 (an eighth a level), or >> 1 for the Attack Ratings.
  const CASES: [name: string, text: string, stat: StatId & keyof StatTotals, value: number, read: (p: Player) => number[]][] = [
    // item_strength_perlevel 4 on strength: 30. Strength's +1% physical damage a point (items.ts applyGear).
    ['Hellslayer', `+30 to Strength ${BASED}`, 'strength', 30, (p) => [p.mastery.physical, p.strDamage ?? 0]],
    // item_dexterity_perlevel 4 on dexterity: 30. Dexterity's crit, weapon damage and block (Player.dexterity).
    ['Blackoak Shield', `+30 to Dexterity ${BASED}`, 'dexterity', 30, (p) => [p.dexterity ?? 0, strikeStats(p).crit, p.dexDamage ?? 0]],
    // item_damage_undead_perlevel 60 on item_undeaddamage_percent: 450.
    ['The Vile Husk', `+450% Damage to Undead ${BASED}`, 'undeadDamage', 450, (p) => [strikeStats(p).undead]],
    // item_tohit_undead_perlevel 20 on item_undead_tohit: 600 points, a quarter of a percent each as item_undead_tohit's.
    ['The Vile Husk', `+600 to Attack Rating against Undead ${BASED}`, 'undeadAttackRating', 600 * AR_PER_POINT, (p) => [strikeStats(p).undeadCrit]],
    // item_tohit_demon_perlevel 5 on item_demon_tohit: 150 points.
    ['Guardian Angel', `+150 to Attack Rating against Demons ${BASED}`, 'demonAttackRating', 150 * AR_PER_POINT, (p) => [strikeStats(p).demonCrit]],
    // item_find_gold_perlevel 20 on item_goldbonus: 150.
    ['Blade of Ali Baba', `150% Extra Gold from Monsters ${BASED}`, 'goldFind', 150, (p) => [p.goldGain]],
  ];

  test.each(CASES)("%s at level 60: '%s', on %s as its flat stat", (name, text, stat, value) => {
    const shown = boxLine(name, text);
    expect(shown?.text).toBe(text);
    expect(shown?.inert).toBeFalsy();
    const t = worn(name);
    expect(t[stat]).toBe(0);
    expect(levelledTotals(t, 60)[stat]).toBe(value);
  });

  test.each(CASES)('%s: worn at 60 it does what the flat stat does; leveled up to 60 the same; taken off, nothing', (name, _, stat, value, read) => {
    const close = (a: number[], b: number[]) => expect(a).toEqual(b.map((v) => expect.closeTo(v, 9)));
    const flat = heroAt('barbarian', 60);
    applyGear(flat, gearTotals({ ring1: ring(stat, value) }), 1);
    const at60 = heroAt('barbarian', 60);
    applyGear(at60, worn(name), 1);
    close(read(at60), read(flat));
    const grown = leveled(worn(name), 60, 'barbarian');
    close(read(grown), read(flat));
    expect(read(leveled(worn(name), 30, 'barbarian'))).not.toEqual(read(grown));
    applyGear(grown, worn(name), -1);
    close(read(grown), read(heroAt('barbarian', 60)));
  });
});

describe("Enhanced Maximum Damage a level (item_maxdamage_percent_perlevel: op 5, a percent of the weapon's own maximum)", () => {
  // weapons.txt 1.14d's two-hand damage: Decapitator 49-137, Champion Axe 59-94, Crusader Bow 15-63; uniqueitems.txt's
  // dmg% and dmg%/lvl par, which at 60 is par × 60 >> 3.
  test.each([
    ['Hellslayer', 49, 137, 100, 180],
    ["Messerschmidt's Reaver", 59, 94, 200, 150],
    ['Eaglehorn', 15, 63, 200, 120],
  ] as const)("%s at 60: D2's blow, its least raised by its Enhanced Damage and its most by that and this too, is the Enhanced Damage it comes to", (name, min, max, ed, emd) => {
    expect(boxLine(name, BASED)?.text).toBe(`+${emd}% Enhanced Maximum Damage ${BASED}`);
    // D2: item_maxdamage_percent (op 13) and this (op 5) are both percents of the weapon's own maxdamage, its
    // item_mindamage_percent of its mindamage. Hellslayer's blow: 98 to 520.6, an average of 309.3 against 93 bare.
    const average = (min * (1 + ed / 100) + max * (1 + (ed + emd) / 100)) / 2;
    const t = worn(name);
    expect(t.enhancedDamage).toBe(ed);
    const at60 = levelledTotals(t, 60);
    expect(at60.enhancedDamage).toBeCloseTo((average / ((min + max) / 2) - 1) * 100, 9);
    // And the Attack Damage that much Enhanced Damage makes on the hero's blows.
    const item = unique(name);
    const asMuch = { ...item, mods: item.mods.flatMap((m) => (m.stat === 'maxDamagePercentPerLevel' ? [] : m.stat === 'enhancedDamage' ? [{ ...m, value: at60.enhancedDamage }] : [m])) };
    expect(at60.attackDamage).toBeCloseTo(gearTotals({ weapon: asMuch }).attackDamage, 9);
  });

  test('it grows as she levels, comes to what wearing it at that level gives, and comes off whole', () => {
    const t = worn('Hellslayer');
    const grown = leveled(t, 60, 'barbarian');
    const at60 = heroAt('barbarian', 60);
    applyGear(at60, t, 1);
    expect(grown.weaponDamage).toBeCloseTo(at60.weaponDamage, 9);
    expect(grown.weaponDamage).toBeGreaterThan(leveled(t, 30, 'barbarian').weaponDamage);
    applyGear(grown, t, -1);
    expect(grown.weaponDamage).toBeCloseTo(heroAt('barbarian', 60).weaponDamage, 9);
  });

  test("a caster's orb, wand or staff's too, as its Enhanced Damage (HOR-3074): for its attacks, never its spells", () => {
    expect(statMods([{ stat: 'item_maxdamage_percent_perlevel', value: 24 }])).toEqual([{ stat: 'maxDamagePercentPerLevel', value: 24 }]);
  });
});

describe("Increase Maximum Life (item_maxhp_percent: op 11, a share of the maxhp stat's base value and items' maxhp)", () => {
  const doombringer = () => worn('Doombringer');

  test("Doombringer's 20% on a level-1 Paladin: charstats.txt's 25 Vitality and 30 hpadd are 55 life, 11 more (×2 here: 110 to 132), and back off", () => {
    const p = hero('paladin');
    expect(p.maxLife).toBe(110);
    applyGear(p, doombringer(), 1);
    expect(p.maxLife).toBe(132);
    applyGear(p, doombringer(), -1);
    expect(p.maxLife).toBe(110);
  });

  test("a share of gear's +Life too, as op 11 counts an item's maxhp (HOR-5832): beside a ring of +50 Life (100 here), 42", () => {
    const p = hero('paladin');
    applyGear(p, gearTotals({ weapon: unique('Doombringer'), ring1: ring('life', 50) }), 1);
    expect(p.maxLife).toBe(110 + 100 + 42);
  });

  test("beside Battle Orders' share, each of the same life, as D2 adds both into the one stat: 35% and 20% of 110", () => {
    const p = hero('paladin');
    applyGear(p, doombringer(), 1);
    // Battle Orders at its first level (skills.txt Param3 35), lent as the Barbarian's upkeep lends it.
    lendLife(p, 'barbarian', 0.35);
    expect(p.maxLife).toBe(110 + 22 + 39);
  });

  test('kept up as her own life grows: a level’s (LifePerLevel), and Vitality picked between levels, the next frame', () => {
    const p = leveled(doombringer(), 30, 'paladin');
    const own = 110 + 29 * lifePerLevel('paladin');
    expect(p.maxLife).toBe(own + Math.round(own * 0.2));
    gainVitality(p, 5);
    updateGearSkills(castWorld('paladin', [], p), 1 / 60);
    const more = own + 5 * lifePerVitality('paladin');
    expect(p.maxLife).toBe(more + Math.round(more * 0.2));
  });

  test("an item's preview (heroStats.ts withGear) leaves her as she was, the life it lends too", () => {
    const p = hero('paladin');
    expect(withGear(p, gearTotals({}), doombringer(), () => p.maxLife)).toBe(132);
    expect(p.maxLife).toBe(110);
    applyGear(p, doombringer(), 1);
    expect(p.maxLife).toBe(132);
  });
});

describe('+% to Experience Gained (item_addexperience, ID 85)', () => {
  test("Ondal's Wisdom's 5%: 100 picked up is 105; with the Experience Shrine's 50% (the same stat, shrines.txt Arg0 50) 155, the two added", () => {
    const p = hero('sorceress');
    applyGear(p, worn("Ondal's Wisdom"), 1);
    expect(p.addExperience).toBe(5);
    expect(experienceGained(100, 1, p)).toBeCloseTo(105, 9);
    expect(experienceGained(100, 1.5, p)).toBeCloseTo(155, 9);
    expect(experienceGained(100, 1.5, hero('sorceress'))).toBeCloseTo(150, 9);
    applyGear(p, worn("Ondal's Wisdom"), -1);
    expect(experienceGained(100, 1, p)).toBeCloseTo(100, 9);
  });
});

describe('Defense vs. Melee (armorclass_vs_hth, ID 33)', () => {
  /** What a monster's melee blow of 60 takes off a level-1 Barbarian wearing `gear`. */
  function blow(gear: Partial<Record<EquipSlot, Item>>) {
    const attack = { mode: 'A1', damage: 60, missile: null, effect: null };
    const e = dummy(30, 0);
    const anim = { framesPerDirection: 4, fps: 25, directions: 1, frames: [[Texture.EMPTY, Texture.EMPTY, Texture.EMPTY, Texture.EMPTY]], events: { 1: 1 } };
    Object.assign(e, { mode: 'attack', attack, anim, frame: -1, modeTime: 0, type: { ...e.type, melee: [attack] }, sprite: { destroy() {}, position: { set() {} }, texture: null } });
    const p = hero('barbarian');
    applyGear(p, gearTotals(gear), 1);
    const w = castWorld('barbarian', [e], p);
    p.life = p.maxLife;
    // The blow lands: Defense's hit roll (HOR-5089) is another stat's work, and a miss would leave nothing to compare.
    const roll = drawFrom(Math.random).mockReturnValue(0);
    for (let i = 0; i < 4; i++) updateEnemies(w, 1 / 25);
    roll.mockRestore();
    return p.maxLife - p.life;
  }

  test("Swordguard's +200 takes off a melee blow what as much Defense does (÷60, 3.3%), as Defense vs. Missile does a missile's", () => {
    const bare = blow({});
    expect(bare).toBeGreaterThan(0);
    expect(blow({ weapon: unique('Swordguard') }) / bare).toBeCloseTo(1 - 200 / 60 / 100, 9);
  });
});

describe('A skill when you kill an enemy (item_skillonkill: itemevent1 kill, itemeventfunc 20, as a skill on striking)', () => {
  test("Executioner's Justice's '50% Chance to cast level 6 Decrepify when you Kill an Enemy', in white", () => {
    expect(mods([{ stat: 'item_skillonkill', value: 50, param: DECREPIFY, level: 6 }])).toEqual([{ stat: 'proc:kill:decrepify:6', value: 50 }]);
    expect(boxLine("Executioner's Justice", 'when you Kill an Enemy')).toMatchObject({ text: '50% Chance to cast level 6 Decrepify when you Kill an Enemy' });
  });

  /** The might of the monster beside one a Barbarian wearing it kills, half a second on, the kill's roll at `roll`. */
  function mightBeside(roll: number) {
    const fallen = Object.assign(dummy(60, 0), { summoned: true });
    const beside = dummy(80, 0);
    const p = hero('barbarian');
    applyGear(p, worn("Executioner's Justice"), 1);
    const w = castWorld('barbarian', [fallen, beside], p);
    w.grid.insert(beside);
    drawFrom(() => roll);
    damageEnemy(w, fallen, 1e9);
    vi.restoreAllMocks();
    for (let t = 0; t < 0.5; t += 1 / 60) {
      w.time += 1 / 60;
      updateGearSkills(w, 1 / 60);
    }
    return beside.might;
  }

  test("a kill rolls it at its chance: under 50 the monster beside is decrepified (its blows weakened), at 50 it isn't", () => {
    expect(mightBeside(0.49)).toBeLessThan(1);
    expect(mightBeside(0.5)).toBe(1);
  });
});

// With the real tables, where the checkout has them: no unique's stat with a counterpart here is left grey.
const REAL_TABLES = 'public/d2/itemstats.json';
describe.skipIf(!existsSync(REAL_TABLES))("every unique's grey stats, with the real tables (HOR-1019)", () => {
  /**
   * The D2 stats with no counterpart here (items.ts UNIQUES): stamina, requirements, durability,
   * quantity and stack size, sockets and the extra blood of a hit; the lengths and Enhanced Minimum Damage, which go with
   * their poison, cold and Enhanced Damage lines; and Tomb Reaver's Reanimate (HOR-1064, cancelled in HOR-1560).
   * Medusa's Gaze's Nova when the hero dies casts since HOR-180.
   */
  const NO_COUNTERPART = new Set([
    'maxstamina',
    'item_stamina_perlevel',
    'item_staminadrainpct',
    'staminarecoverybonus',
    'item_req_percent',
    'maxdurability',
    'item_replenish_durability',
    'item_replenish_quantity',
    'item_extra_stack',
    'item_numsockets',
    'item_extrablood',
    'coldlength',
    'poisonlength',
    'item_mindamage_percent',
    'item_reanimate',
  ]);

  test('are only those with no counterpart here', () => {
    const data = JSON.parse(new TextDecoder().decode(readFileSync(REAL_TABLES))) as ItemStatData;
    useItemStats(data);
    const grey: string[] = [];
    for (const u of uniqueList()) {
      for (const s of makeUnique(u, 30, 99).stats ?? []) {
        if (mods([s]).length || NO_COUNTERPART.has(s.stat)) continue;
        // HOR-9458: Sling's oskill is D2R's Town Portal, and the game has no town to open a portal to.
        if (u.name === 'Sling' && s.stat === 'item_nonclassskill') continue;
        grey.push(`${u.name}: ${s.stat}`);
      }
    }
    // HOR-6135: the Hellfire Torch's 5% to cast Firestorm, D2's Diablo's skill (DiabWall), the gear casts since the owner's
    // "Do it. Add it." (4 Nov, firestorm.ts).
    expect(grey).toEqual([]);
  });
});
