// Dual wielding (HOR-374): as in D2 the Barbarian holds a second one-handed weapon and the Assassin a second claw in the
// shield's place; each hand's blows strike with its own weapon's damage and its other damage-related stats (HOR-4644),
// Double Swing, Frenzy, Double Throw and Dragon Claw use both hands in turn, and Whirlwind both at each hit.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, SKILLS } from './castWorld.ts';
import { blowElements, leftHand } from '../src/game/combat.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import type { HeroView } from '../src/game/heroView.ts';
import {
  applyGear,
  canDualWield,
  displacedBy,
  equipSlotFor,
  fitsSlot,
  gearMana,
  gearTotals,
  handsFit,
  leftHandTotals,
  offhandShare,
  type EquipSlot,
  type Item,
} from '../src/game/items.ts';
import { readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { heroNumbers } from '../src/game/heroStats.ts';
import { newPlayer } from '../src/game/player.ts';
import { asLeftHand, strikeStats } from '../src/game/strikes.ts';
import { gearSkillKits } from '../src/game/gearSkills.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

void SKILLS;

let ids = 0;
/** A weapon of `base` whose own Attack Damage is `attack` (its base's implicit), with `mods` besides. */
const weapon = (base: string, attack: number, mods: Item['mods'] = []): Item => ({
  id: `w${++ids}`,
  base,
  type: 'weapon',
  rarity: 'magic',
  name: base,
  level: 1,
  mods: [{ stat: 'attackDamage', value: attack, implicit: true }, ...mods],
});
const shield = (): Item => ({ id: `s${++ids}`, base: 'Buckler', type: 'shield', rarity: 'normal', name: 'Buckler', level: 1, mods: [] });

describe('which weapons go in the left hand (HOR-374)', () => {
  test("the Barbarian's one-handed weapons and two-handed swords, the Assassin's claws, and no one else's", () => {
    expect(canDualWield(weapon('Short Sword', 10), 'barbarian')).toBe(true);
    expect(canDualWield(weapon('Two-Handed Sword', 10), 'barbarian')).toBe(true);
    expect(canDualWield(weapon('Dagger', 10), 'barbarian')).toBe(true);
    expect(canDualWield(weapon('Short Bow', 10), 'barbarian')).toBe(false);
    expect(canDualWield(weapon('Katar', 10), 'barbarian')).toBe(false);
    expect(canDualWield(weapon('Katar', 10), 'assassin')).toBe(true);
    expect(canDualWield(weapon('Short Sword', 10), 'assassin')).toBe(false);
    for (const cls of ['amazon', 'druid', 'necromancer', 'paladin', 'sorceress'] as ClassName[]) {
      expect(canDualWield(weapon('Short Sword', 10), cls), cls).toBe(false);
    }
  });

  test("the shield slot takes them for those classes only, and a slot told no class takes none", () => {
    const sword = weapon('Short Sword', 10);
    expect(fitsSlot(sword, 'shield', 'barbarian')).toBe(true);
    expect(fitsSlot(sword, 'shield', 'paladin')).toBe(false);
    expect(fitsSlot(sword, 'shield')).toBe(false);
    expect(fitsSlot(sword, 'weapon', 'paladin')).toBe(true);
    expect(fitsSlot(shield(), 'shield', 'barbarian')).toBe(true);
  });

  test('equipping fills the empty left hand beside a weapon, as rings fill the free finger', () => {
    const axe = weapon('Hand Axe', 10);
    const sword = weapon('Short Sword', 10);
    expect(equipSlotFor(sword, { weapon: axe }, 'barbarian')).toBe('shield');
    expect(equipSlotFor(sword, {}, 'barbarian')).toBe('weapon');
    expect(equipSlotFor(sword, { weapon: axe, shield: shield() }, 'barbarian')).toBe('weapon');
    expect(equipSlotFor(sword, { weapon: axe }, 'paladin')).toBe('weapon');
    expect(equipSlotFor(sword, { weapon: axe })).toBe('weapon');
    // Beside a two-handed weapon there's no hand free.
    expect(equipSlotFor(sword, { weapon: weapon('Short Bow', 10) }, 'barbarian')).toBe('weapon');
    expect(equipSlotFor(weapon('Claws', 10), { weapon: weapon('Katar', 10) }, 'assassin')).toBe('shield');
    expect(equipSlotFor(weapon('Claws', 10), { weapon: weapon('Short Sword', 10) }, 'assassin')).toBe('weapon');
  });

  test('what goes on takes off what the other hand holds when the two don\'t go together, as in D2', () => {
    const offhand = { weapon: weapon('Hand Axe', 10), shield: weapon('Short Sword', 10) };
    const off = (item: Item, worn: Partial<Record<EquipSlot, Item>>, cls: ClassName, slot?: EquipSlot) => displacedBy(item, worn, cls, slot);
    // A two-handed weapon takes the second weapon off, as it does a shield; a second one beside it takes it off.
    expect(off(weapon('Short Bow', 10), offhand, 'barbarian')).toEqual(['shield']);
    expect(off(weapon('Long Sword', 10), offhand, 'barbarian')).toEqual([]);
    expect(off(weapon('Long Sword', 10), { weapon: weapon('Short Bow', 10) }, 'barbarian', 'shield')).toEqual(['weapon']);
    // The Assassin's second claw goes beside a claw only.
    const claws = { weapon: weapon('Katar', 10), shield: weapon('Claws', 10) };
    expect(off(weapon('Short Sword', 10), claws, 'assassin')).toEqual(['shield']);
    expect(off(weapon('Cestus', 10), claws, 'assassin')).toEqual([]);
    expect(off(weapon('Claws', 10), { weapon: weapon('Short Sword', 10) }, 'assassin', 'shield')).toEqual(['weapon']);
    expect(off(shield(), { weapon: weapon('Short Sword', 10) }, 'assassin')).toEqual([]);
    expect(handsFit(offhand, 'barbarian')).toBe(true);
    expect(handsFit({ weapon: weapon('Short Sword', 10), shield: weapon('Claws', 10) }, 'assassin')).toBe(false);
  });
});

describe("each hand's damage (HOR-374)", () => {
  const right = () => weapon('Long Sword', 30, [{ stat: 'enhancedDamage', value: 50 }, { stat: 'life', value: 10 }]);
  const left = () => weapon('Short Sword', 12, [{ stat: 'enhancedDamage', value: 100 }, { stat: 'fireMinDamage', value: 4 }, { stat: 'life', value: 7 }]);

  test("the totals are the right hand's, the left hand's Attack Damage its own, and the rest of both count", () => {
    const [r, l] = [right(), left()];
    const both = gearTotals({ weapon: r, shield: l });
    expect(both.attackDamage).toBeCloseTo(gearTotals({ weapon: r }).attackDamage);
    expect(both.offhandAttackDamage).toBeCloseTo(gearTotals({ weapon: l }).attackDamage);
    expect(both.enhancedDamage).toBe(50);
    expect(both.fireMinDamage).toBe(0);
    expect(both.life).toBe(17);
    // A second weapon is no shield: it blocks nothing.
    expect(both.shield).toBe(0);
    expect(gearTotals({ weapon: r }).offhandAttackDamage).toBeUndefined();
  });

  test('a weapon alone in the left hand strikes as the right would', () => {
    const l = left();
    expect(gearTotals({ shield: l })).toEqual(gearTotals({ weapon: l }));
  });

  test("the hero's left-hand blows are its Attack Damage over the right's, and taking it off ends that", () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const t = gearTotals({ weapon: right(), shield: left() });
    applyGear(p, t, 1);
    expect(p.offhand).toBeCloseTo((1 + t.offhandAttackDamage! / 100) / (1 + t.attackDamage / 100));
    expect(p.offhand).toBeCloseTo(offhandShare(t, p.level));
    // Its Enhanced Damage and fire damage are its own: the left hand hits the harder.
    expect(p.offhand!).toBeGreaterThan(1);
    applyGear(p, t, -1);
    expect(p.offhand).toBeUndefined();
    expect(p.weaponDamage).toBeCloseTo(1);
  });
});

