// What skills and auras add to a weapon skill's blow (HOR-8818): a holy aura's element, Enchant's fire, Fire Claws'
// ride the skill's old blow (weaponRecipe.ts withElements), their share of it taken against the weapon's own damage.
// That share was taken against the whole blow, ethereal base, +Minimum/Maximum Damage and gear's elements in it, so
// each of those shrank what the aura added: deep in gear's +skills, where the aura's part outgrows the weapon's, an
// ethereal Beast hit softer than a normal one, and a damage charm lowered the hit (a player, Discord, 30 Nov).
import { beforeAll, describe as describeAll, expect, test } from 'vitest';
import { extracted, heroOf, historyOf, loadD2 } from './classArena.ts';
import { build, castWorld, SKILLS } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { attackAdds, enchantAdds, fireClawsAdds, type EquipSlot, type Item, type Mod } from '../src/game/items.ts';
import { holyAttack } from '../src/game/classes/paladin.ts';
import { fireClawsFire } from '../src/game/classes/druid.ts';
import { enchantFire } from '../src/game/gearHooks.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { SkillId } from '../src/game/classes/index.ts';

beforeAll(() => {
  if (extracted) loadD2();
});
const describe = describeAll.skipIf(!extracted);

const beast = (ethereal: boolean): Item => ({
  id: `beast-${ethereal}`,
  base: 'Caduceus',
  type: 'weapon',
  rarity: 'runeword',
  name: 'Beast',
  level: 99,
  mods: [{ stat: 'enhancedDamage', value: 2430 }],
  ...(ethereal && { ethereal: true as const }),
});
const ring = (id: string, mods: Mod[]): Item => ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 1, mods });
const learned = build({ whirlingAxes: 1 } as never, { throwingMastery: 5 } as never);

/** Lacerator's hit per axe, the hover's, for a Barbarian deep in +all skills with an aura adding cold to his blows. */
function lacerator(weapon: Item, more: Partial<Record<EquipSlot, Item>> = {}, adds = 300) {
  const p = heroOf('barbarian', 99, historyOf(98, { strength: 100, dexterity: 80, vitality: 500 }), { throwingMastery: 5 } as never, {
    weapon,
    ring1: ring('skills', [{ stat: 'allSkills', value: 129 }]),
    ...more,
  });
  if (adds) p.attackAdds = { cold: adds };
  return shownDamage(p, learned, { id: 'whirlingAxes' as never, level: 1 })!.min;
}

describe('What auras add rides the weapon, never shrinking as it grows (HOR-8818)', () => {
  test('an ethereal base hits harder than its normal twin, with the aura and without', () => {
    expect(lacerator(beast(true)) / lacerator(beast(false))).toBeGreaterThan(1.1);
    expect(lacerator(beast(true), {}, 0) / lacerator(beast(false), {}, 0)).toBeCloseTo(1.49, 1);
  });

  test("the aura's part is the same on an ethereal base as on its normal twin", () => {
    const aura = (w: Item) => lacerator(w) - lacerator(w, {}, 0);
    expect(aura(beast(true)) / aura(beast(false))).toBeGreaterThanOrEqual(1 - 1e-9);
  });

  test('a +damage charm or ring raises the hit, physical or elemental', () => {
    const plain = lacerator(beast(false));
    const physical = ring('phys', [{ stat: 'minDamage', value: 20 }, { stat: 'maxDamage', value: 40 }]);
    const fire = ring('fire', [{ stat: 'fireMinDamage', value: 300 }, { stat: 'fireMaxDamage', value: 600 } as Mod]);
    expect(lacerator(beast(false), { ring2: physical })).toBeGreaterThan(plain);
    expect(lacerator(beast(false), { ring2: fire })).toBeGreaterThan(plain);
  });
});

// Dream's Holy Shock (HOR-8990): its level 15 lightning put on the hero as the aura puts it (paladin.ts keepAttackAdds,
// items.ts attackAdds), so it takes its Attack Damage (Player.attackAddsDamage) as in a run. The tests above set
// Player.attackAdds straight and never took it. It was the square root's rise from the whole blow, the ethereal base's
// average and gear's +damage and elements in it, so each lowered it, and with it the hit: after HOR-8818 an ethereal
// weapon, a +damage ring or an elemental charm still lowered the hit of a hero wearing Dream (Discord, 1-2 Dec).
const DREAM = 15;
const runeword = (name: string, base: string, enhancedDamage: number, ethereal = false): Item => ({
  id: `${name}-${base}-${ethereal}`,
  base,
  type: 'weapon',
  rarity: 'runeword',
  name,
  level: 99,
  mods: [{ stat: 'enhancedDamage', value: enhancedDamage }],
  ...(ethereal && { ethereal: true as const }),
});
const fireRing = ring('fire', [{ stat: 'fireMinDamage', value: 300 }, { stat: 'fireMaxDamage', value: 600 } as Mod]);
const lightningRing = ring('lightning', [{ stat: 'lightningMinDamage', value: 1 }, { stat: 'lightningMaxDamage', value: 100 } as Mod]);
const damageRing = ring('damage', [{ stat: 'minDamage', value: 10 }, { stat: 'maxDamage', value: 20 }]);

