// HOR-5261, the owner (1-2 Nov): "items that give skills should give that skill and only that skill at that level". The
// Barbarian's and the Paladin's skills items cast, and the Paladin's auras on gear, measured against D2 1.14d's skill at
// the item's level (skills.txt, missiles.txt). The fixes, each failing on the code before them:
//  - Passion's +1 Berserk dealt the evolution's one level, D2's 20 (+435%), whatever the line's level, and dropped his
//    guard D2's level 20 while: now D2's at the item's level (+250% at 1, 2.1 s).
//  - Fury's +5 Frenzy the same: now D2's level 5 (+110% against +185%).
//  - Myth's "3% chance to cast level 1 Howl when struck" howled only in a crowd of 8 with the hero hurt, our own Howl's
//    rule: D2's howls whenever it's set off.
//  - Fist of the Heavens' holy bolts from an item followed the sky bolt's skills.txt curve and the evolution's 8 bolts:
//    now missiles.txt fistoftheheavensbolt's curve and D2's count at the item's level (6 and 1 a level).
//  - Dragon's level 14 Holy Fire and Ice's level 18 Holy Freeze added D2's 16 and 20 to every attack (+17%, +19%): now
//    the item's own level.
// The rest of the family's item skills are measured as they are, right: their table at the end.
import { describe, expect, test } from 'vitest';
import { physicalPool } from '../src/game/combat.ts';
import { build, castFor, castOnce, castWorld, dummy, SKILLS, type Dummy } from './castWorld.ts';
import { BERSERK_EXPOSED, gearBerserk, gearFrenzyShare, gearOrdersLife } from '../src/game/classes/barbarian.ts';
import { d2LevelScale } from '../src/game/classes/d2Damage.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { gearFist } from '../src/game/classes/paladin.ts';
import { gearLevel, gearSource } from '../src/game/gearHooks.ts';
import { updateGearSkills, wearGearAuras } from '../src/game/gearSkills.ts';
import { lentTotal } from '../src/game/life.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { Player, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** A hero of `cls` with no skills of her own and `all` +all skills, her gear's stats `gear` and its "+N to <skill>" lines `lines`. */
function hero(cls: ClassName, gear: Record<string, number>, enemies: Dummy[], lines: Record<string, number> = {}, all = 0) {
  const world = castWorld(cls, enemies);
  world.player.allSkills += all;
  world.player.gearSkills = gear;
  if (Object.keys(lines).length) world.player.skillLevels = { ...lines };
  return world;
}

/** A frame of a run for her gear: her passives synced, then what it casts. */
const frame = (w: World) => {
  syncPassives(w.player, {});
  updateGearSkills(w, DT);
};

/** The first hit `target` takes from what her gear casts, within `seconds`. */
function firstHit(world: World, target: Dummy, seconds = 4) {
  castFor(world, build({}), seconds, (w) => {
    frame(w);
    return target.hits.length > 0;
  });
  expect(target.hits.length).toBeGreaterThan(0);
  return target.hits[0];
}

/** D2's skills.txt ln and dm (110·lvl/(lvl + 6)%, whole), as its calcs read them. */
const ln = (base: number, per: number, l: number) => base + per * (l - 1);
const dm = (min: number, max: number, l: number) => min + Math.floor(((max - min) * Math.floor((110 * l) / (l + 6))) / 100);

