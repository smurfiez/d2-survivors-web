// HOR-5884, the owner (2 Nov): what an item casts is D2 1.14d's skill at the item's level, "for consistency players can
// understand", where HOR-5261's audit left a share of ours or our own design (its "For the owner" points). The
// Sorceress's and the Necromancer's: Decrepify's length, Static Field's share, the cold skills' chills, Chilling Armor's
// length, Enchant without her passive, D2's one missile a cast, no caster's pace, Lower Resist's value. Each measured on
// the run as it plays, beside her own (his own) casts, which stay as they were.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, SKILLS, slain, type Dummy } from './castWorld.ts';
import { isCursed, isPoisoned, updateAfflictions } from '../src/game/afflictions.ts';
import { resistance } from '../src/game/combat.ts';
import { d2LevelScale } from '../src/game/classes/d2Damage.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { gearDecrepifyTime, gearPoisonExplosionTime, lowerResistD2, lowerResistOf } from '../src/game/classes/necromancer.ts';
import {
  CHAIN_PACE,
  D2_FIRE_BOLT,
  D2_LIGHTNING,
  D2_NOVA,
  fireBoltDamage,
  GEAR_BLIZZARD_CHILL,
  GEAR_STATIC_SHARE,
  gearArmorBoltChill,
  gearChainJumps,
  gearChillingArmorTime,
  gearFrostNovaChill,
  gearIceBlastFreeze,
  gearMeteorFire,
  gearOrbChill,
  gearSpikeChill,
  gearSpikeFreeze,
  gearStaticRadius,
  LIGHTNING_PACE,
  lightningDamage,
  novaDamage,
  staticRadius,
  wearsArmor,
} from '../src/game/classes/sorceress.ts';
import { gearCastShown } from '../src/game/d2hud.ts';
import { updateProjectiles } from '../src/game/effects.ts';
import { d2Level, enchantFire, gearLevel, rollProcs } from '../src/game/gearHooks.ts';
import { castMercProcs, gearCasts, updateGearSkills } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item } from '../src/game/items.ts';
import { actAs, bringMerc } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Enemy, HostileMissile, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

afterEach(() => vi.restoreAllMocks());

const DT = 1 / 60;

/**
 * A hero of `cls` with no skills of her own, wearing gear that casts `gear` (her own class's "+N to <skill>" in
 * `lines`), played `seconds` as a run's frame plays her, or until `stop` says so (tests/gearSkillsSorceress.test.ts).
 */
