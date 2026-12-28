// HOR-6488: "it appears that decrepify is not procing ... im not seeing the debuff/curse on them" (Lawbringer on an
// Assassin, Reaper's Toll on her mercenary). The proc on striking cast and its curse held, D2's Decrepify (half speed,
// blunted blows, -50% physical resistance, a fifth on an immune); what never showed was its overlay over the monster's
// head, which sat in the Necromancer's always-loaded art and was never lent with gear's curse (skillArt.ts,
// tests/gearSkillArt.test.ts). These hold the curse landing from both, and the art lent for it.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { isCursed } from '../src/game/afflictions.ts';
import { CLASS_ART } from '../src/game/classes/skillArt.ts';
import { resistance } from '../src/game/combat.ts';
import { rollProcs } from '../src/game/gearHooks.ts';
import { castMercProcs, mercGearSkillKits, updateGearSkills } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item } from '../src/game/items.ts';
import { actAs, bringMerc } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';

void SKILLS;
const DT = 1 / 60;

describe("Decrepify from gear on striking curses the monster struck and shows D2's overlay (HOR-6488)", () => {
  test("Lawbringer's level 15 on an Assassin: the monster struck is cursed, its physical resistance 50 lower", () => {
    const e = dummy(60, 0);
    const world = castWorld('assassin', [e]);
    world.grid.insert(e);
    world.player.gearSkills = { 'proc:hit:decrepify:15': 100 };
    const before = resistance(world, e, 'physical');
    rollProcs(world, 'hit', e);
    updateGearSkills(world, DT);
    expect(isCursed(world, e)).toBe(true);
    expect(resistance(world, e, 'physical')).toBe(before - 50);
  });

  test("Reaper's Toll's level 1 on her mercenary: his blow curses the monster struck", () => {
    const hero = newPlayer('assassin', {} as HeroView);
    hero.level = 60;
    const e = dummy(60, 0);
    const world = castWorld('assassin', [e], hero);
    world.grid.insert(e);
    const toll: Item = { id: 't', base: 'Thresher', type: 'weapon', rarity: 'unique', name: "Reaper's Toll", level: 75, mods: [{ stat: 'proc:hit:decrepify:1', value: 100 }] };
    const merc = bringMerc(world, { type: 'desert', name: 0, worn: { weapon: toll }, onDeath: () => {} })!;
    merc.body.standing = true;
    actAs(world, merc.player, () => {
      rollProcs(world, 'hit', e);
      castMercProcs(world);
    });
    expect(isCursed(world, e)).toBe(true);
    expect(resistance(world, e, 'physical')).toBe(-50);
    // His proc's art is lent to her run, the curse's overlay with it.
    expect(mercGearSkillKits({ 'proc:hit:decrepify:1': 33 }).map(([kit, id]) => `${kit.id} ${id}`)).toEqual(['necromancer decrepify']);
    expect(CLASS_ART.necromancer.skills.decrepify?.lent).toContain('cursedecrepify');
  });
});
