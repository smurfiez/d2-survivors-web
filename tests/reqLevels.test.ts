import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { baseSkills, classPassives, kitFor, ROSTER, type Kit, type SkillId } from '../src/game/classes/index.ts';
import { SHARED_PASSIVE_IDS } from '../src/game/classes/kit.ts';
import { REQ_LEVELS } from '../src/game/classes/reqLevels.ts';
import { evolutionState, newBuild, openChest, PASSIVES, requiredLevel, rollChoices, usable, type Build, type Choice } from '../src/game/upgrades.ts';
import type { PassiveId, World } from '../src/game/types.ts';

const KITS = ROSTER.map((c) => kitFor(c.id)!);
const sorceress = kitFor('sorceress')!;

/** A build of `kit` at character `level`, holding these skills and passives at these levels. */
function build(kit: Kit, level: number, skills: Partial<Record<SkillId, number>> = {}, passives: Partial<Record<PassiveId, number>> = {}): Build {
  const held = Object.entries(skills) as [SkillId, number][];
  return { ...newBuild(kit), level, skills: held.map(([id, l]) => ({ id, level: l, cooldown: 0 })), passives };
}

/** Every skill and passive a level-up could offer now: the whole pool, not three cards of it. */
function offers(b: Build) {
  return rollChoices(b, 1000).filter((c): c is Extract<Choice, { type: 'skill' | 'passive' }> => c.type === 'skill' || c.type === 'passive');
}

/** The level `id` is offered at, or undefined if it isn't. */
const offered = (b: Build, id: SkillId | PassiveId) => offers(b).find((c) => c.id === id)?.level;

describe('REQ_LEVELS', () => {
  test('every skill and passive has one, and nothing else does', () => {
    const ids = [...Object.keys(SKILLS), ...Object.keys(PASSIVES)].sort();
    expect(Object.keys(REQ_LEVELS).sort()).toEqual(ids);
  });

  test("D2's tiers: 1, 6, 12, 18, 24 or 30", () => {
    for (const level of Object.values(REQ_LEVELS)) expect([1, 6, 12, 18, 24, 30]).toContain(level);
  });

  test('the shared passives are open from the start', () => {
    for (const id of SHARED_PASSIVE_IDS) expect(REQ_LEVELS[id]).toBe(1);
  });

  test('our own evolutions (no D2 skill) sit a tier above what they evolve from', () => {
    const ours: [SkillId, SkillId][] = [
      ['guidedArrow', 'seekerArrow'],
      ['doubleThrow', 'whirlingAxes'],
      ['zeal', 'fanaticZeal'],
      ['charge', 'holyCharge'],
      ['blessedHammer', 'hammerOfZakarum'],
      ['holyShield', 'exile'],
      ['vengeance', 'rusthandle'],
      ['smite', 'almaNegra'],
      ['sacrifice', 'bloodrise'],
    ];
    for (const [base, into] of ours) {
      expect(SKILLS[base].evolution?.into).toBe(into);
      // The next of D2's rows: 1 → 6, 12 → 18 and so on.
      const rows = [1, 6, 12, 18, 24, 30];
      expect(REQ_LEVELS[into]).toBe(rows[rows.indexOf(REQ_LEVELS[base]) + 1]);
    }
  });
});

describe('required levels', () => {
  test('nothing new is offered before its level, and everything open is', () => {
    for (const kit of KITS) {
      for (const level of [1, 5, 6, 12, 17, 18, 24, 30]) {
        const b = build(kit, level);
        const fresh = offers(b).filter((c) => c.level === 1);
        for (const c of fresh) expect(requiredLevel(b, c.id), `${kit.id} ${c.id} at ${level}`).toBeLessThanOrEqual(level);
        const open = [...baseSkills(kit), ...SHARED_PASSIVE_IDS, ...classPassives(kit)]
          // A Warlock's demon and blow passives wait on a skill they work with (needs, HOR-4429).
          .filter((id) => requiredLevel(b, id) <= level && usable(b, id));
        expect(fresh.map((c) => c.id).sort(), `${kit.id} at ${level}`).toEqual(open.sort());
      }
    }
  });

  test("the first card's exception opens from level 1, even where D2's opens later (HOR-420)", () => {
    const barbarian = kitFor('barbarian')!;
    const paladin = kitFor('paladin')!;
    expect(REQ_LEVELS.doubleSwing).toBe(6);
    expect(REQ_LEVELS.blessedHammer).toBe(18);
    expect(requiredLevel(newBuild(barbarian), 'doubleSwing')).toBe(1);
    expect(requiredLevel(newBuild(paladin), 'blessedHammer')).toBe(1);
    expect(offered(build(paladin, 2, { blessedHammer: 1 }), 'blessedHammer')).toBe(2);
    // Only theirs: every other skill at D2's.
    expect(requiredLevel(newBuild(barbarian), 'bash')).toBe(1);
    expect(requiredLevel(newBuild(paladin), 'zeal')).toBe(REQ_LEVELS.zeal);
    expect(requiredLevel(newBuild(kitFor('sorceress')!), 'blessedHammer')).toBe(18);
  });
});

