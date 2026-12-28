// HOR-5884, the owner (2 Nov): the item-skill gaps HOR-5261 left for him, brought "to D2 1.14d at the item's level, for
// consistency players can understand", for what an ITEM casts; the classes' own casts stay as they are. The Paladin's,
// the Barbarian's, the Druid's, the Amazon's and the Assassin's, each measured against D2's at the item's level
// (skills.txt, missiles.txt, D2MOO), each failing on the code before it:
//  - Sanctuary (Lawbringer 18, Azurewrath 13): D2's reach, 5 subtiles +1 a level, knocking the undead back D2's step.
//  - Fist of the Heavens: D2's one target, the monster its proc rolled on; its holy bolts, and an item's Holy Bolt (one
//    bolt), hurt the undead alone, as missiles.txt holybolt's and fistoftheheavensbolt's.
//  - Myth's Taunt on striking: on the monster struck (World.procTarget), −5% damage and −5% attack rating at level 1.
//  - Grim Ward: D2's 40 s, its scare 3 subtiles +1 a level.
//  - Leap: no landing damage, its knockback only.
//  - Cloak of Shadows' length.
//  - A Maul charge: D2's charges at its level (3 at 1) and its stun on every charged blow.
// The owner then (2 Nov) took back two of them: an item fires the class's own count (Fist of the Heavens' two targets,
// Tornado's 3, Twister's, Guided Arrow's, Plague Poppy's creepers) with the casters' pace; and a "+N to <skill>" line is
// N of this game's levels, the class's own skill there with none of its options, D2's numbers a proc's or a charge's
// alone (gearHooks.ts castingFromCharge).
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, SKILLS, type Dummy } from './castWorld.ts';
import { BERSERK_TIME, gearBerserk, gearFrenzyShare, gearTaunt, gearWard } from '../src/game/classes/barbarian.ts';
import { GEAR_CLOAK_REACH, gearCloakDefense, gearCloakTime, TRAP_BOOST } from '../src/game/classes/assassin.ts';
import { FURY_PACE, gearMaul, MAUL_MAX } from '../src/game/classes/druid.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { D2_SANCTUARY_EVERY, strikeRadius } from '../src/game/classes/paladin.ts';
import { physicalPool, power } from '../src/game/combat.ts';
import { monsterAttackRating } from '../src/game/defense.ts';
import { gearLevel, rollProcs } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { minionsOf } from '../src/game/minions.ts';
import { defenseBonus, strikeStats } from '../src/game/strikes.ts';
import type { World } from '../src/game/types.ts';
import { softScale } from '../src/game/skills.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
/** A D2 subtile on the floor, in world units. */
const SUBTILE = 16 * Math.SQRT2;
const ln = (base: number, per: number, l: number) => base + per * (l - 1);
const dm = (min: number, max: number, l: number) => min + Math.floor(((max - min) * Math.floor((110 * l) / (l + 6))) / 100);

/** A hero of `cls` with no skills of her own, her gear's stats `gear` and its "+N to <skill>" lines `lines`. */
function hero(cls: ClassName, gear: Record<string, number>, enemies: Dummy[], lines: Record<string, number> = {}) {
  const world = castWorld(cls, enemies);
  world.player.gearSkills = gear;
  if (Object.keys(lines).length) world.player.skillLevels = { ...lines };
  return world;
}

/** A frame of a run for her gear: her passives synced, then what it casts. */
const frame = (w: World) => {
  syncPassives(w.player, {});
  updateGearSkills(w, DT);
};

const undead = (x: number, y: number) => {
  const e = dummy(x, y);
  e.type.undead = true;
  return e;
};

/** Her gear's casts for `seconds`, one cast of `id` (the strip rests it after the first that lands anything). */
function oneCast(world: World, id: string, seconds: number, landed: () => boolean) {
  castFor(world, build({}), seconds, (w) => {
    frame(w);
    if (landed()) w.player.restedGear = [id as never];
  });
}

