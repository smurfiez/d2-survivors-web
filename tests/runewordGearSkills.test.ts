// HOR-180: the gear skills the runewords need. Gear's Might and Fanaticism lift any class as they lift the Paladin
// (the horde arena synced her passives only beside a mercenary, so they did nothing there); an oskill (D2's
// item_nonclassskill, Enigma's "+1 to Teleport") gives another class's skill or passive to whoever wears it; a run
// spends at most RESTED_CHARGES of a RESTED skill's charges (Eternity's 88 Revive); and the runewords' other grey
// lines work: Magic Absorb, Bone Armor, Cyclone Armor and Slow Missiles cast from gear, and procs on death and on
// level-up. skills.txt 1.14d's Ids.
import { afterEach, describe, expect, test, vi } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { addAuraSource } from '../src/game/classes/paladin.ts';
import { castDeathProcs, spentCharges, updateGearSkills } from '../src/game/gearSkills.ts';
import { ARMOR_HOLD, GEAR_REST, PROC_REST, RESTED_CHARGES, gearLevel, rollProcs, runCharges } from '../src/game/gearHooks.ts';
import { takeHit } from '../src/game/combat.ts';
import { applyGear, gearTotals, type Item } from '../src/game/items.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { describeStats, statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';
import { ITEM_STATS } from './fixtures.ts';
import { holding, inHorde } from './hordeArena.ts';

const DT = 1 / 60;

/** Plays `skill` at level 5 for `seconds` beside a dummy, wearing `gear`, as the run does: gear skills, then passives. */
function swing(cls: ClassName, skill: SkillId, gear: Record<string, number>) {
  const target = dummy(40, 0);
  const world = castWorld(cls, [target]);
  world.player.gearSkills = gear;
  castFor(world, build({ [skill]: 5 }), 10, (w) => {
    updateGearSkills(w, DT);
    syncPassives(w.player, {});
  });
  return { dealt: target.hits.reduce((a, b) => a + b, 0), blows: target.hits.length, player: world.player };
}

/** Plays a hero with no skills of her own for `seconds`: the gear's skills, the passives synced, as the run does. */
function wear(world: World, seconds: number) {
  castFor(world, build({}), seconds, (w) => {
    updateGearSkills(w, DT);
    syncPassives(w.player, {});
  });
}

