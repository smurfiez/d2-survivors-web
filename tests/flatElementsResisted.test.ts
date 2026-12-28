// HOR-5391: flat fire, cold and lightning charms lowered a bow Amazon's damage on monsters that resist the elements (the
// training ground's Hell Bovine: 50% to each, none to the physical), after HOR-4502's fix. Gear's elements split a
// weapon blow at their D2 shares of the whole hit, yet raise it only through Attack Damage's square root, so a charm
// took more off the blow's physical part than it added; and a crit's extra, the physical part doubled, was resisted at
// the hit's shares. D2 adds elements on top of the physical hit and doubles the physical alone. Now the physical part
// is never less than the blow without the elements (combat.ts floorScale) and a crit's extra is physical (critShare),
// wherever the monster takes more that way; a physical immune takes no less of the elements than before.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { applyGear, gearTotals, makeUnique, uniqueList, type Item, type Mod } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { blowElements } from '../src/game/combat.ts';
import { buildDamage, totalDamage } from '../src/game/skillDamage.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { Element } from '../src/game/types.ts';

const charm = (name: string, mods: Mod[]): Item => ({ id: name, base: 'Grand Charm', type: 'charm', rarity: 'magic', name, level: 50, mods });
/** A Grand Charm of each element, as the reporters' "Adds X-Y ... Damage" charms, cold and lightning first (HOR-5594). */
const CHARMS: Item[] = [
  charm('Shivering Grand Charm', [{ stat: 'coldMinDamage', value: 10, length: 50 }, { stat: 'coldMaxDamage', value: 20 }]),
  charm('Shocking Grand Charm', [{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 74 }]),
  charm('Fiery Grand Charm', [{ stat: 'fireMinDamage', value: 16 }, { stat: 'fireMaxDamage', value: 30 }]),
];
/** The reporter's Faith on a Gorgon Crossbow: its base's Attack Damage, +330% Enhanced Damage and +120 fire. */
const FAITH: Item = {
  id: 'faith',
  base: 'Gorgon Crossbow',
  type: 'weapon',
  rarity: 'unique',
  name: 'Faith',
  level: 99,
  mods: [
    { stat: 'attackDamage', value: 45, implicit: true },
    { stat: 'enhancedDamage', value: 330 },
    { stat: 'fireMinDamage', value: 120 },
    { stat: 'fireMaxDamage', value: 120 },
  ],
};
const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 99, 99);
const BUILD = build({ guidedArrow: 8, fireArrow: 8, explodingArrow: 8, coldArrow: 8, strafe: 1, jab: 8 });
/** The training ground's Hell Bovine (trainingGround.ts DUMMY_KINDS): 50% to the elements, 33% to poison. */
const BOVINE: Partial<Record<Element, number>> = { fire: 50, cold: 50, lightning: 50, poison: 33, magic: 0, physical: 0 };

/** A high-Dexterity Amazon with `weapon` on and `charms` in the Charms window, critting at `crit`. */
function amazon(weapon: Item, charms: Item[], crit: number) {
  const p = newPlayer('amazon', {} as HeroView);
  applyGear(p, gearTotals({ weapon }, charms), 1);
  p.dexDamage = (p.dexDamage ?? 0) + 6;
  Object.assign(strikeStats(p), { crit, deadly: 0 });
  return p;
}

/** One cast's damage a hit on a dummy resisting `resists`. */
function hit(weapon: Item, charms: Item[], crit: number, id: SkillId, resists: Partial<Record<Element, number>>) {
  // Within Jab's reach; an arrow's flies to it as to one farther off.
  const target = Object.assign(dummy(30, 0), { resists }) as Dummy;
  castOnce(castWorld('amazon', [target], amazon(weapon, charms, crit)), BUILD, id);
  expect(target.hits.length, id).toBeGreaterThan(0);
  return target.hits.reduce((sum, h) => sum + h, 0) / target.hits.length;
}

// First in the file, before any Fire Arrow or Cold Arrow is cast (combat.ts splitHits is the module's).
describe("Fire Arrow's and Cold Arrow's hovers (HOR-5391)", () => {
  test('count crits on the bow shot alone before their first cast as after it', () => {
    const shown = () => buildDamage(amazon(FAITH, [], 1), BUILD).filter((s) => s.id === 'fireArrow' || s.id === 'coldArrow');
    const before = shown().map((s) => s.perSecond);
    castOnce(castWorld('amazon', [dummy(120, 0)], amazon(FAITH, [], 1)), BUILD, 'fireArrow');
    castOnce(castWorld('amazon', [dummy(120, 0)], amazon(FAITH, [], 1)), BUILD, 'coldArrow');
    expect(shown().map((s) => s.perSecond)).toEqual(before);
  });
});