describe("each hand's other damage-related stats (HOR-4644)", () => {
  const right = () => weapon('Long Sword', 30, [{ stat: 'crushingBlow', value: 20 }, { stat: 'lifeLeech', value: 6 }, { stat: 'attackSpeed', value: 20 }]);
  const left = () =>
    weapon('Short Sword', 12, [
      ...[{ stat: 'lifeLeech', value: 4 }, { stat: 'deadlyStrike', value: 30 }, { stat: 'fireMinDamage', value: 10 }, { stat: 'fireMaxDamage', value: 20 }] as Item['mods'],
      ...[{ stat: 'poisonMinDamage', value: 256, length: 50 }, { stat: 'poisonMaxDamage', value: 256 }, { stat: 'attackSpeed', value: 40 }] as Item['mods'],
      ...[{ stat: 'proc:hit:chargedBolt:5', value: 10 }, { stat: 'proc:struck:frostNova:3', value: 5 }, { stat: 'life', value: 7 }] as Item['mods'],
    ]);

  test("the totals are the right hand's, leftHandTotals the left's, and the speed both hands' average", () => {
    const both = gearTotals({ weapon: right(), shield: left() });
    expect([both.crushingBlow, both.lifeLeech, both.deadlyStrike, both.fireMinDamage, both.poisonMaxDamage]).toEqual([20, 6, 0, 0, 0]);
    expect(both['proc:hit:chargedBolt:5'] ?? 0).toBe(0);
    const l = leftHandTotals(both)!;
    expect([l.crushingBlow, l.lifeLeech, l.deadlyStrike, l.fireMinDamage, l['proc:hit:chargedBolt:5']]).toEqual([0, 4, 30, 10, 10]);
    expect(l.poisonMaxDamage).toBeGreaterThan(0);
    // A proc when struck, and life, are every blow's: both hands have them.
    for (const t of [both, l]) {
      expect(t['proc:struck:frostNova:3']).toBe(5);
      expect(t.life).toBe(7);
      expect(t.attackSpeed).toBe(30);
    }
    expect(leftHandTotals(gearTotals({ weapon: right() }))).toBeUndefined();
    expect(leftHandTotals(gearTotals({ weapon: right(), shield: shield() }))).toBeUndefined();
  });

  test("Mana Stolen from a weapon in each hand counts at half each, the two hands' average", () => {
    const [r, l] = [weapon('Long Sword', 30, [{ stat: 'manaLeech', value: 6 }]), weapon('Short Sword', 12, [{ stat: 'manaLeech', value: 2 }])];
    expect(gearMana({ weapon: r, shield: l }, 1).leech).toBe(4);
    expect(gearMana({ weapon: r }, 1).leech).toBe(6);
  });

  test("a left-hand blow strikes with the left hand's stats, and the right's come back after it", () => {
    const p = newPlayer('barbarian', {} as HeroView);
    applyGear(p, gearTotals({ weapon: right(), shield: left() }), 1);
    const s = strikeStats(p);
    const before = { ...s };
    expect([s.crushingBlow, s.lifeLeech, s.deadly]).toEqual([0.2, 0.06, 0]);
    expect(p.weaponElements).toBeUndefined();
    expect(p.gearPoison).toBeUndefined();
    expect(p.gearSkills?.['proc:hit:chargedBolt:5']).toBeUndefined();
    expect(p.gearSkills?.['proc:struck:frostNova:3']).toBe(5);
    asLeftHand({ player: p }, () => {
      expect(s.crushingBlow).toBeCloseTo(0);
      expect(s.lifeLeech).toBeCloseTo(0.04);
      expect(s.deadly).toBeCloseTo(0.3);
      expect(p.weaponElements?.fire).toBeGreaterThan(0);
      expect(p.gearPoison?.seconds).toBe(2);
      expect(p.gearSkills?.['proc:hit:chargedBolt:5']).toBe(10);
      expect(p.gearSkills?.['proc:struck:frostNova:3']).toBe(5);
    });
    expect(strikeStats(p)).toEqual(before);
    expect(p.weaponElements).toBeUndefined();
    expect(p.gearPoison).toBeUndefined();
    expect(p.gearSkills?.['proc:hit:chargedBolt:5']).toBeUndefined();
    applyGear(p, gearTotals({ weapon: right(), shield: left() }), -1);
    expect(p.leftHand).toBeUndefined();
  });

  test("the left hand's procs of another class's skill load its kit and art all the while, as the right hand's do", () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const lightsabre = weapon('Short Sword', 12, [{ stat: 'proc:hit:chainLightning:5', value: 10 }]);
    applyGear(p, gearTotals({ weapon: right(), shield: lightsabre }), 1);
    expect(p.gearSkills?.['proc:hit:chainLightning:5']).toBeUndefined();
    expect(gearSkillKits(p).map(([kit, id]) => [kit.id, id])).toEqual([['sorceress', 'chainLightning']]);
  });

  test('with one weapon a left-hand blow is a right-hand one', () => {
    const p = newPlayer('barbarian', {} as HeroView);
    applyGear(p, gearTotals({ weapon: left() }), 1);
    const before = { ...strikeStats(p) };
    asLeftHand({ player: p }, () => expect(strikeStats(p)).toEqual(before));
  });
});

