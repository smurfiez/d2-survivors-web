// HOR-5261, the owner (1-2 Nov): "items that give skills should give that skill and only that skill at that level". The
// Necromancer's skills an item casts, measured as the run casts them (gearSkills.ts updateGearSkills, on a Paladin with
// no skills of his own; a proc casts as a charge does, gearSkills.ts cast): each is D2 1.14d's skill at the item's D2
// level. An evolution here stands for D2's 20 points; a base skill's 8 levels for D2's 20 (gearHooks.ts gearLevel).
// What an evolution held at its one level whatever the item's (a curse's length, a golem's blow and Thorns, Revive's
// count, Poison Explosion's length) follows D2's at the item's level now; the Necromancer's own casts are as they were.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, slain, SKILLS } from './castWorld.ts';
import { isCursed, isPoisoned, updateAfflictions } from '../src/game/afflictions.ts';
import { d2LevelScale } from '../src/game/classes/d2Damage.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import {
  boneArmor,
  ceReach,
  gearBloodGolemBlow,
  amplifyTime,
  gearDecrepifyTime,
  gearIronGolemThorns,
  gearPoisonExplosionTime,
  lowerResistOf,
} from '../src/game/classes/necromancer.ts';
import { ARMOR_HOLD, GEAR_PASSIVES, gearLevel, gearSource } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
const necro = kitFor('necromancer')!;

/** A world round a hero of `cls` with `enemies`, in its grid. */
function field(cls: ClassName, enemies: Enemy[]) {
  const world = castWorld(cls, enemies);
  for (const e of enemies) if (!e.dead) world.grid.insert(e);
  return world;
}

/** One frame of the run wearing `gear`: what its charges cast now, then taken off. */
function wearOnce(world: World, gear: Record<string, number>) {
  world.player.gearSkills = gear;
  syncPassives(world.player, {});
  updateGearSkills(world, DT);
  syncPassives(world.player, {});
  world.player.gearSkills = undefined;
  return world;
}

/** Seconds `e` stays cursed from now. */
function cursedFor(world: World, e: Enemy) {
  let t = 0;
  while (isCursed(world, e) && t < 120) {
    updateAfflictions(world, DT);
    world.time += DT;
    t += DT;
  }
  return t;
}

/** Seconds the curse gear `gear` casts holds a monster in front of a Paladin. */
function gearCurse(gear: Record<string, number>) {
  const e = dummy(80, 0);
  const world = wearOnce(field('paladin', [e]), gear);
  expect(isCursed(world, e)).toBe(true);
  return cursedFor(world, e);
}

/** Seconds the Necromancer's own cast of `id` at `level` holds a monster in front of him. */
function ownCurse(id: 'amplifyDamage' | 'weaken' | 'lifeTap' | 'ironMaiden' | 'terror' | 'dimVision' | 'decrepify' | 'confuse' | 'attract', level: number) {
  const e = dummy(80, 0);
  const world = field('necromancer', [e]);
  expect(SKILLS[id].cast(world, level)).toBe(true);
  return cursedFor(world, e);
}

/** The golem gear `gear` raises on a Paladin. */
function gearGolem(gear: Record<string, number>) {
  const world = wearOnce(field('paladin', [dummy(2000, 0)]), gear);
  const [m] = minionsOf(world, 'golem');
  expect(m).toBeDefined();
  return { world, m };
}

/** What a monster striking an Iron Golem for 100 takes back. */
function thornsBack(world: World, m: ReturnType<typeof gearGolem>['m']) {
  const striker = dummy(m.x + 10, m.y);
  m.def.struck!(world, m, 100, null, striker, 'melee');
  expect(striker.hits.length).toBe(1);
  return striker.hits[0];
}

/** A body that walks, for Revive (tests/reviveWalkers.test.ts). */
function body(x: number) {
  const e = slain(x, 0, 300);
  Object.assign(e, { type: { ...e.type, speed: 60, radius: 14, velocity: 0 } });
  return e;
}

