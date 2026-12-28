// HOR-8256: Metamorphosis's proc worked at a run's start and then seemed never to fire again, or to add damage it
// shouldn't. D2R's rows (tools/d2r-runewords.ts): Mark of the Bear and Mark of the Wolf at level 1, 100% on striking
// (hit-skill), with no cooldown of their own (procRest's rest between rolls here). A mark is a state on the hero, never
// on the monster struck, and holds 180 s, struck again before it ends only lasting longer: the bear's +25% Increased
// Attack Speed and 20% Damage Reduced, the wolf's +30% Attack Rating and +40% maximum life, and nothing else. A mark
// came on through the whole of applyGear, which sets the worn weapon's own numbers to its totals' (its blow and
// elements, its kind for the masteries, its speed, its Strength and Dexterity bonus): the mark's have no weapon, so the
// mark took the weapon's away while it held, and its end took them away for the rest of the run.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { MARK_SECONDS } from '../src/game/gearHooks.ts';
import { applyGear, gearTotals, type Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Player, World } from '../src/game/types.ts';

const DT = 1 / 60;
const MARKS = { 'proc:hit:markOfTheWolf:1': 100, 'proc:hit:markOfTheBear:1': 100 };
/** A Berserker Axe with fire on its blows: a weapon whose kind, speed and elements the hero strikes with. */
const AXE: Item = {
  id: 'axe',
  base: 'Berserker Axe',
  type: 'weapon',
  rarity: 'magic',
  name: 'Berserker Axe',
  level: 80,
  mods: [
    { stat: 'attackDamage', value: 30, implicit: true },
    { stat: 'enhancedDamage', value: 100 },
    { stat: 'fireMinDamage', value: 50 },
    { stat: 'fireMaxDamage', value: 100 },
  ],
};
const BEAR = build({ wearbear: 5 });

/** A Druid holding the bear with the axe in hand, Metamorphosis's marks on her gear if `marks`. */
function druid(marks: boolean) {
  const player = newPlayer('druid', {} as HeroView);
  applyGear(player, gearTotals({ weapon: AXE }), 1);
  player.gearSkills = marks ? { ...MARKS } : {};
  return player;
}

/** Plays the bear beside a dummy for `seconds`, the gear's skills running as a run's frames run them. */
function strike(world: World, seconds: number) {
  const target = world.enemies[0];
  castFor(world, BEAR, seconds, (w) => {
    [target.x, target.y] = [30, 0];
    updateGearSkills(w, DT);
    syncPassives(w.player, {});
  });
}

/** Moves the world's clock on without a blow, the gear's skills running. */
function wait(world: World, seconds: number) {
  world.time += seconds;
  updateGearSkills(world, DT);
}

/** What the worn weapon gives a blow, which no mark touches. */
const weapon = (p: Player) => ({
  blow: p.blow,
  elements: p.weaponElements,
  physical: p.weaponPhysical,
  type: p.weaponType,
  speed: p.weaponSpeed,
  bonus: p.weaponBonus,
  damage: p.weaponDamage,
});

describe("Metamorphosis's marks leave the worn weapon as it is (HOR-8256)", () => {
  test("the bear's mark adds its Increased Attack Speed and Damage Reduced and takes nothing of the weapon's", () => {
    const bare = druid(false);
    const before = weapon(bare);
    expect(before.elements?.fire).toBeGreaterThan(0);
    const world = castWorld('druid', [dummy(30, 0)], druid(true));
    strike(world, 2);
    const p = world.player;
    expect(p.ias).toBe((bare.ias ?? 0) + 25);
    expect(p.damageReduced).toBeGreaterThan(bare.damageReduced ?? 0);
    expect(weapon(p)).toEqual(before);
  });

  test('once the marks run out, the hero is the hero without them, the weapon and all', () => {
    const bare = druid(false);
    const world = castWorld('druid', [dummy(30, 0)], druid(true));
    strike(world, 2);
    world.player.gearSkills = {};
    wait(world, MARK_SECONDS + 1);
    const p = world.player;
    expect([p.ias ?? 0, p.damageReduced ?? 0, p.lifePercent ?? 0]).toEqual([bare.ias ?? 0, bare.damageReduced ?? 0, bare.lifePercent ?? 0]);
    expect(weapon(p)).toEqual(weapon(bare));
  });

  test('struck again after a mark ran out, it comes back, as many times as it runs out', () => {
    const bare = druid(false);
    const world = castWorld('druid', [dummy(30, 0)], druid(true));
    for (let round = 0; round < 3; round++) {
      strike(world, 2);
      expect(world.player.ias, `round ${round}`).toBe((bare.ias ?? 0) + 25);
      expect(weapon(world.player), `round ${round}`).toEqual(weapon(bare));
      wait(world, MARK_SECONDS + 1);
      expect(world.player.ias ?? 0, `round ${round}`).toBe(bare.ias ?? 0);
    }
  });

  test("the skill's shown damage a blow is the hero's without the marks: Increased Attack Speed and Damage Reduced deal none", () => {
    const bare = druid(false);
    const world = castWorld('druid', [dummy(30, 0)], druid(true));
    strike(world, 2);
    const shown = (p: Player) => shownDamage(p, BEAR, { id: 'wearbear', level: 5 });
    const [marked, unmarked] = [shown(world.player), shown(bare)];
    expect(marked?.min).toBe(unmarked?.min);
    expect(marked?.max).toBe(unmarked?.max);
    // Its damage a second more only by the faster blows the bear's Increased Attack Speed gives.
    expect(marked!.rate).toBeGreaterThanOrEqual(unmarked!.rate);
    expect(marked!.perSecond! / marked!.rate).toBeCloseTo(unmarked!.perSecond! / unmarked!.rate, 6);
  });
});