describe("an item's Sanctuary reaches D2's radius at its level (HOR-5884)", () => {
  test("Lawbringer's level 18: 22 subtiles (498), where it reached our ~90", () => {
    expect(strikeRadius('sanctuary', 18)).toBeCloseTo(ln(5, 1, 18) * SUBTILE, 6);
    expect(strikeRadius('sanctuary', 13)).toBeCloseTo(ln(5, 1, 13) * SUBTILE, 6);
    const far = undead(300, 0);
    const world = hero('sorceress', { 'aura:sanctuary': 18 }, [far]);
    castFor(world, build({}), 0.6, frame);
    expect(far.hits.length).toBeGreaterThan(0);
  });

  test("Azurewrath's level 13 reaches 385, not 420", () => {
    const out = undead(420, 0);
    const world = hero('sorceress', { 'aura:sanctuary': 13 }, [out]);
    castFor(world, build({}), 0.6, frame);
    expect(out.hits).toHaveLength(0);
  });

  test("it knocks an undead back D2's step, not out past its edge", () => {
    const e = undead(200, 0);
    const world = hero('sorceress', { 'aura:sanctuary': 18 }, [e]);
    castFor(world, build({}), 0.1, frame);
    expect(e.hits).toHaveLength(1);
    expect(e.x).toBeGreaterThan(200);
    expect(e.x).toBeLessThan(320);
  });

  test("it pulses at D2's rate, every 50 frames (2 s), where it pulsed every 0.5 s", () => {
    expect(D2_SANCTUARY_EVERY).toBe(2);
    const e = undead(100, 0);
    const world = hero('sorceress', { 'aura:sanctuary': 18 }, [e]);
    // Pulses at 0, 2 and 4 s.
    castFor(world, build({}), 4.1, frame);
    expect(e.hits).toHaveLength(3);
  });

  test("each pulse carries the 2 s of ours its level deals, as D2's pulse does its whole (78-96 at 18; ours 20 ×4)", () => {
    const e = undead(100, 0);
    const world = hero('sorceress', { 'aura:sanctuary': 18 }, [e]);
    castFor(world, build({}), 0.1, frame);
    // Our level 5's 20 a pulse (sanctuaryDamage), four of them, with her magic power.
    expect(e.hits[0]).toBeCloseTo((5 + 3 * 5) * 4 * power(world, 'magic'), 6);
  });

  test("the living walk on it untouched", () => {
    const living = dummy(150, 0);
    const world = hero('sorceress', { 'aura:sanctuary': 18 }, [living]);
    castFor(world, build({}), 0.6, frame);
    expect(living.hits).toHaveLength(0);
  });
});