/** The first hit a monster takes from what `gear` casts on a Paladin (tests/gearSkillLevels.test.ts). */
function firstHit(gear: Record<string, number>) {
  const target = dummy(150, 0);
  const world = castWorld('paladin', [target]);
  world.player.gearSkills = gear;
  castFor(world, build({}), 4, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
    return target.hits.length > 0;
  });
  expect(target.hits.length).toBeGreaterThan(0);
  return target.hits[0];
}

describe("an item's Necromancer evolution holds D2's at the item's level (HOR-5261)", () => {
  test("Decrepify: The Reaper's Toll's level 1 and Spellsteel's 3 hold D2's length, Lawbringer's 15 longer", () => {
    // D2's lengthens 100 frames +15 a level (4 s to 15.4 s at 20), D2's own seconds since HOR-5884. Every item's held 7 s.
    expect(gearCurse({ 'charge:decrepify:1': 30 })).toBeCloseTo(4, 1);
    expect(gearCurse({ 'charge:decrepify:3': 30 })).toBeCloseTo(gearDecrepifyTime(3), 1);
    expect(gearCurse({ 'charge:decrepify:15': 30 })).toBeCloseTo(12.4, 1);
    expect(gearDecrepifyTime(20)).toBeCloseTo(15.4, 9);
  });

  // A "+N" line is N of this game's levels, his own skill there (HOR-5884, the owner): since HOR-8038 his own holds D2's
  // length at his D2 level, the evolution's 20 points and 4 a level past its card (24: 17.8 s).
  test("Decrepify: Ume's Lament's +2 is his own at 2, D2's 24 points; a level 2 charge D2's", () => {
    expect(gearCurse({ 'oskill:decrepify': 2 })).toBeCloseTo(ownCurse('decrepify', 2), 1);
    expect(gearCurse({ 'oskill:decrepify': 2 })).toBeCloseTo(gearDecrepifyTime(24), 1);
    expect(gearCurse({ 'charge:decrepify:2': 30 })).toBeCloseTo(gearDecrepifyTime(2), 1);
  });

  test("Confuse: Delirium's level 18 holds D2's 44 s, The Fetid Sprinkler's level 1 D2's 10 s", () => {
    // D2's 250 frames +50 a level (skills.txt ln34), as the kit reads its level; every item's held level 1's 10 s.
    expect(gearCurse({ 'charge:confuse:18': 30 })).toBeCloseTo(44, 1);
    expect(gearCurse({ 'charge:confuse:1': 30 })).toBeCloseTo(10, 1);
  });

  test("Attract: Delirium's level 17 charge holds D2's 69.6 s", () => {
    // D2's 300 frames +90 a level; it held level 1's 12 s.
    expect(gearCurse({ 'charge:attract:17': 60 })).toBeCloseTo(69.6, 1);
  });

  test("Poison Explosion: Radament's Sphere's level 6 poisons for D2's own length (HOR-5884)", () => {
    // D2's poison lasts 50 frames +10 a level (2 s at 1 to 9.6 s at 20); a share of the evolution's 2 s before.
    const poisonedFor = (d2: number) => {
      const e = dummy(80, 0);
      const world = wearOnce(field('paladin', [e, body(90)]), { [`charge:poisonExplosion:${d2}`]: 40 });
      expect(isPoisoned(world, e)).toBe(true);
      let t = 0;
      while (isPoisoned(world, e) && t < 10) {
        world.time += DT;
        updateAfflictions(world, DT);
        t += DT;
      }
      return t;
    };
    expect(poisonedFor(6)).toBeCloseTo(4, 1);
    expect(poisonedFor(6)).toBeCloseTo(gearPoisonExplosionTime(6), 1);
    expect(poisonedFor(15)).toBeCloseTo(gearPoisonExplosionTime(15), 1);
    expect(gearPoisonExplosionTime(20)).toBeCloseTo(9.6, 9);
  });

  test("Revive: Blood Raven's Charge's level 5 raises five, Eternity's level 8 eight", () => {
    // D2's petmax is its level; every item's raised up to the Necromancer's 20.
    const revives = (d2: number) => {
      const world = field('paladin', Array.from({ length: 12 }, (_, i) => body(30 + 6 * i)));
      necro.update!(world, 0);
      world.source = gearSource('revive');
      world.castD2 = d2;
      for (let i = 0; i < 12; i++) SKILLS.revive.cast(world, 1, 1);
      world.source = null;
      world.castD2 = undefined;
      return minionsOf(world, 'revive').length;
    };
    expect(revives(5)).toBe(5);
    expect(revives(8)).toBe(8);
  });

  test("Blood Golem: Bloodmoon's level 15 strikes D2's share of Death's 22", () => {
    // D2's +35% a level (skills.txt BloodGolem damagepercent), its life none. Both struck as the evolution.
    const at15 = gearGolem({ 'charge:bloodGolem:15': 9 }).m;
    const at22 = gearGolem({ 'charge:bloodGolem:22': 15 }).m;
    const at20 = gearGolem({ 'charge:bloodGolem:20': 15 }).m;
    expect(at15.damage / at22.damage).toBeCloseTo(5.9 / 8.35, 3);
    expect(at22.damage / at20.damage).toBeCloseTo(gearBloodGolemBlow(22), 3);
    expect(at15.maxLife).toBeCloseTo(at22.maxLife, 6);
  });

  test("Iron Golem: Oath's level 17 sends back D2's 390%, Metalgrid's 22 its 465%", () => {
    // skills.txt IronGolem thorns ln12, 150% +15% a level; both sent back the evolution's 435%.
    const at17 = gearGolem({ 'charge:ironGolem:17': 14 });
    const at22 = gearGolem({ 'charge:ironGolem:22': 11 });
    expect(thornsBack(at17.world, at17.m) / thornsBack(at22.world, at22.m)).toBeCloseTo(390 / 465, 3);
    expect(gearIronGolemThorns(22)).toBeCloseTo(4.65, 9);
  });

  test('the skill strip reads the gear casts at their D2 level', () => {
    expect(SKILLS.revive.gearDescribe?.(5)).toBe('Up to 5 slain monsters rise for 180s to fight for you.');
    expect(SKILLS.decrepify.gearDescribe?.(3)).toBe(
      'For 5.2s, monsters within 170 of a target slow by half, deal 50% less damage and lose 50% physical resistance (a fifth if immune).',
    );
    expect(SKILLS.attract.gearDescribe?.(17)).toBe('Monsters within 220 attack the toughest of the nearest pack for 69.6s, then the next when it dies.');
    expect(SKILLS.ironGolem.gearDescribe?.(17)).toBe('Creates a golem of iron with 1700 life and 280 damage. Its Thorns aura returns 390% of each blow to its striker.');
    expect(SKILLS.bloodGolem.gearDescribe?.(20)).toBe(SKILLS.bloodGolem.describe(1));
    expect(SKILLS.boneSpear.gearDescribe?.(20)).toBe(SKILLS.boneSpear.describe(1));
    expect(SKILLS.boneSpirit.gearDescribe?.(20)).toBe(SKILLS.boneSpirit.describe(1));
    expect(SKILLS.poisonNova.gearDescribe?.(20)).toBe(SKILLS.poisonNova.describe(1));
    expect(SKILLS.poisonExplosion.gearDescribe?.(20)).toMatch(/^A corpse by the nearest monster bursts and poisons all within 100 for \d+ over 9\.6s\.$/);
  });
});

