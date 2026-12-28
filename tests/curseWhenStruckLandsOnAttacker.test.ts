// HOR-6139: Brand's "35% Chance to cast level 14 Amplify Damage when struck" cursed the act boss, or the nearest monster
// not yet cursed, never the one that struck her. D2 1.14 casts an item's skill when struck on the attacker, so the
// struck roll is handed the striker (combat.ts takeHit) and a gear curse lands on the monster its proc rolled on
// (World.procTarget, necromancer.ts castCurse).
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { isCursed } from '../src/game/afflictions.ts';
import { takeHit } from '../src/game/combat.ts';
import { struckBy } from '../src/game/deathCause.ts';
import { rollProcs } from '../src/game/gearHooks.ts';
import type { Item } from '../src/game/items.ts';
import { actAs, bringMerc, castMercGear, updateMerc } from '../src/game/merc.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import type { Enemy } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** An Amazon wearing a sure Amplify Damage when struck, one monster beside her and another far off that strikes her. */
function struckFromAfar(gear: Record<string, number>) {
  const near = dummy(80, 0);
  const far = dummy(-480, 0);
  const world = castWorld('amazon', [near, far]);
  for (const e of [near, far]) world.grid.insert(e);
  world.player.gearSkills = gear;
  syncPassives(world.player, {});
  struckBy(far as unknown as Enemy, 'arrow');
  takeHit(world, 1);
  struckBy(null);
  updateGearSkills(world, DT);
  return { world, near, far };
}

describe('a curse an item casts when struck lands on the monster that struck her (HOR-6139)', () => {
  test("Brand's Amplify Damage when struck curses the archer that hit her, not the monster beside her", () => {
    const { world, near, far } = struckFromAfar({ 'proc:struck:amplifyDamage:14': 100 });
    expect(isCursed(world, far)).toBe(true);
    expect(isCursed(world, near)).toBe(false);
  });

  test('Weaken when struck, the same', () => {
    const { world, near, far } = struckFromAfar({ 'proc:struck:weaken:5': 100 });
    expect(isCursed(world, far)).toBe(true);
    expect(isCursed(world, near)).toBe(false);
  });

  test('a curse cast on striking lands on the monster struck, not the nearest one', () => {
    const near = dummy(80, 0);
    const far = dummy(-480, 0);
    const world = castWorld('amazon', [near, far]);
    for (const e of [near, far]) world.grid.insert(e);
    world.player.gearSkills = { 'proc:hit:amplifyDamage:5': 100 };
    syncPassives(world.player, {});
    rollProcs(world, 'hit', far as unknown as Enemy);
    updateGearSkills(world, DT);
    expect(isCursed(world, far)).toBe(true);
    expect(isCursed(world, near)).toBe(false);
  });

  // A hit on the mercenary names no monster (enemies.ts strike): striker() is still the last that struck her.
  test("the mercenary's Lower Resist when struck goes to the monster near him, not the last that struck her", () => {
    const near = dummy(80, 0);
    const far = dummy(-480, 0);
    const world = castWorld('amazon', [near, far]);
    world.player.level = 60;
    for (const e of [near, far]) world.grid.insert(e);
    const weapon: Item = { id: 'w', base: 'Phase Blade', type: 'weapon', rarity: 'magic', name: 'w', level: 1, mods: [{ stat: 'proc:struck:lowerResist:7', value: 100 }] };
    const merc = bringMerc(world, { type: 'barbarian', name: 0, worn: { weapon }, onDeath: () => {} })!;
    updateMerc(world, DT);
    updateGearSkills(world, DT);
    Object.assign(merc.player, { x: 40, y: 0 });
    struckBy(far as unknown as Enemy);
    actAs(world, merc.player, () => takeHit(world, 1));
    castMercGear(world);
    struckBy(null);
    expect(far.lowered?.resist).toBeUndefined();
    expect(near.lowered?.resist).toBeDefined();
  });
});