describe("gear's offensive auras work for every class (HOR-180)", () => {
  test("gear's Might (D2 level 17) raises a Barbarian's Whirlwind as it raises a Paladin's Zeal", () => {
    for (const [cls, skill] of [['barbarian', 'whirlwind'], ['paladin', 'zeal']] as const) {
      const bare = swing(cls, skill, {});
      const might = swing(cls, skill, { 'aura:might': 17 });
      expect(might.player.passiveLevels?.might).toBe(gearLevel(17, 5));
      expect(might.dealt).toBeGreaterThan(bare.dealt * 1.3);
    }
  });

  test("gear's Fanaticism quickens a Barbarian and raises his physical damage, as much as the Paladin's", () => {
    const barbarian = swing('barbarian', 'whirlwind', { 'aura:fanaticism': 15 });
    const paladin = swing('paladin', 'zeal', { 'aura:fanaticism': 15 });
    const [bareBarbarian, barePaladin] = [swing('barbarian', 'whirlwind', {}), swing('paladin', 'zeal', {})];
    expect(barbarian.player.castSpeed).toBeLessThan(1);
    expect(barbarian.player.castSpeed).toBeCloseTo(paladin.player.castSpeed, 10);
    const lift = (p: typeof barbarian, bare: typeof barbarian) => p.player.mastery.physical - bare.player.mastery.physical;
    expect(lift(barbarian, bareBarbarian)).toBeGreaterThan(0);
    expect(lift(barbarian, bareBarbarian)).toBeCloseTo(lift(paladin, barePaladin), 10);
    expect(barbarian.blows).toBeGreaterThan(bareBarbarian.blows);
  });

  test('in the horde arena, a Whirlwind Barbarian kills more with gear Might or Fanaticism than without', () => {
    // With a weapon to swing: under D2's recipe (HOR-6337) his Whirlwind strikes with it, and his starting Hand Axe's
    // 4.5 felled none of the horde, aura or none. Monsters of 6000 life, so his damage sets the pace, not their walk in.
    const axe: Item = { id: 'ww-axe', base: 'Berserker Axe', type: 'weapon', rarity: 'magic', name: 'Berserker Axe', level: 1, mods: [{ stat: 'enhancedDamage', value: 200 }] };
    const kills = (gear: Record<string, number>) => {
      const player = newPlayer('barbarian', {} as never);
      applyGear(player, gearTotals({ weapon: axe }), 1);
      player.gearSkills = gear;
      return inHorde('barbarian', holding({ whirlwind: 5 }), { horde: { count: 30, life: 6000 }, player, seconds: 6 }).kills;
    };
    const bare = kills({});
    expect(kills({ 'aura:might': 17 })).toBeGreaterThan(bare);
    expect(kills({ 'aura:fanaticism': 15 })).toBeGreaterThan(bare);
  });

  test("never stacked: gear's Might 4 beside another unit's 2 is 4, beside a 5 is 5", () => {
    const world = castWorld('sorceress', []);
    world.player.gearSkills = { 'aura:might': 17 };
    const unit = { centre: { x: 40, y: 0 }, id: 'might', level: 2 };
    addAuraSource(world, unit);
    wear(world, 0.2);
    expect(world.player.passiveLevels?.might).toBe(4);
    unit.level = 5;
    wear(world, 0.2);
    expect(world.player.passiveLevels?.might).toBe(5);
  });
});

/** skills.txt 1.14d's Ids of the runewords' oskills. */
const OSKILL = { teleport: 54, battleOrders: 149, battleCommand: 155, battleCry: 146, whirlwind: 151, valkyrie: 32, criticalStrike: 9, vengeance: 111, zeal: 106, berserk: 152, wearbear: 228, shapeShifting: 224, warmth: 37 };
const NAMES: Record<keyof typeof OSKILL, [string, string]> = {
  teleport: ['Teleport', 'sor'],
  battleOrders: ['Battle Orders', 'bar'],
  battleCommand: ['Battle Command', 'bar'],
  battleCry: ['Battle Cry', 'bar'],
  whirlwind: ['Whirlwind', 'bar'],
  valkyrie: ['Valkyrie', 'ama'],
  criticalStrike: ['Critical Strike', 'ama'],
  vengeance: ['Vengeance', 'pal'],
  zeal: ['Zeal', 'pal'],
  berserk: ['Berserk', 'bar'],
  wearbear: ['Wearbear', 'dru'],
  shapeShifting: ['Shape Shifting', 'dru'],
  warmth: ['Warmth', 'sor'],
};
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  skills: {
    ...ITEM_STATS.skills,
    ...Object.fromEntries(Object.entries(OSKILL).map(([id, n]) => [n, { name: NAMES[id as keyof typeof OSKILL][0], skill: NAMES[id as keyof typeof OSKILL][0], cls: NAMES[id as keyof typeof OSKILL][1], reqlevel: 1, maxlvl: 20 }])),
    95: { name: 'Revive', skill: 'Revive', cls: 'nec', reqlevel: 30, maxlvl: 20 },
  },
  stats: { ...ITEM_STATS.stats, item_charged_skill: { priority: 1, func: 24, val: 0, pos: '(%d/%d Charges)', neg: '', str2: '' } },
  strings: { ...ITEM_STATS.strings, strchrlvl: 'Level' },
};

