// HOR-8120 and HOR-8231, beta players' reports.
//
// HOR-8120: Plague's "20% Chance to cast level 12 Lower Resist when struck" gives the hero Lower Resist for D2's 42 s
// (gearHooks.ts GEAR_PASSIVES), every monster's resistances lowered, and it stayed its whole 42 s after Plague came
// off, a bonus on the hero the item no longer gave. D2's Lower Resist is a curse on monsters: it goes nowhere with the
// item, but nothing of it is the hero's. Here the bonus goes with the item, and the monsters on the field as it comes
// off keep the curse to its end (Enemy.lowered.resist), as D2's cursed ones do. A buff the gear cast on the hero (Fade)
// still runs out on its own clock, as a D2 buff does.
//
// HOR-8231: D2R's Cure (runes.txt Runeword178, tools/d2r-runewords.ts) is level 1 Cleansing when equipped, and D2's
// Cleansing (skills.txt aurastat1 item_poisonlengthresist, 100-dm34 of Param3 30 to Param4 90; D2MOO SkillPal.cpp
// SKILLS_AuraCallback_BasicAura) cuts what's left of the hero's poison and of each curable curse to that share every
// aura period (perdelay 50 frames, 2 s): 61% at level 1. Ours only wore poison and chill off 30% faster, curses not at
// all. A freeze or a chill is neither, in D2 as here. And a Cold Enchanted elite's death nova chills by D2's missile
// length at half its level (combat.ts enchantedChill): a Terror tier's level (85 + the tier) took it past anything D2
// has, 112 s at tier 133 before her resistance, 112 s with Marrowwalk's Half Freeze Duration at none. It stops at
// Hell's deepest unique's now.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { enchantedChill, resistance } from '../src/game/combat.ts';
import { GEAR_PASSIVES, rollProcs } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { lowerResistD2 } from '../src/game/classes/necromancer.ts';
import { runTimers } from '../src/game/effects.ts';
import { afflict, cursePlayer, freezePlayer, updatePlayerAfflictions } from '../src/game/playerAfflictions.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;

/** Runs the gear's skills and the hero's states for `seconds`, as the run's frames do (Game.ts). */
function run(world: World, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    world.time += DT;
    runTimers(world);
    updateGearSkills(world, DT);
    syncPassives(world.player, {});
    updatePlayerAfflictions(world, DT);
  }
}

describe("a Lower Resist proc's bonus goes with the item, its curse stays on the monsters (HOR-8120)", () => {
  /** A Sorceress wearing Plague's Lower Resist when struck, one monster on the field, the proc cast. */
  function plagued() {
    const on = dummy(120, 0);
    const world = castWorld('sorceress', [on]);
    world.player.gearSkills = { 'proc:struck:lowerResist:12': 100 };
    syncPassives(world.player, {});
    rollProcs(world, 'struck', on);
    run(world, 1);
    return { world, on };
  }

  test("while Plague is worn, her Lower Resist is D2's level 12 on every monster", () => {
    const { world, on } = plagued();
    expect(world.player.lowerResist).toBe(lowerResistD2(12));
    expect(resistance(world, on, 'fire')).toBe(-lowerResistD2(12));
  });

  test('taken off, her Lower Resist goes with it', () => {
    const { world } = plagued();
    world.player.gearSkills = undefined;
    run(world, 0.5);
    expect(world.player.lowerResist ?? 0).toBe(0);
  });

  test('a monster on the field as it comes off stays cursed to the end of its 42 s; one that comes after is not', () => {
    const { world, on } = plagued();
    world.player.gearSkills = undefined;
    run(world, 0.5);
    const later = dummy(-120, 0);
    world.enemies.push(later);
    expect(resistance(world, on, 'fire')).toBe(-lowerResistD2(12));
    expect(resistance(world, on, 'poison')).toBe(-lowerResistD2(12));
    expect(resistance(world, later, 'fire')).toBe(0);
    // Its 42 s from the proc's cast, a second before it came off.
    run(world, GEAR_PASSIVES.lowerResist(12) - 2);
    expect(resistance(world, on, 'fire')).toBe(-lowerResistD2(12));
    run(world, 1);
    expect(resistance(world, on, 'fire')).toBe(0);
  });

  test('swapped for another item with the same proc, it holds', () => {
    const { world } = plagued();
    world.player.gearSkills = { 'proc:struck:lowerResist:12': 20 };
    run(world, 0.5);
    expect(world.player.lowerResist).toBe(lowerResistD2(12));
  });

  test("a buff the gear cast on her (Fade) still runs out on its own clock, the item off, as D2's", () => {
    const world = castWorld('barbarian', []);
    world.player.gearSkills = { 'proc:struck:fade:8': 100 };
    rollProcs(world, 'struck');
    run(world, 0.5);
    world.player.gearSkills = undefined;
    run(world, 1);
    expect(world.player.passiveLevels?.fade).toBeGreaterThan(0);
  });
});

