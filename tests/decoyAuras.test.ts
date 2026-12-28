// HOR-6150: the Amazon's Decoy took none of the auras from her side. Her summons in an aura's D2 radius take Defiance,
// Prayer and Thorns (HOR-3581, minions.ts), as D2 1.14d's party auras (skills.txt aurafilter 0x12003) reach every unit
// allied to their bearer, a summon counted as its owner; the Decoy (companions.ts spawnLure) is one of her summons too,
// and its body's blows only took its life.
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { describe, expect, test } from 'vitest';
import { addAuraSource, defiance, liftRadius, prayerRegen, type AuraSource } from '../src/game/classes/paladin.ts';
import { asBlow, physicalTaken, takeHit } from '../src/game/combat.ts';
import { spawnLure } from '../src/game/companions.ts';
import { runTimers } from '../src/game/effects.ts';
import { bodiesOf, nearestBody } from '../src/game/summonBodies.ts';
import type { Enemy, Player, World } from '../src/game/types.ts';
import { castWorld, dummy } from './castWorld.ts';

void SKILLS;
const DT = 1 / 60;
const LIFE = 100;

/** A mercenary's aura at (x, 0), as his upkeep bears it (mercs/desert.ts). */
const merc = (id: string, level: number, x = 0): AuraSource => ({ centre: { x, y: 0 }, id, level });

/** Plays `seconds` of the lure's frames. */
function run(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    runTimers(world);
  }
}

/** The Decoy at (60, 0) with LIFE, standing 30 s, and its body. */
function decoy(world: World): Player {
  const before = bodiesOf(world).length;
  spawnLure(world, 60, 0, { look: null, duration: 30, radius: 200, life: LIFE });
  run(world, 0.1);
  const body = bodiesOf(world)[before];
  expect(body).toBeDefined();
  return body;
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

const standing = (world: World, body: Player) => bodiesOf(world).includes(body);

describe("The Decoy in an aura's reach takes it, as her other summons do (D2's aurafilter 0x12003)", () => {
  test("Defiance takes its Damage Reduced off a blow on it: one that fells a bare Decoy leaves a defied one standing", () => {
    // A blow just past its life, which Defiance 4's Damage Reduced brings under it.
    const damage = LIFE * 1.05;
    expect(damage * physicalTaken({ damageReduced: defiance(4) })).toBeLessThan(LIFE * 0.95);
    const after = (level: number) => {
      const e = dummy(80, 0, 10);
      const world = castWorld('amazon', [e]);
      if (level) addAuraSource(world, merc('defiance', level));
      const body = decoy(world);
      blow(world, e, body, damage);
      return standing(world, body);
    };
    expect(after(0)).toBe(false);
    expect(after(4)).toBe(true);
  });

  test("Thorns sends a melee blow on it back at the striker; with none, nothing", () => {
    const struck = (thorns: boolean) => {
      const e = dummy(80, 0, 10);
      const world = castWorld('amazon', [e]);
      if (thorns) addAuraSource(world, merc('thorns', 3));
      blow(world, e, decoy(world), 20);
      return e.hits.length;
    };
    expect(struck(false)).toBe(0);
    expect(struck(true)).toBeGreaterThan(0);
  });

  test("Prayer heals it while it stands in the aura's reach; past it, nothing", () => {
    // Hurt to 10 life, healed for 3 s, then struck for 10 more: only a healed Decoy still stands.
    expect(3 * prayerRegen(5)).toBeGreaterThan(5);
    const after = (x: number) => {
      const e = dummy(80, 0, 10);
      const world = castWorld('amazon', [e]);
      addAuraSource(world, merc('prayer', 5, x));
      const body = decoy(world);
      blow(world, e, body, LIFE - 10);
      run(world, 3);
      blow(world, e, body, 10);
      return standing(world, body);
    };
    expect(after(0)).toBe(true);
    expect(after(60 + liftRadius('prayer', 5) + 40)).toBe(false);
  });

  test("Prayer never heals a Decoy a blow took to 0 back up: it falls", () => {
    const e = dummy(80, 0, 10);
    const world = castWorld('amazon', [e]);
    addAuraSource(world, merc('prayer', 5));
    const body = decoy(world);
    // Just past its life, by less than a frame of Prayer's heal.
    blow(world, e, body, LIFE + (prayerRegen(5) * DT) / 2);
    expect(standing(world, body)).toBe(false);
  });
});