describe("Passion's Berserk is D2's at the item's level (HOR-5261)", () => {
  // A proc's or a charge's (HOR-5884: Passion's "+1" line casts his own, gearSkillsGapsOthers.test.ts).
  test("a level 1 charge deals D2's level 1 Berserk's share of level 20's, +250% against +435%", () => {
    const at = (n: number) => {
      const target = dummy(40, 0);
      return firstHit(hero('paladin', { [`charge:berserk:${n}`]: 60 }, [target]), target);
    };
    expect(at(1) / at(20)).toBeCloseTo(250 / 535, 3);
    expect(gearBerserk(20).damage).toBe(1);
  });

  test("a level 1 charge's guard drop holds D2's level 1 berserk state's share of level 20's, 68 frames against 33: 2.1 s", () => {
    const target = dummy(40, 0);
    const world = hero('paladin', { 'charge:berserk:1': 60 }, [target]);
    let from = -1;
    let to = -1;
    castFor(world, build({}), 5, (w) => {
      frame(w);
      const exposed = (w.player.physicalExposed ?? 1) > 1;
      if (exposed && from < 0) {
        from = w.time;
        // One cast: the strip rests it after.
        w.player.restedGear = ['berserk'];
      }
      if (!exposed && from >= 0 && to < 0) to = w.time;
    });
    expect(world.player.physicalExposed ?? 1).toBe(1);
    expect(to - from).toBeCloseTo((68 / 33) * 1, 1);
    expect(gearBerserk(1).time).toBeCloseTo(68 / 33, 9);
  });

  test("the strip reads D2's level 1 Berserk; the Barbarian's own reads as before", () => {
    // D2's Damage line, +150% at level 1 and +435% at 20 (D2's recipe, HOR-6337).
    expect(SKILLS.berserk.gearDescribe?.(1)).toBe('Strikes the toughest monster in reach for +150% weapon damage as magic. You take 30% more physical damage for 2.1 seconds after.');
    expect(SKILLS.berserk.describe(1)).toBe(`Strikes the toughest monster in reach for +435% weapon damage as magic. You take ${Math.round((BERSERK_EXPOSED - 1) * 100)}% more physical damage for 1 second after.`);
  });
});

describe("Fury's Frenzy is D2's at the item's level (HOR-5261)", () => {
  // A proc's or a charge's (HOR-5884: Fury's "+5" line casts his own, gearSkillsGapsOthers.test.ts).
  test("a level 5 charge on a Barbarian deals D2's level 5 Frenzy's share of level 20's, +110% against +185%", () => {
    // Each its percentage in his one sum with his pool (weaponRecipe.ts weaponHit, HOR-6337).
    let pool = 0;
    const at = (n: number) => {
      const target = dummy(40, 0);
      const world = hero('barbarian', { [`charge:frenzy:${n}`]: 60 }, [target]);
      const hit = firstHit(world, target);
      pool = physicalPool(world.player);
      return hit;
    };
    expect(at(5) / at(20)).toBeCloseTo((pool + 1.1) / (pool + 1.85), 3);
    expect(gearFrenzyShare(20)).toBe(1);
  });

  test("the strip reads D2's level 5 Frenzy", () => {
    expect(SKILLS.frenzy.gearDescribe?.(5)).toBe('Swings twice in a wide reach for +110% weapon damage each. Each hit makes you faster, up to 10 times.');
  });
});

describe("Myth's Howl casts as D2's (HOR-5261)", () => {
  /** Howl cast now on a hero of `cls` at full life with one monster beside her: from Myth's proc, or her own. */
  const howl = (cls: ClassName, gear: boolean) => {
    const target = dummy(40, 0);
    const world = castWorld(cls, [target]);
    world.grid.insert(target);
    world.source = gear ? gearSource('howl') : null;
    world.castD2 = gear ? 1 : undefined;
    const fired = SKILLS.howl.cast(world, 1);
    world.source = null;
    world.castD2 = undefined;
    castFor(world, build({}), 1);
    return { fired, heading: target.heading };
  };

  test('its proc when struck howls with one monster near and her life full, and the monster flees', () => {
    const { fired, heading } = howl('paladin', true);
    expect(fired).toBe(true);
    expect(heading?.x).toBeCloseTo(1, 6);
  });

  test("the Barbarian's own Howl still waits for a crowd while he's hurt", () => {
    expect(howl('barbarian', false).fired).toBe(false);
  });
});