describe("the Necromancer's own casts are as they were (HOR-5261)", () => {
  test("his Decrepify holds D2's 15.4 s at its 20 points (HOR-8038), his Confuse and Attract their level 1", () => {
    expect(ownCurse('decrepify', 1)).toBeCloseTo(15.4, 1);
    expect(ownCurse('confuse', 1)).toBeCloseTo(10, 1);
    expect(ownCurse('attract', 1)).toBeCloseTo(12, 1);
  });

  test("his Iron Golem sends back 435%, a level 20 item's as much; his Blood Golem strikes as a level 20 item's", () => {
    const own = field('necromancer', [dummy(2000, 0)]);
    expect(SKILLS.ironGolem.cast(own, 1)).toBe(true);
    const gear = gearGolem({ 'charge:ironGolem:20': 11 });
    expect(thornsBack(own, minionsOf(own, 'golem')[0])).toBeCloseTo(thornsBack(gear.world, gear.m), 6);
    const blood = field('necromancer', [dummy(2000, 0)]);
    expect(SKILLS.bloodGolem.cast(blood, 1)).toBe(true);
    expect(minionsOf(blood, 'golem')[0].damage).toBeCloseTo(gearGolem({ 'charge:bloodGolem:20': 15 }).m.damage, 6);
  });

  test('his Revive still raises up to 20 beside its skeletons', () => {
    const world = field('necromancer', Array.from({ length: 40 }, (_, i) => body(30 + 4 * i)));
    necro.update!(world, 0);
    for (let i = 0; i < 30; i++) SKILLS.revive.cast(world, 1);
    expect(minionsOf(world, 'revive').length).toBe(20);
    expect(minionsOf(world, 'skeleton').length).toBeGreaterThan(0);
  });
});

