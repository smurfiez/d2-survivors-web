// HOR-352: the level-up screen says what each card is and, when it offers attributes, why. A player late in a run saw
// only Energy, Dexterity and Vitality and couldn't tell whether the build was done or waiting on something.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { PassiveId, SkillId } from '../src/game/types.ts';
import { catalystOf, describeChoice, newBuild, offerStatus, waitingOn, waitingWordings, type Build, type Choice } from '../src/game/upgrades.ts';

const sorceress = kitFor('sorceress')!;

function build(level: number, skills: Partial<Record<SkillId, number>>, passives: Partial<Record<PassiveId, number>> = {}): Build {
  return {
    ...newBuild(sorceress),
    level,
    skills: Object.entries(skills).map(([id, l]) => ({ id: id as SkillId, level: l!, cooldown: 0 })),
    passives,
  };
}

const MAXED_PASSIVES: Partial<Record<PassiveId, number>> = { vitality: 5, fcr: 5, frw: 5, replenish: 5, telekinesis: 5, warmth: 5 };
/** The report's build: every slot full, the level 12 skills held to level 4 by character level 15 (HOR-119). */
const waiting = build(15, { fireBolt: 8, iceBolt: 8, chargedBolt: 8, nova: 4, blaze: 4, lightning: 4 }, MAXED_PASSIVES);
const complete = build(40, { fireBall: 1, iceBolt: 8, chargedBolt: 8, nova: 8, blaze: 8, teleport: 8 }, MAXED_PASSIVES);
const sinks: Choice[] = [
  { type: 'attribute', attribute: 'energy', points: 5 },
  { type: 'tree', tree: 3, name: 'Cold Spells', level: 1, icon: 'iceBolt' },
];

describe('a card says what it is', () => {
  const b = build(9, { fireBolt: 3, iceBolt: 1, staticField: 2 }, { vitality: 1 });
  const subtitle = (choice: Choice) => describeChoice(choice, b).subtitle;

  test('a new skill or passive, with the slot it takes', () => {
    expect(subtitle({ type: 'skill', id: 'chargedBolt', level: 1 })).toBe('New skill 4/6');
    expect(subtitle({ type: 'passive', id: 'fcr', level: 1 })).toBe('New passive 2/6');
  });

  test('a level, from the one held to the one picked, and the last one as the max', () => {
    expect(subtitle({ type: 'skill', id: 'fireBolt', level: 4 })).toBe('Level 3 to 4');
    expect(subtitle({ type: 'skill', id: 'fireBolt', level: 8 })).toBe('Level 7 to 8 (max)');
    expect(subtitle({ type: 'passive', id: 'vitality', level: 2 })).toBe('Level 1 to 2');
    expect(describeChoice({ type: 'skill', id: 'fireBolt', level: 4 }, b).brief).toBe('Level 4');
  });

  test('a respec, what it replaces and what carries over, with no comma for the font to make a full stop of', () => {
    const late = build(20, { chargedBolt: 8 });
    const banked = describeChoice({ type: 'respec', id: 'teleport', replaces: 'chargedBolt', level: 3, banked: 5 }, late);
    expect([banked.subtitle, banked.hint]).toEqual(['Replaces Charged Bolt', 'Level 3 now and 8 at level 25']);
    expect(describeChoice({ type: 'respec', id: 'teleport', replaces: 'chargedBolt', level: 3, banked: 0 }, late).hint).toBe('Keeps level 3');
  });

  test('a full build pick as before', () => {
    expect(subtitle(sinks[0])).toBe('+5 points');
    expect(subtitle(sinks[1])).toBe('1 of 3');
  });
});