describe("an item's Fist of the Heavens' holy bolts are D2's at its level (HOR-5261)", () => {
  /** The holy bolts' hits on a monster alone, from one cast of what `gear` casts: its hits after the sky bolt's. */
  const holyBolts = (cls: ClassName, gear: Record<string, number>, lines: Record<string, number> = {}) => {
    // An undead: an item's holy bolts hurt no other, as D2's (HOR-5884, gearSkillsGapsOthers.test.ts).
    const target = dummy(150, 0);
    target.type.undead = true;
    const world = hero(cls, gear, [target], lines);
    castFor(world, build({}), 0.6, (w) => {
      frame(w);
      // One cast's.
      if (target.hits.length) w.player.restedGear = ['fistOfTheHeavens'];
    });
    return target.hits.slice(1);
  };

  test("Goldstrike Arch's level 7 proc: missiles.txt's level 7 holy bolts, 0.35 of level 20's, and D2's 12 of 25", () => {
    const at20 = holyBolts('sorceress', { 'charge:fistOfTheHeavens:20': 30 });
    const at7 = holyBolts('sorceress', { 'charge:fistOfTheHeavens:7': 30 });
    expect(at20).toHaveLength(8);
    expect(at7).toHaveLength(4);
    expect(at7[0] / at20[0]).toBeCloseTo(162 / 462, 3);
    expect(gearFist(7).holy).toBeCloseTo(162 / 462, 9);
    expect(gearFist(4)).toEqual({ sky: d2LevelScale('fistOfTheHeavens', 4), holy: 126 / 462, bolts: 3 });
  });

  test("a level 2 charge casts D2's level 2 (Hand of Blessed Light's +2 line: his own, gearSkillsGapsOthers.test.ts)", () => {
    const at20 = holyBolts('paladin', { 'charge:fistOfTheHeavens:20': 30 });
    const at2 = holyBolts('paladin', { 'charge:fistOfTheHeavens:2': 30 });
    expect(at2).toHaveLength(2);
    expect(at2[0] / at20[0]).toBeCloseTo(102 / 462, 3);
  });

  test("the Paladin's own still sends 8 holy bolts of the evolution's", () => {
    const target = dummy(150, 0);
    const world = castWorld('paladin', [target]);
    castOnce(world, build({ fistOfTheHeavens: 1 }), 'fistOfTheHeavens', 0.6);
    expect(target.hits.slice(1)).toHaveLength(8);
  });

  test("the strip reads D2's level 7", () => {
    expect(SKILLS.fistOfTheHeavens.gearDescribe?.(7)).toBe(
      `Lightning strikes the toughest monster and one more for ${Math.round(110 * d2LevelScale('fistOfTheHeavens', 7))}, as holy bolts burst out for ${Math.round((30 * 162) / 462)} each to the undead.`,
    );
  });
});

describe("the holy auras an item carries add D2's at the item's level to attacks (HOR-5261)", () => {
  /** skills.txt EMin/EMax at D2 level `l`: the base and each level past the first its bracket's rise. */
  const column = (base: number, per: number[], l: number) => {
    let d = base;
    for (let k = 2; k <= l; k++) d += per[k <= 8 ? 0 : k <= 16 ? 1 : k <= 22 ? 2 : k <= 28 ? 3 : 4];
    return d;
  };
  // Holy Fire: EMin 2 and EMax 6, HitShift 7 (half), times Param5 6. Holy Freeze: EMin 2, EMax 3, times 5.
  const fire = (l: number) => (6 * (column(2, [1, 2, 3, 5, 7], l) + column(6, [1, 2, 3, 5, 7], l))) / 2 / 2;
  const cold = (l: number) => (5 * (column(2, [1, 2, 3, 4, 5], l) + column(3, [1, 2, 3, 4, 5], l))) / 2;

  test.each([
    ["Dragon's level 14 Holy Fire", 'holyFire', 14, 'fire', fire(14)],
    ["Hand of Justice's level 16 Holy Fire", 'holyFire', 16, 'fire', fire(16)],
    ["Ice's level 18 Holy Freeze", 'holyFreeze', 18, 'cold', cold(18)],
    ["Doom's level 12 Holy Freeze", 'holyFreeze', 12, 'cold', cold(12)],
  ] as const)('%s', (_, id, l, element, d2) => {
    const world = hero('barbarian', { [`aura:${id}`]: l }, []);
    frame(world);
    expect(world.player.attackAdds?.[element]).toBeCloseTo(d2, 6);
    // Between runs, as the character screen counts it.
    const idle = castWorld('barbarian', []).player;
    idle.gearSkills = { [`aura:${id}`]: l };
    wearGearAuras(idle);
    expect(idle.attackAdds?.[element]).toBeCloseTo(d2, 6);
  });

  test("Dragon's and Ice's were 17% and 19% over D2's", () => {
    expect(fire(16) / fire(14)).toBeGreaterThan(1.17);
    expect(cold(20) / cold(18)).toBeGreaterThan(1.19);
  });
});

