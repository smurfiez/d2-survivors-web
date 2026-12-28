// HOR-3549: an aura on the mercenary's gear is a source centred on him at the item's level, as D2 starts an item's aura
// on whatever unit wears it (ItemMode.cpp's item_aura): Azurewrath's Sanctuary round a Barbarian, a Might lifting the
// hero near him. It goes as the item comes off and as he falls, comes back as he's revived, and none stacks: the highest
// level counts, hers or his.
import { describe, expect, test } from 'vitest';
import { gameLevel } from '../src/game/gearHooks.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Item, Mod } from '../src/game/items.ts';
import { bringMerc, mercGearAuraArt, reviveMerc, updateMerc, wearMerc, type Worn } from '../src/game/merc.ts';
import type { MercType } from '../src/game/hire.ts';
import { newPlayer } from '../src/game/player.ts';
import { runTimers } from '../src/game/effects.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';
import { castWorld, dummy } from './castWorld.ts';

const item = (base: string, type: Item['type'], mods: Mod[]): Item => ({ id: base, base, type, rarity: 'magic', name: base, level: 1, mods });
/** Azurewrath's aura: "Level 10-13 Sanctuary Aura When Equipped", on a Phase Blade. */
const azurewrath = (d2Level = 13) => item('Phase Blade', 'weapon', [{ stat: 'aura:sanctuary', value: d2Level }]);
const mightHelm = (d2Level: number) => item('Cap', 'head', [{ stat: 'aura:might', value: d2Level }]);

/** A run's world with the hero at `level` and a `type` mercenary wearing `worn` by her. */
function withMerc(cls: 'sorceress' | 'paladin' | 'amazon', type: MercType, worn: Worn, level = 60) {
  const hero = newPlayer(cls, {} as HeroView);
  hero.level = level;
  const world = castWorld(cls, [], hero);
  const merc = bringMerc(world, { type, name: 0, worn, onDeath: () => {} })!;
  return { world, hero, merc };
}

/** Frames of the run with her passives synced each, as the game does; `still` keeps his own blows off. */
function frames(world: World, seconds: number, passives = {}, still: { attackIn: number } | null = null) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    if (still) still.attackIn = 99;
    updateMerc(world, 1 / 60);
    world.time += 1 / 60;
    runTimers(world);
    syncPassives(world.player, passives);
  }
}

/** An undead monster and a living one beside him. */
function besideHim(world: World, at: { x: number; y: number }) {
  const undead = dummy(at.x + 30, at.y);
  undead.type = { ...undead.type, undead: true };
  const living = dummy(at.x, at.y + 30);
  for (const e of [undead, living]) {
    world.enemies.push(e);
    world.grid.insert(e);
  }
  return { undead, living };
}