describe("the item skills of his that were already D2's at the item's level (HOR-5261)", () => {
  // A base curse's charge or proc casts at its D2 level's share of his 8 (gearLevel), as his own at that level.
  test.each([
    ['weaken', 'Blackleach Blade', 5],
    ['weaken', 'Smoke', 6],
    ['lifeTap', 'Last Wish', 18],
    ['lifeTap', 'Marrowwalk', 12],
    ['ironMaiden', 'Rift', 15],
    ['ironMaiden', "Saracen's Chance", 2],
    ['terror', 'Delirium', 13],
    ['terror', 'Boneflame', 3],
    ['dimVision', 'Gloom', 3],
  ] as const)("%s: %s's level %i holds as his own at its share of 8", (id, _item, d2) => {
    expect(gearCurse({ [`charge:${id}:${d2}`]: 30 })).toBeCloseTo(ownCurse(id, gearLevel(d2, 8)), 1);
  });

  // Amplify Damage reaches and holds D2's own at the item's level since HOR-8038 (amplifyTime: 8 s and 3 more a level).
  test.each([
    ['Brand', 14, 47],
    ['The Gavel of Pain', 8, 29],
  ] as const)("amplifyDamage: %s's level %i holds D2's %i s", (_item, d2, seconds) => {
    expect(gearCurse({ [`charge:amplifyDamage:${d2}`]: 60 })).toBeCloseTo(seconds, 1);
    expect(amplifyTime(d2)).toBeCloseTo(seconds, 9);
  });

  test("Terror: Maelstrom's +2 holds as his own level 2", () => {
    expect(gearCurse({ 'oskill:terror': 2 })).toBeCloseTo(ownCurse('terror', 2), 1);
  });

  test.each([
    ['boneSpear', 'Bonehew', 16],
    ['boneSpear', 'Brand', 18],
    ['boneSpirit', 'Arm of King Leoric', 10],
    ['poisonNova', "Andariel's Visage", 15],
    ['poisonNova', 'Breath of the Dying', 20],
  ] as const)("%s: %s's level %i deals D2's share of level 20's", (id, _item, d2) => {
    const at20 = firstHit({ [`charge:${id}:20`]: 30 });
    expect(firstHit({ [`charge:${id}:${d2}`]: 30 }) / at20).toBeCloseTo(d2LevelScale(id, d2), 2);
  });

  test("Poison Explosion: Venom's level 15 poisons a second D2's share of level 20's", () => {
    const tick = (d2: number) => {
      const e = dummy(80, 0);
      const world = wearOnce(field('paladin', [e, body(90)]), { [`charge:poisonExplosion:${d2}`]: 27 });
      world.time += DT;
      updateAfflictions(world, DT);
      expect(e.hits.length).toBe(1);
      return e.hits[0];
    };
    expect(tick(15) / tick(20)).toBeCloseTo(d2LevelScale('poisonExplosion', 15), 2);
  });

  test("Bone Prison: Marrowwalk's level 33 holds as level 20's, his own maxed (D2's past 20 adds only its walls' life)", () => {
    const held = (cast: (world: World) => void) => {
      const e = dummy(80, 0);
      const world = field('paladin', [e]);
      cast(world);
      let t = 0;
      for (;;) {
        e.x += 3;
        necro.update!(world, DT);
        world.time += DT;
        if (e.x !== 80) return t;
        t += DT;
      }
    };
    const at33 = held((w) => wearOnce(w, { 'charge:bonePrison:33': 13 }));
    expect(at33).toBeGreaterThan(1);
    expect(at33).toBeCloseTo(held((w) => wearOnce(w, { 'charge:bonePrison:20': 13 })), 1);
    expect(at33).toBeCloseTo(
      held((w) => SKILLS.bonePrison.cast(w, 8)),
      1,
    );
  });

  test("Corpse Explosion: Bonehew's level 14 blasts as far as his own level 6", () => {
    // Its reach to a monster's edge (a dummy's radius 14).
    const reach = ceReach(gearLevel(14, 8)) + 14;
    const blasts = (at: number) => {
      const e = dummy(60 + at, 0);
      const world = field('paladin', [e, body(60)]);
      necro.update!(world, 0);
      wearOnce(world, { 'charge:corpseExplosion:14': 30 });
      return e.hits.length;
    };
    expect(blasts(reach - 4)).toBe(1);
    expect(blasts(reach + 4)).toBe(0);
  });

  test("Clay Golem: Stone's level 16 is his own level 6", () => {
    const { m } = gearGolem({ 'charge:clayGolem:16': 16 });
    const own = field('necromancer', [dummy(2000, 0)]);
    expect(SKILLS.clayGolem.cast(own, gearLevel(16, 8))).toBe(true);
    const [his] = minionsOf(own, 'golem');
    expect(m.maxLife).toBeCloseTo(his.maxLife, 6);
    expect(m.damage).toBeCloseTo(his.damage, 6);
  });

  test("Lower Resist: Medusa's Gaze's level 7 lowers resistances by D2's 51% at 7 for D2's 32 s (HOR-5884)", () => {
    const e = dummy(2000, 0);
    const world = wearOnce(field('paladin', [e]), { 'charge:lowerResist:7': 10 });
    expect(world.player.lowerResist).toBe(51);
    expect(lowerResistOf(gearLevel(7, 5))).toBe(52);
    expect(GEAR_PASSIVES.lowerResist(7)).toBeCloseTo(32, 9);
    // Taken off, it's hers no more and the monster keeps it to the end of D2's 32 s (HOR-8120).
    updateGearSkills(world, DT);
    syncPassives(world.player, {});
    expect(world.player.lowerResist ?? 0).toBe(0);
    expect(e.lowered?.resist?.by.fire).toBe(51);
    expect(e.lowered!.resist!.until - world.time).toBeCloseTo(32, 1);
  });

  test("Bone Armor: Bone's level 10 is its share of 5, held ARMOR_HOLD", () => {
    const world = wearOnce(field('paladin', []), { 'charge:boneArmor:10': 10 });
    expect(world.player.gearPassives?.boneArmor).toBe(gearLevel(10, 5));
    expect(world.player.damageReduced).toBeCloseTo(boneArmor(gearLevel(10, 5)), 9);
    let t = 0;
    while (world.player.gearPassives?.boneArmor && t < 40) {
      updateGearSkills(world, DT);
      world.time += DT;
      t += DT;
    }
    expect(t).toBeCloseTo(ARMOR_HOLD, 1);
  });
});