describe('skill-level cap', () => {
  test('a skill goes no higher than character level - required level + 1', () => {
    // Fire Bolt opens at 1, Ice Blast at 6.
    expect(offered(build(sorceress, 3, { fireBolt: 3 }), 'fireBolt')).toBeUndefined();
    expect(offered(build(sorceress, 4, { fireBolt: 3 }), 'fireBolt')).toBe(4);
    expect(offered(build(sorceress, 6, { fireBolt: 1, iceBlast: 1 }), 'iceBlast')).toBeUndefined();
    expect(offered(build(sorceress, 7, { fireBolt: 1, iceBlast: 1 }), 'iceBlast')).toBe(2);
  });

  test("and never past the skill's own max", () => {
    expect(SKILLS.fireBolt.maxLevel).toBe(8);
    expect(offered(build(sorceress, 99, { fireBolt: 8 }), 'fireBolt')).toBeUndefined();
    expect(offered(build(sorceress, 99, { fireBolt: 7 }), 'fireBolt')).toBe(8);
  });

  test('passives the same way', () => {
    expect(offered(build(sorceress, 1, { fireBolt: 1 }, { vitality: 1 }), 'vitality')).toBeUndefined();
    expect(offered(build(sorceress, 2, { fireBolt: 1 }, { vitality: 1 }), 'vitality')).toBe(2);
    expect(offered(build(sorceress, 99, { fireBolt: 1 }, { vitality: 5 }), 'vitality')).toBeUndefined();
    // Fire Mastery opens at 30.
    expect(offered(build(sorceress, 29, { fireBolt: 1 }), 'fireMastery')).toBeUndefined();
    expect(offered(build(sorceress, 30, { fireBolt: 1 }), 'fireMastery')).toBe(1);
    expect(offered(build(sorceress, 30, { fireBolt: 1 }, { fireMastery: 1 }), 'fireMastery')).toBeUndefined();
    expect(offered(build(sorceress, 31, { fireBolt: 1 }, { fireMastery: 1 }), 'fireMastery')).toBe(2);
  });
});

describe('evolutions wait for their level', () => {
  const choice = (b: Build, id: SkillId | PassiveId) => offers(b).find((c) => c.id === id);

  test("an evolution opens at its own level or its catalyst's, whichever is later", () => {
    // Fire Bolt → Fire Ball (12) with Warmth (1).
    expect(evolutionState(build(sorceress, 8, { fireBolt: 7 }), 'fireBolt')).toMatchObject({ requiredLevel: 12, leveled: false });
    expect(evolutionState(build(sorceress, 12, { fireBolt: 7 }), 'fireBolt')).toMatchObject({ requiredLevel: 12, leveled: true });
    // Chain Lightning is level 18, but Energy Shield only opens at 24.
    expect(evolutionState(build(sorceress, 20, { chargedBolt: 7 }), 'chargedBolt')).toMatchObject({ requiredLevel: 24, leveled: false });
    expect(evolutionState(build(sorceress, 24, { chargedBolt: 7 }), 'chargedBolt')).toMatchObject({ requiredLevel: 24, leveled: true });
    expect(choice(build(sorceress, 24, { chargedBolt: 7 }), 'energyShield')).toMatchObject({ evolves: 'chargedBolt' });
  });

  test('a passive that evolves two skills names the one the build is on', () => {
    // The Assassin's Claw Mastery evolves Fists of Fire and Dragon Claw (which Dragon Talon evolves into).
    const assassin = kitFor('assassin')!;
    expect(choice(build(assassin, 12, { fistsOfFire: 1 }), 'clawMastery')).toMatchObject({ evolves: 'fistsOfFire' });
    expect(choice(build(assassin, 12, { dragonClaw: 1 }), 'clawMastery')).toMatchObject({ evolves: 'dragonClaw' });
    expect(choice(build(assassin, 12, { dragonTalon: 1 }), 'clawMastery')).toMatchObject({ evolves: 'dragonClaw' });
  });

  test("a chest evolves a maxed skill only once the character has the evolution's level, and the catalyst", () => {
    // Otherwise it levels what else it can (Warmth, Ice Bolt here), which touches only these.
    const world = () => ({ act: 0, gold: 0, player: { goldGain: 1, castSpeed: 1 } }) as unknown as World;
    const early = build(sorceress, 11, { fireBolt: 8 }, { warmth: 1 });
    expect(openChest(early, world(), false)[0].text).toBe('Warmth level 2');
    expect(early.skills[0].id).toBe('fireBolt');
    const noCatalyst = build(sorceress, 30, { fireBolt: 8, iceBolt: 1 });
    expect(openChest(noCatalyst, world(), false)[0].text).toBe('Ice Bolt level 2');
    expect(noCatalyst.skills[0].id).toBe('fireBolt');
    const ready = build(sorceress, 12, { fireBolt: 8 }, { warmth: 1 });
    expect(openChest(ready, world(), false)[0]).toEqual({ text: 'Fire Bolt evolved into Fire Ball!', rarity: 'unique' });
    expect(ready.skills[0]).toEqual({ id: 'fireBall', level: 1, cooldown: 0 });
  });
});
