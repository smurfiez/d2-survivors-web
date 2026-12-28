// HOR-2581: the Necromancer's skill modifier options do what their text says, a change in the skill window reaches
// what's already standing or cursed, and what answers a blow on him answers blows alone.
import { drawFrom } from './random.ts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, slain, SKILLS, type Dummy } from './castWorld.ts';
import { asBlow, hurtPlayer, takeHit } from '../src/game/combat.ts';
import { DAMAGE_PER_D2, LIFE_PER_HP } from '../src/game/bestiary.ts';
import { struckBy } from '../src/game/deathCause.ts';
import { runTimers, updateProjectiles } from '../src/game/effects.ts';
import { killMinion, minionsOf } from '../src/game/minions.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { Element, World } from '../src/game/types.ts';

const DT = 1 / 60;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const necro = kitFor('necromancer')!;

/** Runs his update (summons, curses, pins) for `seconds`, nothing cast. */
function run(world: World, seconds: number, everyFrame?: () => void) {
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    everyFrame?.();
    updateProjectiles(world, DT);
    necro.update!(world, DT);
    world.time += DT;
    runTimers(world);
  }
}

describe("his summons take the option on now at their next cast (HOR-2581)", () => {
  test("Legion's skeletons go back when Champion is turned on, and Champion's three stand", () => {
    const world = castWorld('necromancer', [dummy(2000, 0)]);
    world.player.skillMods = { raiseSkeleton: 'legion' };
    castFor(world, build({ raiseSkeleton: 8 }), 20);
    expect(minionsOf(world, 'skeleton').length).toBe(12);
    world.player.skillMods = { raiseSkeleton: 'champion' };
    castFor(world, build({ raiseSkeleton: 8 }), 10);
    const standing = minionsOf(world, 'skeleton');
    expect(standing.length).toBe(3);
    for (const m of standing) expect(m.def.mod).toBe('champion');
  });

  test("Clay Golem's Twins leave a lone golem when Hulk is turned on", () => {
    const world = castWorld('necromancer', [dummy(2000, 0)]);
    world.player.skillMods = { clayGolem: 'twins' };
    castFor(world, build({ clayGolem: 8 }), 10);
    expect(minionsOf(world, 'golem').length).toBe(2);
    world.player.skillMods = { clayGolem: 'hulk' };
    castFor(world, build({ clayGolem: 8 }), 10);
    const standing = minionsOf(world, 'golem');
    expect(standing.length).toBe(1);
    expect(standing[0].def.mod).toBe('hulk');
  });
});

describe("Iron Golem's Taunt (HOR-2581)", () => {
  test('a monster it turned goes back to chasing him once out of its reach, or once the golem is gone', () => {
    const e = dummy(60, 0);
    const world = castWorld('necromancer', [e]);
    world.player.skillMods = { ironGolem: 'taunt' };
    castFor(world, build({ ironGolem: 1 }), 3);
    expect(e.heading).not.toBeNull();
    e.x = 3000;
    run(world, 0.1);
    expect(e.heading).toBeNull();

    e.x = 60;
    castFor(world, build({ ironGolem: 1 }), 1);
    expect(e.heading).not.toBeNull();
    for (const m of minionsOf(world, 'golem')) killMinion(m);
    run(world, 0.1);
    expect(e.heading).toBeNull();
  });
});

describe('his curses take the option on now as they are renewed (HOR-2581)', () => {
  test("Life Tap's heal stops on a monster already cursed once Feast is on", () => {
    const e = dummy(120, 0);
    const world = castWorld('necromancer', [e]);
    const healed = () => {
      Object.assign(world.player, { life: 100, maxLife: 100000 });
      e.life -= 10000;
      run(world, DT);
      return world.player.life - 100;
    };
    castOnce(world, build({ lifeTap: 8 }), 'lifeTap', 0.1);
    expect(healed()).toBeGreaterThan(0);
    world.player.skillMods = { lifeTap: 'feast' };
    castOnce(world, build({ lifeTap: 8 }), 'lifeTap', 0.1);
    expect(healed()).toBe(0);
  });

  test("Feast heals 6% of the life the monster had, the run's toughening with it", () => {
    const e = Object.assign(dummy(120, 0), { maxLife: 1000, toughness: 2 });
    const world = castWorld('necromancer', [e]);
    world.player.skillMods = { lifeTap: 'feast' };
    castOnce(world, build({ lifeTap: 8 }), 'lifeTap', 0.1);
    Object.assign(world.player, { life: 100, maxLife: 100000 });
    e.dead = true;
    run(world, DT);
    expect(world.player.life - 100).toBeCloseTo(60, 5);
  });
});