describe("an oskill gives another class's skill or passive to whoever wears it (HOR-180)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useItemStats(null);
  });

  test("every runeword's oskill makes a mod and reads D2's \"+1 to Teleport\", not grey", () => {
    useItemStats(TABLES);
    for (const [id, param] of Object.entries(OSKILL)) {
      const stat = { stat: 'item_nonclassskill', value: 1, param };
      expect(statMods([stat])).toEqual([{ stat: `oskill:${id}`, value: 1 }]);
      expect(describeStats([stat], 60)[0]).toMatchObject({ text: `+1 to ${NAMES[id as keyof typeof OSKILL][0]}`, inert: false });
    }
  });

  // The oskill's N is this game's levels (HOR-4792): Hydra's card at its max, 8, raised to 10, its recharge the card's.
  test("another class's skill casts from the gear at the oskill's levels on its own recharge, and never runs out", () => {
    const levels: number[] = [];
    vi.spyOn(SKILLS.hydra, 'cast').mockImplementation((_w, l, raised) => (levels.push(raised ?? l), true));
    const world = castWorld('amazon', [dummy(60, 0)]);
    world.player.gearSkills = { 'oskill:hydra': 10 };
    wear(world, 60);
    expect(levels.length).toBeGreaterThanOrEqual(Math.floor(60 / SKILLS.hydra.cooldown(SKILLS.hydra.maxLevel)) - 1);
    expect(new Set(levels)).toEqual(new Set([10]));
    expect(spentCharges(world)).toEqual({});
  });

  test("her +all skills raise another class's skill and passive, as D2's: Enigma's +2 raises its Teleport", () => {
    const levels: number[] = [];
    vi.spyOn(SKILLS.hydra, 'cast').mockImplementation((_w, l, raised) => (levels.push(raised ?? l), true));
    const world = castWorld('amazon', [dummy(60, 0)]);
    world.player.allSkills = 2;
    world.player.gearSkills = { 'oskill:hydra': 10 };
    wear(world, 5);
    expect(new Set(levels)).toEqual(new Set([12]));
    const barbarian = castWorld('barbarian', []);
    barbarian.player.allSkills = 2;
    barbarian.player.gearSkills = { 'oskill:criticalStrike': 6 };
    wear(barbarian, 0.1);
    expect(barbarian.player.gearPassives?.criticalStrike).toBe(8);
  });

  test('worn gear gives it: an amulet\'s +1 Teleport reaches the gear skills, and goes when it comes off', () => {
    const player = newPlayer('paladin', {} as never);
    const amulet: Item = { id: 'a', base: 'Amulet', type: 'amulet', rarity: 'unique', name: 'a', level: 1, mods: [{ stat: 'oskill:teleport', value: 1 }] };
    applyGear(player, gearTotals({ amulet }), 1);
    expect(player.gearSkills).toEqual({ 'oskill:teleport': 1 });
    applyGear(player, gearTotals({ amulet }), -1);
    expect(player.gearSkills).toEqual({});
  });

  test("on her own class's skill it's levels alone: the Sorceress's gear casts no Hydra", () => {
    const cast = vi.spyOn(SKILLS.hydra, 'cast').mockImplementation(() => true);
    const world = castWorld('sorceress', [dummy(60, 0)]);
    world.player.gearSkills = { 'oskill:hydra': 10 };
    wear(world, 10);
    expect(cast).not.toHaveBeenCalled();
  });

  test("Insight's Critical Strike gives a Barbarian the passive at its levels while he wears it; an Amazon's is her own", () => {
    const world = castWorld('barbarian', []);
    world.player.gearSkills = { 'oskill:criticalStrike': 6 };
    wear(world, 0.1);
    expect(world.player.passiveLevels?.criticalStrike).toBe(6);
    world.player.gearSkills = {};
    wear(world, 0.1);
    expect(world.player.passiveLevels?.criticalStrike).toBeUndefined();
    const amazon = castWorld('amazon', []);
    amazon.player.gearSkills = { 'oskill:criticalStrike': 6 };
    wear(amazon, 0.1);
    expect(amazon.player.gearPassives).toBeUndefined();
  });

  test("Enlightenment's Warmth quickens a Necromancer's skills", () => {
    const world = castWorld('necromancer', []);
    world.player.gearSkills = { 'oskill:warmth': 1 };
    wear(world, 0.1);
    expect(world.player.castSpeed).toBeLessThan(1);
  });

  test("The Beast's Werebear and Call to Arms' Battle Orders cast for a Sorceress", () => {
    const target = dummy(30, 0);
    const world = castWorld('sorceress', [target]);
    const life = world.player.maxLife;
    world.player.gearSkills = { 'oskill:wearbear': 3, 'oskill:battleOrders': 6 };
    wear(world, 5);
    expect(target.hits.length).toBeGreaterThan(0);
    expect(world.player.maxLife).toBeGreaterThan(life);
  });

  test("Call to Arms' three shouts cast for a Druid in his forms (HOR-4970)", () => {
    const cast: Partial<Record<SkillId, number>> = {};
    for (const id of ['battleCommand', 'battleOrders', 'battleCry'] as const) {
      const real = SKILLS[id].cast.bind(SKILLS[id]);
      vi.spyOn(SKILLS[id], 'cast').mockImplementation((...args: Parameters<typeof real>) => {
        const fired = real(...args);
        if (fired) cast[id] = (cast[id] ?? 0) + 1;
        return fired;
      });
    }
    const world = castWorld('druid', [dummy(30, 0), dummy(-30, 0)]);
    const life = world.player.maxLife;
    // A report's Call to Arms (Battle Command 6, Battle Orders 6, Battle Cry 4) on a Fury and Shock Wave Druid.
    world.player.gearSkills = { 'oskill:battleCommand': 6, 'oskill:battleOrders': 6, 'oskill:battleCry': 4 };
    castFor(world, build({ fury: 1, shockWave: 1, tornado: 1 }), 10, (w) => {
      updateGearSkills(w, DT);
      syncPassives(w.player, {});
    });
    expect(Object.keys(cast).sort()).toEqual(['battleCommand', 'battleCry', 'battleOrders']);
    expect(world.player.maxLife).toBeGreaterThan(life);
    vi.restoreAllMocks();
  });
});