describe('the stats screen shows both hands (HOR-374)', () => {
  const attack = (equipped: Partial<Record<EquipSlot, Item>>) => {
    const p = hero('barbarian', equipped);
    const start = CLASS_ATTRIBUTES.barbarian;
    return heroNumbers(p, build({ doubleSwing: 1 }), { attributes: start, start, gear: [], gold: 0 }).stats.find((s) => s.label === 'Attack Damage')!;
  };

  test("Attack Damage reads the right hand's, then the left's", () => {
    expect(attack({ weapon: weapon('Long Sword', 30), shield: weapon('Short Sword', 10) }).value).toBe('+30% / +10%');
    expect(attack({ weapon: weapon('Long Sword', 30) }).value).toBe('+30%');
    expect(attack({ weapon: weapon('Long Sword', 30), shield: shield() }).value).toBe('+30%');
  });
});

/** A level-1 hero of `cls` wearing `equipped`, with no critical strikes to blur the hits. */
function hero(cls: ClassName, equipped: Partial<Record<EquipSlot, Item>>) {
  const p = newPlayer(cls, {} as HeroView);
  applyGear(p, gearTotals(equipped), 1);
  return p;
}

/** The hits one cast of `id` deals to a monster at `x` in front of the hero. */
function hitsOf(cls: ClassName, equipped: Partial<Record<EquipSlot, Item>>, id: SkillId, x = 40) {
  const target = dummy(x, 0);
  const world = castWorld(cls, [target], hero(cls, equipped));
  expect(castOnce(world, build({ [id]: 1 }), id)).toBe(true);
  return { hits: target.hits, share: leftHand(world) };
}

