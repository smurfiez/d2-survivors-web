// HOR-4502: flat fire, cold and lightning lowered a high-crit melee hero's damage, on the card and in real hits. They
// raise a blow's Attack Damage only through the square root (items.ts flatAttackDamage), yet took their D2 share of the
// whole hit off what a crit doubles (strikes.ts critPart). D2 adds them on top of the physical hit, so a crit always
// doubles at least the blow's physical part without them (Player.weaponPhysical); their shares still split the hit for
// resistances (combat.ts), so a physical immune takes no less.
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { attackPower, type Caster } from '../src/game/combat.ts';
import { applyGear, gearTotals, makeUnique, uniqueList, type EquipSlot, type Item, type Mod } from '../src/game/items.ts';
import { CRIT_MULTIPLIER } from '../src/game/skillDamage.ts';
import { critPart, strike, strikeStats } from '../src/game/strikes.ts';

const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 99, 99);
const charm = (name: string, mods: Mod[]): Item => ({ id: name, base: 'Grand Charm', type: 'charm', rarity: 'magic', name, level: 50, mods });
/** Three Grand Charms of flat elements, as the reporter's three "Adds X-Y ... Damage" charms. */
const ELEMENTS: Item[] = [
  charm('Fiery Grand Charm', [{ stat: 'fireMinDamage', value: 16 }, { stat: 'fireMaxDamage', value: 30 }]),
  charm('Shivering Grand Charm', [{ stat: 'coldMinDamage', value: 10, length: 50 }, { stat: 'coldMaxDamage', value: 20 }]),
  charm('Shocking Grand Charm', [{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 74 }]),
];

/** A Barbarian with `worn` on and `charms` in the Charms window, mid-Frenzy, critting at `crit`. */
function hero(worn: Partial<Record<EquipSlot, Item>>, charms: Item[], crit: number) {
  const w = castWorld('barbarian');
  applyGear(w.player, gearTotals(worn, charms), 1);
  w.source = 'frenzy';
  w.element = 'physical';
  const power = attackPower({ player: w.player, synergy: 1, source: 'frenzy' } as Caster, 'physical');
  Object.assign(strikeStats(w.player), { crit, deadly: 0 });
  return { w, power };
}

/** A Frenzy blow's average damage with `charms` at `crit`: its power, its physical part doubled on a crit. */
function average(worn: Partial<Record<EquipSlot, Item>>, charms: Item[], crit: number) {
  const { w, power } = hero(worn, charms, crit);
  return power * (1 + crit * critPart(w) * (CRIT_MULTIPLIER - 1));
}

const REPORTER = { weapon: unique("Arioc's Needle"), gloves: unique('Steelrend'), body: unique("Arkaine's Valor") };

describe('flat elements never lower a crit build (HOR-4502)', () => {
  test("the reporter's Arioc's Needle Barbarian deals more with the three charms in, at every crit chance", () => {
    for (const crit of [0, 0.25, 0.5, 0.75, 0.95, 1]) {
      expect(average(REPORTER, ELEMENTS, crit), `crit ${crit}`).toBeGreaterThan(average(REPORTER, [], crit));
    }
  });

  test('each charm alone, and one more on top of others, adds damage on every weapon in reach', () => {
    const weapons = ["Arioc's Needle", 'The Grandfather', 'Lightsabre', 'Bloodletter', 'Gull', "Buriza-Do Kyanon"].map(unique);
    for (const weapon of weapons) {
      for (const crit of [0.5, 1]) {
        for (let n = 0; n < ELEMENTS.length; n++) {
          const before = average({ weapon }, ELEMENTS.slice(0, n), crit);
          const after = average({ weapon }, ELEMENTS.slice(0, n + 1), crit);
          expect(after, `${weapon.name}, crit ${crit}, charm ${n + 1}`).toBeGreaterThanOrEqual(before);
        }
      }
    }
  });

  test('a crit doubles at least the physical blow the elements came on top of, in a real strike', () => {
    const dealt = (charms: Item[]) => {
      const { w, power } = hero(REPORTER, charms, 1);
      const e = castWorld('barbarian').enemies[0] as ReturnType<typeof castWorld>['enemies'][0] & { hits: number[] };
      strike(w, e, 100 * power);
      return e.hits.reduce((sum, h) => sum + h, 0);
    };
    expect(dealt(ELEMENTS)).toBeGreaterThan(dealt([]));
  });

  test("the elements' shares still split the hit for resistances, as before", () => {
    const { w } = hero(REPORTER, ELEMENTS, 1);
    const shares = Object.values(w.player.weaponElements ?? {}).reduce((sum, v) => sum + v!, 0);
    expect(shares).toBeGreaterThan(0.05);
    // What a crit doubles is more than the shares leave: the physical blow without them.
    expect(critPart(w)).toBeGreaterThan(1 - shares);
    expect(critPart(w)).toBeCloseTo(w.player.weaponPhysical!, 9);
  });

  test('with no elements, a crit doubles the whole blow, as before', () => {
    const { w } = hero(REPORTER, [], 1);
    expect(w.player.weaponPhysical).toBeUndefined();
    expect(critPart(w)).toBe(1);
  });
});