describe('flat elements never lower a weapon blow on a monster resisting them (HOR-5391)', () => {
  const bows: [string, Item, SkillId[]][] = [
    ['Faith', FAITH, ['guidedArrow', 'strafe']],
    ['Buriza-Do Kyanon', unique('Buriza-Do Kyanon'), ['guidedArrow', 'strafe']],
    ['Eaglehorn', unique('Eaglehorn'), ['guidedArrow', 'strafe']],
    ["Titan's Revenge", unique("Titan's Revenge"), ['jab']],
  ];

  test.each(bows)("each charm more raises a hit on the training ground's Hell Bovine, %s, crit or not", (_, weapon, skills) => {
    for (const id of skills) {
      for (const crit of [0, 1]) {
        for (let n = 0; n < CHARMS.length; n++) {
          const before = hit(weapon, CHARMS.slice(0, n), crit, id, BOVINE);
          const after = hit(weapon, CHARMS.slice(0, n + 1), crit, id, BOVINE);
          expect(after, `${id}, crit ${crit}, charm ${n + 1}`).toBeGreaterThan(before);
        }
      }
    }
  });

  test('and on monsters resisting one element far more, or immune to it', () => {
    for (const resists of [{ cold: 100 }, { lightning: 100 }, { fire: 75, cold: 75, lightning: 75 }] as Partial<Record<Element, number>>[]) {
      for (const crit of [0, 1]) {
        const none = hit(FAITH, [], crit, 'strafe', resists);
        const three = hit(FAITH, CHARMS, crit, 'strafe', resists);
        expect(three, `${JSON.stringify(resists)}, crit ${crit}`).toBeGreaterThanOrEqual(none);
      }
    }
  });

  test('a physical immune takes the elements at their D2 shares, as before, and a crit adds none of its physical', () => {
    const immune = { physical: 100, fire: 0, cold: 0, lightning: 0 };
    const shown = buildDamage(amazon(FAITH, CHARMS, 0), BUILD).find((s) => s.id === 'guidedArrow')!;
    // Under D2's recipe (HOR-6337) the elements are their shares of the shot's blow before it, beside its physical hit:
    // the hit's own split by element (combat.ts blowElements), as the shot's blow noted it (a screen puts its own notes
    // back once read, combat.ts shownHits, HOR-7457).
    const shooter = amazon(FAITH, CHARMS, 0);
    const target = Object.assign(dummy(30, 0), { resists: immune }) as Dummy;
    castOnce(castWorld('amazon', [target], shooter), BUILD, 'guidedArrow');
    const shares = Object.values(blowElements({ player: shooter, source: 'guidedArrow' }) ?? {}).reduce((sum, v) => sum + v!, 0);
    const dealt = target.hits.reduce((sum, h) => sum + h, 0) / target.hits.length;
    expect(dealt).toBeCloseTo(((shown.min + shown.max) / 2) * shares, 3);
    // And more with each charm.
    expect(hit(FAITH, CHARMS, 0, 'guidedArrow', immune)).toBeGreaterThan(hit(FAITH, CHARMS.slice(0, 2), 0, 'guidedArrow', immune));
  });

  test('on a monster that resists nothing, the hit is what the hover shows, as before', () => {
    const shown = buildDamage(amazon(FAITH, CHARMS, 0), BUILD).find((s) => s.id === 'guidedArrow')!;
    expect(hit(FAITH, CHARMS, 0, 'guidedArrow', {})).toBeCloseTo((shown.min + shown.max) / 2, 3);
  });
});

describe("the character screen's damage with flat-element charms (HOR-5391)", () => {
  test('the Damage card and every skill hover rise with each charm, crit or not', () => {
    for (const weapon of [FAITH, unique('Eaglehorn')]) {
      for (const crit of [0, 0.5, 1]) {
        for (let n = 0; n < CHARMS.length; n++) {
          const before = buildDamage(amazon(weapon, CHARMS.slice(0, n), crit), BUILD);
          const after = buildDamage(amazon(weapon, CHARMS.slice(0, n + 1), crit), BUILD);
          expect(totalDamage(after), `${weapon.name}, crit ${crit}, charm ${n + 1}`).toBeGreaterThan(totalDamage(before));
          for (const s of after) {
            const was = before.find((b) => b.id === s.id)!;
            expect(s.perSecond!, `${s.id}, ${weapon.name}, crit ${crit}, charm ${n + 1}`).toBeGreaterThan(was.perSecond!);
          }
        }
      }
    }
  });
});
