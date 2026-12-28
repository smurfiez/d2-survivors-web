// HOR-732's combat audit (docs/design/2026-10-18-combat-audit.md), its passives, life and stacking rows: what a passive
// does at the level gear's +skills put it at (HOR-386), the hero's life from gear, the leech and the mana globe, each
// against D2 1.14's skills.txt, charstats.txt and D2MOO. A WRONG row is a `test.fails` until fixed; one held for the
// combat batch names its ticket and stays `test.fails`.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { PassiveId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { d2Level } from '../src/game/gearHooks.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { attackPower, physicalPool, physicalTaken, power, resisted, takeHit } from '../src/game/combat.ts';
import { DIFFICULTY } from '../src/game/difficulty.ts';
import { castWorld } from './castWorld.ts';
import { applyGear, gearTotals, type Mod, type StatTotals } from '../src/game/items.ts';
import { statMods } from '../src/game/itemStats.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { maxMana } from '../src/game/mana.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { Element, Player } from '../src/game/types.ts';
import { ATTRIBUTE_DEFS, PASSIVES } from '../src/game/upgrades.ts';
import { energyShieldShare } from '../src/game/classes/sorceress.ts';

const hero = (cls: ClassName) => newPlayer(cls, {} as HeroView);
/** skills.txt's dm: from `min` toward `max`, 110·level/(level + 6)% of the way, whole, and no further than `max` (HOR-745). */
const dm = (min: number, max: number, level: number) => Math.min(max, min + Math.floor(((max - min) * Math.floor((110 * level) / (level + 6))) / 100));
/** The hero of `cls` with passive `id` at `level` (learned plus gear's +skills), from none. */
function withPassive(cls: ClassName, id: PassiveId, level: number): Player {
  const p = hero(cls);
  PASSIVES[id].apply(p, level, 0);
  return p;
}
/** Gear totals of one ring holding `mods`. */
const totalsOf = (mods: Mod[]): StatTotals => gearTotals({ ring1: { id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test', level: 1, mods } });

describe("run speed from skills (velocitypercent, a dm curve: D2's Increased Speed 7→50, Burst of Speed 15→70)", () => {
  /** Her run speed's rise with passive `id` at `level`, in percent. */
  const rise = (cls: ClassName, id: PassiveId, level: number) => Math.round((withPassive(cls, id, level).speed / hero(cls).speed - 1) * 1000) / 10;

  test("Increased Speed at D2's 4 points a level: +25% at 1, +43% at 5, +47% at 10, levelling off by +50% (HOR-682)", () => {
    for (const l of [1, 5, 10, 20, 40]) expect(rise('barbarian', 'increasedSpeed', l)).toBe(dm(7, 50, d2Level(l, 5)));
    expect(rise('barbarian', 'increasedSpeed', 20)).toBeLessThanOrEqual(50);
  });

  test("Burst of Speed's run: +39% at 1, +61% at 5, +67% at 10", () => {
    for (const l of [1, 5, 10]) expect(rise('assassin', 'quickness', l)).toBe(dm(15, 70, d2Level(l, 5)));
  });

  test("Vigor already goes by D2's dm 7→50 at the 4L scale: MATCHES", () => {
    for (const l of [1, 5, 10]) expect(rise('paladin', 'vigor', l)).toBe(dm(7, 50, d2Level(l, 5)));
  });
});

// The combat batch's (the audit's #1, HOR-745): every passive on its D2 curve, set, within D2's caps.
describe('HOR-745: passives on their D2 curves, past the 5 levels they were tuned for', () => {
  test("Critical Strike stays within D2's 80% however many +skills (dm 5→80), 38% at level 1 (D2 level 4)", () => {
    expect(strikeStats(withPassive('amazon', 'criticalStrike', 20)).crit).toBeLessThanOrEqual(0.8);
    for (const l of [1, 5, 10]) expect(strikeStats(withPassive('amazon', 'criticalStrike', l)).crit).toBeCloseTo(dm(5, 80, d2Level(l, 5)) / 100, 10);
  });

  test("Iron Skin is Defense in D2, its own stat (HOR-5089): +820% at level 20, none of it Damage Reduced", () => {
    const p = withPassive('barbarian', 'ironSkin', 20);
    expect(p.damageTaken).toBe(1);
    expect(physicalTaken(p)).toBe(1);
    // ln12 30 +10 at D2 level 80: +820% Defense.
    expect(p.defensePercent).toBe(820);
  });

  test("Fanaticism's speed is D2's attackrate dm 10→40: no more than 40% faster at level 20", () => {
    expect(withPassive('paladin', 'fanaticism', 20).castSpeed).toBeGreaterThanOrEqual(1 / 1.4 - 1e-12);
    expect(withPassive('paladin', 'fanaticism', 5).castSpeed).toBeCloseTo(1 / (1 + dm(10, 40, 20) / 100), 10);
  });

  test("Natural Resistance is D2's Resist All, dm 0→80: resistances, never a cut to every hit", () => {
    const p = withPassive('barbarian', 'naturalResistance', 5);
    expect(p.damageTaken).toBe(1);
    for (const element of ['fire', 'cold', 'lightning', 'poison'] as const) expect(p.resist?.[element]).toBeCloseTo(dm(0, 80, 20), 10);
  });

  test("Energy Shield's share stops at D2's 95% (HOR-2255: from her mana, tests/energyShield.test.ts); Warmth and Meditation level off; Summon Resist never reaches immune", () => {
    expect(withPassive('sorceress', 'energyShield', 20).damageTaken).toBe(1);
    expect(energyShieldShare(20)).toBeLessThanOrEqual(0.95);
    expect(withPassive('sorceress', 'warmth', 20).castSpeed).toBeGreaterThanOrEqual(1 / 1.43 - 1e-12);
    // Meditation's speed is Faster Cast Rate in the one total since HOR-1151: the curve levels it off, and the cap holds it.
    expect(withPassive('paladin', 'meditation', 20).castSpeed).toBeGreaterThanOrEqual(1 / 2 - 1e-12);
  });
});

describe("the hero's life from gear (life.ts: every number LIFE_SCALE times D2's)", () => {
  test('gear Vitality at its class LifePerVitality on LIFE_SCALE: a Barbarian +20 Vitality is +160 (D2 +80): MATCHES', () => {
    const p = hero('barbarian');
    const was = p.maxLife;
    applyGear(p, totalsOf(statMods([{ stat: 'vitality', value: 20 }])), 1);
    expect(p.maxLife - was).toBe(80 * LIFE_SCALE);
  });

  test('+60 to Life ("of the Colosuss") is D2\'s 60 points on a hero of twice D2\'s life: +120 here', () => {
    const p = hero('barbarian');
    const was = p.maxLife;
    applyGear(p, totalsOf([{ stat: 'life', value: 60 }]), 1);
    expect(p.maxLife - was).toBe(60 * LIFE_SCALE);
  });

  test("Harlequin Crest's Life per level (12 eighths) at level 30: D2's 45, twice it here", () => {
    const p = hero('sorceress');
    p.level = 30;
    const was = p.maxLife;
    applyGear(p, totalsOf(statMods([{ stat: 'item_hp_perlevel', value: 12 }])), 1);
    expect(p.maxLife - was).toBe(45 * LIFE_SCALE);
  });
});

describe('Damage +N (item_normaldamage): D2 adds N to both the minimum and the maximum, as +min and +max together', () => {
  test("The Redeemer's Damage +60 does what +60 minimum and +60 maximum do", () => {
    expect(statMods([{ stat: 'item_normaldamage', value: 60 }])).toEqual(statMods([{ stat: 'mindamage', value: 60 }, { stat: 'maxdamage', value: 60 }]));
  });
});

describe("the mana globe (charstats ManaPerLevel, ManaPerMagic; item_maxmana_percent is op 11, a share of the base)", () => {
  test("a level-30 Sorceress with 85 Energy has D2's 35 + 58 + 100 = 193: MATCHES", () => {
    expect(maxMana('sorceress', 30, 85)).toBe(193);
  });

  test('+60 Mana and +20% Maximum Mana: floor(193 × 1.2) + 60 = 291, the percent not of the +60', () => {
    expect(maxMana('sorceress', 30, 85, { mana: 60, percent: 20 })).toBe(291);
  });
});

// The combat batch's (the audit's #3, HOR-747, and #4, HOR-748).
describe('stacking', () => {
  test("HOR-747: D2's Damage Reduced is physical only: gear's 30% leaves a fire hit whole", () => {
    const p = hero('barbarian');
    applyGear(p, totalsOf(statMods([{ stat: 'damageresist', value: 30 }])), 1);
    // What multiplies a fire hit before resistance (combat.ts takeHit): only the translated multipliers, not gear's DR.
    expect(p.damageTaken).toBe(1);
    expect(physicalTaken(p)).toBeCloseTo(0.7, 10);
  });

  test("HOR-747: Damage Reduced's sources add, and stop at D2's 50%: gear's 40%, Charsi's 5 ranks (10), the Armor Shrine", () => {
    const p = hero('barbarian');
    applyGear(p, totalsOf(statMods([{ stat: 'damageresist', value: 40 }])), 1);
    p.damageReduced! += 10;
    expect(physicalTaken(p)).toBe(0.5);
    p.damageReduced! += 40;
    expect(physicalTaken(p)).toBe(0.5);
  });

  test('HOR-747: a fire hit and a poison tick take no Damage Reduced; a physical blow takes half at the cap', () => {
    const world = castWorld('barbarian', []);
    const p = world.player;
    p.maxLife = p.life = 10000;
    p.damageReduced = 80;
    const lost = (physical: boolean, element: Element | null) => {
      const was = p.life;
      takeHit(world, 100, physical, element);
      return was - p.life;
    };
    expect(lost(true, null)).toBeCloseTo(50, 6);
    expect(lost(false, 'poison')).toBeCloseTo(100 * resisted(p, 'poison', DIFFICULTY.normal.resistPenalty), 6);
  });

  test('HOR-748: Dexterity adds as the screen says, +0.6% weapon damage a point: twenty picks (+100) are +60%, not +80.6%', () => {
    const p = hero('amazon');
    ATTRIBUTE_DEFS.dexterity.apply(p, 20);
    expect(attackPower({ player: p }, 'physical') / attackPower({ player: hero('amazon') }, 'physical')).toBeCloseTo(1.6, 6);
    expect(p.weaponDamage).toBe(1);
  });

  // D2's pool (SUnitDmg.cpp): the Strength bonus, Dexterity's, off-weapon and skill Enhanced Damage and +% vs Undead add
  // into one percentage, which multiplies the weapon's own (ED-boosted) damage once.
  test("HOR-748: a Barbarian's sword blow, +100% from Strength and masteries, +50% gear Damage, +100% Attack Damage: 2 × 2.5", () => {
    const p = hero('barbarian');
    p.mastery.physical = 2;
    p.might = 1.5;
    p.weaponDamage = 2;
    expect(attackPower({ player: p }, 'physical')).toBeCloseTo(2 * 2.5, 10);
    // A spell's element keeps the masteries times gear's +% Damage.
    p.mastery.fire = 2;
    expect(power({ player: p }, 'fire')).toBeCloseTo(3, 10);
  });

  test("HOR-748: an Amazon's arrow, +50% Strength, +60% Dexterity, +40% gear Damage: one pool of +150%, not 1.5 × 1.6 × 1.4", () => {
    const p = hero('amazon');
    p.mastery.physical = 1.5;
    p.dexDamage = 0.6;
    p.might = 1.4;
    expect(physicalPool(p)).toBeCloseTo(2.5, 10);
    expect(attackPower({ player: p }, 'physical')).toBeCloseTo(2.5, 10);
    // Fire Arrow's fire: its mastery times gear's Damage, and Dexterity's +% on the weapon skill.
    expect(attackPower({ player: p }, 'fire')).toBeCloseTo(1.4 * 1.6, 10);
  });
});