describe("a run spends at most RESTED_CHARGES of a RESTED skill's charges (HOR-180)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useItemStats(null);
  });

  test("40, Corpsemourn's Corpse Explosion, the most a unique carries: Eternity's 88 Revive spend 40, others all", () => {
    expect(RESTED_CHARGES).toBe(40);
    expect(runCharges('revive', 88)).toBe(40);
    expect(runCharges('revive', 30)).toBe(30);
    expect(runCharges('teleport', 69)).toBe(69);
  });

  test('88 Static Field charges cast 40 times a run', () => {
    let n = 0;
    vi.spyOn(SKILLS.staticField, 'cast').mockImplementation(() => (n++, true));
    const world = castWorld('barbarian', [dummy(40, 0)]);
    world.player.gearSkills = { 'charge:staticField:8': 88 };
    wear(world, 45 * GEAR_REST);
    expect(n).toBe(40);
    expect(spentCharges(world)).toEqual({ 'charge:staticField:8': 40 });
  });

  test("its line reads what a run spends of D2's count: \"Level 8 Revive (40/88 Charges)\"", () => {
    useItemStats(TABLES);
    const stats = [{ stat: 'item_charged_skill', value: 88, param: 95, level: 8 }];
    expect(describeStats(stats, 60)[0].text).toBe('Level 8 Revive (40/88 Charges)');
    expect(describeStats(stats, 60, undefined, () => 12)[0].text).toBe('Level 8 Revive (12/88 Charges)');
  });
});

