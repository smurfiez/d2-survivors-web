// HOR-5261, the owner (1-2 Nov): "items that give skills should give that skill and only that skill at that level". The
// Sorceress's skills an item casts, each against D2 1.14d's at the item's level (skills.txt, missiles.txt): an evolution
// here has one level, standing for D2's 20, so what D2 grows with the level grows from an item by D2's at its level
// against at 20 (Chain Lightning's hits, Meteor's burning ground, Glacial Spike's freeze, Chilling Armor's Defense);
// Lightning and Ice Blast are one missile in D2 at every level; gear's Chilling Armor is D2's, with no blow back. Her own
// casts are as they were. Then a measured row for each of her skills an item gives that was already D2's.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, SKILLS, type Dummy } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { d2LevelScale } from '../src/game/classes/d2Damage.ts';
import { CHAIN_HIT, chainJumps, evolvedArmorMiss, gearArmorMiss, gearChainJumps, gearMeteorFire, gearSpikeFreeze, gearStaticRadius } from '../src/game/classes/sorceress.ts';
import { enchantFire, GEAR_PASSIVES, gearLevel } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { softScale } from '../src/game/skills.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

afterEach(() => vi.restoreAllMocks());

const DT = 1 / 60;

/**
 * A hero of `cls` with no skills of her own, wearing gear that casts `gear` (stats as items.ts gives them, her own
 * class's "+N to <skill>" in `lines`), played `seconds` as a run's frame plays her, or until `stop` says so.
 */
