// Gear's elements on a weapon skill's hit are D2's, flat (HOR-8656, the weapon recipe spec's step B): each element's
// average from the gear that hand counts, times the skill's share of the weapon and its element's pool, never the
// physical sum. What skills add (the holy auras, Enchant, Fire Claws) rides the skill's old blow exactly as before.
// Until then gear's elements were their share of the old blow over the physical part: a Berserker Axe's lightning
// 1-300 added 23% of D2's, and an ethereal base or Enhanced Damage shrank it.
import { beforeAll, describe as describeAll, expect, test } from 'vitest';
import { extracted, heroOf, loadD2 } from './classArena.ts';
import { castWorld } from './castWorld.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { attackPower, elementPool } from '../src/game/combat.ts';
import { attackAdds, type EquipSlot, type Item, type Mod } from '../src/game/items.ts';
import { weaponHit } from '../src/game/weaponRecipe.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Player } from '../src/game/types.ts';

// The bases' damage is D2's tables (public/d2): none in a cloud checkout, so these skip there (HOR-8183).
beforeAll(() => {
  if (extracted) loadD2();
});
const describe = describeAll.skipIf(!extracted);

const item = (base: string, type: Item['type'], mods: Mod[] = [], more: Partial<Item> = {}): Item => ({ id: `${base}-${mods.length}-${more.ethereal ? 'e' : 'n'}`, base, type, rarity: 'magic', name: base, level: 1, mods, ...more });
const hero = (cls: ClassName, equipped: Partial<Record<EquipSlot, Item>>) => heroOf(cls, 90, [], {}, equipped);
const LIGHTNING: Mod[] = [{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 300 }];
/** A hit of a skill with no +% of its own and an old blow of `old`, as weaponHit deals it. */
const hit = (cls: ClassName, p: Player, old = 100) => weaponHit(castWorld(cls, undefined, p), { percent: 0, old });
/** D2's flat lightning 1-300 on `p`: its average by lightning's pool and gear's +% Damage, in this game's life. */
const flatLightning = (p: Player) => 150.5 * p.might * elementPool(p, 'lightning') * LIFE_PER_HP;

describe("gear's elements on weapon skills, flat as D2's (HOR-8656)", () => {
  test('lightning 1-300 adds its whole D2 average, where it added 23% of it', () => {
    const plain = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [{ stat: 'enhancedDamage', value: 200 }]) });
    const charged = hero('barbarian', { weapon: item('Berserker Axe', 'weapon', [{ stat: 'enhancedDamage', value: 200 }, ...LIGHTNING]) });
    expect(hit('barbarian', charged) - hit('barbarian', plain)).toBeCloseTo(flatLightning(charged), 6);
  });

  test('an ethereal base raises the physical part half again and leaves the lightning as it was', () => {
    const rw = { rarity: 'runeword' as const, name: 'Fury' };
    const normal = hero('assassin', { weapon: item('Suwayyah', 'weapon', LIGHTNING, rw) });
    const eth = hero('assassin', { weapon: item('Suwayyah', 'weapon', LIGHTNING, { ...rw, ethereal: true }) });
    const physical = (p: Player) => hit('assassin', p) - flatLightning(p);
    // weapons.txt's Suwayyah is 39-52; ethereal's 58-78.
    expect(physical(eth) / physical(normal)).toBeCloseTo((58 + 78) / (39 + 52), 6);
  });

  test("a skill's share of the weapon scales them too, as D2's SrcDam: Strafe's arrows carry three quarters", () => {
    const p = hero('amazon', { weapon: item('Short Bow', 'weapon', LIGHTNING) });
    const bare = hero('amazon', { weapon: item('Short Bow', 'weapon') });
    const world = (q: Player) => castWorld('amazon', undefined, q);
    expect(weaponHit(world(p), { percent: 0, srcDam: 96 }) - weaponHit(world(bare), { percent: 0, srcDam: 96 })).toBeCloseTo(flatLightning(p) * 0.75, 6);
  });

  test("with no old blow (Vengeance's weapon hit) they still come, where they came to nothing", () => {
    const p = hero('paladin', { weapon: item('Short Sword', 'weapon', LIGHTNING) });
    const bare = hero('paladin', { weapon: item('Short Sword', 'weapon') });
    const world = (q: Player) => castWorld('paladin', undefined, q);
    expect(weaponHit(world(p), { percent: 0 }) - weaponHit(world(bare), { percent: 0 })).toBeCloseTo(flatLightning(p), 6);
  });

  test("a weapon in each hand: each hand's hit takes its own weapon's elements alone", () => {
    const p = hero('assassin', { weapon: item('Suwayyah', 'weapon', LIGHTNING), shield: item('Suwayyah', 'weapon') });
    expect(p.leftHand).toBeDefined();
    // The left claw carries none: its hit is its physical part alone.
    expect(Object.keys(p.leftHand!.blow?.elements ?? {})).toEqual([]);
    expect(Object.keys(p.blow?.elements ?? {})).toEqual(['lightning']);
  });

  test("what the holy auras add rides the old blow: its share of it over the weapon's own damage, gear's elements not in it (HOR-8818)", () => {
    const p = hero('paladin', { weapon: item('Short Sword', 'weapon', LIGHTNING) });
    const bare = hit('paladin', p);
    attackAdds(p, { fire: 80 });
    const world = castWorld('paladin', undefined, p);
    const blow = p.blow!;
    // The weapon's own damage (Player.blow.rides) and the fire: the gear's lightning shrank it as part of the whole blow.
    const whole = blow.rides! + 80;
    // 100 × attackPower × 80 over it.
    const fire = (100 * attackPower(world, 'physical') * 80) / whole;
    expect(hit('paladin', p) - bare).toBeCloseTo(fire, 6);
  });
});
