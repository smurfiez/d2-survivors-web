// HOR-3566: gear's poison is D2's, a poison over its length on the monster a weapon blow hits (strikes.ts strike), its
// dose in this game's monster life (LIFE_PER_HP times D2's points). It doesn't stack, so a charm's poison deals its
// dose a length on one monster at most, whatever the skill's hit rate. It was the blow's flat damage (HOR-164): one
// "+50 Poison Damage over 4 Seconds" charm raised every blow's Attack Damage, a Strafe's hundreds a second.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, type Dummy } from './castWorld.ts';
import { updateAfflictions } from '../src/game/afflictions.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { meterLines } from '../src/game/damageMeter.ts';
import { nameLine } from '../src/game/damageLines.ts';
import { applyGear, baseList, gearTotals, weaponElements, type EquipSlot, type Item, type Mod } from '../src/game/items.ts';
import { strike } from '../src/game/strikes.ts';
import type { World } from '../src/game/types.ts';

const pois = (value: number, length: number): Mod[] => [
  { stat: 'poisonMinDamage', value, length },
  { stat: 'poisonMaxDamage', value },
];
/** magicprefix.txt group 140's small charms: Envenomed 128 a frame for 100 frames (+50 over 4 s), Pestilent 299 for 150. */
const charm = (name: string, value: number, length: number): Item => ({ id: name, base: 'Small Charm', type: 'charm', rarity: 'magic', name, level: 39, mods: pois(value, length) });
const ENVENOMED = charm('Envenomed Small Charm', 128, 100);
const PESTILENT = charm('Pestilent Small Charm', 299, 150);
const sword = (): Item => {
  const { type } = baseList().find((b) => b.name === 'Long Sword')!;
  return { id: 'sword', base: 'Long Sword', type, rarity: 'normal', name: 'Long Sword', level: 30, mods: [] };
};

/** A Paladin's run with `charms` in the Charms window and a Long Sword in hand, and a monster of plenty of life. */
function run(charms: Item[], equipped: Partial<Record<EquipSlot, Item>> = { weapon: sword() }) {
  const target = dummy(100, 0);
  const world = castWorld('paladin', [target]);
  applyGear(world.player, gearTotals(equipped, charms), 1);
  world.source = 'zeal';
  return { world, target };
}

const taken = (e: Dummy) => e.hits.reduce((sum, h) => sum + h, 0);

/** The life `target` loses over `seconds` to weapon blows of no damage, `rate` a second, poison's ticks every frame. */
function poisonedBy(world: World, target: Dummy, rate: number, seconds: number, element: 'physical' | 'fire' = 'physical') {
  const dt = 1 / 25;
  let next = 0;
  for (let t = 0; t < seconds; t += dt) {
    for (; next <= t; next += 1 / rate) {
      world.element = element;
      strike(world, target, 0);
    }
    world.time += dt;
    updateAfflictions(world, dt);
  }
  return taken(target);
}

describe("gear's poison (HOR-3566)", () => {
  test('a +50 charm deals its 50 points over 4 seconds a monster, in its life, however many blows land', () => {
    // 50 points over 4 seconds: 12.5 D2 points a second, LIFE_PER_HP (4) times that here.
    const most = (50 * LIFE_PER_HP) / 4;
    for (const rate of [1, 5, 20, 100, 400]) {
      const { world, target } = run([ENVENOMED]);
      expect(world.player.gearPoison).toEqual({ dose: 50, seconds: 4 });
      const lost = poisonedBy(world, target, rate, 8);
      // Eight seconds of it at most, a second's worth at least while the blows keep it on.
      expect(lost, `${rate} blows a second`).toBeLessThanOrEqual(most * 8 + 1e-6);
      expect(lost, `${rate} blows a second`).toBeGreaterThan(most * 7.9);
    }
  });

  test("three charms' poisons add up to one dose, as D2 adds them (poisonOf), never three on each blow", () => {
    const { world, target } = run([PESTILENT, PESTILENT, PESTILENT]);
    // 3 × 299 a frame for 150 frames: 525.9 points over 6 seconds.
    const dose = (3 * 299 * 150) / 256;
    expect(world.player.gearPoison!.dose).toBeCloseTo(dose, 6);
    expect(poisonedBy(world, target, 300, 6)).toBeLessThanOrEqual((dose * LIFE_PER_HP) + 1e-6);
  });

  test("it isn't the blow's damage: no flat damage, no Attack Damage, no share of the blow's elements", () => {
    const none = gearTotals({ weapon: sword() });
    const with3 = gearTotals({ weapon: sword() }, [PESTILENT, PESTILENT, PESTILENT]);
    expect(with3.flatDamage).toBe(none.flatDamage);
    expect(with3.attackDamage).toBeCloseTo(none.attackDamage, 10);
    expect(weaponElements(with3)).toBeNull();
    // A weapon's own poison as a charm's: a Pestilent Long Sword's (470 a frame for 150) is a poison too.
    const pestilent = { ...sword(), rarity: 'magic' as const, name: 'Pestilent Long Sword', mods: pois(470, 150) };
    expect(gearTotals({ weapon: pestilent }).attackDamage).toBeCloseTo(none.attackDamage, 10);
    expect(weaponElements(gearTotals({ weapon: pestilent }))).toBeNull();
  });

  test("a spell's hit leaves none, nor does gear without poison", () => {
    const { world, target } = run([ENVENOMED]);
    expect(poisonedBy(world, target, 20, 2, 'fire')).toBe(0);
    const plain = run([]);
    expect(plain.world.player.gearPoison).toBeUndefined();
    expect(poisonedBy(plain.world, plain.target, 20, 2)).toBe(0);
  });

  test("the meter counts it on its own line, as Poison Damage", () => {
    const { world, target } = run([ENVENOMED]);
    poisonedBy(world, target, 10, 2);
    const lines = meterLines(world.meter, world.time);
    expect(lines.map((l) => l.key)).toEqual(['poison (gear)']);
    expect(nameLine(lines[0].key).name).toBe('Poison Damage');
  });
});