/** A hero's hit with `skill`, the hover's, deep in +all skills, with Dream's Holy Shock or without. */
function dreamHit(cls: ClassName, skill: string, weapon: Item, more: Partial<Record<EquipSlot, Item>> = {}, dream = true) {
  const passives = (cls === 'barbarian' ? { throwingMastery: 5 } : {}) as never;
  const p = heroOf(cls, 99, historyOf(98, { strength: 150, dexterity: 150, vitality: 400 }), passives, {
    weapon,
    ring1: ring('skills', [{ stat: 'allSkills', value: 129 }]),
    ...more,
  });
  if (dream) attackAdds(p, { lightning: holyAttack(p, 'holyShock', 1, {}, DREAM) });
  return shownDamage(p, build({ [skill]: 1 } as never, passives), { id: skill as never, level: 1 })!.min;
}

describe("Dream's Holy Shock never shrinks as the weapon or its added damage grows (HOR-8990)", () => {
  const heroes: [string, ClassName, string, Item, Item][] = [
    ['a Barbarian with a Beast', 'barbarian', 'whirlingAxes', runeword('Beast', 'Crowbill', 2430), runeword('Beast', 'Crowbill', 2430, true)],
    ['an Assassin with a Mosaic', 'assassin', 'dragonClaw', runeword('Mosaic', 'Suwayyah', 250), runeword('Mosaic', 'Suwayyah', 250, true)],
  ];

  test.each(heroes)("the aura's part on an ethereal base is at least its normal twin's: %s", (_, cls, skill, normal, ethereal) => {
    const aura = (w: Item) => dreamHit(cls, skill, w) - dreamHit(cls, skill, w, {}, false);
    expect(aura(ethereal) / aura(normal)).toBeGreaterThanOrEqual(1 - 1e-9);
    expect(dreamHit(cls, skill, ethereal)).toBeGreaterThan(dreamHit(cls, skill, normal));
  });

  test.each(heroes)('a +damage ring, a fire ring or a lightning ring raises the hit: %s', (_, cls, skill, normal) => {
    const plain = dreamHit(cls, skill, normal);
    for (const more of [damageRing, fireRing, lightningRing]) expect(dreamHit(cls, skill, normal, { ring2: more })).toBeGreaterThan(plain);
  });

  test("its Attack Damage rises from the plain base, so a hero without an ethereal base, +damage or elements keeps it", () => {
    const rise = (average: number, lightning: number) => 1 + (6 * Math.sqrt(average + lightning) - 6 * Math.sqrt(average)) / 100;
    const worn = (weapon: Item, more: Partial<Record<EquipSlot, Item>> = {}) => {
      const p = heroOf('barbarian', 99, historyOf(98, { strength: 150 }), {}, { weapon, ...more });
      const lightning = holyAttack(p, 'holyShock', 1, {}, DREAM);
      attackAdds(p, { lightning });
      return { p, lightning };
    };
    // A Crowbill's 14-34: 24 D2 points, normal or ethereal, with a +damage ring or a fire ring.
    for (const [weapon, more] of [
      [runeword('Beast', 'Crowbill', 2430), {}],
      [runeword('Beast', 'Crowbill', 2430, true), {}],
      [runeword('Beast', 'Crowbill', 2430), { ring2: damageRing }],
      [runeword('Beast', 'Crowbill', 2430), { ring2: fireRing }],
    ] as [Item, Partial<Record<EquipSlot, Item>>][]) {
      const { p, lightning } = worn(weapon, more);
      expect(p.attackAddsDamage).toBeCloseTo(rise(24, lightning), 9);
    }
  });
});

// A bigger base (HOR-9040): what skills add took its share of the skill's old blow against the worn base's damage, so
// deep in gear's +skills it fell about as 1 / the base's average, more than the base's own damage gained, and a bigger
// base lowered the hit: Beast with Dream 0.71 times as hard on a Berserker Axe as on a Crowbill, Mosaic on Suwayyah 0.91
// times Greater Talons'. Players hunted the weakest bases. It's measured against one base's now
// (items.ts AURA_REFERENCE_AVERAGE), so the base's own damage only adds (the owner, 3 Dec: "better base should do more
// damage").
type Adds = 'own' | 'dream' | 'enchant' | 'claws';
const weaponOf = (base: string): Item => ({ id: `w-${base}`, base, type: 'weapon', rarity: 'runeword', name: 'Test', level: 99, mods: [{ stat: 'enhancedDamage', value: 300 }] });

