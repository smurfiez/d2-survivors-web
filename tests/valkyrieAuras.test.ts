// HOR-6423: the Amazon's Valkyrie took none of the auras from her side, as the Decoy hadn't (HOR-6150). Her summons in
// an aura's D2 radius take Defiance, Prayer, Thorns and Fanaticism's speed (HOR-3581, minions.ts), as D2 1.14d's party
// auras (skills.txt aurafilter 0x12003) reach every unit allied to their bearer, a summon counted as its owner. The
// Valkyrie (companions.ts spawnAlly) is one of her summons, and her body's blows only took her life.
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { addAuraSource, defiance, fanaticism, liftRadius, prayerRegen, type AuraSource } from '../src/game/classes/paladin.ts';
import { asBlow, physicalTaken, takeHit } from '../src/game/combat.ts';
import { spawnAlly, type Ally } from '../src/game/companions.ts';
import { runTimers } from '../src/game/effects.ts';
import type { Anim } from '../src/game/sprites.ts';
import { bodiesOf, nearestBody } from '../src/game/summonBodies.ts';
import type { Enemy, Player, World } from '../src/game/types.ts';
import { castWorld, dummy } from './castWorld.ts';

void SKILLS;
const DT = 1 / 60;
const LIFE = 100;
/** Seconds one of her thrusts takes. */
const THRUST = 0.5;

/** A mercenary's aura at (x, 0), as his upkeep bears it (mercs/desert.ts). */
const merc = (id: string, level: number, x = 0): AuraSource => ({ centre: { x, y: 0 }, id, level });

const dot: Anim = { frames: [[Texture.EMPTY]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5 };

function run(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    runTimers(world);
  }
}

/** The Valkyrie at (60, 0) with LIFE, thrusting every THRUST s, her thrusts counted; and her body. */
function valkyrie(world: World) {
  const thrusts = { n: 0 };
  const before = bodiesOf(world).length;
  const ally = spawnAlly(world, 60, 0, {
    look: { idle: dot, run: dot, attack: dot },
    speed: 190,
    reach: 26,
    attackTime: () => THRUST,
    hit: () => thrusts.n++,
    life: LIFE,
  });
  run(world, DT);
  const body = bodiesOf(world)[before];
  expect(body).toBeDefined();
  return { ally, body, thrusts };
}

/** A melee blow of `damage` from `e` landing on the body it goes for, as a monster's lands (enemies.ts mercAim). */
function blow(world: World, e: Enemy, body: Player, damage: number) {
  const hero = world.player;
  world.player = nearestBody(world, e, Infinity, null)!;
  expect(world.player).toBe(body);
  asBlow('melee', () => takeHit(world, damage, true, null));
  world.player = hero;
  run(world, 0.05);
}

const standing = (ally: Ally) => !ally.sprite.destroyed;

describe("The Valkyrie in an aura's reach takes it, as her other summons do (D2's aurafilter 0x12003)", () => {
  test('Defiance takes its Damage Reduced off a blow on her: one that fells a bare Valkyrie leaves a defied one standing', () => {
    const damage = LIFE * 1.05;
    expect(damage * physicalTaken({ damageReduced: defiance(4) })).toBeLessThan(LIFE * 0.95);
    const after = (level: number) => {
      const e = dummy(80, 0, 10);
      const world = castWorld('amazon', [e]);
      if (level) addAuraSource(world, merc('defiance', level));
      const { ally, body } = valkyrie(world);
      blow(world, e, body, damage);
      return standing(ally);
    };
    expect(after(0)).toBe(false);
    expect(after(4)).toBe(true);
  });

  test('Thorns sends a melee blow on her back at the striker; with none, nothing', () => {
    const struck = (thorns: boolean) => {
      // Out of her reach, so its hits are Thorns' alone.
      const e = dummy(400, 0, 10);
      const world = castWorld('amazon', [e]);
      if (thorns) addAuraSource(world, merc('thorns', 3, 60));
      const { body } = valkyrie(world);
      blow(world, e, body, 20);
      return e.hits.length;
    };
    expect(struck(false)).toBe(0);
    expect(struck(true)).toBeGreaterThan(0);
  });

  test("Prayer heals her while she stands in the aura's reach; past it, nothing", () => {
    expect(3 * prayerRegen(5)).toBeGreaterThan(5);
    const after = (x: number) => {
      const e = dummy(80, 0, 10);
      const world = castWorld('amazon', [e]);
      addAuraSource(world, merc('prayer', 5, x));
      const { ally, body } = valkyrie(world);
      blow(world, e, body, LIFE - 10);
      run(world, 3);
      blow(world, e, body, 10);
      return standing(ally);
    };
    expect(after(60)).toBe(true);
    expect(after(60 + liftRadius('prayer', 5) + 40)).toBe(false);
  });

  test('Prayer never heals a Valkyrie a blow took to 0 back up: she falls', () => {
    const e = dummy(80, 0, 10);
    const world = castWorld('amazon', [e]);
    addAuraSource(world, merc('prayer', 5, 60));
    const { ally, body } = valkyrie(world);
    blow(world, e, body, LIFE + (prayerRegen(5) * DT) / 2);
    expect(standing(ally)).toBe(false);
  });

  test("Fanaticism hastens her thrusts by its attack speed", () => {
    expect(fanaticism(5)).toBeGreaterThan(1.2);
    const thrusts = (level: number) => {
      const world = castWorld('amazon', [dummy(80, 0, 10)]);
      if (level) addAuraSource(world, merc('fanaticism', level, 60));
      const v = valkyrie(world);
      run(world, 10);
      return v.thrusts.n;
    };
    const bare = thrusts(0);
    expect(bare).toBeGreaterThan(10);
    expect(thrusts(5) / bare).toBeCloseTo(fanaticism(5), 1);
  });
});
