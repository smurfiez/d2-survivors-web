// HOR-8237, found while fixing HOR-8120.
//
// A proc or charge of Slow Missiles on the hero's gear (Peace's "level 5 Slow Missiles when struck") gives her the
// Amazon's passive for D2's length (gearHooks.ts GEAR_PASSIVES), every monster's missiles slowed, and it ran its whole
// length after the item came off, as Plague's Lower Resist did. D2's Slow Missiles is a curse on monsters: nothing of
// it is the hero's, and a monster cursed keeps it to its end. Here the passive goes with the item, and the monsters on
// the field as it comes off keep their missiles slowed to its end (Enemy.missilesSlowed). The mercenary's gear lends her
// Slow Missiles through the same passive; his goes on as it did, whatever her gear casts.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { GEAR_SLOW } from '../src/game/classes/amazon.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { GEAR_PASSIVES, gameLevel, rollProcs } from '../src/game/gearHooks.ts';
import { castMercProcs, updateGearSkills } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item, StatId } from '../src/game/items.ts';
import { actAs, bringMerc } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const PEACE = 'proc:struck:slowMissiles:5';

/** Plays `seconds` of the run's frames: the hero's class, her gear's skills and her passives (her own `passives`). */
function play(world: World, seconds: number, passives: Record<string, number> = {}) {
  castFor(world, build({}), seconds, (w) => {
    syncPassives(w.player, passives as never);
    updateGearSkills(w, 1 / 60);
  });
}

/** A missile flying at 100 that `shooter` fires now; its speed is read once a frame or two has passed. */
function fire(world: World, shooter: Dummy) {
  const missile = { dead: false, sprite: { visible: true }, vx: 100, vy: 0, life: 1, owner: shooter, shooter };
  world.hostiles.push(missile as never);
  return missile;
}

/** A hero of `cls` wearing Peace's Slow Missiles when struck (or `gear`), one monster on the field, the proc cast. */
function peaceful(cls: ClassName = 'sorceress', passives: Record<string, number> = {}, gear: Record<string, number> = { [PEACE]: 100 }) {
  const on = dummy(120, 0);
  const world = castWorld(cls, [on]);
  world.player.gearSkills = gear;
  syncPassives(world.player, passives as never);
  rollProcs(world, 'struck', on);
  play(world, 1, passives);
  return { world, on };
}

describe("Slow Missiles from the hero's gear goes with the item, its curse stays on the monsters (HOR-8237)", () => {
  test("while Peace is worn, a monster's missiles fly at D2's third of their speed", () => {
    const { world, on } = peaceful();
    const m = fire(world, on);
    play(world, 0.1);
    expect(m.vx).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
  });

  test('taken off, her Slow Missiles goes with it', () => {
    const { world } = peaceful();
    world.player.gearSkills = undefined;
    play(world, 0.5);
    expect(world.player.gearPassives?.slowMissiles).toBeUndefined();
    expect(world.player.passiveLevels?.slowMissiles).toBeUndefined();
  });

  test('a monster on the field as it comes off keeps its missiles slowed to the end; one that comes after does not', () => {
    const { world, on } = peaceful();
    world.player.gearSkills = undefined;
    play(world, 0.5);
    const later = dummy(-120, 0);
    world.enemies.push(later);
    const cursed = fire(world, on);
    const free = fire(world, later);
    play(world, 0.1);
    expect(cursed.vx).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
    expect(free.vx).toBe(100);
    // Its D2 length from the proc's cast, 1.6 s ago.
    play(world, GEAR_PASSIVES.slowMissiles(5) - 2);
    const still = fire(world, on);
    play(world, 0.1);
    expect(still.vx).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
    play(world, 0.5);
    const after = fire(world, on);
    play(world, 0.1);
    expect(after.vx).toBe(100);
  });

  test("an Amazon's own Slow Missiles stays hers once Sanctuary is off: 20% at 2 on the monster that comes after", () => {
    const own = { slowMissiles: 2 };
    // Sanctuary's level 12 charges, 3 here: above her 2, so D2's third of their speed while it holds.
    const { world, on } = peaceful('amazon', own, { 'charge:slowMissiles:12': 60 });
    expect(gameLevel(12, 5)).toBe(3);
    world.player.gearSkills = undefined;
    play(world, 0.5, own);
    expect(world.player.passiveLevels?.slowMissiles).toBe(2);
    const later = dummy(-120, 0);
    world.enemies.push(later);
    const cursed = fire(world, on);
    const free = fire(world, later);
    play(world, 0.1, own);
    expect(cursed.vx).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
    expect(free.vx).toBeCloseTo(80, 6);
  });

  test('a monster that comes after Peace is put back on is slowed again', () => {
    const { world } = peaceful();
    world.player.gearSkills = undefined;
    play(world, 0.5);
    world.player.gearSkills = { [PEACE]: 100 };
    const later = dummy(-120, 0);
    world.enemies.push(later);
    rollProcs(world, 'struck', later);
    play(world, 0.2);
    const m = fire(world, later);
    play(world, 0.1);
    expect(m.vx).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
  });
});

describe("the mercenary's Slow Missiles on her is as it was (HOR-8237)", () => {
  const armor = (stat: StatId): Item => ({ id: 'b', base: 'Mage Plate', type: 'body', rarity: 'unique', name: 'Treachery', level: 50, mods: [{ stat, value: 100 }] });

  /** A Sorceress whose Rogue wears an armor of Slow Missiles at 18 when struck, the proc cast; her own gear `gear`. */
  function hired(gear?: Record<string, number>) {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('sorceress', [e], hero);
    world.player.gearSkills = gear;
    const merc = bringMerc(world, { type: 'rogue', name: 0, worn: { body: armor('proc:struck:slowMissiles:18' as StatId) }, onDeath: () => {} })!;
    // Up and fighting: his procs' classes run only while he stands (updateGearSkills).
    merc.body.standing = true;
    if (gear) rollProcs(world, 'struck', e);
    actAs(world, merc.player, () => {
      rollProcs(world, 'struck', e);
      castMercProcs(world);
    });
    play(world, 0.5);
    return { world, e };
  }

  test('his holds on her for its D2 length though her gear casts none', () => {
    const { world, e } = hired();
    play(world, 1);
    expect(world.player.passiveLevels?.slowMissiles).toBe(gameLevel(18, 5));
    const m = fire(world, e);
    play(world, 0.1);
    expect(m.vx).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
  });

  test('her Peace taken off leaves his', () => {
    const { world } = hired({ [PEACE]: 100 });
    world.player.gearSkills = undefined;
    play(world, 0.5);
    expect(world.player.passiveLevels?.slowMissiles).toBe(gameLevel(18, 5));
    const later = dummy(-120, 0);
    world.enemies.push(later);
    const m = fire(world, later);
    play(world, 0.1);
    expect(m.vx).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
  });
});
