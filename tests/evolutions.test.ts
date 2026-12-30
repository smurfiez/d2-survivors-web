// How evolutions read where the player decides (HOR-167): a skill's card and hover say what its evolution still waits
// for, a catalyst's card what it evolves and what else is missing, and a ready one says so, as openChest will act on it.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, ROSTER, type Kit, type SkillId } from '../src/game/classes/index.ts';
import { REQ_LEVELS } from '../src/game/classes/reqLevels.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import {
  catalystLine,
  describeChoice,
  evolutionLine,
  evolutionState,
  evolutionText,
  newBuild,
  openChest,
  rollChoices,
  type Build,
  type Choice,
  type EvolutionLine,
} from '../src/game/upgrades.ts';

const assassin = kitFor('assassin')!;
const sorceress = kitFor('sorceress')!;
const paladin = kitFor('paladin')!;

/** A build of `kit` at character `level`, holding these skills and passives at these levels. */
function build(kit: Kit, level: number, skills: Partial<Record<SkillId, number>> = {}, passives: Partial<Record<PassiveId, number>> = {}): Build {
  const held = Object.entries(skills) as [SkillId, number][];
  return { ...newBuild(kit), level, skills: held.map(([id, l]) => ({ id, level: l, cooldown: 0 })), passives };
}

/** The line's needs as text, each marked met (+) or missing (-). */
const needs = (line: EvolutionLine | undefined) => line?.needs.map((need) => `${need.met ? '+' : '-'}${need.text}`);

/** The card a level-up would offer for `id` now, from the whole pool. */
function card(b: Build, id: SkillId | PassiveId) {
  const choice = rollChoices(b, 1000).find((c): c is Extract<Choice, { type: 'skill' | 'passive' }> => (c.type === 'skill' || c.type === 'passive') && c.id === id);
  return choice && describeChoice(choice, b);
}

describe('evolutionState', () => {
  test('ready is what a chest evolves on: every base skill of every class, at its max with its catalyst and level', () => {
    const world = { gold: 0, player: { goldGain: 1 } } as unknown as World;
    for (const { id: cls } of ROSTER) {
      const kit = kitFor(cls);
      if (!kit) continue;
      for (const id of Object.keys(kit.skills) as SkillId[]) {
        const evolution = SKILLS[id].evolution;
        if (!evolution) continue;
        const max = SKILLS[id].maxLevel;
        const passive = evolution.passive as PassiveId;
        const level = Math.max(REQ_LEVELS[evolution.into], REQ_LEVELS[passive]);
        expect(evolutionState(build(kit, level, { [id]: max }, { [passive]: 1 }), id)?.ready, id).toBe(true);
        if (max > 1) expect(evolutionState(build(kit, level, { [id]: max - 1 }, { [passive]: 1 }), id)?.ready, id).toBe(false);
        expect(evolutionState(build(kit, level, { [id]: max }), id)?.ready, id).toBe(false);
        if (level > 1) expect(evolutionState(build(kit, level - 1, { [id]: max }, { [passive]: 1 }), id)?.ready, id).toBe(false);

        const ready = build(kit, level, { [id]: max }, { [passive]: 1 });
        expect(openChest(ready, world, false)[0].text, id).toBe(`${SKILLS[id].name} evolved into ${SKILLS[evolution.into].name}!`);
      }
    }
  });

  test('a card counts its own pick: the level it brings, or the catalyst it is', () => {
    const b = build(assassin, 24, { chargedBoltSentry: 7 });
    expect(evolutionState(b, 'chargedBoltSentry')?.ready).toBe(false);
    expect(evolutionState(b, 'chargedBoltSentry', { level: 8 })).toMatchObject({ level: 8, catalyst: false, ready: false });
    expect(evolutionState(b, 'chargedBoltSentry', { level: 8, catalyst: true })?.ready).toBe(true);
  });
});