describe("Bone Spear's Boomerang (HOR-2581)", () => {
  /** The spear's hits on a monster `x` away, cast as his own skill, or as gear's copy of it. */
  const spear = (x: number, mod: string | null, gear = false) => {
    const e = dummy(x, 0);
    const world = castWorld('necromancer', [e]);
    if (mod) world.player.skillMods = { boneSpear: mod };
    if (!gear) castOnce(world, build({ boneSpear: 1 }), 'boneSpear');
    else {
      world.source = 'gear boneSpear';
      world.grid.insert(e);
      SKILLS.boneSpear.cast(world, 1);
      world.source = null;
      run(world, 3);
    }
    return e.hits;
  };

  test('reaches a monster as far as he aims, and hits it again on the way back', () => {
    // All three spears at the one monster, each out and back; it turned short of 400 and never reached it.
    expect(spear(400, 'boomerang')).toHaveLength(6);
  });

  test("each pass is half a spear's; gear's copy takes none of his options (HOR-5261)", () => {
    const [plain] = spear(120, null);
    const own = spear(120, 'boomerang');
    expect(own[0]).toBeCloseTo(plain / 2, 5);
    expect(spear(120, 'boomerang', true)).toEqual(spear(120, null, true));
  });
});

describe("Blood Golem's options (HOR-2581)", () => {
  /** The share of `seconds` a monster struck by a Grapple golem spends with its blows held. */
  const heldShare = (rank: Dummy['rank']) => {
    const e = Object.assign(dummy(60, 0), { rank });
    const world = castWorld('necromancer', [e]);
    world.player.skillMods = { bloodGolem: 'grapple' };
    castFor(world, build({ bloodGolem: 1 }), 3);
    let held = 0;
    let frames = 0;
    e.attackCooldown = 0;
    castFor(world, build({ bloodGolem: 1 }), 8, () => {
      if (e.attackCooldown > 0) held++;
      frames++;
      e.attackCooldown = 0;
    });
    expect(sum(e.hits)).toBeGreaterThan(0);
    return held / frames;
  };

  test('Grapple pins its target 1s, then lets it be 1s; never an act boss', () => {
    const share = heldShare('normal');
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.6);
    expect(heldShare('actBoss')).toBe(0);
  });

  test('Bloodbond halves a blow that would have killed him', () => {
    const struck = (bond: boolean) => {
      const world = castWorld('necromancer', [dummy(2000, 0)]);
      if (bond) world.player.skillMods = { bloodGolem: 'bloodbond' };
      castFor(world, build({ bloodGolem: 1 }), 2);
      Object.assign(world.player, { life: 100, maxLife: 1000 });
      const golem = minionsOf(world, 'golem')[0];
      const before = golem.life;
      takeHit(world, 150, false, 'magic');
      return { life: world.player.life, golem: before - golem.life };
    };
    const bare = struck(false);
    const bonded = struck(true);
    expect(bare.life).toBeLessThanOrEqual(0);
    expect(bonded.life).toBeGreaterThan(0);
    expect(bonded.golem).toBeCloseTo(100 - bonded.life, 5);
  });
});

describe("Weaken's Siphon (HOR-2581)", () => {
  test("heals what it cut off a monster's blow, and nothing off a tick of its aura", () => {
    const e = dummy(40, 0);
    const world = castWorld('necromancer', [e]);
    world.player.skillMods = { weaken: 'siphon' };
    castOnce(world, build({ weaken: 8 }), 'weaken', 0.1);
    const lost = (blow: boolean) => {
      Object.assign(world.player, { life: 500, maxLife: 1000 });
      struckBy(e);
      if (blow) asBlow('melee', () => takeHit(world, 50, false, 'magic'));
      else takeHit(world, 50, false, 'magic');
      return 500 - world.player.life;
    };
    const tick = lost(false);
    expect(tick).toBeGreaterThan(0);
    expect(lost(true)).toBeLessThan(tick);
  });

  test('cuts as much as plain Weaken, and heals a quarter of the cut on top (HOR-3493)', () => {
    // A monster's blow of 100 under Weaken at level 8 (41% off), plain and under Siphon.
    const struck = (siphon: boolean) => {
      const e = Object.assign(dummy(40, 0), { damage: 100 });
      const world = castWorld('necromancer', [e]);
      if (siphon) world.player.skillMods = { weaken: 'siphon' };
      castOnce(world, build({ weaken: 8 }), 'weaken', 0.1);
      Object.assign(world.player, { life: 500, maxLife: 1000 });
      struckBy(e);
      asBlow('melee', () => takeHit(world, e.damage, false, 'magic'));
      return { blow: e.damage, lost: 500 - world.player.life };
    };
    const plain = struck(false);
    const siphon = struck(true);
    expect(plain.blow).toBeCloseTo(59, 6);
    expect(siphon.blow).toBeCloseTo(plain.blow, 6);
    expect(siphon.lost).toBeCloseTo(plain.lost - 0.25 * 41, 6);
  });
});

