// HOR-2862: the character screen's Damage and each skill's hover follow the option turned on for the skill (HOR-2581)
// as combat deals it: a player saw the shown damage stay put as they turned one on. One test for each kind of effect,
// the shown hit and damage a second against what the same option deals in a cast.
import { afterEach, describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, measure, SKILLS, type Dummy } from './castWorld.ts';
import { pieces, shownDamage } from '../src/game/skillDamage.ts';
import { defineMods, SKILL_MODS, type ModOption } from '../src/game/skillMods.ts';
import { updateSkills } from '../src/game/skills.ts';
import { newPlayer } from '../src/game/player.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { SkillState } from '../src/game/types.ts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** A hero of `cls` with `skill`'s option `id` turned on (none for null). */
function hero(cls: ClassName, skill: SkillId, id: string | null) {
  const player = newPlayer(cls, {} as HeroView);
  player.skillMods = id ? { [skill]: id } : {};
  return player;
}

/** What the screen shows for `skill` at `level`, without its option and with option `id`. */
function shown(cls: ClassName, skill: SkillId, level: number, id: string) {
  const learned = build({ [skill]: level });
  const plain = shownDamage(hero(cls, skill, null), learned, { id: skill, level })!;
  const modded = shownDamage(hero(cls, skill, id), learned, { id: skill, level })!;
  return { plain, modded };
}

