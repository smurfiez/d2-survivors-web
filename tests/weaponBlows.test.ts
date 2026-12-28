// Whether a skill's hits are weapon blows is a fact of the skill (HOR-8116, weaponBlows.ts): a physical hit of one
// carries the gear's added elements, each resisted on its own, so a physical immune takes a Lightsabre's lightning and
// a weapon skill aims at it. It was noted as a skill's damage first read attackPower, kept by the page for its whole
// life: a skill's first blow in a fresh world wasn't known as one (Herald of Zakarum's charge passed a physical immune
// by), and a run on a page that had played others knew skills its replay, a fresh process, didn't yet (a player's Rogue).
// Now each is measured once by its own damage, and holds from a run's first tick on the page and in the replay alike.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { ROSTER, kitFor, type SkillId } from '../src/game/classes/index.ts';
import { dealsWeaponBlows, readsWeapon } from '../src/game/weaponBlows.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';

describe("a skill's hits are weapon blows by the skill, never by what was read before (HOR-8116)", () => {
  test("every class's skills: weapon blows exactly where the skill's cast reads the weapon's damage", () => {
    const wrong: string[] = [];
    for (const { id: cls } of ROSTER) {
      for (const id of Object.keys(kitFor(cls)!.skills) as SkillId[]) {
        const player = newPlayer(cls, {} as HeroView);
        player.level = 30;
        const world = castWorld(cls, [dummy(60, 0), dummy(120, 10), dummy(-80, 20)], player);
        // What its cast reads as it plays, at the first level a card gives.
        const read = readsWeapon(() => castOnce(world, build({ [id]: 1 } as Partial<Record<SkillId, number>>), id, 2));
        if (dealsWeaponBlows(id) !== read) wrong.push(`${cls} ${id}: measured ${dealsWeaponBlows(id)}, its cast read the weapon's ${read}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test("the hero's Attack and a hireling's are weapon blows; a hireling's or her gear's cast of a skill is as the skill", () => {
    expect([dealsWeaponBlows('attack'), dealsWeaponBlows('merc.attack')]).toEqual([true, true]);
    for (const [id, weapon] of [['bash', true], ['jab', true], ['fireArrow', true], ['fireBolt', false], ['battleCry', false]] as const) {
      expect([dealsWeaponBlows(id), dealsWeaponBlows(`merc.${id}`), dealsWeaponBlows(`gear ${id}`)], id).toEqual([weapon, weapon, weapon]);
    }
    // What isn't a skill's (a bleed, thorns, a shrine) never is.
    for (const source of ['bleed', 'thorns (gear)', 'shrine', 'gear firestorm', 'amazon upkeep']) expect(dealsWeaponBlows(source), source).toBe(false);
  });

  test('a fresh world knows them from its first tick: no cast, no screen, nothing read before', () => {
    // Asked in a world where nothing has cast, then after casts of every skill: the same answers.
    const before = ['strafe', 'holyCharge', 'multipleShot', 'zeal', 'fireBall'].map((id) => dealsWeaponBlows(id));
    const world = castWorld('amazon', [dummy(60, 0)]);
    castOnce(world, build({ strafe: 1 }), 'strafe');
    expect(['strafe', 'holyCharge', 'multipleShot', 'zeal', 'fireBall'].map((id) => dealsWeaponBlows(id))).toEqual(before);
    expect(before).toEqual([true, true, true, true, false]);
  });
});