describe("Cure's Cleansing is D2's: poison and curses cut to 61% every 2 s (HOR-8231)", () => {
  /** A Barbarian wearing an item's level 1 Cleansing (Cure's), poisoned and amplified. */
  function cured(aura: Record<string, number> = { 'aura:cleansing': 1 }) {
    const world = castWorld('barbarian', []);
    world.player.gearSkills = aura;
    syncPassives(world.player, {});
    run(world, DT);
    world.afflictions.poison = { dps: 1, left: 20 };
    cursePlayer(world, 'amplify');
    return world;
  }

  test('curses on her run out sooner with it than without', () => {
    const bare = cured({});
    const world = cured();
    run(world, 2.5);
    run(bare, 2.5);
    expect(bare.afflictions.amplify).toBeCloseTo(6 - 2.5, 1);
    // D2's: what's left at the aura's tick cut to 61%, then on.
    expect(world.afflictions.amplify).toBeLessThan(bare.afflictions.amplify * 0.75);
    expect(world.afflictions.amplify).toBeGreaterThan(0);
  });

  test('Decrepify too', () => {
    const world = cured();
    cursePlayer(world, 'decrepify');
    run(world, 4.5);
    expect(world.afflictions.decrepify).toBe(0);
  });

  test("poison is cut to 61% at each of the aura's ticks", () => {
    const bare = cured({});
    const world = cured();
    run(world, 4.5);
    run(bare, 4.5);
    expect(bare.afflictions.poison.left).toBeCloseTo(20 - 4.5, 1);
    expect(world.afflictions.poison.left).toBeLessThan(bare.afflictions.poison.left * 0.61 * 0.61 + 0.5);
  });

  test("a freeze is neither poison nor a curse: on her it's a chill (HOR-8238), and wears off as any chill does", () => {
    const frozen = cured();
    const chilled = cured();
    freezePlayer(frozen, 6);
    afflict(chilled, { type: 'cold', damage: 0, duration: 6 });
    run(frozen, 2.5);
    run(chilled, 2.5);
    expect(frozen.afflictions.frozen).toBe(0);
    expect(frozen.afflictions.chill).toBeGreaterThan(0);
    expect(frozen.afflictions.chill).toBeCloseTo(chilled.afflictions.chill, 5);
  });
});

describe("a Cold Enchanted death nova's chill on the hero stops at D2's levels (HOR-8231)", () => {
  const elite = (level: number) => ({ enchanted: { level, point: 1, life: 1 } });

  test("a level 84 Hell unique's chills for D2's 44 s, as before", () => {
    expect(enchantedChill(elite(84))).toBe(44);
  });

  test("a Terror tier's unique past Hell's deepest chills no longer than Hell's deepest unique's (level 88)", () => {
    const deepest = enchantedChill(elite(88));
    expect(deepest).toBe(46);
    // Tier 133: monster level 85 + 133, a unique's 3 more.
    expect(enchantedChill(elite(221))).toBe(deepest);
  });

  /** A hero on Hell, no cold resistance, hit by a Terror tier 133 unique's nova; `gear` her items' freeze lines. */
  function chilledBy(gear: { halfFreeze?: number; cannotBeFrozen?: boolean }) {
    const world = castWorld('sorceress', []);
    world.difficulty = 'hell';
    Object.assign(world.player, gear);
    afflict(world, { type: 'cold', damage: 0, duration: enchantedChill(elite(221)) });
    return world.afflictions.chill;
  }

  test("Hell's penalty doubles it with none of her own (D2's resistance on the cold length), and Half Freeze Duration halves it", () => {
    expect(chilledBy({})).toBe(92);
    expect(chilledBy({ halfFreeze: 1 })).toBe(46);
  });

  test('Cannot Be Frozen keeps it off her (HOR-1239)', () => {
    expect(chilledBy({ cannotBeFrozen: true })).toBe(0);
  });
});