describe('why the offer is attributes', () => {
  test("the report's build waits on the character's level: the soonest held skill's next level", () => {
    expect(waitingOn(waiting)).toEqual({ id: 'nova', kind: 'skill', learn: false, at: 16 });
    expect(offerStatus(waiting, sinks).why).toEqual([
      'Nova: next level at character level 16',
      'Nova: next level at level 16',
      'Next skill at character level 16',
    ]);
  });

  test('a late skill a full build can respec into, once nothing held waits', () => {
    const b = build(17, { fireBolt: 8, iceBolt: 8, chargedBolt: 8, frostNova: 8, staticField: 8, iceBlast: 8 }, MAXED_PASSIVES);
    expect(waitingOn(b)).toEqual({ id: 'teleport', kind: 'skill', learn: true, at: 18 });
    expect(waitingWordings(waitingOn(b))[0]).toBe('Teleport: learned at character level 18');
    // Banished, it waits on nothing: Hydra has no early Fire skill to take the place of (Fire Bolt's catalyst is held).
    b.banished.add('skill:teleport');
    expect(waitingOn(b)).toBeNull();
    expect(waitingWordings(null)).toEqual([]);
  });

  test('a passive a free slot waits on: the last slot is kept for a catalyst (HOR-153)', () => {
    const b = build(1, { fireBolt: 1 });
    // Fire Bolt's next level comes first, at level 2.
    expect(waitingOn(b)).toEqual({ id: 'fireBolt', kind: 'skill', learn: false, at: 2 });
    const full = build(17, { fireBolt: 8, iceBolt: 8, chargedBolt: 8, frostNova: 8, staticField: 8, iceBlast: 8 }, { vitality: 5, fcr: 5, frw: 5, replenish: 5, telekinesis: 5 });
    full.banished.add('skill:teleport');
    // Charged Bolt's catalyst, before Enchant at 18: the one free slot waits on the catalysts the skills held need.
    expect(waitingOn(full)).toEqual({ id: 'energyShield', kind: 'passive', learn: true, at: 24 });
    expect(waitingWordings(waitingOn(full))[0]).toBe('Energy Shield: learned at character level 24');
  });

  test('a complete build says so, and only an offer of attributes or trees says why at all', () => {
    expect(offerStatus(complete, sinks)).toEqual({
      skills: ['fireBall', 'iceBolt', 'chargedBolt', 'nova', 'blaze', 'teleport'],
      // HOR-354: only Blaze's catalyst (Faster Run/Walk) is held; the others can't be taken now, so they show none.
      catalysts: [null, null, null, null, { id: 'frw', held: true }, null],
      rested: [false, false, false, false, false, false],
      passives: ['vitality', 'fcr', 'frw', 'replenish', 'telekinesis', 'warmth'],
      complete: true,
      slots: { skills: 6, passives: 6 },
      why: ['Build complete'],
    });
    const early = build(3, { fireBolt: 2 });
    const status = offerStatus(early, [{ type: 'skill', id: 'fireBolt', level: 3 }]);
    expect([status.skills, status.passives, status.complete, status.why]).toEqual([['fireBolt'], [], false, []]);
  });
});

describe("HOR-354: a held skill's catalyst, a badge on its slot", () => {
  test('dark while missing, lit once held, none for a skill with no evolution ahead', () => {
    const b = build(12, { fireBolt: 7, iceBolt: 3, teleport: 1 }, { warmth: 2, vitality: 1 });
    expect(catalystOf(b, 'fireBolt')).toEqual({ id: 'warmth', held: true });
    expect(catalystOf(b, 'iceBolt')).toEqual({ id: 'coldMastery', held: false });
    expect(catalystOf(b, 'teleport')).toBeNull();
    expect(offerStatus(b, []).catalysts).toEqual([{ id: 'warmth', held: true }, { id: 'coldMastery', held: false }, null]);
  });

  test('a missing one stops showing once every passive slot is taken by others', () => {
    const full = build(15, { fireBolt: 8, iceBolt: 8 }, MAXED_PASSIVES);
    expect(catalystOf(full, 'fireBolt')).toEqual({ id: 'warmth', held: true });
    expect(catalystOf(full, 'iceBolt')).toBeNull();
  });
});
