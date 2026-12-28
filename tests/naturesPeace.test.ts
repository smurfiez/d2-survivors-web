// HOR-479: Nature's Peace's Oak Sage charges (uniqueitems.txt: 27 charges of level 5 Oak Sage) on any hero. Its +% maximum
// life and Battle Orders' are D2's to add together, each of the hero's own life; each took its share of the other's
// (and Increased Stamina of the Oak Sage's), and a Barbarian's life grew every frame without end (1.6e34).
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { build, castWorld, dummy, SKILLS } from './castWorld.ts';
import { ITEM_STATS } from './fixtures.ts';
import { oakLife } from '../src/game/classes/druid.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { runTimers } from '../src/game/effects.ts';
import { gameLevel } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { applyGear, gearTotals, makeUnique } from '../src/game/items.ts';
import { lentTotal } from '../src/game/life.ts';
import { updateSkills, type Learned } from '../src/game/skills.ts';
import type { Player } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

/** skills.txt's Id for Oak Sage. */
const OAK_SAGE = 226;
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  uniques: {
    ...ITEM_STATS.uniques,
    // uniqueitems.txt (LoD 1.14): charged skill Oak Sage, 27 charges at level 5; the rest does nothing to life.
    "Nature's Peace": { level: 69, props: [{ stats: [{ stat: 'item_charged_skill', func: 19 }], min: 27, max: 5, par: OAK_SAGE }] },
  },
  skills: { ...ITEM_STATS.skills, [OAK_SAGE]: { name: 'Oak Sage', skill: 'Oak Sage', cls: 'dru', reqlevel: 6, maxlvl: 20 } },
};

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const DT = 1 / 60;

/** The ring's Oak Sage: +30%, +5% a level, at its level 5. */
const OAK = oakLife(gameLevel(5, SKILLS.oakSage.maxLevel));

/**
 * A level-1 hero of `cls` with `learned`, wearing Nature's Peace if `ring`, played for `seconds` as a run's frame plays
 * him: passives, his skills, his class's upkeep, then the gear's charges. Returns his maximum life each second.
 */
function play(cls: ClassName, learned: Learned, ring: boolean, seconds: number) {
  const world = castWorld(cls, [dummy(120, 0)]);
  const p = world.player;
  if (ring) applyGear(p, gearTotals({ ring1: makeUnique({ name: "Nature's Peace", base: 'Ring' }, 77, 85) }), 1);
  const skills = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor(cls)?.update;
  const lives: number[] = [];
  for (let frame = 1; frame <= seconds / DT; frame++) {
    syncPassives(p, learned.passives);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    update?.(world, DT);
    updateGearSkills(world, DT);
    world.time += DT;
    runTimers(world);
    if (frame % 60 === 0) lives.push(p.maxLife);
  }
  return { p, lives, world };
}

/** His life without what skills lend him for now. */
const own = (p: Player) => p.maxLife - lentTotal(p);

describe("Nature's Peace (HOR-479)", () => {
  beforeEach(() => useItemStats(TABLES));
  afterEach(() => useItemStats(null));

  test('the ring reads as its charges of Oak Sage', () => {
    const ring = makeUnique({ name: "Nature's Peace", base: 'Ring' }, 77, 85);
    expect(ring.mods).toContainEqual({ stat: 'charge:oakSage:5', value: 27 });
  });

  test.each(CLASSES)("a %s wearing it gets the Oak Sage's life once, and it stays", (cls) => {
    const { p, lives } = play(cls, build({}), true, 30);
    expect(own(p)).toBe(newLife(cls));
    expect(p.maxLife).toBe(own(p) + Math.round(own(p) * OAK));
    expect(new Set(lives.slice(2))).toEqual(new Set([p.maxLife]));
  });

  test('a Barbarian with Battle Command and Increased Stamina: the two lent lives add, each of his own, and settle', () => {
    const learned = build({ battleCommand: 1 }, { increasedStamina: 7 });
    const without = play('barbarian', learned, false, 60);
    const worn = play('barbarian', learned, true, 60);
    // It grew past 2.8e8 in a minute, and on without end. Now it holds from Battle Command's second cast
    // (which its own +1 to all skills raises a level, as without the ring).
    expect(new Set(worn.lives.slice(15))).toEqual(new Set([worn.p.maxLife]));
    // The ring touches neither his own life (Increased Stamina's included) nor Battle Command's share of it.
    expect(own(worn.p)).toBe(own(without.p));
    // Battle Command lends what it did without the ring, and the Oak Sage its share of the same life on top: D2's sum.
    expect(without.p.maxLife).toBeGreaterThan(own(without.p) * 1.35);
    expect(worn.p.maxLife).toBe(without.p.maxLife + Math.round(own(without.p) * OAK));
  });

  // HOR-870: the Druid's upkeep ran only while the ring lent its skill, so taking the ring off left the Oak Sage frozen
  // at her heel and its life lent for the rest of the run.
  test.each(['sorceress', 'necromancer'] as ClassName[])('a %s who takes the ring off loses the Oak Sage and its life', (cls) => {
    const { p, world } = play(cls, build({}), true, 10);
    expect(p.maxLife).toBeGreaterThan(own(p));
    applyGear(p, gearTotals({ ring1: makeUnique({ name: "Nature's Peace", base: 'Ring' }, 77, 85) }), -1);
    for (let t = 0; t < 2; t += DT) {
      updateGearSkills(world, DT);
      world.time += DT;
    }
    expect(p.maxLife).toBe(newLife(cls));
    expect(lentTotal(p)).toBe(0);
  });

  test("a Druid's werebear and his own Oak Sage beside the ring's: the form's life stays with him, the spirits' too", () => {
    const { p, lives } = play('druid', build({ oakSage: 8, wearbear: 8 }), true, 60);
    // From his second second, one life: the werebear's he holds (HOR-3151: a form never runs out, its bonuses come with
    // the skill held) and an Oak Sage's. In his first the ring's charge takes its life back until his own Oak Sage's
    // next cast, as an Oak Sage alone with the ring does on main.
    expect(new Set(lives.slice(2)).size).toBe(1);
    expect(own(p)).toBe(newLife('druid'));
  });
});

/** A fresh level-1 hero's life. */
function newLife(cls: ClassName) {
  return castWorld(cls).player.maxLife;
}