function wear(cls: ClassName, gear: Record<string, number>, enemies: Enemy[], o: { seconds?: number; all?: number; lines?: Record<string, number>; stop?: (w: World) => boolean } = {}) {
  const world = castWorld(cls, enemies);
  world.player.allSkills += o.all ?? 0;
  if (o.lines) world.player.skillLevels = o.lines;
  world.player.gearSkills = gear;
  castFor(world, build({}), o.seconds ?? 1, (w) => {
    if (o.stop?.(w)) return true;
    w.grid.clear();
    for (const e of w.enemies) if (!e.dead) w.grid.insert(e);
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  syncPassives(world.player, {});
  return world;
}

/** The first hit a monster in front of her takes from `gear`. */
function firstHit(cls: ClassName, gear: Record<string, number>) {
  const target = dummy(150, 0);
  wear(cls, gear, [target], { seconds: 4, stop: () => target.hits.length > 0 });
  expect(target.hits.length).toBeGreaterThan(0);
  return target.hits[0];
}

/** Two monsters in reach, far apart (no jump, burst or spear's line reaches both): how many `gear` strikes in `seconds`. */
function struck(cls: ClassName, gear: Record<string, number>, seconds: number, lines?: Record<string, number>) {
  const near = dummy(150, 0);
  const far = dummy(0, 170);
  wear(cls, gear, [near, far], { seconds, lines });
  return [near, far].filter((e) => e.hits.length > 0).length;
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

describe("Decrepify from an item holds D2's own length at its level (HOR-5884)", () => {
  /** Seconds a charge of `gear` curses a monster in front of a Paladin. */
  function gearCurse(gear: Record<string, number>) {
    const e = dummy(80, 0);
    const world = castWorld('paladin', [e]);
    world.grid.insert(e);
    world.player.gearSkills = gear;
    updateGearSkills(world, DT);
    world.player.gearSkills = undefined;
    expect(isCursed(world, e)).toBe(true);
    return cursedFor(world, e);
  }

  test("D2's 100 frames and 15 more a level: The Reaper's Toll's 1 holds 4 s, Lawbringer's 15 12.4 s", () => {
    expect([1, 3, 6, 15, 20].map(gearDecrepifyTime)).toEqual([4, 5.2, 7, 12.4, 15.4]);
    expect(gearCurse({ 'charge:decrepify:1': 30 })).toBeCloseTo(4, 1);
    expect(gearCurse({ 'charge:decrepify:15': 30 })).toBeCloseTo(12.4, 1);
  });

  test("his own holds D2's at the evolution's 20 points, 15.4 s (HOR-8038)", () => {
    const e = dummy(80, 0);
    const world = castWorld('necromancer', [e]);
    world.grid.insert(e);
    expect(SKILLS.decrepify.cast(world, 1)).toBe(true);
    expect(cursedFor(world, e)).toBeCloseTo(15.4, 1);
  });
});

describe("Static Field from an item takes D2's 25% at every level, of every monster (HOR-5884)", () => {
  /** What one cast of `gear` takes off a monster of `rank` beside her, on `difficulty`. */
  function taken(gear: Record<string, number>, rank: Enemy['rank'], o: { life?: number; seconds?: number } = {}) {
    const e = dummy(staticRadius(1) - 30, 0);
    e.rank = rank;
    if (o.life) {
      e.life = o.life;
      e.hits.length = 0;
    }
    wear('paladin', gear, [e], { seconds: o.seconds ?? 0.2 });
    return e;
  }

  test.each([
    ["Hwanin's Refuge's level 3", 3],
    ["Schaefer's Hammer's level 10", 10],
    ["Crescent Moon's level 13", 13],
  ])('%s: 25%% of a normal monster and a champion alike', (_item, d2) => {
    expect(taken({ [`charge:staticField:${d2}`]: 30 }, 'normal').hits).toEqual([2.5e6]);
    expect(taken({ [`charge:staticField:${d2}`]: 30 }, 'champion').hits).toEqual([2.5e6]);
    expect(GEAR_STATIC_SHARE).toBe(0.25);
  });

  test('on Normal it never kills, leaving 1 life (the owner, HOR-5308), and rests GEAR_REST between casts', () => {
    const e = taken({ 'charge:staticField:10': 30 }, 'normal', { life: 3, seconds: 11 });
    // Three casts in 11 s, 5 s apart: 3 → 2.25 → 1.6875 → 1.27.
    expect(e.hits.length).toBe(3);
    expect(e.life).toBeGreaterThanOrEqual(1);
    expect(e.life).toBeCloseTo(3 * 0.75 ** 3, 6);
  });

  test('her own still takes her level\'s share, a third of it from an elite', () => {
    const normal = dummy(100, 0);
    const champion = Object.assign(dummy(-100, 0), { rank: 'champion' as const });
    const w = castWorld('sorceress', [normal, champion]);
    for (const e of w.enemies) w.grid.insert(e);
    expect(SKILLS.staticField.cast(w, 4)).toBe(true);
    expect(normal.hits[0]).toBeCloseTo(1e7 * 0.21, 0);
    expect(champion.hits[0]).toBeCloseTo((1e7 * 0.21) / 3, 0);
  });

  test("its hover reads D2's share", () => {
    expect(SKILLS.staticField.gearDescribe?.(3)).toBe('Monsters within 158 lose 25% of their life, elites and bosses too.');
  });
});

describe("chills from an item last D2's length at its level (HOR-5884)", () => {
  /** How long the first hit of `gear` chills a monster in front of a Paladin, on Normal. */
  function chilled(gear: Record<string, number>) {
    // Within Frost Nova's reach at its least.
    const e = dummy(100, 0);
    wear('paladin', gear, [e], { seconds: 4, stop: () => e.chilledFor > 0 });
    return e.chilledFor;
  }

  test("D2's cold lengths: ELen and ELevLen a level (8, 16 and past)", () => {
    expect([1, 9, 20].map(gearOrbChill)).toEqual([8, 16, 27]);
    expect(gearFrostNovaChill(5)).toBe(12);
    expect(GEAR_BLIZZARD_CHILL).toBe(4);
    expect([1, 8, 15, 20].map(gearArmorBoltChill)).toEqual([4, 4, 11, 16]);
    expect(gearSpikeChill(3)).toBeCloseTo(2.24, 9);
    expect(gearSpikeChill(18)).toBeCloseTo(4.04, 9);
  });

  test.each([
    ["Frozen Orb, Sureshrill Frost's level 9", 'charge:frozenOrb:9', 16],
    ["Frozen Orb, Bing Sz Wang's level 3", 'charge:frozenOrb:3', 10],
    ["Frost Nova, Coldkill's level 5", 'charge:frostNova:5', 12],
    ["Frost Nova, Ice's level 22", 'charge:frostNova:22', 29],
    ["Blizzard, Nord's Tenderizer's level 16", 'charge:blizzard:16', 4],
    // Its freeze, D2's 2.24 s, and the 1 s chill every freeze here thaws into (sorceress.ts freeze); a boss, which D2
    // can't freeze, D2's 2.24 s chill.
    ["Glacial Spike, M'avina's Embrace's level 3 (its freeze's, as D2 chills what it can't freeze)", 'charge:glacialSpike:3', 3.24],
  ])('%s: %s chills %f s', (_label, stat, seconds) => {
    expect(chilled({ [stat]: 60 })).toBeCloseTo(seconds, 2);
  });

  test("Chilling Armor's bolt, Fortitude's level 15, chills whoever shot her 11 s", () => {
    const shooter = dummy(150, 0);
    const w = wear('paladin', { 'charge:chillingArmor:15': 60 }, [shooter], { seconds: 0.1 });
    // A missile over her, flying from the shooter's way.
    w.hostiles.push({ x: w.player.x, y: w.player.y, vx: -200, vy: 0, radius: 6, dead: false } as unknown as HostileMissile);
    drawFrom(Math.random).mockReturnValue(0.99);
    w.player.avoidHit!(w, 100);
    vi.restoreAllMocks();
    w.hostiles.length = 0;
    for (let t = 0; t < 1.5 && !shooter.hits.length; t += DT) {
      w.grid.clear();
      w.grid.insert(shooter);
      updateProjectiles(w, DT);
      w.time += DT;
    }
    expect(shooter.hits.length).toBe(1);
    expect(shooter.chilledFor).toBeCloseTo(11, 2);
  });

  test("her own keep theirs: Frozen Orb's shard 1.5 s, Blizzard's 2.5 s, Frost Nova 2 at level 1", () => {
    for (const [id, seconds] of [['frozenOrb', 1.5], ['blizzard', 2.5], ['frostNova', 2]] as const) {
      const e = dummy(100, 0);
      let seen: number | undefined;
      castOnce(castWorld('sorceress', [e]), build({ [id]: 1 }), id, 3, () => {
        if (e.chilledFor > 0) seen ??= e.chilledFor;
      });
      expect(seen).toBeCloseTo(seconds, 2);
    }
  });
});

describe("Chilling Armor from an item lasts D2's length at its level (HOR-5884)", () => {
  test("Fortitude's level 15: 228 s, worn on after the item comes off, gone by 229 s", () => {
    const w = wear('paladin', { 'charge:chillingArmor:15': 60 }, [dummy(150, 0)], { seconds: 0.05 });
    w.player.gearSkills = undefined;
    const cast = w.time;
    w.time = cast + 200;
    expect(wearsArmor(w, w.player)).toBe(true);
    w.time = cast + 229;
    expect(wearsArmor(w, w.player)).toBe(false);
    expect(gearChillingArmorTime(15)).toBe(228);
  });

  // A "+N" line is N of this game's levels, her own skill there (HOR-5884, the owner): her 15 s, not D2's 168 s at 5.
  test("Ormus' Robes' +3 with +2 all skills lasts her own 15 s, and its 12 s recharge keeps it on", () => {
    let off = 0;
    let on = false;
    const w = wear('sorceress', {}, [dummy(150, 0)], {
      seconds: 30,
      all: 2,
      lines: { chillingArmor: 3 },
      stop: (world) => {
        if (wearsArmor(world, world.player)) on = true;
        else if (on) off++;
        return false;
      },
    });
    expect(on).toBe(true);
    expect(off).toBe(0);
    expect(w.time).toBeGreaterThan(29);
    // One cast, the gear taken off as it goes on.
    const once = wear('sorceress', {}, [dummy(150, 0)], { seconds: 1, all: 2, lines: { chillingArmor: 3 }, stop: (world) => wearsArmor(world, world.player) });
    const cast = once.time;
    once.player.gearSkills = undefined;
    once.player.skillLevels = {};
    once.time = cast + 14.9;
    expect(wearsArmor(once, once.player)).toBe(true);
    once.time = cast + 15.1;
    expect(wearsArmor(once, once.player)).toBe(false);
    expect(gearChillingArmorTime(5)).toBe(168);
  });

  test('her own still lasts 15 s', () => {
    const w = castWorld('sorceress', [dummy(150, 0)]);
    castOnce(w, build({ chillingArmor: 1 }), 'chillingArmor', DT * 2);
    w.time += 14.9;
    expect(wearsArmor(w, w.player)).toBe(true);
    w.time += 0.2;
    expect(wearsArmor(w, w.player)).toBe(false);
  });

  test("its hover reads D2's length and chill", () => {
    expect(SKILLS.chillingArmor.gearDescribe?.(15)).toMatch(/^For 228s, a monster that shoots you takes a \d+ ice bolt that chills it for 11s, and 12% of blows and missiles miss you\.$/);
  });
});

describe("Enchant from an item is D2's Enchant, none of the Sorceress's passive (HOR-5884)", () => {
  /** Her Fire Bolt's hit at level 1 on `w`, which her Enchant passive raises. */
  const fireBolt = (w: World) => SKILLS.fireBolt.damage!(w, 1).min;

  test("Lava Gout's level 10 on a Sorceress who hasn't learned it: D2's fire on her attacks, her fire skills as bare", () => {
    const bare = fireBolt(castWorld('sorceress', []));
    const w = wear('sorceress', { 'charge:enchant:10': 45 }, [], { seconds: 0.1 });
    expect(w.player.gearEnchantFire).toBeCloseTo(enchantFire(10), 9);
    expect(fireBolt(w)).toBeCloseTo(bare, 9);
  });

  test('with her own Enchant 2, her fire skills take her 2, not the item\'s 3', () => {
    const own = castWorld('sorceress', []);
    syncPassives(own.player, { enchant: 2 });
    const w = wear('sorceress', { 'charge:enchant:10': 45 }, [], { seconds: 0.1 });
    syncPassives(w.player, { enchant: 2 });
    expect(fireBolt(w)).toBeCloseTo(fireBolt(own), 9);
    expect(fireBolt(own)).toBeGreaterThan(fireBolt(castWorld('sorceress', [])));
  });

  test('her class\'s "+3 to Enchant" she hasn\'t learned is her passive at 3 still (HOR-4537; HOR-5884: "+N" is N of hers)', () => {
    const own = castWorld('sorceress', []);
    syncPassives(own.player, { enchant: 3 });
    const w = wear('sorceress', {}, [], { seconds: 0.1, lines: { enchant: 3 } });
    expect(fireBolt(w)).toBeCloseTo(fireBolt(own), 9);
  });
});

// HOR-5884 made an item's cast D2's one missile and took the casters' pace off it; the owner (2 Nov) took both back:
// items were weaker for it. An item fires the class's own count at the level it casts at, with the casters' pace.
describe("an item's cast fires the class's own count (HOR-5884, the owner)", () => {
  test.each([
    ["Fire Ball, Todesfaelle Flamme's level 6", 'sorceress', { 'charge:fireBall:6': 60 }, 0.9],
    ["Meteor, Moonfall's level 11", 'sorceress', { 'charge:meteor:11': 60 }, 1.2],
    ["Chain Lightning, Lightsabre's level 20", 'paladin', { 'charge:chainLightning:20': 60 }, 0.5],
    ["Glacial Spike, Death's level 18", 'paladin', { 'charge:glacialSpike:18': 60 }, 1],
    ["Bone Spear, Bonehew's level 16", 'paladin', { 'charge:boneSpear:16': 60 }, 0.8],
    ["Bone Spirit, Arm of King Leoric's level 10", 'paladin', { 'charge:boneSpirit:10': 60 }, 2],
  ] as const)('%s strikes both of two monsters apart', (_label, cls, gear, seconds) => {
    expect(struck(cls, gear, seconds)).toBe(2);
  });

  test("Fire Bolt, Bane Ash's +5 on a Sorceress who hasn't learned it: her level 5's 3 bolts, both struck", () => {
    expect(struck('sorceress', {}, 0.5, { fireBolt: 5 })).toBe(2);
  });

  test.each([
    ['fireBall', 'sorceress', 0.9],
    ['meteor', 'sorceress', 1.2],
    ['chainLightning', 'sorceress', 0.5],
    ['glacialSpike', 'sorceress', 1],
    ['boneSpear', 'necromancer', 0.8],
    ['boneSpirit', 'necromancer', 2],
    ['fireBolt', 'sorceress', 0.5],
  ] as const)('her (his) own %s still strikes both', (id, cls, seconds) => {
    const near = dummy(150, 0);
    const far = dummy(0, 170);
    castOnce(castWorld(cls, [near, far]), build({ [id]: id === 'fireBolt' ? 5 : 1 }), id, seconds);
    expect([near, far].filter((e) => e.hits.length > 0).length).toBe(2);
  });

  test("the hovers read the class's count", () => {
    expect(SKILLS.fireBall.gearDescribe?.(6)).toMatch(/^Fires 3 fire balls at the nearest monsters that burst on impact for \d+ damage\.$/);
    expect(SKILLS.meteor.gearDescribe?.(11)).toMatch(/^3 meteors crash onto monsters nearby for \d+ damage each and leave the ground burning\.$/);
    expect(SKILLS.chainLightning.gearDescribe?.(20)).toMatch(/^2 bolts jump between up to 9 monsters for \d+ damage each\.$/);
    expect(SKILLS.glacialSpike.gearDescribe?.(18)).toMatch(/^Fires 2 ice spikes that burst for \d+ damage and freeze all in the burst for 4\.0 seconds\.$/);
    expect(SKILLS.boneSpear.gearDescribe?.(16)).toMatch(/^3 bone spears pierce every monster in their path for \d+ damage\.$/);
    expect(SKILLS.boneSpirit.gearDescribe?.(10)).toMatch(/^\d+ bone spirits each track down one of the nearest monsters for \d+ damage\.$/);
  });
});

describe("an item's lightning takes the casters' pace again (HOR-4195; HOR-5884, the owner)", () => {
  test("Thunderstroke's level 14 Lightning on a Sorceress: as her own at the level it casts at, her ×1.25 in", () => {
    const w = castWorld('sorceress', []);
    const own = SKILLS.lightning.damage!(w, gearLevel(14, 8)).min;
    expect(firstHit('sorceress', { 'charge:lightning:14': 60 })).toBeCloseTo(own, 6);
    expect(LIGHTNING_PACE).toBe(1.25);
  });

  test("Lightsabre's level 20 Chain Lightning on a Sorceress: her ×1.5 in", () => {
    const w = castWorld('sorceress', []);
    const own = SKILLS.chainLightning.damage!(w, 1).min;
    expect(firstHit('sorceress', { 'charge:chainLightning:20': 60 })).toBeCloseTo(own, 6);
    expect(firstHit('paladin', { 'charge:chainLightning:20': 60 })).toBeCloseTo(own / (LIGHTNING_PACE * CHAIN_PACE), 6);
  });

  test('on a Paladin it was and is the same', () => {
    const w = castWorld('paladin', []);
    expect(firstHit('paladin', { 'charge:lightning:14': 60 })).toBeCloseTo(SKILLS.lightning.damage!(w, gearLevel(14, 8)).min, 6);
  });
});

describe("Lower Resist from an item is D2's at its level (HOR-5884)", () => {
  /** What one charge of `gear` lowers her resistances by now, with `own` learned levels of Lower Resist. */
  function lowered(cls: ClassName, gear: Record<string, number>, own = 0) {
    const w = wear(cls, gear, [], { seconds: 0.1 });
    syncPassives(w.player, own ? { lowerResist: own } : {});
    return w;
  }

  test("Pus Spitter's level 1: 31%, D2's, where its share of 5 read 44%", () => {
    expect(lowerResistD2(1)).toBe(31);
    expect(lowerResistOf(gearLevel(1, 5))).toBe(44);
    expect(lowered('paladin', { 'charge:lowerResist:1': 4 }).player.lowerResist).toBe(31);
  });

  test("a Necromancer's own higher level holds, and his own alone once the item's runs out", () => {
    const w = lowered('necromancer', { 'charge:lowerResist:1': 4 }, 3);
    expect(w.player.lowerResist).toBe(lowerResistOf(3));
    const bare = lowered('necromancer', {}, 1);
    expect(bare.player.lowerResist).toBe(lowerResistOf(1));
    // Medusa's Gaze's 7 (51%) over his own 1 (44%).
    expect(lowered('necromancer', { 'charge:lowerResist:7': 10 }, 1).player.lowerResist).toBe(51);
  });

  test("on the mercenary, Pus Spitter's proc curses the monster struck with D2's 31% (already so, HOR-4025)", () => {
    const hero = newPlayer('amazon', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('amazon', [e], hero);
    const weapon: Item = { id: 'w', base: 'Tomb Wand', type: 'weapon', rarity: 'unique', name: 'Pus Spitter', level: 36, mods: [{ stat: 'proc:hit:lowerResist:1', value: 100 }] };
    const merc = bringMerc(world, { type: 'rogue', name: 0, worn: { weapon }, onDeath: () => {} })!;
    actAs(world, merc.player, () => {
      rollProcs(world, 'hit', e);
      castMercProcs(world);
    });
    expect(e.lowered?.resist?.by).toEqual({ fire: 31, cold: 31, lightning: 31, poison: 31 });
    expect(resistance(world, e, 'fire')).toBe(-31);
  });
});

// The coordinator's second round (2 Nov): what HOR-5261 left a share of ours, now D2's own at the item's level.

/** Seconds `e` is held frozen: each frame it is readied to swing and pushed, and the freeze holds it back. */
function heldFor(w: World, e: Dummy) {
  const update = kitFor('sorceress')!.update!;
  const x = e.x;
  let t = 0;
  for (; t < 10; t += DT) {
    e.attackCooldown = 0;
    e.x = x + 5;
    update(w, DT);
    w.time += DT;
    if (e.x !== x || e.attackCooldown < 0.25) break;
  }
  return t;
}

/** How long the first thing `gear` freezes in front of a Paladin stays frozen. */
function frozenFor(gear: Record<string, number>) {
  const e = dummy(150, 0);
  const w = wear('paladin', gear, [e], { seconds: 3, stop: () => e.hits.length > 0 });
  expect(e.hits.length).toBeGreaterThan(0);
  return heldFor(w, e);
}

describe("freezes from an item are D2's own length at its level (HOR-5884)", () => {
  test.each([
    ["Glacial Spike, M'avina's Embrace's level 3", 'charge:glacialSpike:3', 2.24],
    ["Glacial Spike, Death's level 18", 'charge:glacialSpike:18', 4.04],
    ["Ice Blast, Coldkill's level 10", 'charge:iceBlast:10', 4.8],
    ["Ice Blast, Voice of Reason's level 20", 'charge:iceBlast:20', 6.8],
  ])('%s holds %s %f s', (_label, stat, seconds) => {
    expect(frozenFor({ [stat]: 60 })).toBeCloseTo(seconds, 1);
  });

  test("D2's: Glacial Spike's ln34 50 frames and 3 more a level, Ice Blast's ELen 75 and 5 more", () => {
    expect([3, 18].map(gearSpikeFreeze)).toEqual([2.24, 4.04]);
    expect([3, 10, 20].map(gearIceBlastFreeze)).toEqual([3.4, 4.8, 6.8]);
  });

  test('her own still freeze 1.5 s (Glacial Spike) and 1.2 s (Ice Blast at 2)', () => {
    for (const [id, level, seconds] of [['glacialSpike', 1, 1.5], ['iceBlast', 2, 1.2]] as const) {
      const e = dummy(150, 0);
      const w = castWorld('sorceress', [e]);
      castFor(w, build({ [id]: level }), 3, () => e.hits.length > 0);
      expect(heldFor(w, e)).toBeCloseTo(seconds, 1);
    }
  });
});

describe("Meteor's burning ground from an item lasts D2's own length (HOR-5884)", () => {
  /** How long the first burning ground a cast of `gear` leaves lasts. */
  function burns(gear: Record<string, number>) {
    let life = 0;
    wear('sorceress', gear, [dummy(150, 0)], {
      seconds: 2,
      stop: (w) => {
        const z = w.zones[0];
        if (z && !life) life = z.life + z.age;
        return life > 0;
      },
    });
    return life;
  }

  test("Hellmouth's level 4 burns 3 s, Destruction's 45 27.6 s: Param3 30 frames and 15 more a level", () => {
    expect(burns({ 'charge:meteor:4': 60 })).toBeCloseTo(3, 1);
    expect(burns({ 'charge:meteor:45': 60 })).toBeCloseTo(27.6, 1);
    expect([4, 45].map((d2) => gearMeteorFire(d2).time)).toEqual([3, 27.6]);
  });
});

describe("Chain Lightning from an item: its 2 bolts each hit D2's own count (HOR-5884)", () => {
  test.each([
    ["Holy Thunder's level 7", 7, 6],
    ["Lightsabre's level 20", 20, 9],
    ["Death's level 44", 44, 13],
  ])('%s: %i of D2\'s calc1 ln34 / 5 → %i hits a bolt', (_item, d2, hits) => {
    const enemies = Array.from({ length: 12 }, (_, i) => dummy(140 + (i % 4) * 30, ((i >> 2) - 1) * 30));
    wear('paladin', { [`charge:chainLightning:${d2}`]: 60 }, enemies, { seconds: 0.5 });
    expect(enemies.reduce((n, e) => n + e.hits.length, 0)).toBe(2 * hits);
    expect(gearChainJumps(d2)).toBe(hits);
  });
});

describe("Poison Explosion from an item poisons for D2's own length (HOR-5884)", () => {
  test.each([
    ["Radament's Sphere's level 6", 6, 4],
    ["Venom's level 15", 15, 7.6],
  ])('%s: 50 frames and 10 more a level, %f s', (_label, d2, seconds) => {
    const e = dummy(80, 0);
    const world = castWorld('paladin', [e, slain(90, 0, 300)]);
    world.grid.insert(e);
    world.player.gearSkills = { [`charge:poisonExplosion:${d2}`]: 40 };
    updateGearSkills(world, DT);
    world.player.gearSkills = undefined;
    expect(isPoisoned(world, e)).toBe(true);
    let t = 0;
    while (isPoisoned(world, e) && t < 12) {
      world.time += DT;
      updateAfflictions(world, DT);
      t += DT;
    }
    expect(t).toBeCloseTo(seconds, 1);
    expect(gearPoisonExplosionTime(d2)).toBeCloseTo(seconds, 9);
  });
});

describe("Static Field from an item reaches D2's radius at its level (HOR-5884)", () => {
  test.each([
    ["Hwanin's Refuge's level 3", 3],
    ["Schaefer's Hammer's level 10", 10],
  ])('%s: aurarangecalc ln12, 5 subtiles and 1 more a level', (_item, d2) => {
    const reach = (4 + d2) * 16 * Math.SQRT2;
    const near = dummy(reach - 20, 0);
    const out = dummy(reach + 30, 0);
    wear('paladin', { [`charge:staticField:${d2}`]: 30 }, [near, out], { seconds: 0.2 });
    expect(near.hits).toEqual([2.5e6]);
    expect(out.hits.length).toBe(0);
    expect(gearStaticRadius(d2)).toBeCloseTo(reach, 9);
  });
});

describe("a \"+N\" line's base skill under a level of hers deals D2's at N (HOR-5884)", () => {
  test.each([
    ["Spire of Lazarus's +2 Lightning", 'lightning'],
    ["The Iron Jang Bong's +2 Nova", 'nova'],
  ])('%s on a Sorceress who hasn\'t learned it hits', (_label, id) => {
    const e = dummy(100, 0);
    wear('sorceress', {}, [e], { seconds: 3, lines: { [id]: 2 }, stop: () => e.hits.length > 0 });
    expect(e.hits.length).toBe(1);
    expect(e.hits[0]).toBeGreaterThan(0);
  });

  test('a level between hers deals Fire Bolt\'s there times D2\'s ratio; her own levels as they were', () => {
    expect(lightningDamage(0.8)).toBeGreaterThan(0);
    expect(novaDamage(1.2)).toBeGreaterThanOrEqual(novaDamage(1));
    // Her whole levels: the most of Fire Bolt's times D2's ratio at each level up to it, as before.
    const whole = (skill: (d2: number) => number, l: number) =>
      Math.max(...Array.from({ length: l }, (_, i) => Math.round((fireBoltDamage(i + 1) * skill(d2Level(Math.min(i + 1, 8), 8))) / D2_FIRE_BOLT(d2Level(Math.min(i + 1, 8), 8)))));
    for (let l = 1; l <= 10; l++) {
      expect(lightningDamage(l)).toBe(whole(D2_LIGHTNING, l));
      expect(novaDamage(l)).toBe(whole(D2_NOVA, l));
    }
  });
});

describe("the base skills' item hovers read the item's cast (HOR-5884)", () => {
  test("Lightning and Fire Bolt: her count and her pace at the level it casts at (HOR-5884, the owner)", () => {
    expect(SKILLS.lightning.gearDescribe?.(14, 6)).toBe(SKILLS.lightning.describe(6));
    expect(SKILLS.lightning.gearDescribe?.(14, 6)).toBe(`Fires 2 bolts of lightning through all in line for ${Math.round(lightningDamage(6) * LIGHTNING_PACE)} damage.`);
    expect(SKILLS.lightning.gearDescribe?.(2)).toBe(`Fires 1 bolt of lightning through all in line for ${Math.round(lightningDamage(1) * LIGHTNING_PACE * d2LevelScale('lightning', 2, 2.5))} damage.`);
    expect(SKILLS.fireBolt.gearDescribe?.(16, 6)).toBe(SKILLS.fireBolt.describe(6));
    expect(SKILLS.fireBolt.gearDescribe?.(5)).toBe(`Fires 1 bolt at the nearest monsters for ${Math.round(fireBoltDamage(2))} damage.`);
  });

  test("Frost Nova and Ice Blast: D2's chill and freeze", () => {
    expect(SKILLS.frostNova.gearDescribe?.(3)).toMatch(/^A ring of ice within \d+ deals \d+ damage and chills all it reaches for 10\.0 seconds\.$/);
    expect(SKILLS.iceBlast.gearDescribe?.(10, 4)).toMatch(/^1 bolt of \d+ damage freezes what it hits for 4\.8s\.$/);
    expect(SKILLS.iceBlast.gearDescribe?.(20, 8)).toMatch(/^2 bolts of \d+ damage freeze what they hit for 6\.8s\.$/);
  });

  test("the skill strip: a level 2 Lightning charge on a Sorceress reads what it casts", () => {
    const target = dummy(150, 0);
    const w = wear('sorceress', { 'charge:lightning:2': 60 }, [target], { seconds: 1, stop: () => target.hits.length > 0 });
    const [cast] = gearCasts(w);
    expect(cast.id).toBe('lightning');
    // D2's 2, under the 2.5 its level 1 stands for: level 1's bolt at D2's columns' share (castAt, HOR-5884), her pace in.
    const shown = Math.round(lightningDamage(1) * LIGHTNING_PACE * d2LevelScale('lightning', 2, 2.5));
    expect(gearCastShown(cast).about).toBe(`Fires 1 bolt of lightning through all in line for ${shown} damage.`);
    expect(Math.round(target.hits[0])).toBe(shown);
  });
});

// The owner (2 Nov): "+N to <skill>" is N of this game's levels, the skill screen's (HOR-4792). A line casts the class's
// own skill at N with her +all skills, none of its options and nothing carried from its base (HOR-5261); D2's numbers at
// the item's level are a proc's or a charge's alone (gearHooks.ts castingFromCharge).
describe('a "+N" line casts her (his) own skill at N (HOR-5884, the owner)', () => {
  test("a +1 Chain Lightning on a Sorceress who hasn't learned it: her 2 bolts, 9 hits each (her own, HOR-9192), not D2's level 1's 5", () => {
    const enemies = Array.from({ length: 12 }, (_, i) => dummy(140 + (i % 4) * 30, ((i >> 2) - 1) * 30));
    wear('sorceress', {}, enemies, { seconds: 0.5, lines: { chainLightning: 1 } });
    expect(enemies.reduce((n, e) => n + e.hits.length, 0)).toBe(18);
    expect(gearChainJumps(1)).toBe(5);
  });

  test("a +1 Static Field on a Sorceress who hasn't learned it: her level 1's 15%, a third of it from an elite, not D2's 25%", () => {
    const normal = dummy(staticRadius(1) - 30, 0);
    const champion = Object.assign(dummy(-(staticRadius(1) - 30), 0), { rank: 'champion' as const });
    wear('sorceress', {}, [normal, champion], { seconds: 0.2, lines: { staticField: 1 } });
    expect(normal.hits[0]).toBeCloseTo(1e7 * 0.15, 0);
    expect(champion.hits[0]).toBeCloseTo((1e7 * 0.15) / 3, 0);
  });

  test("Ume's Lament's +2 Decrepify on a Paladin: the Necromancer's own at 2 (D2's 24 points, 17.8 s), not D2's level 2's 4.6 s", () => {
    const e = dummy(150, 0);
    const world = wear('paladin', { 'oskill:decrepify': 2 }, [e], { seconds: 0.1, stop: (w) => isCursed(w, e) });
    expect(isCursed(world, e)).toBe(true);
    world.player.gearSkills = undefined;
    expect(cursedFor(world, e)).toBeCloseTo(gearDecrepifyTime(24), 1);
    expect(gearDecrepifyTime(2)).toBeCloseTo(4.6, 9);
  });
});
