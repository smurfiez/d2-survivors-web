// HOR-9111 (reports of 4 Dec: Battle Command's War Banner lasted a few seconds, and gave less life than before): since HOR-9058
// (3 Dec) gear's +skill to a skill he evolved casts it beside the evolution, so Call to Arms' +Battle Orders cast on a
// Barbarian holding Battle Command. Battle Orders and Battle Command share his Orders' slot (barbarian.ts slotOf), and the
// item's buff took it: no guard, the item's life, none of his option (War Banner's ring gone), the item's length. In D2
// the two are states of their own. His Battle Command now keeps the slot; which of two Battle Orders wins is HOR-6558's.
import { Graphics } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { lentTotal } from '../src/game/life.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/**
 * A frame of a run for his gear: his passives synced, then what it casts (as ctaWarcryLength.test.ts plays it). Call to
 * Arms' +Battle Orders is his own class's skill, so it comes as his skill's levels (Player.skillLevels), not an oskill.
 */
const frame = (w: World) => {
  syncPassives(w.player, {});
  updateGearSkills(w, DT);
};

/** War Banner's ring on the floor, while his buff carries the option (barbarian.ts bannerMark). */
const ring = (world: World) => world.layer.children.find((c): c is Graphics => c.label === 'war banner' && !c.destroyed && c.parent === world.layer) ?? null;

/**
 * A Barbarian who evolved Battle Command and took War Banner on it, his own cast up (13 s). The tests then play his gear
 * alone, so his own recast can't hide what the item's cast left in the slot.
 */
function barbarian() {
  const world = castWorld('barbarian', [dummy(120, 0)]);
  world.player.skillMods = { battleCommand: 'warBanner' };
  kitFor('barbarian')!.setUp!(world);
  const learned = build({ battleCommand: 1 });
  world.held = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  castFor(world, learned, 1);
  return world;
}

describe("gear's Battle Orders leaves his own Battle Command alone (HOR-9111)", () => {
  test("Call to Arms' +1 Battle Orders: his War Banner ring and his life stay", () => {
    const world = barbarian();
    expect(ring(world)).not.toBeNull();
    const own = lentTotal(world.player);
    expect(own).toBeGreaterThan(0);
    world.player.gearSkills = {};
    world.player.skillLevels = { battleOrders: 1 };
    castFor(world, build({}), 5, frame);
    expect(ring(world)).not.toBeNull();
    expect(lentTotal(world.player)).toBeGreaterThanOrEqual(own);
  });

  test('a charge of Battle Orders leaves it too', () => {
    const world = barbarian();
    const own = lentTotal(world.player);
    world.player.gearSkills = { 'charge:battleOrders:5': 60 };
    castFor(world, build({}), 5, frame);
    expect(ring(world)).not.toBeNull();
    expect(lentTotal(world.player)).toBeGreaterThanOrEqual(own);
  });

  test("with no Battle Command of his own, Call to Arms' Battle Orders still lends its life", () => {
    const world = castWorld('barbarian', [dummy(120, 0)]);
    kitFor('barbarian')!.setUp!(world);
    world.player.gearSkills = {};
    world.player.skillLevels = { battleOrders: 1 };
    castFor(world, build({}), 3, frame);
    expect(lentTotal(world.player)).toBeGreaterThan(0);
  });
});