describe("an item's Fist of the Heavens and Holy Bolt are D2's (HOR-5884)", () => {
  // D2's one target was taken back (the owner, 2 Nov): an item's strikes the Paladin's two.
  test('a charge strikes the toughest and one more, as his own', () => {
    const a = dummy(80, 0);
    const b = dummy(0, 80);
    const world = hero('sorceress', { 'charge:fistOfTheHeavens:7': 30 }, [a, b]);
    oneCast(world, 'fistOfTheHeavens', 0.6, () => a.hits.length + b.hits.length > 0);
    expect([a, b].filter((e) => e.hits.length > 0)).toHaveLength(2);
  });

  test('a proc strikes the toughest and one more, whichever it rolled on', () => {
    const struck = dummy(80, 0);
    const boss = Object.assign(dummy(0, 80), { rank: 'boss' as const });
    const world = hero('sorceress', { 'proc:hit:fistOfTheHeavens:7': 100 }, [struck, boss]);
    rollProcs(world, 'hit', struck);
    castFor(world, build({}), 0.6, frame);
    expect(struck.hits.length).toBeGreaterThan(0);
    expect(boss.hits.length).toBeGreaterThan(0);
  });

  test('its holy bolts pass the living by: the sky bolt alone hurts a living monster', () => {
    const living = dummy(150, 0);
    const world = hero('sorceress', { 'charge:fistOfTheHeavens:20': 30 }, [living]);
    oneCast(world, 'fistOfTheHeavens', 0.9, () => living.hits.length > 0);
    expect(living.hits).toHaveLength(1);
  });

  test("Spellsteel's level 10 Holy Bolt: one bolt, through the living to the undead behind, its own damage there", () => {
    const living = dummy(40, 0);
    const dead = undead(120, 0);
    const world = hero('paladin', { 'charge:holyBolt:10': 100 }, [living, dead]);
    oneCast(world, 'holyBolt', 1, () => dead.hits.length > 0);
    expect(living.hits).toHaveLength(0);
    expect(dead.hits).toHaveLength(1);
    // As the Paladin's own at the item's share of D2's 20 deals a living monster: not doubled on the undead.
    const mine = dummy(120, 0);
    castOnce(castWorld('paladin', [mine]), build({ holyBolt: gearLevel(10, 8) }), 'holyBolt');
    expect(dead.hits[0]).toBeCloseTo(mine.hits[0], 6);
  });

  test("with no undead near, an item's Holy Bolt casts nothing; the Paladin's own still hurts the living", () => {
    const living = dummy(40, 0);
    const world = hero('paladin', { 'charge:holyBolt:20': 200 }, [living]);
    castFor(world, build({}), 1, frame);
    expect(living.hits).toHaveLength(0);
    const mine = dummy(40, 0);
    castOnce(castWorld('paladin', [mine]), build({ holyBolt: 8 }), 'holyBolt');
    expect(mine.hits.length).toBeGreaterThan(0);
  });

  test('the strip reads them', () => {
    expect(SKILLS.holyBolt.gearDescribe?.(10)).toBe('Fires a bolt of holy light at the undead for 27 damage.');
    expect(SKILLS.fistOfTheHeavens.gearDescribe?.(7)).toMatch(/^Lightning strikes the toughest monster and one more for \d+, as holy bolts burst out for \d+ each to the undead\.$/);
  });
});

describe("Myth's Taunt on striking is D2's (HOR-5884)", () => {
  test('on the monster struck, its blows and its attack rating 5% lower, given back when it ends', () => {
    const struck = dummy(40, 0);
    const champion = Object.assign(dummy(60, 0), { rank: 'champion' as const });
    const world = hero('sorceress', { 'proc:hit:taunt:1': 100 }, [struck, champion]);
    const rating = monsterAttackRating(world, struck);
    rollProcs(world, 'hit', struck);
    frame(world);
    expect(struck.blunted).toBeCloseTo(0.95, 9);
    expect(struck.aimKept).toBeCloseTo(0.95, 9);
    expect(monsterAttackRating(world, struck)).toBeCloseTo(rating * 0.95, 6);
    expect(champion.blunted ?? 1).toBe(1);
    // Our level-1 Taunt's length here (D2's has none of its own): back after it.
    castFor(world, build({}), 6, frame);
    expect(struck.blunted).toBeCloseTo(1, 9);
    expect(struck.aimKept).toBeCloseTo(1, 9);
  });

  test("D2's −2% more a level", () => {
    expect(gearTaunt(1)).toBeCloseTo(0.05, 9);
    expect(gearTaunt(10)).toBeCloseTo(0.23, 9);
  });

  test("the Barbarian's own still calls out the toughest, 20% weaker", () => {
    const struck = dummy(40, 0);
    const champion = Object.assign(dummy(60, 0), { rank: 'champion' as const });
    castOnce(castWorld('barbarian', [struck, champion]), build({ taunt: 1 }), 'taunt', 0.1);
    expect(champion.blunted).toBeCloseTo(0.8, 9);
    expect(struck.aimKept).toBeUndefined();
  });
});

describe("Blackhand Key's level 13 Grim Ward is D2's (HOR-5884)", () => {
  test('it stands 40 s and scares within 15 subtiles (339), where it stood 7 s within 140', () => {
    expect(gearWard(13)).toEqual({ time: 40, radius: ln(3, 1, 13) * SUBTILE });
    const target = dummy(80, 0);
    const world = hero('sorceress', { 'charge:grimWard:13': 30 }, [target]);
    let fled = -1;
    let fleeing30 = false;
    castFor(world, build({}), 31, (w) => {
      frame(w);
      if (target.heading && fled < 0) {
        fled = w.time;
        w.player.restedGear = ['grimWard'];
      }
      if (w.time >= 30 && w.time < 30 + DT) fleeing30 = !!target.heading;
    });
    expect(fled).toBeGreaterThanOrEqual(0);
    expect(fleeing30).toBe(true);
    expect(SKILLS.grimWard.gearDescribe?.(13)).toBe('Creates a frightening totem in the nearest pack. Monsters within 339 of it flee for 40 seconds.');
  });
});

