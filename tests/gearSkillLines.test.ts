// HOR-9013 (29 Nov: players argued
// whether +skills raise Dream's Holy Shock): nothing showed the level an item's aura or skill works at. The owner, 3 Dec,
// on pick B: "ok". The character screen's Offense page gets a "From your gear" block: each aura, skill, charge and
// chance to cast the hero's gear gives, at the level it works at here, as gearSkills.ts casts it. The item box stays
// D2's text.
import { describe, expect, test } from 'vitest';
import { CLASS_PASSIVES, type SkillId } from '../src/game/classes/index.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gameLevel, gearLevel } from '../src/game/gearHooks.ts';
import { gearSkillLines } from '../src/game/gearSkills.ts';
import { newPlayer } from '../src/game/player.ts';
import { SKILLS, skillLevelBonus } from '../src/game/skills.ts';
import { statPages } from '../src/game/statPages.ts';
import type { HeroSheet } from '../src/game/heroStats.ts';

const hero = (cls: Parameters<typeof newPlayer>[0], gearSkills: Record<string, number>, allSkills = 0, skillLevels: Record<string, number> = {}) => {
  const p = newPlayer(cls, {} as HeroView);
  p.gearSkills = gearSkills;
  p.allSkills = allSkills;
  p.skillLevels = skillLevels;
  return p;
};

const sheet = { attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, start: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, gear: [], gold: 0 } as unknown as HeroSheet;

describe('the character screen says the level each skill of the gear works at (HOR-9013)', () => {
  test("two Dreams' Holy Shock: the aura at its levels added, this game's, which +skills don't raise", () => {
    const p = hero('sorceress', { 'aura:holyShock': 30 }, 3);
    const level = gameLevel(30, CLASS_PASSIVES.holyShock.maxLevel);
    expect(gearSkillLines(p)).toEqual([{ name: 'Holy Shock', value: 'Aura, level #', level }]);
  });

  test("another class's oskill at its levels and +all skills; a charge and a chance to cast at their item's level", () => {
    const p = hero('sorceress', { 'oskill:multipleShot': 3, 'charge:spiritOfBarbs:7': 11, 'proc:hit:frostNova:9': 10 }, 2);
    const lines = gearSkillLines(p);
    expect(lines).toContainEqual({ name: SKILLS.multipleShot.name, value: 'Level #', level: 5 });
    expect(lines).toContainEqual({ name: SKILLS.spiritOfBarbs.name, value: 'Charges, level #', level: gearLevel(7, SKILLS.spiritOfBarbs.maxLevel) });
    expect(lines).toContainEqual({ name: SKILLS.frostNova.name, value: 'Chance to cast, level #', level: gearLevel(9, SKILLS.frostNova.maxLevel) });
  });

  test("her own class's \"+N to <skill>\": the gear casts it at N and +all skills while she hasn't learned it, and raises hers once she has", () => {
    const p = hero('amazon', {}, 1, { multipleShot: 3 });
    expect(gearSkillLines(p)).toEqual([{ name: SKILLS.multipleShot.name, value: 'Level #', level: 4 }]);
    const learned = [{ id: 'multipleShot' as SkillId, level: 6 }];
    expect(gearSkillLines(p, learned)).toEqual([{ name: SKILLS.multipleShot.name, value: 'Level #', level: 6 + skillLevelBonus(p, SKILLS.multipleShot, 'multipleShot') }]);
  });

  test('the same skill from two items is said once, at the higher level', () => {
    const p = hero('sorceress', { 'charge:spiritOfBarbs:7': 11, 'charge:spiritOfBarbs:15': 5 });
    expect(gearSkillLines(p)).toEqual([{ name: SKILLS.spiritOfBarbs.name, value: 'Charges, level #', level: gearLevel(15, SKILLS.spiritOfBarbs.maxLevel) }]);
  });

  test('the Offense page holds them under "From your gear", after the +skills; none with no gear skill', () => {
    const p = hero('sorceress', { 'aura:holyShock': 30, 'charge:spiritOfBarbs:7': 11 });
    const offense = statPages(p, sheet, [])[0];
    const at = offense.lines.findIndex((l) => 'heading' in l && l.heading === 'From your gear');
    const speed = offense.lines.findIndex((l) => 'heading' in l && l.heading === 'Speed');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(speed);
    expect(offense.lines.slice(at + 1, at + 3)).toEqual([
      { label: 'Holy Shock', value: `Aura, level ${gameLevel(30, CLASS_PASSIVES.holyShock.maxLevel)}` },
      { label: SKILLS.spiritOfBarbs.name, value: `Charges, level ${gearLevel(7, SKILLS.spiritOfBarbs.maxLevel)}` },
    ]);
    const bare = statPages(hero('sorceress', {}), sheet, [])[0];
    expect(bare.lines.some((l) => 'heading' in l && l.heading === 'From your gear')).toBe(false);
  });
});
