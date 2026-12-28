// HOR-2592: a click on a spot a tree or a boulder stands on was never reached in a run, as the prop's footprint pushes
// the hero out (scenery.ts collide). She walked at it for good, counted as steered (kit.ts steering): Charge and Herald
// of Zakarum ran only along her way, cut short of the clicked spot (kit.ts reachAhead), and never from where she stood,
// so a Paladin among monsters charged no more until the next click. A click she makes no headway on now lets go, as in
// the camp (camp.ts Headway, HOR-1393), and she charges from where she stands.
import { describe, expect, test } from 'vitest';
import { build, castWorld, dummy, SKILLS } from './castWorld.ts';
import { updateSkills, type Learned } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { runTimers } from '../src/game/effects.ts';
import { Headway } from '../src/game/camp.ts';
import type { SkillState } from '../src/game/types.ts';

void SKILLS;
const DT = 1 / 60;
/** Game.ts ARRIVE_DISTANCE: a click's spot within this is reached. */
const ARRIVE = 6;
/** A tree of Act I's wood (scenery.json: block 22), and the floor's squash its footprint is drawn with (scenery.ts FLOOR_Y). */
const TREE = { x: 150, y: 0, block: 22 };
const FLOOR_Y = 2;

/** scenery.ts pushOut: out of the tree's footprint, a circle on the isometric floor. */
function pushOut(body: { x: number; y: number }, min: number) {
  const dx = body.x - TREE.x;
  const dy = (body.y - TREE.y) * FLOOR_Y;
  const d = Math.hypot(dx, dy);
  if (d >= min) return;
  body.x = TREE.x + (dx / (d || 1)) * min;
  body.y = TREE.y + (dy / (d || 1)) * (min / FLOOR_Y);
}

/**
 * Plays `seconds` of a run as Game.update does, the hero clicked onto the tree's middle with monsters beside her way:
 * she walks at the spot, `headway` (or none, as before) lets go of it, her skills cast and keep up, and the tree
 * pushes her out. Returns her casts and whether the click still walks her.
 */
function clickOnTree(learned: Learned, headway: Headway | null, seconds = 10) {
  const world = castWorld('paladin', [dummy(60, 90), dummy(-80, 60), dummy(40, -110), dummy(220, 120)]);
  const { player } = world;
  player.stillFor = Infinity;
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor('paladin')?.update;
  let target: { x: number; y: number } | null = { x: TREE.x, y: TREE.y };
  let casts = 0;
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    world.grid.clear();
    for (const e of world.enemies) world.grid.insert(e);
    let move = { x: 0, y: 0 };
    if (target) {
      const d = Math.hypot(target.x - player.x, target.y - player.y);
      if (d < ARRIVE) target = null;
      else move = { x: (target.x - player.x) / d, y: (target.y - player.y) / d };
    }
    player.goal = target;
    player.x += move.x * player.speed * DT;
    player.y += move.y * player.speed * DT;
    if (!target) headway?.clear();
    else if (headway && (move.x || move.y) && !headway.step(target, player.x, player.y, DT)) target = null;
    if (move.x || move.y) {
      player.facingX = player.steerX = move.x;
      player.facingY = player.steerY = move.y;
      player.stillFor = 0;
    } else player.stillFor += DT;
    if (updateSkills(world, { skills, passives: learned.passives }, DT)) casts++;
    update?.(world, DT);
    runTimers(world);
    pushOut(player, TREE.block + player.radius);
  }
  return { casts, walking: !!target, player };
}

describe('a click on a tree (HOR-2592)', () => {
  for (const [name, learned] of [
    ['Charge', build({ charge: 8 })],
    ['Herald of Zakarum', build({ holyCharge: 1 })],
  ] as const) {
    test(`before: walking at it for good, ${name} never casts at the monsters beside him`, () => {
      const stuck = clickOnTree(learned, null);
      expect(stuck.walking).toBe(true);
      expect(stuck.player.stillFor).toBe(0);
      expect(stuck.casts).toBe(0);
    });

    test(`now: the click lets go once he gets no nearer, and ${name} charges from where he stands`, () => {
      const freed = clickOnTree(learned, new Headway());
      expect(freed.walking).toBe(false);
      expect(freed.casts).toBeGreaterThanOrEqual(3);
    });
  }

  test('the click lets go a moment after he reaches the tree', () => {
    // Some 0.75 s of walk to its edge at his 150 a second, and STUCK_AFTER's quarter of a second there.
    expect(clickOnTree(build({}), new Headway(), 1.2).walking).toBe(false);
  });
});
