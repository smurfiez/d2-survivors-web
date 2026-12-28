// HOR-3581: the auras from her side (her mercenary's, his gear's, her gear's) reach her summons standing in their D2
// radius, as D2 1.14d's party auras reach every unit allied to their bearer (skills.txt aurafilter 0x12003, a summon
// counted as its owner): Prayer heals them, Defiance hardens them, Thorns sends a striker's blows back, Fanaticism
// hastens their attacks. Might's damage reaches them through her power, as it did. Meditation's reaches players alone
// (aurafilter 0x12001).
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { describe, expect, test } from 'vitest';
import { addAuraSource, defiance, fanaticism, liftRadius, liftsAt, prayerRegen, type AuraSource } from '../src/game/classes/paladin.ts';
import { asBlow, physicalTaken, takeHit } from '../src/game/combat.ts';
import { minionsOf, spawnMinion, updateMinions, type Minion, type MinionDef } from '../src/game/minions.ts';
import { nearestBody } from '../src/game/summonBodies.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';

void SKILLS;
const DT = 1 / 60;

/** A summon that stands where it's raised; its blows land nothing unless `strike` says. */
const standing = (o: Partial<MinionDef> = {}): MinionDef => ({ group: 'test', anims: null, life: 1000, speed: 0, radius: 10, damage: 1, attackRate: 1, reach: 0, strike: () => {}, ...o });

/** Steps the summons for `seconds`, the monsters in the grid as a run puts them. */
function run(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateMinions(world, DT);
    world.time += DT;
  }
}

/**
 * A melee blow of `damage` from `e` landing on summon `m` (HOR-5200), as a monster that went for it lands one
 * (enemies.ts mercAim, strike): `e` goes for its body, and the blow lands with the body in world.player.
 */
function blow(world: World, m: Minion, e: Enemy, damage: number) {
  const hero = world.player;
  world.player = nearestBody(world, e, Infinity, null)!;
  expect(world.player).toBe(m.body);
  asBlow('melee', () => takeHit(world, damage, true, null));
  world.player = hero;
}

/** A Desert Mercenary's aura at (x, 0), as his upkeep bears it (mercs/desert.ts). */
const merc = (id: string, level: number, x = 0): AuraSource => ({ centre: { x, y: 0 }, id, level });