/** A level 99 hero's hover hit with `skill` (at its card's top), on `base`, at +`depth` all skills, with `adds` or without. */
function auraHit(cls: ClassName, skill: string, passives: Record<string, number>, adds: Adds, base: string, depth: number, on = true) {
  const p = heroOf(cls, 99, historyOf(98, { strength: 150, dexterity: 150, vitality: 400 }), passives as never, {
    weapon: weaponOf(base),
    ring1: ring('skills', [{ stat: 'allSkills', value: depth }]),
  });
  if (adds === 'own' && !on) attackAdds(p, null);
  if (adds === 'dream' && on) attackAdds(p, { lightning: holyAttack(p, 'holyShock', 1, {}, DREAM) });
  if (adds === 'enchant' && on) enchantAdds(p, enchantFire(30));
  if (adds === 'claws') fireClawsAdds(p, on ? fireClawsFire(castWorld(cls, [], p)) : 0);
  const level = SKILLS[skill as SkillId].maxLevel ?? 1;
  return shownDamage(p, build({ [skill]: level } as never, passives as never), { id: skill as never, level })!.min;
}

// Bases by their D2 average: Crowbill 24, Greater Talons 28, Phase Blade 33, Runic Talons 34, Suwayyah 45.5, Berserker
// Axe 47.5.
const AURA_BUILDS: [string, ClassName, string, Record<string, number>, Adds, string[]][] = [
  ["the Paladin's own Holy Shock", 'paladin', 'zeal', { holyShock: 5 }, 'own', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
  ["the Paladin's own Holy Fire", 'paladin', 'zeal', { holyFire: 5 }, 'own', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
  ["the Paladin's own Holy Freeze", 'paladin', 'zeal', { holyFreeze: 5 }, 'own', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
  ["Dream on a Barbarian's Whirling Axes", 'barbarian', 'whirlingAxes', { throwingMastery: 5 }, 'dream', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
  ["Dream on a Barbarian's Frenzy", 'barbarian', 'frenzy', {}, 'dream', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
  ["Dream on an Assassin's Dragon Claw", 'assassin', 'dragonClaw', {}, 'dream', ['Greater Talons', 'Runic Talons', 'Suwayyah']],
  ["Enchant on an Assassin's Dragon Claw", 'assassin', 'dragonClaw', {}, 'enchant', ['Greater Talons', 'Runic Talons', 'Suwayyah']],
  ["Enchant on a Barbarian's Whirlwind", 'barbarian', 'whirlwind', {}, 'enchant', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
  ["Fire Claws on a Druid's Fury", 'druid', 'fury', { fireClaws: 5 }, 'claws', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
  ["Fire Claws on a Druid's Maul", 'druid', 'maul', { fireClaws: 5 }, 'claws', ['Crowbill', 'Phase Blade', 'Berserker Axe']],
];

describe('A base with more damage never lowers the hit of what auras and skills add (HOR-9040)', () => {
  test.each(AURA_BUILDS)('%s: a bigger base hits at least as hard, and adds at least as much, at +20, +60 and +130', (_, cls, skill, passives, adds, bases) => {
    for (const depth of [20, 60, 130]) {
      const hits = bases.map((base) => auraHit(cls, skill, passives, adds, base, depth));
      const parts = bases.map((base, i) => hits[i] - auraHit(cls, skill, passives, adds, base, depth, false));
      for (let i = 1; i < bases.length; i++) {
        expect(hits[i], `${bases[i]} against ${bases[i - 1]} at +${depth}`).toBeGreaterThan(hits[i - 1]);
        expect(parts[i] / parts[i - 1], `the aura's part, ${bases[i]} against ${bases[i - 1]} at +${depth}`).toBeGreaterThanOrEqual(1 - 1e-9);
      }
    }
  });

  // The small bases players ran these on keep their hit (498dd6601's, before HOR-9040): a Crowbill's to the digit, Greater
  // Talons' and Phase Blade's a few percent more.
  test.each([
    ['a Barbarian with Dream, Whirlwind on a Crowbill, +130', 'barbarian', 'whirlwind', {}, 'dream', 'Crowbill', 130, 41683, 1],
    ['an Assassin with Dream, Dragon Claw on Greater Talons, +130', 'assassin', 'dragonClaw', {}, 'dream', 'Greater Talons', 130, 163167, 1.044],
    ['a Paladin with Holy Shock, Zeal on a Phase Blade, +60', 'paladin', 'zeal', { holyShock: 5 }, 'own', 'Phase Blade', 60, 15992, 1.006],
    ['a Druid with Fire Claws, Fury on a Crowbill, +20', 'druid', 'fury', { fireClaws: 5 }, 'claws', 'Crowbill', 20, 87864, 1],
  ] as [string, ClassName, string, Record<string, number>, Adds, string, number, number, number][])('%s keeps its hit', (_, cls, skill, passives, adds, base, depth, before, ratio) => {
    expect(auraHit(cls, skill, passives, adds, base, depth) / before).toBeCloseTo(ratio, 2);
  });
});