describe('the two-weapon skills use both hands (HOR-374)', () => {
  const strong = () => weapon('Long Sword', 30);
  const weak = () => weapon('Short Sword', 10);

  test('Double Swing and Frenzy: the right hand, then the left with its own damage', () => {
    for (const id of ['doubleSwing', 'frenzy'] as const) {
      const { hits, share } = hitsOf('barbarian', { weapon: strong(), shield: weak() }, id);
      expect(share).toBeLessThan(1);
      expect(hits.length, id).toBe(2);
      expect(hits[1] / hits[0], id).toBeCloseTo(share);
    }
  });

  test('Double Throw: an axe from each hand, each with its weapon', () => {
    const { hits, share } = hitsOf('barbarian', { weapon: strong(), shield: weak() }, 'doubleThrow', 120);
    expect(hits.length).toBe(2);
    expect(hits[1] / hits[0]).toBeCloseTo(share);
  });

  test("a screen's numbers note nothing a blow reads: the hands' split stays her last blow's (HOR-7457)", () => {
    // What the character screen or a run's record works out between ticks on the live page, which its replay never
    // draws: it noted each skill's split by hand, and an axe still in the air read it as it landed.
    const fire = (min: number, max: number): Item['mods'] => [
      { stat: 'fireMinDamage', value: min },
      { stat: 'fireMaxDamage', value: max },
    ];
    const target = dummy(120, 0);
    const world = castWorld('barbarian', [target], hero('barbarian', { weapon: weapon('Long Sword', 30, fire(20, 40)), shield: weapon('Short Sword', 10, fire(5, 9)) }));
    const learned = build({ doubleThrow: 1 });
    expect(castOnce(world, learned, 'doubleThrow')).toBe(true);
    const share = leftHand(world);
    const split = JSON.stringify(blowElements({ player: world.player, source: 'doubleThrow' }));
    expect(split).not.toBe(undefined);
    // Worked out at a level the cast didn't play: a screen's synergies are its own.
    expect(shownDamage(world.player, learned, { id: 'doubleThrow', level: 5 })).not.toBeNull();
    expect(leftHand(world)).toBe(share);
    expect(JSON.stringify(blowElements({ player: world.player, source: 'doubleThrow' }))).toBe(split);
  });

  test('Whirlwind: each hit strikes with both hands, the right then the left, as D2\'s does with two melee weapons (HOR-4644)', () => {
    const one = hitsOf('barbarian', { weapon: strong() }, 'whirlwind');
    const { hits, share } = hitsOf('barbarian', { weapon: strong(), shield: weak() }, 'whirlwind');
    expect(one.hits.length).toBeGreaterThan(1);
    expect(hits.length).toBe(2 * one.hits.length);
    for (let i = 0; i < hits.length; i += 2) expect(hits[i + 1] / hits[i]).toBeCloseTo(share);
  });

  test("Dragon Claw: the Assassin's right claw, then her left", () => {
    const { hits, share } = hitsOf('assassin', { weapon: weapon('Claws', 30), shield: weapon('Katar', 10) }, 'dragonClaw');
    expect(hits.length).toBe(2);
    expect(hits[1] / hits[0]).toBeCloseTo(share);
  });

  test('with one weapon (or none) they work as before: every blow the right hand\'s', () => {
    for (const equipped of [{ weapon: strong() }, { weapon: strong(), shield: shield() }, {}]) {
      const swing = hitsOf('barbarian', equipped, 'doubleSwing');
      expect(swing.share).toBe(1);
      expect(swing.hits.length).toBe(2);
      expect(swing.hits[1]).toBeCloseTo(swing.hits[0]);
      const thrown = hitsOf('barbarian', equipped, 'doubleThrow', 120);
      expect(thrown.hits.length).toBe(2);
      expect(thrown.hits[1]).toBeCloseTo(thrown.hits[0]);
    }
  });
});