// ——— What's right already, measured ———

describe("the family's other item skills, measured against D2's at the item's level (HOR-5261)", () => {
  // A charge's (HOR-5884: a "+N" line's, Call to Arms' and Halaberd's Reign's, is his own life at N, gearSkillsGapsOthers.test.ts).
  test.each([
    ["A level 1 charge of Battle Orders: D2's +35% life", 1],
    ["A level 5 charge: D2's +47% life", 5],
    ["A level 2 charge on a Barbarian without it: D2's +38%", 2],
  ])('%s', (_, n) => {
    const cls: ClassName = n === 2 ? 'barbarian' : 'sorceress';
    const world = hero(cls, { [`charge:battleOrders:${n}`]: 60 }, [dummy(120, 0)]);
    castFor(world, build({}), 1, frame);
    const p = world.player;
    // Whole points of life.
    expect(Math.abs(lentTotal(p) / (p.maxLife - lentTotal(p)) - ln(35, 3, n) / 100)).toBeLessThan(0.01);
    expect(gearOrdersLife(n)).toBeCloseTo(ln(35, 3, n) / 100, 9);
  });

  test("Call to Arms' Battle Command: D2's +1 to all skills at any level", () => {
    const world = hero('necromancer', { 'oskill:battleCommand': 6 }, [dummy(120, 0)]);
    castFor(world, build({}), 1, frame);
    expect(world.player.allSkills).toBe(1);
  });

  /** A base skill her gear casts on a monster at (40, 0), and the same skill she'd learned at the gear's level here. */
  const asOwn = (cls: ClassName, id: SkillId, level: number, gear: Record<string, number>, lines: Record<string, number> = {}) => {
    const target = dummy(40, 0);
    const fromGear = firstHit(hero(cls, gear, [target], lines), target);
    const mine = dummy(40, 0);
    castOnce(castWorld(cls, [mine]), build({ [id]: level }), id);
    return { fromGear, own: mine.hits[0] };
  };

  // A base skill an item casts is ours at the item's share of D2's 20 (gearHooks.ts gearLevel: a proc's or a charge's)
  // or the line's N (HOR-4792, the owner: "+N gives N"), with none of her synergies or options: as she'd cast it learned
  // at that level with none.
  test.each([
    ["Chaos' +1 Whirlwind on a Barbarian", 'barbarian', 'whirlwind', 1, {}, { whirlwind: 1 }],
    ["Bloodletter's +2 Whirlwind", 'barbarian', 'whirlwind', 2, {}, { whirlwind: 2 }],
    ["Passion's +1 Zeal on a Paladin", 'paladin', 'zeal', 1, {}, { zeal: 1 }],
    ["Kingslayer's +1 Vengeance", 'paladin', 'vengeance', 1, {}, { vengeance: 1 }],
    ["Bloodrise's +3 Sacrifice", 'paladin', 'sacrifice', 3, {}, { sacrifice: 3 }],
  ] as const)('%s deals as she would learned at its level', (_, cls, id, level, gear, lines) => {
    const { fromGear, own } = asOwn(cls, id, level, gear, lines);
    expect(fromGear).toBeCloseTo(own, 6);
  });

  // Myth's Taunt, Gorefoot's Leap, the holy bolts and Grim Ward from items: D2's since HOR-5884 (gearSkillsGapsOthers.test.ts).
  test.each([
    ["Call to Arms' +1 Battle Cry", 1],
    ["Call to Arms' +4 Battle Cry", 4],
  ])('%s: its curse at the line\'s level here (HOR-4792)', (_, n) => {
    const target = dummy(60, 0);
    const world = hero('amazon', { 'oskill:battleCry': n }, [target]);
    castFor(world, build({}), 0.5, frame);
    expect(target.damageTaken).toBeCloseTo(1 + 0.15 + 0.04 * (n - 1), 9);
  });

  // An item's aura is the Paladin's at its share of the aura's 5 levels (gearLevel), D2's 4, 8, 12, 16 and 20: within
  // about 10% of D2's at the item's own level where his aura is D2's formula. Measured as the run puts it on her.
  test.each([
    ["Last Wish's level 17 Might: +190% (D2's +200%)", 'might', 17, (p: Player) => p.mastery.physical, ln(40, 10, 17) / 100],
    ["Pride's level 16 Concentration", 'concentration', 16, (p: Player) => p.mastery.physical, ln(60, 15, 16) / 100],
    ["Pride's level 18 Concentration: +345% (D2's +315%)", 'concentration', 18, (p: Player) => p.mastery.physical, ln(60, 15, 18) / 100],
    ["Pride's level 19 Concentration", 'concentration', 19, (p: Player) => p.mastery.physical, ln(60, 15, 19) / 100],
    ["Beast's level 9 Fanaticism: +169% (D2's +186%)", 'fanaticism', 9, (p: Player) => p.mastery.physical, ln(50, 17, 9) / 100],
    ["Faith's level 12 Fanaticism", 'fanaticism', 12, (p: Player) => p.mastery.physical, ln(50, 17, 12) / 100],
    ["Faith's level 13 Fanaticism", 'fanaticism', 13, (p: Player) => p.mastery.physical, ln(50, 17, 13) / 100],
    ["Faith's level 15 Fanaticism", 'fanaticism', 15, (p: Player) => p.mastery.physical, ln(50, 17, 15) / 100],
    ["Beast's level 9 Fanaticism's speed", 'fanaticism', 9, (p: Player) => 1 / p.castSpeed - 1, dm(10, 40, 9) / 100],
    ["Exile's level 13 Defiance", 'defiance', 13, (p: Player) => p.defensePercent ?? 0, ln(70, 10, 13)],
    ["Exile's level 16 Defiance", 'defiance', 16, (p: Player) => p.defensePercent ?? 0, ln(70, 10, 16)],
    ["Harmony's level 10 Vigor", 'vigor', 10, (p: Player) => p.velocity ?? 0, dm(7, 50, 10)],
  ] as const)('%s', (_, id, l, read, d2) => {
    const bare = hero('sorceress', {}, []);
    frame(bare);
    frame(bare);
    const world = hero('sorceress', { [`aura:${id}`]: l }, []);
    // Her gear's auras lift her on the frame after they're worn.
    frame(world);
    frame(world);
    const applied = read(world.player) - read(bare.player);
    expect(Math.abs(applied / d2 - 1)).toBeLessThan(0.1);
  });

  // The rest's level, as the run puts it on her: D2's 4 hard points a level here, the item's share of 20.
  test.each([
    ["Infinity's level 12 Conviction", 'conviction', 12, 3],
    ["Insight's level 13 Meditation", 'meditation', 13, 3],
    ["Insight's level 15 Meditation", 'meditation', 15, 4],
    ["Edge's level 15 Thorns", 'thorns', 15, 4],
    ["Bramble's level 17 Thorns", 'thorns', 17, 4],
    ["Bramble's level 19 Thorns", 'thorns', 19, 5],
    ["Bramble's level 21 Thorns, past D2's 20", 'thorns', 21, 5],
    ["Phoenix's level 12 Redemption", 'redemption', 12, 3],
    ["Phoenix's level 14 Redemption", 'redemption', 14, 4],
    ["Azurewrath's level 13 Sanctuary", 'sanctuary', 13, 3],
    ["Lawbringer's level 18 Sanctuary", 'sanctuary', 18, 5],
    ["Dream's level 15 Holy Shock", 'holyShock', 15, 4],
  ] as const)('%s is level %s here', (_, id, l, level) => {
    expect(gearLevel(l, 5)).toBe(level);
    const world = hero('sorceress', { [`aura:${id}`]: l }, []);
    frame(world);
    frame(world);
    if (id !== 'conviction' && id !== 'sanctuary' && id !== 'holyShock') expect(world.player.passiveLevels?.[id]).toBe(level);
  });
});
