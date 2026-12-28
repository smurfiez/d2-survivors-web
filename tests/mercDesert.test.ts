// The Desert Mercenary (HOR-1683): hireling.txt's Combat - Normal rows, his picks opening at their D2 levels, Kashya's
// list once Andariel falls, Jab from him, and his aura as a source centred on him that lifts the hero near him.
import { describe, expect, test } from 'vitest';
import { debugHire, HIRE_PRICE, hireable, readMercSpec, reachAct, SENT_BY, type HireSave } from '../src/game/hire.ts';
import { bringMerc, MERC_LIFE, mercPicks, mercPlayer, mercStats, updateMerc } from '../src/game/merc.ts';
import { AURA_OFFSET, desertAura, desertAuraArt } from '../src/game/mercs/desert.ts';
import { runTimers } from '../src/game/effects.ts';
import { gameLevel } from '../src/game/gearHooks.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { castWorld, dummy } from './castWorld.ts';
import { holding, inHorde } from './hordeArena.ts';
import { seedRandom } from './random.ts';
import type { World } from '../src/game/types.ts';

describe("hireling.txt's Desert Mercenary (Combat - Normal, version 100)", () => {
  test("his life at 30, 60 and 90 is the design's", () => {
    expect([30, 60, 90].map((l) => mercStats('desert', l).life)).toEqual([435, 1055, 2030]);
  });
  test('his damage, Dexterity and resistances grow from his rows', () => {
    expect([30, 60, 90].map((l) => mercStats('desert', l).damage)).toEqual([
      [17, 24],
      [36, 43],
      [63, 70],
    ]);
    const at60 = mercStats('desert', 60);
    expect([at60.dexterity, at60.resist]).toEqual([116, 115]);
  });
  test("Jab's D2 level is 9, 19 and 28 (our 4, 8, 11) and the aura's 7, 14 and 18 (our 2, 4, 5), whichever aura", () => {
    for (const aura of ['prayer', 'might', 'holyFreeze']) {
      const picks = [30, 60, 90].map((l) => mercPicks('desert', ['jab', aura], mercStats('desert', l)));
      expect(picks.map((s) => s.map((each) => each.d2Level))).toEqual([
        [9, 7],
        [19, 14],
        [28, 18],
      ]);
      expect(picks.map((s) => s.map((each) => each.level))).toEqual([
        [4, 2],
        [8, 4],
        [11, 5],
      ]);
      // The aura he bears: his curve's, past its knob (AURA_OFFSET), Prayer's two levels off (HOR-1686).
      const off = aura === 'prayer' ? -2 : 0;
      expect([30, 60, 90].map((l) => desertAura({ picks: ['jab', aura], stats: mercStats('desert', l) })?.level ?? 0)).toEqual([2, 4, 5].map((v) => Math.max(1, v + off)));
    }
  });
  test("Prayer's knob: two levels off his curve, never below level 1, so he bears it from his hire (HOR-3973)", () => {
    expect(AURA_OFFSET.prayer).toBe(-2);
    expect([9, 40, 45, 60, 75].map((l) => desertAura({ picks: ['jab', 'prayer'], stats: mercStats('desert', l) })?.level ?? 0)).toEqual([1, 1, 1, 2, 3]);
    // His panel says the same level, and his gear's +to All Skills adds to it.
    expect(desertAura({ picks: ['jab', 'prayer'], stats: mercStats('desert', 9), player: { allSkills: 2 } })?.level).toBe(3);
  });
  test('Jab comes up 70% at hire and every attack from 17', () => {
    expect(mercStats('desert', 9).skills[0]).toMatchObject({ id: 'jab', chance: 70 });
    expect(mercStats('desert', 17).skills[0].chance).toBeGreaterThanOrEqual(100);
  });
  test('he starts at 9, D2 has no Desert Mercenary below it', () => {
    expect(mercStats('desert', 1).level).toBe(9);
  });
  test('each pick opens at its D2 required level: Blessed Aim at 12, Holy Freeze at 18', () => {
    const ids = (level: number, aura: string) => mercPicks('desert', ['jab', aura], mercStats('desert', level)).map((s) => s.id);
    expect(ids(9, 'prayer')).toEqual(['jab', 'prayer']);
    expect(ids(11, 'blessedAim')).toEqual(['jab']);
    expect(ids(12, 'blessedAim')).toEqual(['jab', 'blessedAim']);
    expect(ids(17, 'holyFreeze')).toEqual(['jab']);
    expect(ids(18, 'holyFreeze')).toEqual(['jab', 'holyFreeze']);
  });
  test('his body: a polearm on Strength, his own hit sounds', () => {
    const p = mercPlayer('desert', 30, ['jab', 'prayer']);
    expect(p.maxLife).toBe(870 * MERC_LIFE.normal);
    expect(p.weaponBonus).toEqual({ str: 1, dex: 0 });
    expect(p.hireling).toBe('act2hire');
  });
  test("his aura's art is the Paladin's, lent to any hero", () => {
    expect(desertAuraArt(['jab', 'holyFreeze']).length).toBeGreaterThan(0);
    expect(desertAuraArt(['jab'])).toEqual([]);
  });
});