describe("a skill's line", () => {
  test('names the evolution, then each need, met or missing', () => {
    // Charged Bolt Sentry → Lightning Sentry (24) with Faster Cast Rate.
    const line = card(build(assassin, 20, { chargedBoltSentry: 3 }), 'chargedBoltSentry')?.evolution;
    expect(line?.head).toBe('Evolves into Lightning Sentry:');
    expect(needs(line)).toEqual(['-max 4/8', '-Faster Cast Rate', '-from level 24']);
    expect(evolutionText(line!)).toBe('Evolves into Lightning Sentry: max 4/8, Faster Cast Rate, from level 24');
    // Zeal → Passion (Fanatic Zeal, 18) with Might.
    expect(needs(card(build(paladin, 18, { zeal: 6 }, { might: 2 }), 'zeal')?.evolution)).toEqual(['-max 7/8', '+Might', '+from level 18']);
  });

  test('the pick that completes it says a chest evolves it', () => {
    const line = card(build(assassin, 24, { chargedBoltSentry: 7 }, { fcr: 1 }), 'chargedBoltSentry')?.evolution;
    expect(line).toEqual({ head: 'A chest now evolves it into Lightning Sentry', needs: [], ready: true, into: 'lightningSentry' });
  });

  test("an evolution's own has no max to wait on: it has one level", () => {
    // Fire Ball → Meteor (24) with Enchant (18).
    const state = evolutionState(build(sorceress, 20, { fireBall: 1 }), 'fireBall')!;
    expect(evolutionText(evolutionLine(state))).toBe('Evolves into Meteor: Enchant, from level 24');
  });

  test('a skill without an evolution has none', () => {
    expect(card(build(sorceress, 30, { fireBolt: 1 }), 'hydra')?.evolution).toBeUndefined();
  });
});

describe("a catalyst's line", () => {
  test('names the skill it evolves and only what is still missing', () => {
    // Energy Shield opens at 24, after Chain Lightning (18).
    const shield = card(build(sorceress, 24, { chargedBolt: 5 }), 'energyShield')?.evolution;
    expect(evolutionText(shield!)).toBe('Evolves Charged Bolt into Chain Lightning, also needs: max 5/8');
    expect(needs(shield)).toEqual(['-max 5/8']);
    // Might, with Zeal not held and Passion still ahead.
    const might = card(build(paladin, 12, { blessedHammer: 1 }), 'might')?.evolution;
    expect(evolutionText(might!)).toBe('Evolves Zeal into Passion, also needs: max 0/8, from level 18');
  });

  test('the catalyst that completes it says a chest evolves the skill', () => {
    const line = card(build(assassin, 24, { chargedBoltSentry: 8 }), 'fcr')?.evolution;
    expect(line).toEqual({ head: 'A chest now evolves Charged Bolt Sentry into Lightning Sentry', needs: [], ready: true, into: 'lightningSentry' });
    expect(catalystLine(evolutionState(build(assassin, 24, { chargedBoltSentry: 8 }), 'chargedBoltSentry', { catalyst: true })!)).toEqual(line);
  });

  test('none once the build holds what it evolves into', () => {
    // Warmth turns Fire Bolt into Fire Ball, which the build already has.
    expect(card(build(sorceress, 12, { fireBall: 1 }), 'warmth')?.evolution).toBeUndefined();
    expect(card(build(sorceress, 12, { fireBolt: 1 }), 'warmth')?.evolution).toBeDefined();
  });
});

describe('a respec card', () => {
  test('words its banked levels short', () => {
    const b = build(sorceress, 30, { fireBolt: 8, inferno: 8 });
    const view = describeChoice({ type: 'respec', id: 'hydra', replaces: 'inferno', level: 1, banked: 7 }, b);
    expect(view.subtitle).toBe('Replaces Inferno');
    // No comma: D2's font16 draws one as a full stop (HOR-352).
    expect(view.hint).toBe(`Level 1 now and 8 at level ${REQ_LEVELS.hydra + 7}`);
    expect(describeChoice({ type: 'respec', id: 'hydra', replaces: 'inferno', level: 8, banked: 0 }, b).hint).toBe('Keeps level 8');
  });
});
