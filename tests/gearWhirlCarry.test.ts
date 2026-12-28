// HOR-5463 (an Assassin, desktop 20261030.2): with Chaos on her claw, Dragon Flight often didn't take her to its target.
// Chaos gives "+1 to Whirlwind" (D2's item_nonclassskill 151), which her gear casts as a Barbarian's: a whirl she stood
// for carries her along its path into a pack, and the Barbarian's upkeep set her on that path every frame. A Dragon
// Flight cast while it carried her put her by its target, and the next frame's whirl put her back on its path. Now a
// skill that relocates her (kit.ts relocate) ends the carry, as the player's steering does (HOR-372), and she whirls on
// where she is. A nudge doesn't: a Barbarian's whirl still carries him through a dense pack and past scenery's edge.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { updateSkills } from '../src/game/skills.ts';
import { runTimers } from '../src/game/effects.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { SkillState } from '../src/game/types.ts';

const DT = 1 / 60;

/** Eight monsters round (x, y), within 30 of it. */
const pack = (x: number, y: number) => Array.from({ length: 8 }, (_, i) => dummy(x + Math.cos((i / 8) * Math.PI * 2) * (i % 2 ? 30 : 15), y + Math.sin((i / 8) * Math.PI * 2) * (i % 2 ? 30 : 15), 10));

/**
 * An Assassin standing between a pack 150 to her left, in her gear's Whirlwind's reach, and a boss 250 below her, out
 * of it and in Dragon Flight's. Dragon Flight is ready 0.1 s in, once a whirl from `gear` has set off for the pack.
 * Plays a second in the game's order (her skills, the timers her class's and the Barbarian's upkeep run on, the gear's
 * skills): how far from the boss she was each frame after her flight.
 */
function flyWhileWhirling(gear: Record<string, number>) {
  const boss = Object.assign(dummy(0, 250, 16), { rank: 'boss' as const });
  const world = castWorld('assassin', [...pack(-150, 0), boss]);
  world.player.gearSkills = gear;
  const skills: SkillState[] = [{ id: 'dragonFlight', level: 8, cooldown: 0.1 }];
  const update = kitFor('assassin')?.update;
  const fromBoss: number[] = [];
  let flown = false;
  for (let t = 0; t < 1; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    const was = skills[0].cooldown;
    updateSkills(world, { skills, passives: {} }, DT);
    // Its recharge starts over as it fires.
    if (skills[0].cooldown > was) flown = true;
    world.time += DT;
    runTimers(world);
    update?.(world, DT);
    updateGearSkills(world, DT);
    if (flown) fromBoss.push(Math.hypot(world.player.x - boss.x, world.player.y - boss.y));
  }
  return fromBoss;
}

describe("a gear's Whirlwind and Dragon Flight (HOR-5463)", () => {
  test('without Chaos, Dragon Flight lands her by the boss and she stays there', () => {
    const fromBoss = flyWhileWhirling({});
    expect(fromBoss.length).toBeGreaterThan(0);
    expect(Math.max(...fromBoss)).toBeLessThan(60);
  });

  test("with Chaos's +1 to Whirlwind, Dragon Flight lands her by the boss and the whirl doesn't take her back", () => {
    const fromBoss = flyWhileWhirling({ 'oskill:whirlwind': 1 });
    expect(fromBoss.length).toBeGreaterThan(0);
    expect(Math.max(...fromBoss)).toBeLessThan(60);
  });
});

/**
 * A Barbarian standing 150 from a dense pack (24 monsters within 40 of its middle) whirls into it at level 8, its
 * whole course. With `rock`, a boulder lies by his path, and each frame first pushes him out of it as scenery.ts collide
 * does, before his skills. Where he ended and how far he went.
 */
function whirlIntoPack(rock?: { x: number; y: number; r: number }) {
  const dense = Array.from({ length: 24 }, (_, i) => dummy(-150 + Math.cos(i * 2.4) * (8 + (i % 4) * 10), Math.sin(i * 2.4) * (8 + (i % 4) * 10), 10));
  const world = castWorld('barbarian', dense);
  let travel = 0;
  let pushes = 0;
  let last = { x: 0, y: 0 };
  castFor(world, build({ whirlwind: 8 }), 1.2, (w) => {
    const p = w.player;
    travel += Math.hypot(p.x - last.x, p.y - last.y);
    if (rock) {
      const d = Math.hypot(p.x - rock.x, p.y - rock.y) || 1;
      const min = rock.r + p.radius;
      if (d < min) {
        p.x = rock.x + ((p.x - rock.x) / d) * min;
        p.y = rock.y + ((p.y - rock.y) / d) * min;
        pushes++;
      }
    }
    last = { x: p.x, y: p.y };
  });
  return { end: { x: world.player.x, y: world.player.y }, travel, pushes };
}

describe("a standing Barbarian's Whirlwind still carries him (HOR-5463)", () => {
  test('into the middle of a dense pack', () => {
    const { end, travel } = whirlIntoPack();
    // As on origin/batch/next before the fix: he ends at (-149.5, -0.3), 149.5 travelled.
    expect(end.x).toBeCloseTo(-149.5, 0);
    expect(end.y).toBeCloseTo(-0.3, 0);
    expect(travel).toBeCloseTo(149.5, 0);
  });

  test('past a boulder that pushes him out on the way, as before', () => {
    const free = whirlIntoPack();
    const brushed = whirlIntoPack({ x: -75, y: 16, r: 10 });
    expect(brushed.pushes).toBeGreaterThan(0);
    // A let-go on any move of more than a pixel stopped him at the boulder, 65 travelled.
    expect(Math.hypot(brushed.end.x - free.end.x, brushed.end.y - free.end.y)).toBeLessThan(1);
  });
});