describe("an item's Leap lands as D2's (HOR-5884)", () => {
  test('a level 2 charge: no damage, its knockback only', () => {
    const target = dummy(120, 0);
    const world = hero('barbarian', { 'charge:leap:2': 30 }, [target]);
    castFor(world, build({}), 1.5, frame);
    expect(world.player.x).toBeGreaterThan(30);
    expect(target.hits).toHaveLength(0);
    expect(SKILLS.leap.gearDescribe?.(2)).toBe('Leaps where you run, or into a pack when still. The landing knocks back.');
  });

  test("the Barbarian's own still hurts", () => {
    const target = dummy(120, 0);
    castOnce(castWorld('barbarian', [target]), build({ leap: 2 }), 'leap', 1.5);
    expect(target.hits.length).toBeGreaterThan(0);
  });
});

// HOR-5884 had them D2's; the owner (2 Nov) took it back: an item's fires the class's own count at its level.
describe("the class's own counts from an item (HOR-5884, the owner)", () => {
  /** What one cast of her gear's `id` flies, by kind, right after it's cast. */
  const flown = (cls: ClassName, gear: Record<string, number>, lines: Record<string, number>, id: string, kind: string) => {
    const world = hero(cls, gear, [dummy(150, 0), dummy(150, 60), dummy(150, -60)], lines);
    oneCast(world, id, 0.2, () => world.projectiles.some((p) => p.kind === kind));
    return world.projectiles.filter((p) => p.kind === kind).length;
  };

  test.each([
    ["Horizon's Tornado's level 15 Tornado: his 3, not D2's one", 'druid', { 'charge:tornado:15': 30 }, {}, 'tornado', 'tornado', 3],
    ["Windhammer's level 22 Twister (8 here): his 4, not D2's 3", 'sorceress', { 'charge:twister:22': 30 }, {}, 'twister', 'twister', 4],
    ["Zephyr's level 1 Twister (1 here): his 2, not D2's 3", 'sorceress', { 'charge:twister:1': 30 }, {}, 'twister', 'twister', 2],
    ["Widowmaker's +4 Guided Arrow: her level 4's 2, not D2's one", 'sorceress', { 'oskill:guidedArrow': 4 }, {}, 'guidedArrow', 'guidedArrow', 2],
  ] as const)('%s', (_, cls, gear, lines, id, kind, n) => {
    expect(flown(cls, gear, lines, id, kind)).toBe(n);
  });

  test("the Druid's own Tornado still sends 3", () => {
    const world = castWorld('druid', [dummy(150, 0)]);
    castOnce(world, build({ tornado: 1 }), 'tornado', 0.05);
    expect(world.projectiles.filter((p) => p.kind === 'tornado')).toHaveLength(3);
  });

  test("Carrion Wind's level 21 Plague Poppy (8 here): his 3 creepers, not D2's one", () => {
    const world = hero('sorceress', { 'charge:plaguePoppy:21': 15 }, [dummy(150, 0)]);
    let most = 0;
    castFor(world, build({}), 12, (w) => {
      frame(w);
      most = Math.max(most, minionsOf(w, 'creeper').length);
    });
    expect(most).toBe(3);
    // Its hover is his own (no gearDescribe): Up to 3 creepers.
    expect(SKILLS.plaguePoppy.gearDescribe).toBeUndefined();
    expect(SKILLS.twister.gearDescribe).toBeUndefined();
    expect(SKILLS.guidedArrow.gearDescribe).toBeUndefined();
  });

  test.each([
    ["Darksight Helm's level 5 Cloak of Shadows: 12 s, where it was 3.4", 5, 12],
    ["Nadir's level 13: 20 s, where it was 4.8", 13, 20],
  ])('%s', (_, l, seconds) => {
    expect(gearCloakTime(l)).toBe(seconds);
    const crowd = Array.from({ length: 7 }, (_, i) => dummy(40 + 8 * i, 0));
    const world = hero('sorceress', { [`charge:cloakOfShadows:${l}`]: 30 }, crowd);
    const target = crowd[0];
    let from = -1;
    let to = -1;
    castFor(world, build({}), seconds + 2, (w) => {
      frame(w);
      if (target.heading && from < 0) {
        from = w.time;
        w.player.restedGear = ['cloakOfShadows'];
      }
      if (from >= 0 && !target.heading && to < 0) to = w.time;
    });
    expect(to - from).toBeCloseTo(seconds, 1);
    expect(SKILLS.cloakOfShadows.gearDescribe?.(l)).toMatch(new RegExp(`for ${seconds.toFixed(1)}s,`));
  });
});

