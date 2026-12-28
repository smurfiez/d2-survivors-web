// HOR-693 (HOR-631): a weapon's added elemental and magic damage hurts a physical immune, as D2's does. Gear's added
// damage went into Attack Damage, raising the whole blow, which was physical: a physical immune took none of a
// Lightsabre's 60-120 magic and 1-200 lightning. Now each element's share of the blow is dealt as that element.
import { afterEach, describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { attackHit } from '../src/game/attack.ts';
import { attackPower, elementPool, hitShare } from '../src/game/combat.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals, weaponElements, type Item } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { defineMods, SKILL_MODS } from '../src/game/skillMods.ts';
import type { Element, Player } from '../src/game/types.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

let ids = 0;
/** A Phase Blade with `mods` and its own Attack Damage. */
const blade = (mods: Item['mods']): Item => ({
  id: `w${++ids}`,
  base: 'Phase Blade',
  type: 'weapon',
  rarity: 'unique',
  name: 'Phase Blade',
  level: 1,
  mods: [{ stat: 'attackDamage', value: 34, implicit: true }, ...mods],
});
/** Lightsabre's damage as it rolls at its middle (itemstats.json uniques): 175% ED, +10-30, 60-120 magic, 1-200 lightning. */
const LIGHTSABRE: Item['mods'] = [
  { stat: 'enhancedDamage', value: 175 },
  { stat: 'minDamage', value: 10 },
  { stat: 'maxDamage', value: 30 },
  { stat: 'magicMinDamage', value: 60 },
  { stat: 'magicMaxDamage', value: 120 },
  { stat: 'lightningMinDamage', value: 1 },
  { stat: 'lightningMaxDamage', value: 200 },
];

function hero(cls: ClassName, weapon?: Item): Player {
  const p = newPlayer(cls, {} as HeroView);
  if (weapon) applyGear(p, gearTotals({ weapon }), 1);
  return p;
}

/** A still monster immune to `immune`, otherwise resisting none. */
function immuneTo(...immune: Element[]): Dummy {
  const e = dummy(40, 0);
  e.type.immune = immune;
  return e;
}

/** What one Bash of a Barbarian holding `weapon` takes off `target`. */
function bash(target: Dummy, weapon?: Item) {
  const world = castWorld('barbarian', [target], hero('barbarian', weapon));
  castOnce(world, build({ bash: 1 }), 'bash');
  return target.hits.reduce((a, b) => a + b, 0);
}

describe("a weapon's added elements against a physical immune (HOR-693)", () => {
  test('its lightning still hurts one, as in D2', () => {
    const sparking = blade([{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 200 }]);
    const whole = bash(dummy(40, 0), sparking);
    const immune = bash(immuneTo('physical'), sparking);
    expect(immune).toBeGreaterThan(0);
    // Its share: 100.5 of the blow's D2 average, beside the blade's own.
    expect(immune).toBeLessThan(whole);
  });

  test("Lightsabre: a physical immune takes its magic and lightning, one immune to lightning too the magic alone", () => {
    const sabre = blade(LIGHTSABRE);
    const shares = weaponElements(gearTotals({ weapon: sabre }))!;
    expect(Object.keys(shares).sort()).toEqual(['lightning', 'magic']);
    // Under D2's recipe the elements are D2's, flat beside its physical hit (HOR-8656): each its average, by its
    // element's pool and gear's +% Damage, in this game's life.
    const p = hero('barbarian', sabre);
    const flat = (element: 'magic' | 'lightning', average: number) => average * p.might * elementPool(p, element) * LIFE_PER_HP;
    expect(bash(immuneTo('physical'), sabre)).toBeCloseTo(flat('magic', 90) + flat('lightning', 100.5), 6);
    expect(bash(immuneTo('physical', 'lightning'), sabre)).toBeCloseTo(flat('magic', 90), 6);
    // D2's split: the blade's average raised by its Enhanced Damage, and its added physical damage, beside the elements'.
    const average = gearTotals({ weapon: sabre }).weaponAverage;
    expect(shares.magic).toBeCloseTo(90 / (average * 2.75 + 20 + 90 + 100.5), 9);
  });

  test("a monster that resists none takes the blow whole, as before; one resisting an element less of that element's share", () => {
    const sabre = blade(LIGHTSABRE);
    const shares = weaponElements(gearTotals({ weapon: sabre }))!;
    const world = castWorld('barbarian', [], hero('barbarian', sabre));
    world.element = 'physical';
    world.source = 'attack';
    // The hero's Attack reads attackPower, so its hits are weapon blows.
    attackHit(world);
    expect(hitShare(world, dummy(40, 0))).toBeCloseTo(1, 9);
    const grounded = dummy(40, 0);
    grounded.type.resists = { lightning: 50 };
    // Less of the lightning's share, or of the lightning's part of what the elements added on top of the physical blow
    // without them (Player.weaponPhysical, HOR-5391), whichever leaves it more.
    const physical = world.player.weaponPhysical!;
    const elemental = shares.lightning! + shares.magic!;
    const floored = 1 - ((1 - physical) * shares.lightning!) / elemental / 2;
    expect(floored).toBeGreaterThan(1 - shares.lightning! / 2);
    expect(hitShare(world, grounded)).toBeCloseTo(floored, 9);
    // A physical immune takes the elements at their shares, as before.
    const immune = dummy(40, 0);
    immune.type.resists = { physical: 100 };
    expect(hitShare(world, immune)).toBeCloseTo(elemental, 9);
  });

  test('a weapon without elemental damage still does nothing to one, and no blow aims at it', () => {
    expect(bash(immuneTo('physical'), blade([{ stat: 'enhancedDamage', value: 200 }]))).toBe(0);
    expect(bash(immuneTo('physical'))).toBe(0);
  });

  test("a spell's damage is its element's alone, whatever the weapon adds", () => {
    const world = castWorld('barbarian', [], hero('barbarian', blade(LIGHTSABRE)));
    world.element = 'physical';
    world.source = 'notAWeaponSkill';
    expect(hitShare(world, immuneTo('physical'))).toBe(0);
  });
});

describe("a converted weapon blow keeps the weapon's added elements (HOR-3481)", () => {
  // The table's own options, put back after each test's.
  const table = { ...SKILL_MODS };
  afterEach(() => {
    for (const key of Object.keys(SKILL_MODS)) delete SKILL_MODS[key];
    Object.assign(SKILL_MODS, table);
  });

  /** A Barbarian's Bash with half of it turned to fire, struck with a lightning blade, and its lightning's share. */
  function fiery() {
    const sparking = blade([{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 200 }]);
    const player = hero('barbarian', sparking);
    defineMods('bash', [{ id: 'test', name: 'Test', describe: '', lean: 'even', effects: { convert: { to: 'fire', share: 0.5 } } }]);
    player.skillMods = { bash: 'test' };
    const world = castWorld('barbarian', [], player);
    world.element = 'physical';
    world.source = 'bash';
    // Bash reads attackPower, so its hits are weapon blows.
    attackPower(world, 'physical');
    return { world, lightning: player.weaponElements!.lightning! };
  }

  test("the weapon's lightning goes in as lightning or with the blow, whichever the monster resists less", () => {
    const { world, lightning } = fiery();
    expect(lightning).toBeGreaterThan(0);
    // Immune to the blow's physical and its fire, it still takes the blade's lightning, as an unconverted Bash's.
    expect(hitShare(world, immuneTo('physical', 'fire'))).toBeCloseTo(lightning, 9);
    // Resisting fire, it takes the lightning whole and the blow's fire half of what's left at half.
    const warm = dummy(40, 0);
    warm.type.resists = { fire: 50 };
    expect(hitShare(world, warm)).toBeCloseTo(lightning + (1 - lightning) * 0.75, 9);
    // Resisting lightning, the lightning goes in with the blow, as it did: the fix takes nothing off (no nerfs).
    const grounded = dummy(40, 0);
    grounded.type.resists = { lightning: 50 };
    expect(hitShare(world, grounded)).toBeCloseTo(1, 9);
  });

  test('a cast Bash hurts a monster immune to both its physical and its fire with the blade', () => {
    const { world } = fiery();
    const target = immuneTo('physical', 'fire');
    world.enemies.push(target);
    castOnce(world, build({ bash: 1 }), 'bash');
    expect(target.hits.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});