/** skills.txt 1.14d's Ids of the runewords' other gear skills. */
const GEAR = { boneArmor: 68, cycloneArmor: 235, slowMissiles: 17, chainLightning: 53, meteor: 56, blaze: 41, blizzard: 59 };
const GEAR_TABLES: ItemStatData = {
  ...ITEM_STATS,
  skills: {
    ...ITEM_STATS.skills,
    [GEAR.boneArmor]: { name: 'Bone Armor', skill: 'Bone Armor', cls: 'nec', reqlevel: 1, maxlvl: 20 },
    [GEAR.cycloneArmor]: { name: 'Cyclone Armor', skill: 'Cyclone Armor', cls: 'dru', reqlevel: 12, maxlvl: 20 },
    [GEAR.slowMissiles]: { name: 'Slow Missiles', skill: 'Slow Missiles', cls: 'ama', reqlevel: 12, maxlvl: 20 },
    [GEAR.chainLightning]: { name: 'Chain Lightning', skill: 'Chain Lightning', cls: 'sor', reqlevel: 18, maxlvl: 20 },
    [GEAR.meteor]: { name: 'Meteor', skill: 'Meteor', cls: 'sor', reqlevel: 24, maxlvl: 20 },
    [GEAR.blaze]: { name: 'Blaze', skill: 'Blaze', cls: 'sor', reqlevel: 12, maxlvl: 20 },
    [GEAR.blizzard]: { name: 'Blizzard', skill: 'Blizzard', cls: 'sor', reqlevel: 24, maxlvl: 20 },
  },
  stats: {
    ...ITEM_STATS.stats,
    item_absorbmagic: { priority: 33, func: 1, val: 1, pos: 'Magic Absorb', neg: 'Magic Absorb', str2: '' },
    item_skillongethit: { priority: 160, func: 15, val: 0, pos: '%d%% Chance to cast level %d %s when struck', neg: '', str2: '' },
    item_skillondeath: { priority: 160, func: 15, val: 0, pos: '%d%% Chance to cast level %d %s when you Die', neg: '', str2: '' },
    item_skillonlevelup: { priority: 160, func: 15, val: 0, pos: '%d%% Chance to cast level %d %s when you Level-Up', neg: '', str2: '' },
    item_charged_skill: { priority: 1, func: 24, val: 0, pos: '(%d/%d Charges)', neg: '', str2: '' },
  },
  strings: { ...ITEM_STATS.strings, strchrlvl: 'Level' },
};