describe('saves with a weapon in each hand (HOR-374)', () => {
  const save = (equippedByClass: Save['equippedByClass']): Save => ({
    version: 26,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: {},
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass,
    stockByClass: {},
    gambleByClass: {},
  });
  const read = async (s: Save) => readSaveCode(await saveCode(s));

  test("a code carries the Barbarian's two swords and the Assassin's two claws, and old codes' shields", async () => {
    const s = save({
      barbarian: { weapon: weapon('Long Sword', 30), shield: weapon('Two-Handed Sword', 20) },
      assassin: { weapon: weapon('Katar', 10), shield: weapon('Claws', 12) },
      paladin: { weapon: weapon('Short Sword', 10), shield: shield() },
    });
    expect(await read(s)).toEqual({ save: s });
  });

  test('read strictly: a second weapon a class can\'t hold there is no save', async () => {
    const refused = { error: "That code doesn't hold a save D2 Survivors can use." };
    expect(await read(save({ paladin: { weapon: weapon('Short Sword', 10), shield: weapon('Short Sword', 10) } }))).toEqual(refused);
    expect(await read(save({ barbarian: { weapon: weapon('Short Sword', 10), shield: weapon('Short Bow', 10) } }))).toEqual(refused);
    expect(await read(save({ barbarian: { weapon: weapon('Short Bow', 10), shield: weapon('Short Sword', 10) } }))).toEqual(refused);
    expect(await read(save({ assassin: { weapon: weapon('Short Sword', 10), shield: weapon('Claws', 10) } }))).toEqual(refused);
  });
});