describe("the summons in an aura's reach take it (D2's aurafilter 0x12003)", () => {
  test('within its D2 radius of the bearer, the strongest of each; past it, none', () => {
    const world = castWorld('necromancer', []);
    addAuraSource(world, merc('prayer', 2));
    addAuraSource(world, merc('prayer', 4, 200));
    addAuraSource(world, merc('defiance', 3));
    expect(liftsAt(world, { x: 100, y: 0 })).toEqual({ prayer: 4, defiance: 3 });
    // Past Defiance 3's reach of its bearer, and the weaker Prayer's, the stronger Prayer still reaches it.
    const far = liftRadius('defiance', 3) + 10;
    expect(liftsAt(world, { x: far, y: 0 })).toEqual({ prayer: 4 });
    expect(liftsAt(world, { x: 200 + liftRadius('prayer', 4) + 10, y: 0 })).toEqual({});
  });

  test("Meditation's reaches players alone (0x12001), and Redemption's redeems round its bearer: no summon's", () => {
    const world = castWorld('necromancer', []);
    addAuraSource(world, merc('meditation', 3));
    addAuraSource(world, merc('redemption', 3));
    addAuraSource(world, merc('holyFreeze', 3));
    expect(liftsAt(world, { x: 40, y: 0 })).toEqual({});
  });

  test("Prayer heals a summon in its reach as much a second as it heals her; one past it, nothing", () => {
    // Each in a world of its own, by its hero: summons more than PET_WARP apart can't both stand by her (HOR-8323: one
    // farther comes to her side), and Prayer reaches farther than that.
    const near = (() => {
      const world = castWorld('necromancer', []);
      addAuraSource(world, merc('prayer', 3));
      const m = spawnMinion(world, standing(), 60, 0);
      m.life = 100;
      run(world, 2);
      return m;
    })();
    const far = (() => {
      const world = castWorld('necromancer', []);
      // Its bearer far off the other way: the summon stands 40 past his reach, by the hero.
      addAuraSource(world, merc('prayer', 3, -liftRadius('prayer', 3)));
      const m = spawnMinion(world, standing(), 40, 0);
      m.life = 100;
      run(world, 2);
      return m;
    })();
    expect(near.life).toBeCloseTo(100 + 2 * prayerRegen(3), 0);
    expect(far.life).toBe(100);
  });

  test('Prayer never heals it past its life', () => {
    const world = castWorld('necromancer', []);
    addAuraSource(world, merc('prayer', 5));
    const m = spawnMinion(world, standing(), 60, 0);
    m.life = m.maxLife - 1;
    run(world, 2);
    expect(m.life).toBe(m.maxLife);
  });

  test("Defiance takes its Damage Reduced off a blow on it", () => {
    const lost = (level: number) => {
      const e = dummy(80, 0, 10);
      const world = castWorld('necromancer', [e]);
      if (level) addAuraSource(world, merc('defiance', level));
      const m = spawnMinion(world, standing(), 60, 0);
      run(world, 0.1);
      blow(world, m, e, 50);
      return m.maxLife - m.life;
    };
    const bare = lost(0);
    expect(bare).toBeGreaterThan(0);
    // Its points are a percent of the blow (17 at level 4), as the hero's Damage Reduced: never past the whole of it.
    expect(defiance(4)).toBeGreaterThan(1);
    expect(lost(4)).toBeGreaterThan(0);
    expect(lost(4)).toBeLessThan(bare);
    expect(lost(4)).toBeCloseTo(bare * physicalTaken({ damageReduced: defiance(4) }), 6);
  });

  test("Thorns sends a blow back at what struck it; with none, nothing", () => {
    const struck = (thorns: boolean) => {
      const e = dummy(80, 0, 10);
      const world = castWorld('necromancer', [e]);
      if (thorns) addAuraSource(world, merc('thorns', 3));
      const m = spawnMinion(world, standing(), 60, 0);
      run(world, 0.1);
      blow(world, m, e, 50);
      return e.hits.length;
    };
    expect(struck(false)).toBe(0);
    expect(struck(true)).toBeGreaterThan(0);
  });

  test('Fanaticism hastens its attacks', () => {
    const swings = (level: number) => {
      const world = castWorld('necromancer', [dummy(70, 0, 10)]);
      if (level) addAuraSource(world, merc('fanaticism', level, 60));
      let landed = 0;
      spawnMinion(world, standing({ reach: 20, attackRate: 1, strike: () => void landed++ }), 60, 0);
      run(world, 10);
      return landed;
    };
    const bare = swings(0);
    expect(fanaticism(3)).toBeGreaterThan(1.1);
    expect(swings(3) / bare).toBeCloseTo(fanaticism(3), 1);
  });

  test("the aura follows them: one that walks out of its reach loses it", () => {
    const world = castWorld('necromancer', []);
    const source = merc('defiance', 2);
    addAuraSource(world, source);
    const m: Minion = spawnMinion(world, standing(), 60, 0);
    run(world, 0.1);
    expect(m.auras.defiance).toBe(2);
    source.centre.x = liftRadius('defiance', 2) + 200;
    run(world, 0.1);
    expect(m.auras.defiance).toBeUndefined();
  });
});

describe("Might's damage reaches them through her power, as it did", () => {
  /** A Necromancer's skeleton's blow after raising them for a few seconds, beside a Might of `level` or none. */
  const blow = (level: number) => {
    const enemies: Enemy[] = [dummy(2000, 0)];
    const world = castWorld('necromancer', enemies);
    if (level) addAuraSource(world, merc('might', level, 60));
    castFor(world, build({ raiseSkeleton: 3 }), 4, (w) => void syncPassives(w.player, {}));
    const skeletons = minionsOf(world, 'skeleton');
    expect(skeletons.length).toBeGreaterThan(0);
    return skeletons[0].damage;
  };

  test("a skeleton raised in her mercenary's Might hits harder", () => {
    expect(blow(3)).toBeGreaterThan(blow(0));
  });
});