// An item's Sanctuary pulses at D2's rate, every 2 s (HOR-5884): each window holds a pulse.
describe("Azurewrath on the mercenary (HOR-3549)", () => {
  test('a Barbarian wearing it hurts and throws the undead round him, never the living', () => {
    const { world, merc } = withMerc('sorceress', 'barbarian', { weapon: azurewrath() });
    frames(world, 0.1, {}, merc);
    const { undead, living } = besideHim(world, merc.player);
    frames(world, 2.1, {}, merc);
    expect(undead.life).toBeLessThan(undead.maxLife);
    expect(Math.hypot(undead.x - merc.player.x, undead.y - merc.player.y)).toBeGreaterThan(60);
    expect(living.life).toBe(living.maxLife);
    // It strikes round him, not her: she has no Sanctuary of her own.
    expect(world.player.passiveLevels?.sanctuary).toBeUndefined();
  });

  test('an Iron Wolf wearing it does too, and what it deals is his on the meter', () => {
    const { world, merc } = withMerc('amazon', 'ironWolf', { weapon: azurewrath() });
    frames(world, 0.1, {}, merc);
    const { undead } = besideHim(world, merc.player);
    frames(world, 2.1, {}, merc);
    expect(undead.life).toBeLessThan(undead.maxLife);
    expect(world.meter?.sources.get('merc')?.damage ?? 0).toBeGreaterThan(0);
    expect(world.meter?.sources.get('sanctuary')).toBeUndefined();
  });

  test('it goes as the item comes off his panel mid-run, and comes back as he wears it again', () => {
    const { world, merc } = withMerc('sorceress', 'barbarian', { weapon: azurewrath() });
    frames(world, 0.1, {}, merc);
    wearMerc(world, {});
    frames(world, 0.1, {}, merc);
    const first = besideHim(world, merc.player);
    frames(world, 2.1, {}, merc);
    expect(first.undead.life).toBe(first.undead.maxLife);
    wearMerc(world, { weapon: azurewrath() });
    frames(world, 2.1, {}, merc);
    expect(first.undead.life).toBeLessThan(first.undead.maxLife);
  });

  test('it goes as he falls, and comes back as he is revived', () => {
    const { world, hero, merc } = withMerc('sorceress', 'barbarian', { head: mightHelm(12) });
    frames(world, 0.2);
    expect(hero.passiveLevels?.might).toBe(gameLevel(12, 5));
    merc.player.life = 0;
    frames(world, 0.2);
    expect(hero.passiveLevels?.might).toBeUndefined();
    expect(reviveMerc(world)).toBe(true);
    frames(world, 0.2);
    expect(hero.passiveLevels?.might).toBe(gameLevel(12, 5));
  });
});

describe('his gear auras lift the hero near him, the highest level counting', () => {
  test("a Might on his helm lifts a Sorceress within its D2 radius of him, not past it", () => {
    const { world, hero, merc } = withMerc('sorceress', 'barbarian', { head: mightHelm(12) });
    const bare = hero.mastery.physical;
    frames(world, 0.2);
    expect(hero.passiveLevels?.might).toBe(3);
    expect(hero.mastery.physical).toBeGreaterThan(bare);
    // She stands past its reach of him (before he follows her): it no longer lifts her.
    hero.x = merc.player.x + 2000;
    world.time += 1 / 60;
    runTimers(world);
    syncPassives(hero, {});
    expect(hero.passiveLevels?.might).toBeUndefined();
  });

  test("a Paladin's own Might above his is hers alone; below his, his counts: never the two stacked", () => {
    const { world, hero } = withMerc('paladin', 'barbarian', { head: mightHelm(12) });
    frames(world, 0.2, { might: 5 });
    expect(hero.passiveLevels?.might).toBe(5);
    frames(world, 0.2, { might: 1 });
    expect(hero.passiveLevels?.might).toBe(3);
  });

  test("his hired Might and his gear's: the higher of the two", () => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 30;
    const world = castWorld('sorceress', [], hero);
    // A Desert Mercenary's Might is our 2 at 30; his helm's level 20 is our 5.
    bringMerc(world, { type: 'desert', name: 0, picks: ['jab', 'might'], worn: { head: mightHelm(20) }, onDeath: () => {} });
    frames(world, 0.2);
    expect(hero.passiveLevels?.might).toBe(5);
  });
});

describe('a mercenary with no aura on his gear plays as before', () => {
  test('nothing lifts her and nothing strikes round him', () => {
    const { world, hero, merc } = withMerc('sorceress', 'barbarian', { head: item('Cap', 'head', [{ stat: 'life', value: 20 }]) });
    frames(world, 0.1, {}, merc);
    const { undead } = besideHim(world, merc.player);
    frames(world, 1, {}, merc);
    expect(hero.auraLifts).toBeUndefined();
    expect(undead.life).toBe(undead.maxLife);
  });

  test("his gear's aura art is lent only for an aura on it", () => {
    expect(mercGearAuraArt({ weapon: azurewrath() })).toContain('sanctuarybolt');
    expect(mercGearAuraArt({ head: item('Cap', 'head', [{ stat: 'life', value: 20 }]) })).toEqual([]);
    expect(mercGearAuraArt(undefined)).toEqual([]);
  });
});
