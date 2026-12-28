// HOR-412: a unique's minions carry only the mods D2 makes work on a minion (no Teleportation, no Cursed, no Enchanted
// bursts), and the Enchanteds add D2's share of a hit.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { damageEnemy, ENCHANTED_BOLTS, enchantedBursts } from '../src/game/combat.ts';
import { ENCHANT_SHARE, enchantShare } from '../src/game/enemies.ts';
import { MINION_MODS, minionMods, RANDOM_MODS } from '../src/game/randomUniques.ts';

describe("a unique's minions (HOR-412)", () => {
  test("keep monumod.txt's passed-on mods that work on a minion, and none of the rest", () => {
    // D2MOO MonsterUnique.cpp: Teleportation, Cursed, Magic Resistant, Spectral Hit and Stone Skin do nothing without
    // bUnique; Achmel's Poison Strike isn't passed on (xfer 0).
    // Aura Enchanted isn't passed on (xfer 0): its minions stand in their leader's aura instead (HOR-455).
    expect(minionMods(RANDOM_MODS)).toEqual(['strong', 'fast', 'fire', 'lightning', 'cold', 'manahit']);
    expect(minionMods(['teleport', 'curse', 'resist', 'spectralhit', 'stoneskin', 'multishot', 'poisonhit', 'aura'])).toEqual([]);
    expect(minionMods(['fire', 'teleport', 'manahit'])).toEqual(['fire', 'manahit']);
    for (const mod of MINION_MODS) expect(['strong', 'fast', 'fire', 'lightning', 'cold', 'manahit']).toContain(mod);
  });

  test("Enchanted bursts are a unique's alone", () => {
    expect(enchantedBursts({ rank: 'normal' })).toBe(false);
    expect(enchantedBursts({ rank: 'boss' })).toBe(true);
    expect(enchantedBursts({ rank: 'actBoss' })).toBe(true);
  });

  test("a Lightning Enchanted minion lets out no charged bolts when struck; its unique does", () => {
    const minion = dummy(120, 0);
    minion.mods = ['lightning'];
    const unique = dummy(-120, 0);
    unique.mods = ['lightning'];
    unique.rank = 'boss';
    const world = castWorld('sorceress', [minion, unique]);
    // The bolts it fires, by the missile each asks for.
    const fired: string[] = [];
    world.monsters = { ...world.monsters, missileInfo: (name: string) => (fired.push(name), null) } as typeof world.monsters;
    damageEnemy(world, minion, 10);
    expect(fired).toEqual([]);
    damageEnemy(world, unique, 10);
    expect(fired).toEqual(Array(ENCHANTED_BOLTS).fill('lightunique'));
  });
});

describe('Enchanted damage (HOR-412)', () => {
  test("monumod.txt's shares of monlvl's damage over a median 85% swing", () => {
    // A unique's 66-100%, a minion's nothing on Normal (rows 16 and 19 are 0, HOR-2835) and 33-50% on Nightmare and Hell.
    expect(ENCHANT_SHARE.unique).toBeCloseTo(83 / 85, 10);
    expect(ENCHANT_SHARE.minion.normal).toBe(0);
    expect(enchantShare({ rank: 'normal' }, 'normal')).toBe(0);
    expect(ENCHANT_SHARE.minion.hell).toBeCloseTo(41.5 / 85, 10);
    expect(enchantShare({ rank: 'boss' }, 'hell')).toBe(ENCHANT_SHARE.unique);
    expect(enchantShare({ rank: 'normal' }, 'nightmare')).toBe(ENCHANT_SHARE.minion.nightmare);
  });
});
