// HOR-5884, the owner (2 Nov): "+N to <skill>" gives N levels, this game's, the number the skill screen shows, on every
// kind of skill and every class, as HOR-4792 had it ("+N gives N"). A D2-levels reading (N of D2's 20, 0.4 of a base
// skill's level here) was built on this branch and taken back the same day: it weakened most "+N" items. On a skill she
// holds a line's N are levels on hers; on one she doesn't, the gear casts it at N with her +all skills, a damage skill's
// card up to its maximum and the rest by her class's growth (softScale).
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { lycanLife } from '../src/game/classes/druid.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { gearCasts, updateGearSkills } from '../src/game/gearSkills.ts';
import { gearCastShown } from '../src/game/d2hud.ts';
import { evolvedScale } from '../src/game/classes/kit.ts';
import { lentTotal, baseLife } from '../src/game/life.ts';
import type { Learned } from '../src/game/skills.ts';
import { skillLevelBonus, SKILLS } from '../src/game/skills.ts';
import { passiveBonus, syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';

const DT = 1 / 60;

/** The first hit a monster takes from a hero of `cls` holding `learned` and wearing gear that casts `gear`. */
function firstHit(cls: ClassName, learned: Learned, gear: Record<string, number>) {
  const target = dummy(150, 0);
  const world = castWorld(cls, [target]);
  world.player.gearSkills = gear;
  world.held = learned.skills.map((s) => ({ ...s, cooldown: 0 })) as World['held'];
  castFor(world, learned, 4, (w) => {
    syncPassives(w.player, learned.passives);
    updateGearSkills(w, DT);
    return target.hits.length > 0;
  });
  expect(target.hits.length).toBeGreaterThan(0);
  return target.hits[0];
}

describe('"+N to <skill>" gives N of this game\'s levels (HOR-5884)', () => {
  test('on a skill or passive she holds: N more levels on hers', () => {
    const world = castWorld('sorceress', []);
    world.player.skillLevels = { fireBall: 18, hydra: 3, warmth: 2 };
    expect(skillLevelBonus(world.player, SKILLS.fireBall, 'fireBall')).toBe(18);
    expect(skillLevelBonus(world.player, SKILLS.hydra, 'hydra')).toBe(3);
    expect(passiveBonus(world.player, 'warmth')).toBe(2);
  });

  test("on a skill she doesn't hold: Dragonscale's +10 Hydra on a Barbarian is a level 8 card with 2 more", () => {
    const at8 = firstHit('barbarian', build({}), { 'oskill:hydra': 8 });
    const at10 = firstHit('barbarian', build({}), { 'oskill:hydra': 10 });
    expect(at10).toBeGreaterThan(at8);
  });

  test("Beast's +3 Lycanthropy with +1 all skills on a Barbarian in its Werebear is our level 4", () => {
    const world = castWorld('barbarian', [dummy(80, 0)]);
    world.player.allSkills += 1;
    world.player.gearSkills = { 'oskill:wearbear': 3, 'oskill:shapeShifting': 3 };
    castFor(world, build({}), 3, (w) => {
      syncPassives(w.player, {});
      updateGearSkills(w, DT);
    });
    expect(world.player.gearPassives?.shapeShifting).toBe(4);
    expect(lentTotal(world.player) / baseLife(world.player)).toBeCloseTo(0.75 + lycanLife(4), 2);
  });

  test("a Druid's Lycanthropy at 3 with an item's +3 is his level 6, D2's 21 past his tree's 5 (HOR-5832)", () => {
    const world = castWorld('druid', [dummy(80, 0)]);
    world.player.skillLevels = { shapeShifting: 3 };
    const passives = { shapeShifting: 3 } as const;
    castFor(world, build({ wearbear: 1 }, passives), 3, (w) => syncPassives(w.player, passives));
    expect(lentTotal(world.player) / baseLife(world.player)).toBeCloseTo(0.75 + lycanLife(6), 2);
    expect(lycanLife(6)).toBeCloseTo(1.2, 9);
  });
});

describe('a "+1" line fires its first level', () => {
  test.each(['magicArrow', 'fireArrow', 'poisonJavelin', 'lightningBolt', 'psychicHammer', 'iceBolt'] as const)('+1 %s on a Paladin fires and hits', (id) => {
    expect(firstHit('paladin', build({}), { [`oskill:${id}`]: 1 })).toBeGreaterThan(0);
  });
});

describe("a line's hover reads what it casts, the skill learned at its levels (HOR-5884)", () => {
  /** The skill strip's hover of the first gear cast of a hero of `cls` wearing `gear`, with `all` +all skills. */
  const hover = (cls: ClassName, gear: Record<string, number>, all = 0, lines?: Record<string, number>) => {
    const world = castWorld(cls, [dummy(150, 0)]);
    world.player.allSkills += all;
    world.player.gearSkills = gear;
    if (lines) world.player.skillLevels = lines;
    castFor(world, build({}), 0.05, (w) => {
      syncPassives(w.player, {});
      updateGearSkills(w, DT);
    });
    return gearCastShown(gearCasts(world)[0]);
  };

  // HOR-8756 (a player, the beta): a Druid's Guided Arrow boon at 2 with +129 all skills said "Fires 44 arrows" and
  // fired one. A line counts at its N, the +all skills raising what each arrow deals.
  test("a damage skill's line counts at its N: +2 Guided Arrow with +129 all skills fires one arrow, and says so", () => {
    const shown = hover('druid', { 'oskill:guidedArrow': 2 }, 129);
    expect(shown).toMatchObject({ level: 2, bonus: 129 });
    expect(shown.about).toMatch(/^Fires 1 arrow of /);
    expect(shown.about).toBe(SKILLS.guidedArrow.describe(131, 2));
  });

  test("Ume's Lament's +2 Decrepify reads the Necromancer's own words at level 2", () => {
    expect(hover('necromancer', {}, 0, { decrepify: 2 }).about).toBe(SKILLS.decrepify.describe(2));
  });

  // Each for D2's length at the line's level, 90 s at 7 (HOR-5845). Battle Command's +1, once cast, raises its own line to 2.
  test("Call to Arms' +6 Battle Orders with +1 all skills reads its life at level 7, no Shout", () => {
    expect(hover('paladin', { 'oskill:battleOrders': 6 }, 1).about).toBe(`You have ${Math.round(0.35 * evolvedScale('battleOrders', 7) * 100)}% more life and mana for 90 seconds.`);
    expect(hover('paladin', { 'oskill:battleCommand': 1 }).about).toBe('Gives +1 to all your skills for 15 seconds.');
    expect(hover('paladin', { 'oskill:battleCry': 4 }).about).toBe('Monsters around you, bosses too, take 27% more damage for 19.2s.');
  });
});