describe('the shown damage follows the skill option as combat deals it (HOR-2862)', () => {
  const was = { ...SKILL_MODS };
  afterEach(() => {
    for (const skill of Object.keys(SKILL_MODS)) if (!(skill in was)) delete SKILL_MODS[skill];
    Object.assign(SKILL_MODS, was);
  });

  test("`damage`: Lance's -10% on the hit and its damage a second, and every spark it deals within the shown hit", () => {
    const { plain, modded } = shown('sorceress', 'chargedBolt', 5, 'lance');
    expect(modded.min).toBeCloseTo(plain.min * 0.9, 9);
    expect(modded.max).toBeCloseTo(plain.max * 0.9, 9);
    expect(modded.perSecond!).toBeCloseTo(plain.perSecond! * 0.9, 9);
    const { hits, shown: dealt } = measure('sorceress', build({ chargedBolt: 5 }), 'chargedBolt', { player: hero('sorceress', 'chargedBolt', 'lance') });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(hit).toBeGreaterThanOrEqual(dealt!.min - 1e-6);
      expect(hit).toBeLessThanOrEqual(dealt!.max + 1e-6);
    }
  });

  test("`cooldown`: Pulse's ring 1.7 times as often at 55%, the recharge it shows the one the cast leaves", () => {
    const { plain, modded } = shown('sorceress', 'nova', 5, 'pulse');
    expect(modded.recharge!).toBeCloseTo(plain.recharge! / 1.7, 9);
    expect(modded.min).toBeCloseTo(plain.min * 0.55, 9);
    expect(modded.perSecond!).toBeCloseTo(plain.perSecond! * 0.55 * 1.7, 9);
    const world = castWorld('sorceress', [dummy(40, 0)], hero('sorceress', 'nova', 'pulse'));
    // Ready on the step's very end, so the step runs nothing past it to carry into the next recharge (HOR-7085).
    const skills: SkillState[] = [{ id: 'nova', level: 5, cooldown: 1 / 60 }];
    expect(updateSkills(world, { skills, passives: {} }, 1 / 60)).toBe(SKILLS.nova);
    expect(skills[0].cooldown).toBeCloseTo(modded.recharge!, 9);
  });

  test("`fan`: each shot fired comes with its extra ones, the hits a cast and the damage a second as many times", () => {
    defineMods('fireBolt', [{ id: 'fanTest', name: 'Fan', describe: '', lean: 'horde', effects: { fan: { extra: 2, spread: 0.2 } } } satisfies ModOption]);
    const { plain, modded } = shown('sorceress', 'fireBolt', 5, 'fanTest');
    expect(modded.min).toBe(plain.min);
    expect(modded.hits).toBe(plain.hits * 3);
    expect(modded.perSecond!).toBeCloseTo(plain.perSecond! * 3, 9);
    const world = castWorld('sorceress', [dummy(200, 0)], hero('sorceress', 'fireBolt', 'fanTest'));
    const skills: SkillState[] = [{ id: 'fireBolt', level: 5, cooldown: 0 }];
    updateSkills(world, { skills, passives: {} }, 1 / 60);
    expect(world.projectiles.length).toBe(plain.hits * 3);
  });

  test("`split`: Fire Bolt's 3 pieces at 28% on top of its hit at 70%, as the pieces deal them", () => {
    const { plain, modded } = shown('sorceress', 'fireBolt', 5, 'split');
    expect(pieces({ split: { into: 3, share: 0.28 } })).toBeCloseTo(0.84, 9);
    expect(modded.min).toBeCloseTo(plain.min * 0.7, 9);
    expect(modded.perSecond!).toBeCloseTo(plain.perSecond! * 0.7 * 1.84, 9);
    // One bolt (level 1) hits the first monster; its pieces fly on into a wide one behind it, each once.
    const first = dummy(100, 0);
    const behind = dummy(160, 0, 70);
    const world = castWorld('sorceress', [first, behind], hero('sorceress', 'fireBolt', 'split'));
    castOnce(world, build({ fireBolt: 1 }), 'fireBolt');
    expect(first.hits.length).toBe(1);
    expect(behind.hits.length).toBe(3);
    expect(sum([...first.hits, ...behind.hits]) / first.hits[0]).toBeCloseTo(1.84, 6);
  });

  test("`ricochet`: Magic Arrow's 2 bounces at 80% of the last, as the bounces deal them", () => {
    const { plain, modded } = shown('amazon', 'magicArrow', 5, 'ricochet');
    expect(pieces({ ricochet: { bounces: 2, falloff: 0.8 } })).toBeCloseTo(0.8 + 0.64, 9);
    expect(modded.min).toBe(plain.min);
    expect(modded.perSecond!).toBeCloseTo(plain.perSecond! * 2.44, 9);
    // One arrow (level 1) down a line of monsters. A plain hero rolls no critical strikes, so each bounce is its
    // share of the hit before it.
    const pack: Dummy[] = [dummy(100, 0), dummy(200, 0), dummy(300, 0)];
    const world = castWorld('amazon', pack, hero('amazon', 'magicArrow', 'ricochet'));
    castOnce(world, build({ magicArrow: 1 }), 'magicArrow');
    const [a, b, c] = pack.map((e) => e.hits);
    expect([a.length, b.length, c.length]).toEqual([1, 1, 1]);
    expect(b[0] / a[0]).toBeCloseTo(0.8, 6);
    expect(c[0] / a[0]).toBeCloseTo(0.64, 6);
  });

  test("`convert`: Frostfire's half cold in the hover, its damage a second what a monster resisting neither takes", () => {
    const { plain, modded } = shown('sorceress', 'fireBolt', 5, 'frostfire');
    expect(modded.convert).toEqual({ to: 'cold', share: 0.5 });
    expect(plain.convert).toBeUndefined();
    expect(modded.min).toBe(plain.min);
    expect(modded.perSecond).toBe(plain.perSecond);
    // Her -20% to fire lowers the cold half too (combat.ts convertedShare), as the sheet counts it on the whole hit.
    const player = hero('sorceress', 'fireBolt', 'frostfire');
    player.pierce = { fire: 20 };
    const { hits, shown: pierced } = measure('sorceress', build({ fireBolt: 5 }), 'fireBolt', { player });
    expect(pierced!.perSecond!).toBeCloseTo(plain.perSecond! * 1.2, 6);
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(hit).toBeGreaterThanOrEqual(pierced!.min * 1.2 - 1e-6);
      expect(hit).toBeLessThanOrEqual(pierced!.max * 1.2 + 1e-6);
    }
  });
});