describe("an item's Maul charge is D2's at its level (HOR-5884)", () => {
  test("D2's charges: 3 at 1, MAUL_MAX's 13 at 20; its stun dm56 at the charges a blow lands with", () => {
    expect(gearMaul(1).charges).toBe(3);
    expect(gearMaul(20).charges).toBe(MAUL_MAX);
    expect(gearMaul(1).stun(0)).toBe(0);
    expect(gearMaul(1).stun(1)).toBeCloseTo(dm(10, 100, 1) / 25, 9);
    expect(gearMaul(1).stun(3)).toBeCloseTo(dm(10, 100, 3) / 25, 9);
  });

  test('a level 1 charge: its blows charge up to 3, and each charged blow stuns', () => {
    // No critical strikes: each blow its charges' alone.
    const random = drawFrom(Math.random).mockReturnValue(0.999);
    const target = dummy(30, 0);
    const world = hero('druid', { 'charge:maul:1': 60 }, [target]);
    let stunned = 0;
    castFor(world, build({}), 8, (w) => {
      target.attackCooldown = 0;
      frame(w);
      // Held where it stands (druid.ts holdStunned) from the frame after it's stunned.
      return target.hits.length >= 8;
    });
    castFor(world, build({}), 0.05, () => {
      if (target.attackCooldown >= 0.25) stunned++;
    });
    random.mockRestore();
    const hits = target.hits;
    expect(hits.length).toBeGreaterThanOrEqual(8);
    // The blows (one monster: no splash) at 0, 1, 2, 3, 3... charges: D2's level 1 Maul, +55% and +20% a charge in his
    // one sum with his pool (weaponRecipe.ts weaponHit, HOR-6337).
    const pool = physicalPool(world.player);
    hits.slice(0, 8).forEach((hit, i) => expect(hit / hits[0]).toBeCloseTo((pool + 0.55 + 0.2 * Math.min(i, 3)) / (pool + 0.55), 6));
    expect(stunned).toBeGreaterThan(0);
    expect(SKILLS.maul.gearDescribe?.(1)).toBe('As a werebear you hit for +55% weapon damage, +20% a charge up to 3. Each charged blow stuns, 0.9s at one charge.');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("an item's Cloak of Shadows is D2's (HOR-5884)", () => {
  test("Darksight Helm's level 5: D2's 30 subtiles (679), on one monster alone, its Defense 27% lower, no more damage taken", () => {
    expect(GEAR_CLOAK_REACH).toBeCloseTo(30 * SUBTILE, 6);
    expect(gearCloakDefense(5)).toBeCloseTo(0.27, 9);
    expect(gearCloakDefense(13)).toBeCloseTo(0.51, 9);
    const far = dummy(600, 0);
    const world = hero('sorceress', { 'charge:cloakOfShadows:5': 30 }, [far]);
    const s = strikeStats(world.player);
    const before = defenseBonus(world, far, s);
    oneCast(world, 'cloakOfShadows', 0.2, () => !!far.heading);
    expect(far.heading).not.toBeNull();
    expect(far.defenseCut?.by).toBeCloseTo(0.27, 9);
    // D2's Defense cut is how much more often a weapon blow lands (strikes.ts defenseBonus: three in four at par).
    expect(before).toBe(1);
    expect(defenseBonus(world, far, s)).toBeCloseTo(Math.min(0.95, 1 / (1 + (1 / 3) * (1 - 0.27))) / 0.75, 9);
    expect(far.damageTaken ?? 1).toBe(1);
    expect(SKILLS.cloakOfShadows.gearDescribe?.(5)).toBe('Blinds all but act bosses within 679 of you for 12.0s, their Defense 27% lower.');
  });

  test("the Assassin's own still waits for a crowd or a boss", () => {
    const lone = dummy(60, 0);
    const world = castWorld('assassin', [lone]);
    expect(castOnce(world, build({ cloakOfShadows: 1 }), 'cloakOfShadows', 0.1)).toBe(false);
  });
});

// HOR-5884 took it off an item's casts; the owner (2 Nov) put it back: an item's casts as the class's own.
describe("the casters' pace is an item's too (HOR-4195; HOR-5884, the owner)", () => {
  /** The first hit `target` takes within `seconds`, crits off. */
  const first = (world: World, target: Dummy, learned = build({}), seconds = 6) => {
    drawFrom(Math.random).mockReturnValue(0.999);
    castFor(world, learned, seconds, (w) => {
      frame(w);
      return target.hits.length > 0;
    });
    vi.restoreAllMocks();
    expect(target.hits.length).toBeGreaterThan(0);
    return target.hits[0];
  };

  test("Islestrike's +1 Fury on a Druid without it: his own level 1 Fury, the Druid's ×1.5 in", () => {
    const gearTarget = dummy(30, 0);
    const fromGear = first(hero('druid', {}, [gearTarget], { fury: 1 }), gearTarget);
    const ownTarget = dummy(30, 0);
    const own = first(castWorld('druid', [ownTarget]), ownTarget, build({ fury: 1 }));
    expect(FURY_PACE).toBe(1.5);
    expect(fromGear / own).toBeCloseTo(1, 6);
  });

  test("Firelizard's Talons' +2 Wake of Fire on an Assassin without it deals as her own level 2, her traps' ×1.5 in", () => {
    const hers = dummy(100, 0);
    const world = hero('assassin', {}, [hers], { wakeOfFireSentry: 2 });
    const fromGear = first(world, hers);
    // Her own flame at its one level (wakeHit: her traps' pace in), grown a level as a line's is (castAt softScale).
    const own = SKILLS.wakeOfFireSentry.damage!(castWorld('assassin', []), 1).min * softScale(world.player, SKILLS.wakeOfFireSentry, 1, 1, 'wakeOfFireSentry');
    expect(TRAP_BOOST).toBe(1.5);
    expect(fromGear / own).toBeCloseTo(1, 6);
  });
});

// The owner (2 Nov): "+N to <skill>" is N of this game's levels, the skill screen's (HOR-4792). A line (an oskill's, or
// her own class's she hasn't learned) casts the class's own skill at N with her +all skills, with none of its options and
// nothing carried from its base (HOR-5261); D2's numbers at the item's level are a proc's or a charge's alone.
describe('a "+N" line casts the class\'s own skill at N (HOR-5884, the owner)', () => {
  /** The first hit `target` takes within `seconds`, crits off. */
  const first = (world: World, target: Dummy, learned = build({}), seconds = 6) => {
    drawFrom(Math.random).mockReturnValue(0.999);
    castFor(world, learned, seconds, (w) => {
      frame(w);
      return target.hits.length > 0;
    });
    vi.restoreAllMocks();
    expect(target.hits.length).toBeGreaterThan(0);
    return target.hits[0];
  };

  // Against a level 20 charge, D2's 20 for which the evolution's one level stands (gearBerserk(20) is the evolution's).
  test("Passion's +1 Berserk on a Barbarian without it: the evolution's level 1 blow and guard drop, not D2's level 1", () => {
    const t = dummy(40, 0);
    const world = hero('barbarian', {}, [t], { berserk: 1 });
    const fromGear = first(world, t);
    const at20 = dummy(40, 0);
    const charge = first(hero('barbarian', { 'charge:berserk:20': 60 }, [at20]), at20);
    expect(fromGear / charge).toBeCloseTo(1, 6);
    expect(gearBerserk(1).damage).toBeLessThan(0.5);
    // His guard is down his own 1 s, not D2's level 1's 2.1 s.
    expect((world.player.physicalExposed ?? 1) > 1).toBe(true);
    castFor(world, build({}), BERSERK_TIME + 0.1, () => {
      world.player.restedGear = ['berserk'];
      frame(world);
    });
    expect(world.player.physicalExposed ?? 1).toBe(1);
  });

  test("Fury's +5 Frenzy on a Barbarian without it: his own Frenzy grown 4 levels, not D2's level 5's share", () => {
    const t = dummy(40, 0);
    const world = hero('barbarian', {}, [t], { frenzy: 5 });
    const fromGear = first(world, t);
    const at20 = dummy(40, 0);
    const charge = first(hero('barbarian', { 'charge:frenzy:20': 60 }, [at20]), at20);
    // His Frenzy at its 20 points and 4 levels of +skills, 40 of D2's at his weapon skills' 5 a level (+285%, HOR-8656),
    // over the charge's 20 (+185%), each in his one sum with his pool (weaponRecipe.ts d2SkillLevel, HOR-6337).
    const pool = physicalPool(world.player);
    expect(fromGear / charge).toBeCloseTo((pool + 2.85) / (pool + 1.85), 4);
    expect(gearFrenzyShare(5)).toBeLessThan(0.75);
  });

  test("Hand of Blessed Light's +2 Fist of the Heavens on a Paladin without it: his own 8 holy bolts, on the living too", () => {
    const living = dummy(150, 0);
    const world = hero('paladin', {}, [living], { fistOfTheHeavens: 2 });
    oneCast(world, 'fistOfTheHeavens', 0.9, () => living.hits.length > 0);
    // The sky bolt, then holy bolts: D2's from an item hurt the undead alone.
    expect(living.hits.length).toBeGreaterThan(1);
    const dead = undead(150, 0);
    const again = hero('paladin', {}, [dead], { fistOfTheHeavens: 2 });
    oneCast(again, 'fistOfTheHeavens', 0.6, () => dead.hits.length > 0);
    expect(dead.hits.slice(1)).toHaveLength(8);
  });

  test("Gorefoot's +2 Leap on a Barbarian without it: his own landing hurts", () => {
    const target = dummy(120, 0);
    const world = hero('barbarian', {}, [target], { leap: 2 });
    castFor(world, build({}), 1.5, frame);
    expect(world.player.x).toBeGreaterThan(30);
    expect(target.hits.length).toBeGreaterThan(0);
  });

  test("Islestrike's +1 Maul on a Druid without it: his own charges, past D2's level 1's 3", () => {
    const random = drawFrom(Math.random).mockReturnValue(0.999);
    const target = dummy(30, 0);
    const world = hero('druid', {}, [target], { maul: 1 });
    castFor(world, build({}), 8, (w) => {
      // Held in reach: his blows knock it back, and none stuns it under his full charges.
      target.attackCooldown = 0;
      target.x = 30;
      target.y = 0;
      frame(w);
      return target.hits.length >= 6;
    });
    random.mockRestore();
    const hits = target.hits;
    expect(hits.length).toBeGreaterThanOrEqual(6);
    // His own Maul at its one level, D2's 20 (+207%), and +20% a charge, in his one sum (HOR-6337).
    const pool = physicalPool(world.player);
    hits.slice(0, 6).forEach((hit, i) => expect(hit / hits[0]).toBeCloseTo((pool + 2.07 + 0.2 * i) / (pool + 2.07), 6));
  });

  test("an oskill's +5 Cloak of Shadows is hers: it waits for a crowd or a boss", () => {
    const lone = dummy(60, 0);
    const world = hero('sorceress', { 'oskill:cloakOfShadows': 5 }, [lone]);
    castFor(world, build({}), 1, frame);
    expect(lone.heading).toBeFalsy();
  });
});
