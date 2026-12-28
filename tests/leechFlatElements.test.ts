// HOR-6279: each fire, cold or lightning charm lowered the life and mana a weapon blow steals. HOR-5391 dealt the
// blow with its physical part never below the blow without the elements (combat.ts floorScale), but leech still took
// the physical part at the elements' D2 shares of the whole hit (physicalShare), a share that shrank faster than the
// charms raised the blow. D2 leeches off the physical damage, which elements added on top never lower (SUnitDmg.cpp
// dwPhysDamage): a charm never lowers it.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { applyGear, gearTotals, type Item, type Mod } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { physicalShare } from '../src/game/combat.ts';
import { attackHit } from '../src/game/attack.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { Element } from '../src/game/types.ts';

const charm = (name: string, mods: Mod[]): Item => ({ id: name, base: 'Grand Charm', type: 'charm', rarity: 'magic', name, level: 50, mods });
/** A Grand Charm of each element (HOR-5391's), cold first: the ticket's numbers are with cold charms. */
const CHARMS: Item[] = [
  charm('Shivering Grand Charm', [{ stat: 'coldMinDamage', value: 10, length: 50 }, { stat: 'coldMaxDamage', value: 20 }]),
  charm('Shocking Grand Charm', [{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 74 }]),
  charm('Fiery Grand Charm', [{ stat: 'fireMinDamage', value: 16 }, { stat: 'fireMaxDamage', value: 30 }]),
];
/** The ticket's Faith on a Gorgon Crossbow: its base's Attack Damage, +330% Enhanced Damage and +120 fire. */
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
const BUILD = build({ guidedArrow: 8, strafe: 1, jab: 8 });

/** The life one hit of `id` steals on a dummy resisting `resists`, with `charms` in the Charms window. */
function stolenPerHit(charms: Item[], id: SkillId, resists: Partial<Record<Element, number>> = {}) {
  const p = newPlayer('amazon', {} as HeroView);
  applyGear(p, gearTotals({ weapon: FAITH }, charms), 1);
  Object.assign(strikeStats(p), { crit: 0, deadly: 0, lifeLeech: 10 });
  p.maxLife = 1e12;
  p.life = 0;
  // Within Jab's reach; an arrow's flies to it as to one farther off. A monster that gives up its life to leech.
  const target = Object.assign(dummy(30, 0), { resists }) as Dummy;
  target.type = { ...target.type, drain: 100 };
  castOnce(castWorld('amazon', [target], p), BUILD, id);
  expect(target.hits.length, id).toBeGreaterThan(0);
  return p.life / target.hits.length;
}

describe('flat-element charms never lower what a weapon blow steals (HOR-6279)', () => {
  test.each(['guidedArrow', 'strafe', 'jab'] as SkillId[])('%s: each charm more steals no less life', (id) => {
    for (const resists of [{}, { fire: 50, cold: 50, lightning: 50 }]) {
      for (let n = 0; n < CHARMS.length; n++) {
        const before = stolenPerHit(CHARMS.slice(0, n), id, resists);
        const after = stolenPerHit(CHARMS.slice(0, n + 1), id, resists);
        expect(after, `${id}, ${JSON.stringify(resists)}, charm ${n + 1}`).toBeGreaterThanOrEqual(before * (1 - 1e-9));
      }
    }
  });
});

/**
 * The physical damage one weapon blow of the basic attack steals off, before the steal's own rate: its hit times the
 * share leech takes (combat.ts physicalShare), on a monster resisting `resists`. The attack keeps today's blow for every
 * class (attack.ts attackHit), as a Necromancer's and a Sorceress's weapon skills do: D2's recipe (HOR-6337) is the
 * other five classes' skills only.
 */
function leechBase(cls: ClassName, charms: Item[], resists: Partial<Record<Element, number>> = {}) {
  const p = newPlayer(cls, {} as HeroView);
  applyGear(p, gearTotals({ weapon: FAITH }, charms), 1);
  const world = { ...castWorld(cls, [], p), source: 'attack', element: 'physical' as Element };
  const target = Object.assign(dummy(30, 0), { resists }) as Dummy;
  return attackHit(world) * physicalShare(world, target);
}

describe("the basic attack's blow, on the classes D2's recipe doesn't cover (HOR-6279)", () => {
  test.each(['necromancer', 'sorceress', 'amazon'] as ClassName[])('%s: each charm more leaves no less to steal off', (cls) => {
    for (const resists of [{}, { fire: 50, cold: 50, lightning: 50 }, { physical: 50 }]) {
      for (let n = 0; n < CHARMS.length; n++) {
        const before = leechBase(cls, CHARMS.slice(0, n), resists);
        const after = leechBase(cls, CHARMS.slice(0, n + 1), resists);
        expect(after, `${cls}, ${JSON.stringify(resists)}, charm ${n + 1}`).toBeGreaterThanOrEqual(before * (1 - 1e-9));
      }
    }
  });
});
