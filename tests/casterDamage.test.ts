// HOR-4195: the Sorceress's, the Necromancer's, the Druid's and the Assassin's skill damage. Their spells, traps and
// summons grow 4 of D2's levels a gear level of +skills (d2Damage.ts CASTER_GEAR_D2_LEVELS), the Paladin's and the
// Barbarian's 2.5 as before; the skills that fell behind their class's main skill deal a pace past D2's (Lightning, Chain
// Lightning, Fury, Blade Fury and Blade Shield, Phoenix Strike), for the four classes alone, so an item's cast for
// another class deals as before; Frozen Orb recharges in D2's 25 frames; and Frozen Orb, Bone Spear and Bone Spirit
// count their synergies' sources as D2's points. None of it reaches the Paladin, the Barbarian or the Amazon.
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { ALL_SKILLS as SKILLS } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { CASTER_GEAR_D2_LEVELS, casterPace, d2GearGrowth, GEAR_CASTERS, GEAR_D2_LEVELS, gearD2Levels } from '../src/game/classes/d2Damage.ts';
import { BLIZZARD_DELAY, CHAIN_LIGHTNING, CHAIN_PACE, FROZEN_ORB_DELAY, LIGHTNING_PACE, lightningDamage } from '../src/game/classes/sorceress.ts';
import { FURY_PACE } from '../src/game/classes/druid.ts';
import { BLADE_PACE, PHOENIX_METEOR, PHOENIX_PACE } from '../src/game/classes/assassin.ts';
import { softScale, synergyBonus } from '../src/game/skills.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const FOUR: ClassName[] = ['sorceress', 'necromancer', 'druid', 'assassin'];

/** What `id` deals a hit at its card's top, cast by `cls`'s hero, over her power for its element. */
function hitOf(id: keyof typeof SKILLS, cls: ClassName) {
  const def = SKILLS[id];
  const player = castWorld('sorceress').player;
  // The Sorceress's own hero as the other class, so only the class differs, not her masteries or her gear: one weapon
  // for all, as a weapon skill strikes with it under D2's recipe (HOR-6337) and each class starts with its own.
  const blow = { average: 0, flat: 0, physical: 0, elements: {}, attackDamage: 0, elementDamage: 0, d2: { physical: 10, offED: 0 } };
  const caster = { player: { ...player, cls, blow }, synergy: 1 };
  return def.damage!(caster, def.evolved ? 1 : def.maxLevel).min;
}

describe("the four casters' gear levels (HOR-4195)", () => {
  test('a gear level of +skills is 4 of D2s for the Sorceress, the Necromancer, the Druid, the Assassin and the Paladin (HOR-8669), 2.5 for the rest', () => {
    expect(CASTER_GEAR_D2_LEVELS).toBe(4);
    expect([...GEAR_CASTERS].sort()).toEqual([...FOUR].sort());
    for (const cls of CLASSES) expect(gearD2Levels(cls), cls).toBe(FOUR.includes(cls) || cls === 'paladin' ? CASTER_GEAR_D2_LEVELS : GEAR_D2_LEVELS);
  });

  test("a Sorceress's Meteor grows along D2's curve 4 levels a gear level; the same Meteor cast for a Barbarian, 2.5", () => {
    const sorceress = castWorld('sorceress').player;
    for (const bonus of [3, 12]) {
      expect(softScale(sorceress, SKILLS.meteor, 1, bonus, 'meteor')).toBeCloseTo(d2GearGrowth('meteor', true, 1, 1, bonus, 4));
      expect(softScale({ ...sorceress, cls: 'barbarian' }, SKILLS.meteor, 1, bonus, 'meteor')).toBeCloseTo(d2GearGrowth('meteor', true, 1, 1, bonus, 2.5));
    }
  });

  test("the Paladin's spells grow as a caster's (HOR-8669): Fist of the Heavens, Holy Bolt and Blessed Hammer as a Sorceress's cast of them, past an Amazon's", () => {
    for (const id of ['fistOfTheHeavens', 'holyBolt', 'blessedHammer'] as const) {
      const def = SKILLS[id];
      const player = castWorld('paladin').player;
      const level = def.evolved ? 1 : def.maxLevel;
      const as = (who: ClassName) => softScale({ ...player, cls: who }, def, level, 12, id);
      expect(as('paladin'), id).toBe(as('sorceress'));
      expect(as('paladin'), id).toBeGreaterThan(as('amazon'));
    }
  });

  test("the Barbarian's spells grow as an Amazon's cast of them would, slower than a caster's: War Cry", () => {
    const def = SKILLS.warCry;
    const player = castWorld('barbarian').player;
    const as = (who: ClassName) => softScale({ ...player, cls: who }, def, def.maxLevel, 12, 'warCry');
    expect(as('barbarian')).toBe(as('amazon'));
    expect(as('sorceress')).toBeGreaterThan(as('barbarian'));
  });
});

describe('the skills that fell behind (HOR-4195)', () => {
  test('each deals its pace past D2s for the four classes, and as before for the Paladin, the Barbarian and the Amazon', () => {
    for (const cls of CLASSES) {
      const four = FOUR.includes(cls);
      expect(casterPace({ cls }, 1.5), cls).toBe(four ? 1.5 : 1);
      expect(hitOf('lightning', cls) / lightningDamage(8), cls).toBeCloseTo(four ? LIGHTNING_PACE : 1);
      expect(hitOf('chainLightning', cls) / CHAIN_LIGHTNING, cls).toBeCloseTo(four ? LIGHTNING_PACE * CHAIN_PACE : 1);
    }
    expect(hitOf('fury', 'druid') / hitOf('fury', 'paladin')).toBeCloseTo(FURY_PACE);
    expect(hitOf('bladeFury', 'assassin') / hitOf('bladeFury', 'amazon')).toBeCloseTo(BLADE_PACE);
    expect(hitOf('bladeShield', 'assassin') / hitOf('bladeShield', 'amazon')).toBeCloseTo(BLADE_PACE);
    for (const pace of [LIGHTNING_PACE, CHAIN_PACE, FURY_PACE, BLADE_PACE, PHOENIX_PACE]) expect(pace).toBeGreaterThan(1);
  });

  test("Phoenix Strike's blow and charges deal half again D2's for the Assassin (HOR-3525), and its card says so", () => {
    expect(PHOENIX_PACE).toBe(1.5);
    expect(hitOf('royalStrike', 'assassin') / hitOf('royalStrike', 'paladin')).toBeCloseTo(PHOENIX_PACE);
    expect(SKILLS.royalStrike.describe(1)).toContain(`Claws with your weapon, letting go a meteor (${Math.round(PHOENIX_METEOR * PHOENIX_PACE)})`);
  });

  test("Frozen Orb recharges in D2's 25 frames, where Blizzard keeps its 45", () => {
    expect(FROZEN_ORB_DELAY).toBeCloseTo(1);
    expect(BLIZZARD_DELAY).toBeCloseTo(1.8);
    expect(SKILLS.frozenOrb.cooldown(1)).toBe(FROZEN_ORB_DELAY);
  });

  test("Bone Spirit takes D2's 20 points of an evolved Bone Spear and 2.5 a level of Teeth, at the synergies' half of D2's 6% a point", () => {
    const learned = { skills: [{ id: 'boneSpirit' as const, level: 1 }], passives: {} };
    // Bone Spear and Teeth evolved into it, so each counts at its max: Bone Spear's one level 60% (it was 3%), Teeth's 8
    // levels 8% each (7.5 rounded; they were 3%).
    expect(synergyBonus('boneSpirit', learned)).toBeCloseTo(0.6 + 0.64);
  });
});
