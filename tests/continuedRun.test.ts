// A run continued past Baal (HOR-375): +2 skill and +2 passive slots a difficulty (6/6, 8/8, 10/10), the new ones
// offered at once as cards of new skills or new passives, and the HUD's and the cards' counts by them. A fresh run on
// Nightmare or Hell starts with its difficulty's (HOR-467).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { MAX_RUN_SLOTS, MAX_SKILLS, SLOTS_PER_DIFFICULTY } from '../src/game/config.ts';
import { DIFFICULTIES, nextDifficulty } from '../src/game/difficulty.ts';
import { leavingAct } from '../tools/harness/driver.ts';
import type { PassiveId, SkillId } from '../src/game/types.ts';
import { buildComplete, describeChoice, difficultySlots, gainDifficultySlots, newBuild, offerStatus, passiveSlots, rollChoices, skillSlots, type Build } from '../src/game/upgrades.ts';

const sorceress = kitFor('sorceress')!;

function build(level: number, skills: Partial<Record<SkillId, number>>, passives: Partial<Record<PassiveId, number>> = {}, slots?: number): Build {
  return {
    ...newBuild(sorceress),
    level,
    skills: Object.entries(skills).map(([id, l]) => ({ id: id as SkillId, level: l!, cooldown: 0 })),
    passives,
    ...(slots !== undefined && { slots }),
  };
}

const MAXED_PASSIVES: Partial<Record<PassiveId, number>> = { vitality: 5, fcr: 5, frw: 5, replenish: 5, telekinesis: 5, warmth: 5 };
const MAXED_SKILLS: Partial<Record<SkillId, number>> = { fireBall: 1, iceBolt: 8, chargedBolt: 8, nova: 8, blaze: 8, teleport: 8 };

describe('slots by difficulty', () => {
  test('6/6 on Normal, two more of each a difficulty: 8/8 on Nightmare, 10/10 on Hell', () => {
    expect([MAX_SKILLS, SLOTS_PER_DIFFICULTY, MAX_RUN_SLOTS]).toEqual([6, 2, 10]);
    expect(DIFFICULTIES.map((_, i) => MAX_SKILLS + i * SLOTS_PER_DIFFICULTY)).toEqual([6, 8, 10]);
    expect([nextDifficulty('normal'), nextDifficulty('nightmare'), nextDifficulty('hell')]).toEqual(['nightmare', 'hell', null]);
    const fresh = newBuild(sorceress);
    expect([skillSlots(fresh), passiveSlots(fresh)]).toEqual([6, 6]);
  });

  test('a fresh run starts with its difficulty\'s: 6/6 on Normal, 8/8 on Nightmare, 10/10 in Hell (HOR-467)', () => {
    expect(DIFFICULTIES.map(difficultySlots)).toEqual([6, 8, 10]);
    const [normal, nightmare, hell] = DIFFICULTIES.map((d) => newBuild(sorceress, d));
    expect([skillSlots(normal), passiveSlots(normal)]).toEqual([6, 6]);
    expect([skillSlots(nightmare), passiveSlots(nightmare)]).toEqual([8, 8]);
    expect([skillSlots(hell), passiveSlots(hell)]).toEqual([10, 10]);
    // The slot row and the character screen (offerStatus), and the cards, count them from the first level-up.
    expect(offerStatus(nightmare, []).slots).toEqual({ skills: 8, passives: 8 });
    expect(offerStatus(hell, []).slots).toEqual({ skills: 10, passives: 10 });
    expect(describeChoice({ type: 'skill', id: 'hydra', level: 1 }, nightmare).subtitle).toBe(`New skill ${nightmare.skills.length + 1}/8`);
    expect(describeChoice({ type: 'skill', id: 'hydra', level: 1 }, hell).subtitle).toBe(`New skill ${hell.skills.length + 1}/10`);
    expect(describeChoice({ type: 'passive', id: 'coldMastery' as PassiveId, level: 1 }, hell).subtitle).toBe('New passive 1/10');
  });

  test('a continued run gains two of each a difficulty, to the same counts however it began', () => {
    const fromNormal = newBuild(sorceress);
    gainDifficultySlots(fromNormal, 'nightmare');
    expect([skillSlots(fromNormal), passiveSlots(fromNormal)]).toEqual([8, 8]);
    gainDifficultySlots(fromNormal, 'hell');
    expect([skillSlots(fromNormal), passiveSlots(fromNormal)]).toEqual([10, 10]);
    const fromNightmare = newBuild(sorceress, 'nightmare');
    gainDifficultySlots(fromNightmare, 'hell');
    expect([skillSlots(fromNightmare), passiveSlots(fromNightmare)]).toEqual([10, 10]);
    // A kept hero re-drafted in Nightmare's slots (HOR-2066) holds them already as she goes on past Normal's Baal.
    const redrafted = newBuild(sorceress, 'nightmare');
    gainDifficultySlots(redrafted, 'nightmare');
    expect([skillSlots(redrafted), passiveSlots(redrafted)]).toEqual([8, 8]);
    expect(MAX_RUN_SLOTS).toBe(difficultySlots('hell'));
  });

  test('a full Normal build is no longer complete with two more slots of each, and the cards count them', () => {
    const normal = build(60, MAXED_SKILLS, MAXED_PASSIVES);
    expect(buildComplete(normal)).toBe(true);
    const nightmare = { ...normal, slots: 8 };
    expect(buildComplete(nightmare)).toBe(false);
    expect(offerStatus(nightmare, []).slots).toEqual({ skills: 8, passives: 8 });
    expect(describeChoice({ type: 'skill', id: 'hydra', level: 1 }, nightmare).subtitle).toBe('New skill 7/8');
    expect(describeChoice({ type: 'passive', id: 'coldMastery' as PassiveId, level: 1 }, nightmare).subtitle).toBe('New passive 7/8');
  });

  test("the new slots' cards are new skills, then new passives, as far as the pool has them", () => {
    const nightmare = build(60, MAXED_SKILLS, MAXED_PASSIVES, 8);
    for (let i = 0; i < 20; i++) {
      for (const c of rollChoices(nightmare, 3, 'skill')) expect(c.type === 'skill' && c.level === 1, JSON.stringify(c)).toBe(true);
      for (const c of rollChoices(nightmare, 3, 'passive')) expect(c.type === 'passive' && c.level === 1, JSON.stringify(c)).toBe(true);
    }
    // With no room of that kind left, an ordinary level-up's cards.
    const full = build(60, MAXED_SKILLS, MAXED_PASSIVES);
    expect(rollChoices(full, 3, 'skill').some((c) => c.type === 'skill' && c.level === 1)).toBe(false);
  });
});

describe('the harness', () => {
  test('--to-act stops through an act portal only, not into the farm and back nor past Baal', () => {
    expect(leavingAct('travel', 0, 1)).toBe(true);
    expect(leavingAct('travel', 0, 1, 'act')).toBe(true);
    for (const to of ['farm', 'back', 'difficulty']) expect(leavingAct('travel', 0, 1, to)).toBe(false);
  });
});
