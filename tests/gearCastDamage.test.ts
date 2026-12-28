// HOR-8761 (a beta tester's report): the hover of a skill the hero's gear casts said only the skill's generic words
// ("Meteor · Level 1 (+116 from gear) · ... 3 meteors ... for 131 damage each"), never what it deals for this hero, where
// her own skills' hovers add D2's damage lines worked out for her. The gear's hover now has them, read as gearSkills.ts
// cast() casts it (skillDamage.ts shownGearDamage): what it shows is the hit the cast lands.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { METEOR } from '../src/game/classes/sorceress.ts';
import { gearCastShown } from '../src/game/d2hud.ts';
import { gearCasts, updateGearSkills } from '../src/game/gearSkills.ts';
import { shownGearDamage } from '../src/game/skillDamage.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Player } from '../src/game/types.ts';

const DT = 1 / 60;

/**
 * A hero of `cls` with no skills of her own wearing gear that casts `gear` (`skillLevels`: her own class's "+N to
 * <skill>"), `all` +all skills: the strip's view of the one skill, what its hover shows, and the first hit its cast lands.
 */
function gearHit(cls: ClassName, o: { gear?: Record<string, number>; skillLevels?: Player['skillLevels']; all?: number }) {
  const target = dummy(150, 0);
  const world = castWorld(cls, [target]);
  world.player.allSkills += o.all ?? 0;
  if (o.gear) world.player.gearSkills = o.gear;
  if (o.skillLevels) {
    world.player.skillLevels = o.skillLevels;
    // A set of gear skills to read the line from, as applyGear makes one on a change.
    world.player.gearSkills ??= {};
  }
  const [view] = gearCasts(world);
  expect(view).toBeDefined();
  const shown = shownGearDamage(world.player, view);
  castFor(world, build({}), 6, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
    return target.hits.length > 0;
  });
  expect(target.hits.length).toBeGreaterThan(0);
  return { view, shown, hit: target.hits[0], about: gearCastShown(view).about };
}

describe("a gear skill's hover shows what it deals for this hero, as the gear casts it (HOR-8761)", () => {
  test("a Sorceress's \"+1 to Meteor\" with +116 all skills (the report's): the meteor's hit, not the card's 131", () => {
    const { view, shown, hit, about } = gearHit('sorceress', { skillLevels: { meteor: 1 }, all: 116 });
    expect(view.line).toBe(true);
    // The words are still the skill's own, at its base; the damage line under them is hers.
    expect(about).toContain(`${METEOR} damage each`);
    expect(shown).not.toBeNull();
    expect(shown!.min).toBeCloseTo(hit, 6);
    expect(shown!.min).toBeGreaterThan(METEOR * 2);
    // Its recharge is the card's, Faster Cast Rate's share: "One hit a cast" would be wrong, three meteors fall.
    expect(shown!.hits).toBe(3);
    expect(shown!.recharge).toBeCloseTo(SKILLS.meteor.cooldown(1), 6);
    expect(shown!.perSecond).toBeGreaterThan(0);
    // None of the build's synergies: none shows.
    expect(shown!.synergy).toBe(0);
  });

  test('another class\'s "+1 to Frozen Orb" (an oskill) on a Barbarian with +100 all skills: a shard\'s hit', () => {
    const { shown, hit } = gearHit('barbarian', { gear: { 'oskill:frozenOrb': 1 }, all: 100 });
    expect(shown).not.toBeNull();
    expect(hit).toBeGreaterThanOrEqual(shown!.min - 1e-6);
    expect(hit).toBeLessThanOrEqual(shown!.max + 1e-6);
    // +100 levels count: at none it deals less.
    const plain = gearHit('barbarian', { gear: { 'oskill:frozenOrb': 1 } }).shown!;
    expect(shown!.min).toBeGreaterThan(plain.min * 2);
  });

  test("a charge at its item's D2 level: Destruction's level 22 Nova and Death's level 44 Chain Lightning", () => {
    for (const gear of [{ 'charge:nova:22': 30 }, { 'charge:chainLightning:44': 30 }] as Record<string, number>[]) {
      const { view, shown, hit } = gearHit('paladin', { gear, all: 50 });
      expect(view.line).toBeUndefined();
      expect(shown).not.toBeNull();
      expect(hit).toBeGreaterThanOrEqual(shown!.min - 1e-6);
      expect(hit).toBeLessThanOrEqual(shown!.max + 1e-6);
      // A charge's +all skills raise nothing: it's the item's level.
      const plain = gearHit('paladin', { gear }).shown!;
      expect(shown!.min).toBeCloseTo(plain.min, 6);
    }
  });

  test('a gear skill without damage of its own shows none', () => {
    const world = castWorld('barbarian', []);
    expect(shownGearDamage(world.player, { id: 'teleport', level: 1, d2: 1, line: true })).toBeNull();
  });
});