describe("Kashya's list", () => {
  test('he opens for the whole save once a hero reaches Act II, and Greiz sent him; 35 gold', () => {
    const save: HireSave = { gold: 100 };
    expect(hireable(save, 'desert')).toBe(false);
    reachAct(save, 1);
    expect(hireable(save, 'desert')).toBe(true);
    expect(HIRE_PRICE.desert).toBe(35);
    expect(SENT_BY.desert).toBe('Greiz');
  });
});

describe("the tools' loadouts", () => {
  test('a type alone, or with his two picks', () => {
    expect(readMercSpec('desert')).toEqual({ type: 'desert' });
    expect(readMercSpec('desert:jab,holyFreeze')).toEqual({ type: 'desert', picks: ['jab', 'holyFreeze'] });
    expect(readMercSpec('desert:jab')).toBeNull();
    expect(readMercSpec('paladin')).toBeNull();
  });
  test('?mercpicks puts his picks on the one fighting', () => {
    const save: HireSave = { gold: 0 };
    expect(debugHire(save, 'amazon', 'desert', ['jab', 'might'])).toBe(true);
    expect(save.mercs?.amazon?.hired.desert?.picks).toEqual(['jab', 'might']);
    expect(debugHire(save, 'amazon', 'desert', ['jab', 'might'])).toBe(false);
    expect(debugHire(save, 'amazon', 'desert', ['jab', 'holyFreeze'])).toBe(true);
    expect(save.mercs?.amazon?.hired.desert?.picks).toEqual(['jab', 'holyFreeze']);
  });
});

/** A run's world with the hero at `level` and a Desert Mercenary with `picks` standing by her. */
function withDesert(cls: 'sorceress' | 'paladin', level: number, picks: string[]) {
  const hero = newPlayer(cls, {} as HeroView);
  hero.level = level;
  const world = castWorld(cls, [], hero);
  let fell = 0;
  const merc = bringMerc(world, { type: 'desert', name: 0, picks, onDeath: () => fell++ })!;
  return { world, hero, merc, fell: () => fell };
}

/** Frames of the run with the hero's passives synced each, as the game does. */
function frames(world: World, seconds: number, passives = {}) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    updateMerc(world, 1 / 60);
    world.time += 1 / 60;
    runTimers(world);
    syncPassives(world.player, passives);
  }
}

describe('in a run', () => {
  test('his Might lifts the hero by him, at its level, and goes when he falls', () => {
    const { world, hero, merc } = withDesert('sorceress', 60, ['jab', 'might']);
    frames(world, 0.2);
    expect(hero.passiveLevels?.might).toBe(4);
    merc.player.life = 0;
    frames(world, 0.2);
    expect(hero.passiveLevels?.might).toBeUndefined();
  });

  test('below his hire level he bears none; at it he does', () => {
    const { world, hero } = withDesert('sorceress', 5, ['jab', 'defiance']);
    frames(world, 0.1);
    expect(hero.passiveLevels?.defiance).toBeUndefined();
    hero.level = 9;
    frames(world, 0.1);
    expect(hero.passiveLevels?.defiance).toBe(gameLevel(3, 5));
  });

  test("a Paladin's own Might above his is hers alone: no stacking", () => {
    const { world, hero } = withDesert('paladin', 60, ['jab', 'might']);
    frames(world, 0.2, { might: 5 });
    expect(hero.passiveLevels?.might).toBe(5);
  });

  test('his Holy Freeze slows the monsters round him', () => {
    const { world, merc } = withDesert('sorceress', 60, ['jab', 'holyFreeze']);
    frames(world, 0.05);
    const e = dummy(merc.player.x + 30, merc.player.y);
    world.enemies.push(e);
    world.grid.insert(e);
    frames(world, 0.5);
    expect(e.chilledFor).toBeGreaterThan(0);
  });

  test('in the horde he kills on his own, with his spear and Jab', () => {
    seedRandom(5);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 40;
    const along = inHorde('sorceress', holding({}), { player: hero, horde: { count: 20, life: 400 }, seconds: 10, merc: { type: 'desert', picks: ['jab', 'might'] } });
    // His spear deals about what the Rogue's bow does here (her 176 a second), all on one monster at a time.
    expect(along.horde).toBeGreaterThan(150);
    expect(along.kills).toBeGreaterThan(0.2);
  });
});