function wear(cls: ClassName, gear: Record<string, number>, enemies: Enemy[], o: { seconds?: number; all?: number; lines?: Record<string, number>; stop?: (w: World) => boolean } = {}) {
  const world = castWorld(cls, enemies);
  world.player.allSkills += o.all ?? 0;
  if (o.lines) world.player.skillLevels = o.lines;
  world.player.gearSkills = gear;
  castFor(world, build({}), o.seconds ?? 1, (w) => {
    if (o.stop?.(w)) return true;
    // The grid as the run's frame has it before the gear casts (castFor fills it after).
    w.grid.clear();
    for (const e of w.enemies) if (!e.dead) w.grid.insert(e);
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  return world;
}

/** Twelve monsters bunched ahead of her, each within a Chain Lightning's jump of the next. */
const pack = () => Array.from({ length: 12 }, (_, i) => dummy(140 + (i % 4) * 30, ((i >> 2) - 1) * 30));
const hitsOn = (enemies: Dummy[]) => enemies.reduce((n, e) => n + e.hits.length, 0);

/** The first hit a monster in front of her (at `x`) takes from `gear`. */
function firstHit(cls: ClassName, gear: Record<string, number>, x = 150) {
  const target = dummy(x, 0);
  wear(cls, gear, [target], { seconds: 4, stop: () => target.hits.length > 0 });
  expect(target.hits.length).toBeGreaterThan(0);
  return target.hits[0];
}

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

describe("Chain Lightning from an item hits as many as D2's at its level (HOR-5261)", () => {
  test("D2's own hits a bolt, calc1 ln34 / 5 (HOR-5884; a share of our 8 at its 20 before)", () => {
    expect([1, 5, 7, 10, 17, 20, 44].map(gearChainJumps)).toEqual([5, 6, 6, 7, 8, 9, 13]);
  });

  test.each([
    ["Holy Thunder's level 7", 7],
    ["Lightsabre's level 20", 20],
    ["Death's level 44", 44],
  ])("%s charge: its two bolts (hers, HOR-5884) each hit as many as D2's", (_item, d2) => {
    const enemies = pack();
    wear('paladin', { [`charge:chainLightning:${d2}`]: 60 }, enemies, { seconds: 0.5 });
    expect(hitsOn(enemies)).toBe(2 * gearChainJumps(d2));
  });

  test("her own Chain Lightning hits D2's 9 at her card's level 20 with each bolt (HOR-9192)", () => {
    const enemies = pack();
    castOnce(castWorld('sorceress', enemies), build({ chainLightning: 1 }), 'chainLightning', 0.5);
    expect(hitsOn(enemies)).toBe(2 * chainJumps(0));
    expect(chainJumps(0)).toBe(9);
  });
});

describe("Meteor from an item leaves D2's burning ground at its level (HOR-5261)", () => {
  /** The burning ground's length and its damage a tick, from the first one a cast of `gear` leaves. */
  function ground(gear: Record<string, number>) {
    let seen: { life: number; damage: number } | undefined;
    wear('sorceress', gear, [dummy(150, 0)], {
      seconds: 2,
      stop: (w) => {
        const z = w.zones[0];
        if (z && !seen) seen = { life: z.life + z.age, damage: z.damage };
        return !!seen;
      },
    });
    expect(seen).toBeDefined();
    return seen!;
  }

  test("Hellmouth's level 4 burns D2's 3 s (HOR-5884), D2's meteorfire's share of level 20's a tick; Destruction's 45 longer", () => {
    const at20 = ground({ 'charge:meteor:20': 60 });
    expect(at20.life).toBeCloseTo(12.6, 1);
    for (const d2 of [4, 11, 45]) {
      const at = ground({ [`charge:meteor:${d2}`]: 60 });
      expect(at.life).toBeCloseTo(gearMeteorFire(d2).time, 1);
      // missiles.txt meteorfire: EMin 15, EMax 25, 4 5 6 6 6 more a level (summed 40 and 8 10 12 12 12).
      const fire = (l: number) => 40 + 8 * Math.min(7, l - 1) + 10 * Math.max(0, Math.min(l, 16) - 8) + 12 * Math.max(0, l - 16);
      expect(at.damage / at20.damage).toBeCloseTo(fire(d2) / fire(20), 3);
    }
    expect(gearMeteorFire(4).time).toBeCloseTo(3, 9);
    expect(gearMeteorFire(45).time).toBeCloseTo(27.6, 9);
  });

  test("her own Meteor's ground still burns 3 s", () => {
    const w = castWorld('sorceress', [dummy(150, 0)]);
    let life = 0;
    castOnce(w, build({ meteor: 1 }), 'meteor', 1, (world) => {
      const z = world.zones[0];
      if (z && !life) life = z.life + z.age;
    });
    expect(life).toBeCloseTo(3, 1);
  });
});

describe("Glacial Spike from an item freezes D2's length at its level (HOR-5261)", () => {
  test("D2's own ln34: 50 frames and 3 more a level (HOR-5884; a share of our 1.5 s before)", () => {
    expect(gearSpikeFreeze(20)).toBeCloseTo(4.28, 9);
    expect(gearSpikeFreeze(3)).toBeCloseTo(2.24, 9);
  });

  test.each([3, 18])("a level %i charge (M'avina's Embrace 3, Death 18) holds what it bursts on that long", (d2) => {
    const e = dummy(150, 0);
    const w = wear('sorceress', { [`charge:glacialSpike:${d2}`]: 60 }, [e], { seconds: 3, stop: () => e.hits.length > 0 });
    expect(heldFor(w, e)).toBeCloseTo(gearSpikeFreeze(d2), 1);
  });

  test('her own still freezes 1.5 s', () => {
    const e = dummy(150, 0);
    const w = castWorld('sorceress', [e]);
    castFor(w, build({ glacialSpike: 1 }), 3, () => e.hits.length > 0);
    expect(e.hits.length).toBeGreaterThan(0);
    expect(heldFor(w, e)).toBeCloseTo(1.5, 1);
  });
});

describe("Chilling Armor from an item is D2's at its level (HOR-5261)", () => {
  /** A blow from beside her, under the armor `put` put on, with every roll at `roll`: whether it missed, and what the striker took. */
  function blow(put: (striker: Dummy) => World, roll: number) {
    const striker = dummy(20, 0);
    const w = put(striker);
    striker.mode = 'attack';
    drawFrom(Math.random).mockReturnValue(roll);
    const missed = w.player.avoidHit!(w, 100);
    vi.restoreAllMocks();
    return { missed, took: striker.hits.length, chilled: striker.chilledFor };
  }
  const fortitude = (striker: Dummy) => wear('sorceress', { 'charge:chillingArmor:15': 60 }, [striker], { seconds: 0.1 });

  test("D2's Defense, 45% and 5% a level, of its 140% at 20, as a share of its miss chance", () => {
    expect(gearArmorMiss('chillingArmor', 20)).toBeCloseTo(0.14, 9);
    expect(gearArmorMiss('chillingArmor', 15)).toBeCloseTo((0.14 * 115) / 140, 9);
    expect(gearArmorMiss('chillingArmor', 3)).toBeCloseTo((0.14 * 55) / 140, 9);
  });

  test("Fortitude's level 15: blows miss 11.5% of the time, and one that lands is answered with neither damage nor chill", () => {
    expect(blow(fortitude, 0.11).missed).toBe(true);
    const landed = blow(fortitude, 0.12);
    expect(landed.missed).toBe(false);
    expect(landed.took).toBe(0);
    expect(landed.chilled).toBe(0);
  });

  // A "+N" line is N of this game's levels, her own there (HOR-5884, the owner), still without Shiver Armor's answer.
  test("Ormus' Robes' +3 with +2 all skills misses as her own at 5, and answers a blow with neither damage nor chill", () => {
    const miss = evolvedArmorMiss('chillingArmor', 5);
    expect(miss).toBeGreaterThan(0.14);
    const ormus = (striker: Dummy) => wear('sorceress', {}, [striker], { seconds: 0.1, all: 2, lines: { chillingArmor: 3 } });
    expect(blow(ormus, miss - 0.005).missed).toBe(true);
    const landed = blow(ormus, miss + 0.005);
    expect(landed.missed).toBe(false);
    expect(landed.took).toBe(0);
    expect(landed.chilled).toBe(0);
  });

  test('her own Chilling Armor still answers a blow with its cold and chill, and misses 14% at its one level', () => {
    const own = (striker: Dummy) => {
      const w = castWorld('sorceress', [striker]);
      castOnce(w, build({ chillingArmor: 1 }), 'chillingArmor', DT * 2);
      return w;
    };
    expect(blow(own, 0.13).missed).toBe(true);
    const landed = blow(own, 0.99);
    expect(landed.took).toBe(1);
    expect(landed.chilled).toBeGreaterThan(0);
  });
});

// HOR-5261 made them D2's one missile; the owner (HOR-5884, 2 Nov) took it back: an item's fires her count at its level.
describe('Lightning and Ice Blast from an item fire her count at the level it casts at (HOR-5884)', () => {
  /** The monsters a charge of `gear` hits: two in reach, apart, one nearer. */
  function struck(cls: ClassName, gear: Record<string, number>, seconds: number) {
    const near = dummy(150, 0);
    const far = dummy(0, 170);
    wear(cls, gear, [near, far], { seconds });
    return [near, far].filter((e) => e.hits.length > 0).length;
  }

  test("Wisp Projector's level 16 Lightning (6 here) strikes two monsters, her 2 bolts", () => {
    expect(struck('paladin', { 'charge:lightning:16': 60 }, 0.8)).toBe(2);
  });

  test("Voice of Reason's level 20 Ice Blast (8 here) freezes two monsters, her 2 bolts", () => {
    expect(struck('paladin', { 'charge:iceBlast:20': 60 }, 0.8)).toBe(2);
  });

  test('her own Lightning 6 and Ice Blast 8 still fire two', () => {
    for (const [id, level] of [['lightning', 6], ['iceBlast', 8]] as const) {
      const near = dummy(150, 0);
      const far = dummy(0, 170);
      castOnce(castWorld('sorceress', [near, far]), build({ [id]: level }), id, 0.8);
      expect([near, far].filter((e) => e.hits.length > 0).length).toBe(2);
    }
  });
});

describe("the skill strip reads an item's evolution at its D2 level (HOR-5261)", () => {
  const at = (base: number, id: string, d2: number) => Math.round(base * d2LevelScale(id, d2));

  test('its damage, hits, freeze and miss chance', () => {
    // Her bolts, balls, meteors and spikes and her pace (HOR-5884, the owner), D2's hits a bolt, freeze, and the armor
    // D2's length and chill.
    expect(SKILLS.chainLightning.gearDescribe?.(7)).toBe(`2 bolts jump between up to 6 monsters for ${at(CHAIN_HIT, 'chainLightning', 7)} damage each.`);
    expect(SKILLS.glacialSpike.gearDescribe?.(3)).toMatch(/^Fires 2 ice spikes that burst for \d+ damage and freeze all in the burst for 2\.2 seconds\.$/);
    expect(SKILLS.chillingArmor.gearDescribe?.(15)).toBe(
      `For 228s, a monster that shoots you takes a ${at(60, 'chillingArmor', 15)} ice bolt that chills it for 11s, and ${Math.round(gearArmorMiss('chillingArmor', 15) * 100)}% of blows and missiles miss you.`,
    );
    expect(SKILLS.meteor.gearDescribe?.(20)).toBe(SKILLS.meteor.describe(1));
    expect(SKILLS.frozenOrb.gearDescribe?.(20)).toBe(SKILLS.frozenOrb.describe(1));
    expect(SKILLS.blizzard.gearDescribe?.(20)).toBe(SKILLS.blizzard.describe(1));
    expect(SKILLS.fireBall.gearDescribe?.(20)).toBe(SKILLS.fireBall.describe(1));
    expect(SKILLS.fireBall.gearDescribe?.(6)).not.toBe(SKILLS.fireBall.gearDescribe?.(20));
  });
});

// The rest of her skills an item gives, measured: each already D2's at the item's level (its damage by gearSkills.ts
// castAt, a base skill's parts at the level its 8 stand for, none of her options or synergies).
describe("her other skills an item gives are D2's at its level (HOR-5261)", () => {
  test.each([
    // An evolution: D2's columns at the item's level of its level 20's, its parts its one level's (D2's constant).
    ["Fire Ball (Todesfaelle Flamme's level 6)", 'fireBall', 6],
    ["Frozen Orb (Sureshrill Frost's level 9)", 'frozenOrb', 9],
    ["Blizzard (Nord's Tenderizer's level 16)", 'blizzard', 16],
    ["Fire Wall (Todesfaelle Flamme's level 10)", 'fireWall', 10],
  ])('%s deals its share of level 20', (_label, id, d2) => {
    const at20 = firstHit('paladin', { [`charge:${id}:20`]: 60 });
    expect(firstHit('paladin', { [`charge:${id}:${d2}`]: 60 }) / at20).toBeCloseTo(d2LevelScale(id, d2), 2);
  });

  test.each([
    // A base skill: the kit's hit at the level its 8 stand for, with no option or synergy.
    ["Nova (Baezil's Vortex's level 15)", 'nova', 15],
    ["Frost Nova (Shadow Killer's level 8)", 'frostNova', 8],
    ["Blaze (Infernostride's level 8)", 'blaze', 8],
    ["Hydra (Hexfire's level 6)", 'hydra', 6],
    ["Charged Bolt (Chaos's level 9)", 'chargedBolt', 9],
  ] as const)('%s hits as the kit at its level here', (_label, id, d2) => {
    // Blaze burns where she stands.
    const hit = firstHit('paladin', { [`charge:${id}:${d2}`]: 60 }, id === 'blaze' ? 5 : 150);
    const w = castWorld('paladin', []);
    expect(hit).toBeCloseTo(SKILLS[id].damage!(w, gearLevel(d2, 8)).min, 6);
  });

  test("Inferno (Flamebellow's +16): a line casts at its card's 8, the rest of its levels her class's growth (HOR-4792)", () => {
    const hit = firstHit('paladin', { 'oskill:inferno': 16 });
    const w = castWorld('paladin', []);
    expect(hit).toBeCloseTo(SKILLS.inferno.damage!(w, 8).min * softScale(w.player, SKILLS.inferno, 8, 8, 'inferno'), 6);
  });

  test("Static Field (Schaefer's Hammer's level 10) takes its share of a monster's life within D2's reach at 10 (HOR-5884)", () => {
    const near = dummy(gearStaticRadius(10) - 20, 0);
    const out = dummy(gearStaticRadius(10) + 40, 0);
    wear('paladin', { 'charge:staticField:10': 30 }, [near, out], { seconds: 0.2 });
    // D2's 25% at every level (HOR-5884).
    expect(near.hits[0]).toBeCloseTo(1e7 * 0.25, 0);
    expect(out.hits.length).toBe(0);
  });

  test("Teleport (Spellsteel's level 1): she blinks clear of a crowd closing in", () => {
    const crowd = [dummy(20, 0), dummy(-20, 0), dummy(0, 20)];
    const w = wear('sorceress', { 'charge:teleport:1': 20 }, crowd, { seconds: 0.2 });
    expect(Math.hypot(w.player.x, w.player.y)).toBeGreaterThan(100);
  });

  test("Enchant (Lava Gout's level 10): D2's fire on her attacks for D2's 360 s, the passive at its level", () => {
    const w = wear('paladin', { 'charge:enchant:10': 45 }, [dummy(150, 0)], { seconds: 0.1 });
    expect(w.player.gearEnchantFire).toBeCloseTo(enchantFire(10), 9);
    expect(w.player.gearPassives?.enchant).toBe(gearLevel(10, 5));
    expect(GEAR_PASSIVES.enchant(10)).toBe(360);
  });

  test("Warmth and Fire Mastery (Enlightenment's +1, Trang-Oul's +3) are their passives at the line's levels and her +all", () => {
    const w = wear('paladin', { 'oskill:warmth': 1, 'oskill:fireMastery': 3 }, [], { seconds: 0.1, all: 1 });
    expect(w.player.passiveLevels?.warmth).toBe(2);
    expect(w.player.passiveLevels?.fireMastery).toBe(4);
  });
});
