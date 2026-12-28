// Energy Shield by D2 1.14's skills.txt (HOR-2255): it takes D2's share of every hit (calc1 min(edmn, 95): 20, then 5,
// 2, 1, 1 and 1 more a level) from her mana instead of her life, at calc2's price (Param5 32 less Telekinesis's hard
// points, in sixteenths of a mana a D2 point), and lets hits through once her mana is spent, until it refills as D2's
// does (the whole pool in 120 seconds, faster by Warmth and gear's Regenerate Mana, and refilled by gear's Mana Stolen
// Per Hit and Mana After Each Kill, HOR-4932). It used to take 36% off every hit at level 5 with no mana
// behind it (HOR-745's dm 0 → 43). A hit costs it SHIELD_HIT_MOST at most (HOR-4164).
import { describe, expect, test } from 'vitest';
import { ENERGY_DAMAGE } from '../src/game/config.ts';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { castWorld } from './castWorld.ts';
import { takeHit } from '../src/game/combat.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { maxMana } from '../src/game/mana.ts';
import { gainMana, manaFuel } from '../src/game/overdrive.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { sorceress } from '../src/game/classes/sorceress.ts';
import { energyShieldCost, energyShieldShare, SHIELD_HIT_MOST, shieldHitMost, shieldMana } from '../src/game/classes/sorceress.ts';
import type { PassiveId } from '../src/game/classes/index.ts';

/** A Sorceress of `level` with `passives`, at full life, in a world of her own. */
function sorceressWith(passives: Partial<Record<PassiveId, number>>, level = 30) {
  const world = castWorld('sorceress', []);
  const p = world.player;
  p.level = level;
  p.maxLife = p.life = 1000;
  syncPassives(p, passives);
  return world;
}