describe("the runewords' other grey lines work (HOR-180)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useItemStats(null);
  });

  test('they make mods, so none reads grey', () => {
    useItemStats(GEAR_TABLES);
    const stats = [
      { stat: 'item_absorbmagic', value: 8 },
      { stat: 'item_skillongethit', value: 15, param: GEAR.boneArmor, level: 10 },
      { stat: 'item_skillongethit', value: 15, param: GEAR.cycloneArmor, level: 5 },
      { stat: 'item_charged_skill', value: 30, param: GEAR.cycloneArmor, level: 21 },
      { stat: 'item_skillongethit', value: 10, param: GEAR.slowMissiles, level: 18 },
      { stat: 'item_charged_skill', value: 60, param: GEAR.slowMissiles, level: 12 },
      { stat: 'item_skillondeath', value: 100, param: GEAR.chainLightning, level: 44 },
      { stat: 'item_skillondeath', value: 100, param: GEAR.meteor, level: 48 },
      { stat: 'item_skillonlevelup', value: 100, param: GEAR.blaze, level: 36 },
      { stat: 'item_skillonlevelup', value: 100, param: GEAR.blizzard, level: 40 },
    ];
    expect(statMods(stats).map((m) => m.stat)).toEqual([
      'absorbMagic',
      'proc:struck:boneArmor:10',
      'proc:struck:cycloneArmor:5',
      'charge:cycloneArmor:21',
      'proc:struck:slowMissiles:18',
      'charge:slowMissiles:12',
      'proc:death:chainLightning:44',
      'proc:death:meteor:48',
      'proc:levelup:blaze:36',
      'proc:levelup:blizzard:40',
    ]);
    const lines = describeStats(stats, 60);
    expect(lines.filter((l) => l.inert)).toEqual([]);
    expect(lines.map((l) => l.text)).toContain('+8 Magic Absorb');
    expect(lines.map((l) => l.text)).toContain('100% Chance to cast level 36 Blaze when you Level-Up');
  });

  test('Magic Absorb turns part of a magic hit into life', () => {
    const hit = (absorb: number) => {
      const player = newPlayer('paladin', {} as never);
      const ring: Item = { id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'r', level: 1, mods: absorb ? [{ stat: 'absorbMagic', value: absorb }] : [] };
      applyGear(player, gearTotals({ ring1: ring }), 1);
      const world = castWorld('paladin', [], player);
      player.life = player.maxLife = 1000;
      takeHit(world, 200, false, 'magic');
      return player.life;
    };
    expect(hit(8)).toBeGreaterThan(hit(0));
    expect(hit(8) - hit(0)).toBeCloseTo(2 * 8 * LIFE_SCALE, 6);
  });

  test("Bone's Bone Armor when struck gives a Sorceress its share of physical hits for ARMOR_HOLD", () => {
    const world = castWorld('sorceress', []);
    const bare = world.player.damageReduced ?? 0;
    world.player.gearSkills = { 'proc:struck:boneArmor:10': 100 };
    rollProcs(world, 'struck');
    wear(world, 0.2);
    expect(world.player.passiveLevels?.boneArmor).toBe(gearLevel(10, 5));
    expect(world.player.damageReduced ?? 0).toBeGreaterThan(bare);
    wear(world, ARMOR_HOLD);
    expect(world.player.passiveLevels?.boneArmor).toBeUndefined();
  });

  test("Infinity's Cyclone Armor charges keep a Paladin's absorb of fire, cold and lightning up, never running out (HOR-5085)", () => {
    const world = castWorld('paladin', []);
    world.player.gearSkills = { 'charge:cycloneArmor:21': 30 };
    wear(world, 3 * ARMOR_HOLD);
    expect(world.player.passiveLevels?.cycloneArmor).toBe(5);
    expect(world.player.absorbHit?.(world, 1000, 'fire')).toBeGreaterThan(0);
    expect(spentCharges(world)).toEqual({});
  });

  test("Sanctuary's Slow Missiles slows a monster's missile for a Barbarian, as the Amazon's passive does", () => {
    const world = castWorld('barbarian', []);
    const missile = { dead: false, sprite: { visible: true }, vx: 100, vy: 0, life: 1 };
    world.hostiles.push(missile as never);
    world.player.gearSkills = { 'charge:slowMissiles:12': 60 };
    wear(world, 0.2);
    expect(world.player.passiveLevels?.slowMissiles).toBe(gearLevel(12, 5));
    expect(missile.vx).toBeLessThan(100);
  });

  test("Death's Chain Lightning casts as her life runs out, never before", () => {
    const levels: number[] = [];
    vi.spyOn(SKILLS.chainLightning, 'cast').mockImplementation((_w, l) => (levels.push(l), true));
    const world = castWorld('barbarian', [dummy(60, 0)]);
    world.player.gearSkills = { 'proc:death:chainLightning:44': 100 };
    rollProcs(world, 'struck');
    rollProcs(world, 'hit');
    wear(world, 1);
    expect(levels).toEqual([]);
    castDeathProcs(world);
    expect(levels).toEqual([gearLevel(44, SKILLS.chainLightning.maxLevel)]);
  });

  test("Phoenix's Blaze casts on a level gained, once a rest however many come at once", () => {
    let n = 0;
    vi.spyOn(SKILLS.blaze, 'cast').mockImplementation(() => (n++, true));
    const world = castWorld('amazon', [dummy(60, 0)]);
    world.player.gearSkills = { 'proc:levelup:blaze:36': 100 };
    rollProcs(world, 'levelup');
    rollProcs(world, 'levelup');
    wear(world, 0.1);
    expect(n).toBe(1);
    wear(world, PROC_REST);
    rollProcs(world, 'levelup');
    wear(world, 0.1);
    expect(n).toBe(2);
  });
});