describe("Iron Maiden's Spite (HOR-3494)", () => {
  test('sends back the missile as it flew, whatever his resistance left of it', () => {
    const back = (resist: number) => {
      const e = dummy(120, 0);
      const world = castWorld('necromancer', [e]);
      world.player.skillMods = { ironMaiden: 'spite' };
      castOnce(world, build({ ironMaiden: 8 }), 'ironMaiden', 0.1);
      Object.assign(world.player, { life: 5000, maxLife: 5000, resist: { fire: resist } });
      struckBy(e);
      asBlow('missile', () => hurtPlayer(world, 100, false, 'fire'));
      return sum(e.hits);
    };
    const bare = back(0);
    expect(bare).toBeGreaterThan(0);
    // At 75% fire resistance it sent back a quarter of this.
    expect(back(75)).toBeCloseTo(bare, 6);
  });
});

describe("Iron Maiden's returned blow, bare as D2's (HOR-5461)", () => {
  test("is the blow's share at monster life's scale, his Energy and magic bonuses left out", () => {
    const back = (energyDamage: number) => {
      const e = dummy(20, 0);
      const world = castWorld('necromancer', [e]);
      castOnce(world, build({ ironMaiden: 8 }), 'ironMaiden', 0.1);
      world.player.energyDamage = energyDamage;
      // Swinging at him: D2's Iron Maiden pays back melee alone (HOR-8130).
      e.mode = 'attack';
      world.player.avoidHit!(world, 100);
      return sum(e.hits);
    };
    // Level 8's 675% of the blow, its D2 points (DAMAGE_PER_D2 a point) against monster life (LIFE_PER_HP a point).
    expect(back(0)).toBeCloseTo(100 * 6.75 * (LIFE_PER_HP / DAMAGE_PER_D2), 6);
    expect(back(5)).toBeCloseTo(back(0), 6);
  });
});

describe("Corpse Explosion's Grave Chill (HOR-3519)", () => {
  // Each blast rolls D2's 70-120% of its corpse's life (HOR-5259): every roll its middle here, so blasts compare.
  beforeEach(() => drawFrom(Math.random).mockReturnValue(0.5));
  afterEach(() => vi.restoreAllMocks());
  /** What a monster of `resists` at (140, 0) takes from one level-1 Corpse Explosion on a body at (130, 0). */
  function blastOn(resists: Partial<Record<Element, number>>, option: string | null) {
    const e = dummy(140, 0);
    e.type = { ...e.type, resists, immune: (Object.keys(resists) as Element[]).filter((k) => resists[k]! >= 100) };
    const world = castWorld('necromancer', [slain(130, 0, 1000), e]);
    if (option) world.player.skillMods = { corpseExplosion: option };
    // His upkeep notes the body before the cast looks for one.
    kitFor('necromancer')!.update!(world, DT);
    expect(castOnce(world, build({ corpseExplosion: 1 }), 'corpseExplosion', 2)).toBe(true);
    return sum(e.hits);
  }

  test('its fire half turns cold: a fire immune takes the whole blast, a cold immune the physical half', () => {
    const plain = blastOn({}, null);
    expect(blastOn({}, 'graveChill')).toBeCloseTo(plain, 6);
    expect(blastOn({ fire: 110 }, 'graveChill')).toBeCloseTo(plain, 6);
    expect(blastOn({ cold: 110 }, 'graveChill')).toBeCloseTo(plain / 2, 6);
  });

  test('its physical half stays, the half Amplify Damage lowers the resistance of', () => {
    expect(blastOn({ physical: 110 }, 'graveChill')).toBeCloseTo(blastOn({}, null) / 2, 6);
  });
});

describe("Bone Prison's Bulwark (HOR-3519)", () => {
  /** Whether one level-8 Bone Prison under Bulwark goes up with the nearest monster `at` px off. */
  const raised = (at: number) => {
    const world = castWorld('necromancer', [dummy(at, 0)]);
    world.player.skillMods = { bonePrison: 'bulwark' };
    return castOnce(world, build({ bonePrison: 8 }), 'bonePrison', 0.1);
  };

  test('waits for a monster near enough to reach its walls while they stand', () => {
    expect(raised(300)).toBe(false);
    expect(raised(100)).toBe(true);
  });

  test('holds a monster that walks up outside its walls for 2 seconds, and no longer', () => {
    const e = dummy(40, 0);
    const world = castWorld('necromancer', [e]);
    world.player.skillMods = { bonePrison: 'bulwark' };
    castOnce(world, build({ bonePrison: 8 }), 'bonePrison', 0.1);
    expect(e.x).toBeGreaterThanOrEqual(60 + e.radius - 1e-6);
    run(world, 1.8, () => (e.x = 40));
    expect(e.x).toBeGreaterThanOrEqual(60 + e.radius - 1e-6);
    run(world, 0.3, () => (e.x = 40));
    expect(e.x).toBe(40);
  });
});