describe("Energy Shield takes D2's share of a hit from her mana (HOR-2255)", () => {
  test("its share is skills.txt's at the D2 level: 35% at 1, 75% at 5, never past 95%", () => {
    // d2Level(l, 5) is 4 a level: edmn 20 + 5·3 at 4, + 5·4 + 2·8 + 1·4 at 20.
    expect(energyShieldShare(1)).toBeCloseTo(0.35, 10);
    expect(energyShieldShare(5)).toBeCloseTo(0.75, 10);
    expect(energyShieldShare(20)).toBeCloseTo(0.95, 10);
    // calc2: 2 mana a D2 point with no Telekinesis, 0.75 with its 20.
    expect(energyShieldCost(0)).toBe(2);
    expect(energyShieldCost(20)).toBe(0.75);
  });

  test('a hit at level 5 leaves her a quarter of it, and the rest costs her D2 mana at its price', () => {
    const world = sorceressWith({ energyShield: 5 });
    takeHit(world, 100, false, null);
    expect(world.player.life).toBeCloseTo(1000 - 25, 6);
    // 75 of her life is 75 / LIFE_SCALE D2 points, at 2 mana each.
    expect(world.shield!.max).toBe(shieldMana(world.player));
    expect(world.shield!.max - world.shield!.mana).toBeCloseTo((75 / LIFE_SCALE) * 2, 6);
  });

  test('once her mana is spent the hits go through whole, and Telekinesis makes it last longer', () => {
    const world = sorceressWith({ energyShield: 5 });
    world.shield = { mana: 10, max: shieldMana(world.player) };
    takeHit(world, 100, false, null);
    // 10 mana pays for 10 of her life (a D2 point is LIFE_SCALE of hers, at 2 mana).
    expect(world.player.life).toBeCloseTo(1000 - 90, 6);
    takeHit(world, 100, false, null);
    expect(world.player.life).toBeCloseTo(1000 - 190, 6);
    const kinetic = sorceressWith({ energyShield: 5, telekinesis: 5 });
    kinetic.shield = { mana: 10, max: shieldMana(kinetic.player) };
    takeHit(kinetic, 100, false, null);
    // Telekinesis's 5 are D2's 20: 0.75 mana a D2 point, so 10 mana pays for 26.7 of her life.
    expect(kinetic.player.life).toBeCloseTo(1000 - (100 - (10 / 0.75) * LIFE_SCALE), 6);
  });

  test('it refills as D2 mana does: the whole pool in 120 seconds, Warmth faster', () => {
    const world = sorceressWith({ energyShield: 5 });
    const max = shieldMana(world.player);
    world.shield = { mana: 0, max };
    sorceress.update!(world, 60);
    expect(world.shield.mana).toBeCloseTo(max / 2, 6);
    const warm = sorceressWith({ energyShield: 5, warmth: 5 });
    warm.shield = { mana: 0, max };
    sorceress.update!(warm, 10);
    // Warmth at 5 is D2's 20: +258% mana recovery.
    expect(warm.shield.mana).toBeCloseTo((max / 120) * 3.58 * 10, 6);
  });

  test("her gear's Regenerate Mana speeds its refill beside Warmth, as D2's add up (HOR-4932)", () => {
    const world = sorceressWith({ energyShield: 5, warmth: 5 });
    const max = shieldMana(world.player);
    world.shield = { mana: 0, max };
    world.player.manaFuel = { regen: 50, leech: 0, afterKill: 0 };
    sorceress.update!(world, 10);
    // Warmth's +258% and the gear's +50%.
    expect(world.shield.mana).toBeCloseTo((max / 120) * 4.08 * 10, 6);
  });

  test("her gear's Mana Stolen Per Hit and Mana After Each Kill refill it, up to its maximum (HOR-4932)", () => {
    const world = sorceressWith({ energyShield: 5 });
    world.shield = { mana: 100, max: 300 };
    // No pool, or no gear's mana: nothing to refill from.
    expect(manaFuel(world)).toBeUndefined();
    world.player.manaFuel = { regen: 0, leech: 6, afterKill: 5 };
    expect(manaFuel(world)).toMatchObject({ leech: 6, afterKill: 5 });
    gainMana(world, manaFuel(world)!.afterKill, 'kills');
    expect(world.shield.mana).toBe(105);
    gainMana(world, 1000, 'leech');
    expect(world.shield.mana).toBe(300);
    // A mercenary's blows and kills (world.player is him while he acts) refill nothing: he has no manaFuel.
    const merc = sorceressWith({});
    merc.shield = { mana: 0, max: 300 };
    merc.player.hireling = 'rogue' as never;
    expect(manaFuel(merc)).toBeUndefined();
  });

  test("its mana is D2's from her level and Energy, as the globe's maxMana counts it without gear", () => {
    const world = sorceressWith({}, 50);
    expect(shieldMana(world.player)).toBe(maxMana('sorceress', 50, 35));
    // Player.energyDamage counts a point of Energy as ENERGY_DAMAGE.
    world.player.energyDamage = 50 * ENERGY_DAMAGE.sorceress;
    expect(shieldMana(world.player)).toBe(maxMana('sorceress', 50, 85));
  });

  test("in a run it spends all her D2 mana, the globe's, gear's lines in (HOR-2962), as D2's shield does", () => {
    const world = sorceressWith({ energyShield: 5 }, 50);
    const own = shieldMana(world.player);
    // A Harlequin Crest's mana a level and a Stone of Jordan's 20%, as the globe counts them (Game keeps manaMax).
    world.player.manaMax = maxMana('sorceress', 50, 35, { mana: 75, percent: 20 });
    expect(shieldMana(world.player)).toBe(world.player.manaMax);
    expect(shieldMana(world.player)).toBeGreaterThan(own * 1.5);
    // 75% of a 200 hit is 150 of her life, 150 D2 mana: more than her own 133, inside the globe's 234.
    expect(own).toBeLessThan(150);
    expect(SHIELD_HIT_MOST).toBeGreaterThan(150);
    takeHit(world, 200, false, null);
    expect(world.shield!.max).toBe(world.player.manaMax);
    expect(world.player.life).toBeCloseTo(1000 - 50, 6);
  });

  test(`no hit costs it more than ${SHIELD_HIT_MOST} mana, Telekinesis's less, so it holds its share of big hits for as many as her mana pays for (HOR-4164)`, () => {
    const world = sorceressWith({ energyShield: 5 });
    world.player.maxLife = world.player.life = 4000;
    world.shield = { mana: 1000, max: 1000 };
    // A Terror hit of 2,000: D2's price would be 1,500 mana; it costs SHIELD_HIT_MOST, and takes its 75% all the same.
    expect(1500).toBeGreaterThan(SHIELD_HIT_MOST);
    takeHit(world, 2000, false, null);
    expect(world.player.life).toBeCloseTo(4000 - 500, 6);
    expect(world.shield.mana).toBeCloseTo(1000 - SHIELD_HIT_MOST, 6);
    // Until the pool is spent: then the rest of a hit goes through.
    world.shield.mana = SHIELD_HIT_MOST / 2;
    world.player.life = 4000;
    takeHit(world, 2000, false, null);
    expect(world.shield.mana).toBeCloseTo(0, 6);
    expect(world.player.life).toBeCloseTo(4000 - 500 - 750, 6);
    // A small hit still costs D2's price: 75 of her life, 75 mana.
    world.shield.mana = 1000;
    takeHit(world, 100, false, null);
    expect(world.shield.mana).toBeCloseTo(1000 - 75, 6);
    // Telekinesis's 20 cut the most as they cut the price: 0.375 of it.
    expect(shieldHitMost(20)).toBeCloseTo(SHIELD_HIT_MOST * 0.375, 10);
    const kinetic = sorceressWith({ energyShield: 5, telekinesis: 5 });
    kinetic.shield = { mana: 1000, max: 1000 };
    takeHit(kinetic, 2000, false, null);
    expect(kinetic.shield.mana).toBeCloseTo(1000 - SHIELD_HIT_MOST * 0.375, 6);
  });

  test('without it, nothing is taken from a hit', () => {
    const world = sorceressWith({});
    takeHit(world, 100, false, null);
    expect(world.player.life).toBeCloseTo(900, 6);
    expect(world.shield).toBeUndefined();
  });
});
