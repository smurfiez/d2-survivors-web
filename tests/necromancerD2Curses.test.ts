// HOR-8038: the Necromancer's curses that reach his and his summons' damage, and his revived monsters, as D2 1.14d's.
//  - Amplify Damage: skills.txt aurarangecalc ln12 (Param1 3 subtiles, Param2 1 a level) and auralencalc ln34 (Param3 200
//    frames, Param4 75 a level) at his D2 level: 113 px and 14 s at his card's first level (D2's 3 points), 498 px and
//    65 s at its 8th (D2's 20), gear's +skills 4 D2 levels each (d2Damage.ts gearD2Levels), as his poison's length.
//  - Decrepify: ln34's 100 frames and 15 a level at his D2 level (15.4 s at the evolution's 20), and its blows halved
//    (aurastat2 damagepercent, Param5 -50).
//  - Revive: its revived walk half again as fast (passivestat1 velocitypercent, Param5 50).
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, slain, SKILLS } from './castWorld.ts';
import { isCursed, updateAfflictions } from '../src/game/afflictions.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { amplifyRadius, amplifyTime, gearDecrepifyTime, REVIVE_VELOCITY } from '../src/game/classes/necromancer.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 60;
const necro = kitFor('necromancer')!;

function field(enemies: Enemy[]) {
  const world = castWorld('necromancer', enemies);
  for (const e of enemies) if (!e.dead) world.grid.insert(e);
  return world;
}

/** Seconds `e` stays cursed from now. */
function cursedFor(world: World, e: Enemy) {
  let t = 0;
  while (isCursed(world, e) && t < 300) {
    updateAfflictions(world, DT);
    world.time += DT;
    t += DT;
  }
  return t;
}

describe("Amplify Damage reaches and holds D2's at his D2 level", () => {
  test("skills.txt's numbers: 3 subtiles and 1 a level, 200 frames and 75 a level", () => {
    const subtile = 16 * Math.SQRT2;
    expect(amplifyRadius(4)).toBeCloseTo(6 * subtile, 9);
    expect(amplifyRadius(20)).toBeCloseTo(22 * subtile, 9);
    expect(amplifyTime(4)).toBeCloseTo(17, 9);
    expect(amplifyTime(20)).toBeCloseTo(65, 9);
  });

  test.each([
    [1, 0, 3],
    [8, 0, 20],
    [8, 3, 32],
  ])('his card at %i with %i of gear\'s levels: D2 level %i', (card, bonus, d2) => {
    // At the edge of D2's reach and inside it: a monster just inside is cursed, just past it isn't.
    const r = amplifyRadius(d2);
    const near = dummy(r - 4, 0);
    const far = dummy(r + 30, 0);
    const mark = dummy(0, 0);
    const world = field([mark, near, far]);
    // The mark the cast picks is the nearest, beside him.
    world.player.x = -20;
    world.skillBonus = bonus;
    expect(SKILLS.amplifyDamage.cast(world, card + bonus)).toBe(true);
    world.skillBonus = undefined;
    expect(isCursed(world, near)).toBe(true);
    expect(isCursed(world, far)).toBe(false);
    expect(cursedFor(world, near)).toBeCloseTo(amplifyTime(d2), 1);
  });

  test('it once held 7.5 s within 150 at its 8th level: now the whole pack round its mark, for a minute', () => {
    const mark = dummy(200, 0);
    const pack = Array.from({ length: 6 }, (_, i) => dummy(200 + 60 * (i + 1), 0));
    const world = field([mark, ...pack]);
    expect(SKILLS.amplifyDamage.cast(world, 8)).toBe(true);
    expect(pack.every((e) => isCursed(world, e))).toBe(true);
    expect(cursedFor(world, pack[5])).toBeGreaterThan(60);
  });
});

describe('Decrepify as D2 1.14d holds it', () => {
  test("his own holds 15.4 s at the evolution's 20 points, and 4 D2 levels more a level of gear's", () => {
    const e = dummy(80, 0);
    const world = field([e]);
    expect(SKILLS.decrepify.cast(world, 1)).toBe(true);
    expect(cursedFor(world, e)).toBeCloseTo(15.4, 1);
    const g = dummy(80, 0);
    const geared = field([g]);
    geared.skillBonus = 5;
    expect(SKILLS.decrepify.cast(geared, 6)).toBe(true);
    geared.skillBonus = undefined;
    expect(cursedFor(geared, g)).toBeCloseTo(gearDecrepifyTime(40), 1);
  });

  test('its monsters strike for half', () => {
    const e = dummy(80, 0);
    const world = field([e]);
    expect(SKILLS.decrepify.cast(world, 1)).toBe(true);
    expect(e.might).toBeCloseTo(0.5, 9);
  });
});

describe("Revive's monsters walk half again as fast, as D2's", () => {
  test('a revived monster walks at 1.5 times its own pace', () => {
    // Its skeletons take bodies too: enough for them and it.
    const corpses = Array.from({ length: 6 }, (_, i) => {
      const c = slain(40 + 10 * i, 0, 300);
      return Object.assign(c, { type: { ...c.type, speed: 120, radius: 14, velocity: 6 } });
    });
    const world = field(corpses);
    necro.update!(world, 0);
    expect(SKILLS.revive.cast(world, 1)).toBe(true);
    const [revived] = minionsOf(world, 'revive');
    expect(revived).toBeDefined();
    expect(REVIVE_VELOCITY).toBe(1.5);
    expect(revived.def.speed).toBeCloseTo(180, 9);
    expect(revived.def.velocity).toBeCloseTo(9, 9);
  });
});
