// The character screen's numbers through a change of gear (HOR-222): gear that raises damage raises the shown hit by
// exactly as much, a preview reads the hero with an item swapped in and leaves it exactly as it was, and the preview's
// greens and reds go the way the numbers do. Also the Paladin's auras, which strike on their own: a shown hit is a
// real one.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, expectHits, measure } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { change, diffNumbers } from '../src/game/character.ts';
import { fireBoltDamage } from '../src/game/classes/sorceress.ts';
import { heroNumbers, withGear } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearProperties, gearTotals, type Item, type Mod } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { rateText, shownDamage, totalDamage } from '../src/game/skillDamage.ts';
import { SKILLS, softScale } from '../src/game/skills.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { CLASS_ATTRIBUTES, PASSIVES } from '../src/game/upgrades.ts';
import type { Player } from '../src/game/types.ts';

const ring = (mods: Mod[], id = 'ring'): Item => ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test Ring', level: 1, mods });
const hero = () => newPlayer('sorceress', {} as HeroView);
const numbers = (p: Player, learned = build({ fireBolt: 4, iceBlast: 3 })) => {
  const start = CLASS_ATTRIBUTES[p.cls];
  return heroNumbers(p, learned, { attributes: start, start, gear: [], gold: 0 });
};
/** Everything about the hero but its sprite, and its strike stats, to the last digit. */
const state = (p: Player) => JSON.stringify({ ...p, sprite: null, strikes: strikeStats(p) });

describe('gear raises the shown damage as it raises the cast', () => {
  test('+30% Damage raises every shown hit and second by exactly 1.3', () => {
    const p = hero();
    const before = shownDamage(p, build({ fireBolt: 4 }), { id: 'fireBolt', level: 4 })!;
    applyGear(p, gearTotals({ ring1: ring([{ stat: 'damage', value: 30 }]) }), 1);
    const after = shownDamage(p, build({ fireBolt: 4 }), { id: 'fireBolt', level: 4 })!;
    expect(after.min / before.min).toBeCloseTo(1.3, 9);
    expect(after.perSecond! / before.perSecond!).toBeCloseTo(1.3, 9);
  });

  test('+1 to All Skills casts at the next level; Faster Cast Rate only raises the second', () => {
    const p = hero();
    applyGear(p, gearTotals({ ring1: ring([{ stat: 'allSkills', value: 1 }]) }), 1);
    const shown = shownDamage(p, build({ fireBolt: 4 }), { id: 'fireBolt', level: 4 })!;
    expect(shown.level).toBe(5);
    // Its hit at card 4 grown by the gear level, along D2's curve where it outgrows Fire Bolt's own (HOR-3526).
    expect(shown.min).toBeCloseTo(fireBoltDamage(4) * softScale(p, SKILLS.fireBolt, 4, 1, 'fireBolt'), 9);
    expect(shown.min).toBeGreaterThanOrEqual(fireBoltDamage(5));
    const fast = hero();
    applyGear(fast, gearTotals({ ring1: ring([{ stat: 'fcr', value: 25 }]) }), 1);
    const quick = shownDamage(fast, build({ fireBolt: 4 }), { id: 'fireBolt', level: 4 })!;
    const plain = shownDamage(hero(), build({ fireBolt: 4 }), { id: 'fireBolt', level: 4 })!;
    expect(quick.min).toBe(plain.min);
    // The cast rate for 25% FCR (fcr.ts, HOR-746, HOR-1272): 100 + 160·25/145.
    expect(quick.perSecond! / plain.perSecond!).toBeCloseTo((100 + (160 * 25) / 145) / 100, 9);
  });
});

describe("gear's D2 weapon properties reach the shown damage as they reach the hits (HOR-227)", () => {
  // A weapon skill's blow, cast in the stub world: Jab's thrusts go through attackPower and strike().
  const jab = (player: Player) => measure('amazon', build({ jab: 3 }), 'jab', { player, at: [30, 0] });
  const amazon = (mods: Mod[]) => {
    const p = newPlayer('amazon', {} as HeroView);
    applyGear(p, gearTotals({ gloves: { ...ring(mods), base: 'Leather Gloves', type: 'gloves' } }), 1);
    return p;
  };

  test('added fire damage raises the blow, and the shown hit with it; a poison dose is a poison, not the blow (HOR-3566)', () => {
    seedRandom(3);
    const plain = jab(newPlayer('amazon', {} as HeroView));
    const fiery = jab(amazon([
      { stat: 'fireMinDamage', value: 5 },
      { stat: 'fireMaxDamage', value: 15 },
    ]));
    expectHits(fiery.hits, fiery.shown);
    expect(fiery.shown!.min).toBeGreaterThan(plain.shown!.min);
    seedRandom(3);
    const poisoned = jab(amazon([
      { stat: 'poisonMinDamage', value: 40, length: 50 },
      { stat: 'poisonMaxDamage', value: 60 },
    ]));
    expect(poisoned.shown).toEqual(plain.shown);
  });

  test('Increased Attack Speed shortens the recharge: the second goes up, the hit stays', () => {
    const plain = shownDamage(newPlayer('amazon', {} as HeroView), build({ jab: 3 }), { id: 'jab', level: 3 })!;
    const quick = shownDamage(amazon([{ stat: 'attackSpeed', value: 40 }]), build({ jab: 3 }), { id: 'jab', level: 3 })!;
    expect(quick.min).toBe(plain.min);
    // A weapon skill's attack rate (weaponRecipe.ts attackRate, HOR-6337): its 40% whole, through the cast rate's curve
    // (fcr.ts, HOR-1272), less her Short Bow's speed (weapons.txt WSM 5).
    expect(quick.perSecond! / plain.perSecond!).toBeCloseTo((100 + (160 * 40) / 160 - 5) / (100 - 5), 9);
  });

  test("the character screen lists them, with what each does on hover", () => {
    const totals = gearTotals({ ring1: ring([{ stat: 'attackSpeed', value: 20 }, { stat: 'coldMinDamage', value: 2 }, { stat: 'coldMaxDamage', value: 6 }]) });
    const p = newPlayer('amazon', {} as HeroView);
    const stats = heroNumbers(p, build({ jab: 1 }), { attributes: CLASS_ATTRIBUTES.amazon, start: CLASS_ATTRIBUTES.amazon, gear: gearProperties(totals, 1), gold: 0 }).stats;
    const speed = stats.find((s) => s.label === 'Increased Attack Speed')!;
    expect(speed).toMatchObject({ value: '+20%', num: 20 });
    expect(speed.hint?.[0]).toContain('Faster Cast Rate');
    expect(stats.find((s) => s.label === 'Cold Damage')).toMatchObject({ value: '2-6', num: 6 });
  });
});

describe("the Damage box is the build's damage a second (HOR-906)", () => {
  const damage = (p: Player) => numbers(p).stats.find((s) => s.label === 'Damage')!;

  test("it's every skill's second added up, in whole points, and gear's +% Damage moves to its hover", () => {
    const p = hero();
    const { skills } = numbers(p);
    const total = skills.reduce((sum, s) => sum + s.perSecond!, 0);
    expect(total).toBeGreaterThan(0);
    expect(damage(p)).toMatchObject({ value: String(Math.round(total)), num: total });
    expect(damage(p).hint).toContain("Gear's +% Damage and shrines: +0%");
    applyGear(p, gearTotals({ ring1: ring([{ stat: 'damage', value: 30 }]) }), 1);
    expect(damage(p).num! / total).toBeCloseTo(1.3, 9);
    expect(damage(p).hint).toContain("Gear's +% Damage and shrines: +30%");
  });

  // HOR-8288: players compared classes by this box against what the damage meter counts in play. What it leaves out is
  // what monsters set (the horde its hits reach, their curses and auras, Static Field's and Crushing Blow's share of their
  // life) and items' skills: its hover says so.
  test('its hover says it counts one monster, and what of play it leaves out', () => {
    const hint = damage(hero()).hint!;
    expect(hint).toContain("On one monster with no resistance of its own: your -% to Enemy Resistance and your hireling's auras count");
    expect(hint).toContain("Not in it: more monsters hit at once, curses and auras on them (Battle Cry, Conviction), Static Field, Crushing Blow and items' skills");
  });

  test('thousands go short, as D2-narrow boxes need: 12.3k', () => {
    expect(rateText(9876, true)).toBe('9,876');
    expect(rateText(12345, true)).toBe('12.35k');
    expect(rateText(234567, true)).toBe('234.57k');
    // HOR-9160: the owner's deep-Terror Damage box read "12636248k".
    expect(rateText(12_636_248_000, true)).toBe('12.64B');
    expect(rateText(12_636_248_000)).toBe('12.64B');
    expect(rateText(1_234_567)).toBe('1,234,567');
    const p = hero();
    applyGear(p, gearTotals({ ring1: ring([{ stat: 'damage', value: 100000 }]) }), 1);
    expect(damage(p).value).toMatch(/^\d+(\.\d\d?)?k$/);
  });
});

describe('a preview of gear (heroStats.ts withGear)', () => {
  test("reads the hero with the new gear's totals in place of the old, then leaves it exactly as it was", () => {
    const p = hero();
    const worn = { ring1: ring([{ stat: 'damage', value: 20 }, { stat: 'life', value: 15 }, { stat: 'deadlyStrike', value: 10 }]) };
    applyGear(p, gearTotals(worn), 1);
    p.life = 50;
    const was = state(p);
    const now = numbers(p);
    const next = { ring1: ring([{ stat: 'damage', value: 50 }, { stat: 'fcr', value: 20 }], 'better') };
    const then = withGear(p, gearTotals(worn), gearTotals(next), () => numbers(p));
    expect(state(p)).toBe(was);
    // The same as a hero who wears only the new ring.
    const fresh = hero();
    applyGear(fresh, gearTotals(next), 1);
    const expected = numbers(fresh);
    then.skills.forEach((skill, i) => {
      expect(skill.min).toBeCloseTo(expected.skills[i].min, 9);
      expect(skill.perSecond!).toBeCloseTo(expected.skills[i].perSecond!, 9);
    });
    expect(then.skills[0].min / now.skills[0].min).toBeCloseTo(1.5 / 1.2, 9);
  });

  test("the diff marks what goes up green and what goes down red, and leaves out what doesn't change", () => {
    const p = hero();
    const worn = { ring1: ring([{ stat: 'damage', value: 20 }, { stat: 'life', value: 15 }]) };
    applyGear(p, gearTotals(worn), 1);
    const now = numbers(p);
    const next = { ring1: ring([{ stat: 'damage', value: 40 }], 'next') };
    const then = withGear(p, gearTotals(worn), gearTotals(next), () => numbers(p));
    const diff = diffNumbers(now, then);
    expect(diff.stats.get('Damage')).toEqual({ value: rateText(totalDamage(then.skills), true), change: 'up' });
    expect(diff.stats.get('Life')?.change).toBe('down');
    expect(diff.stats.has('Strength')).toBe(false);
    expect(diff.stats.has('Faster Cast Rate')).toBe(false);
    const bolt = diff.skills.get('fireBolt')!;
    expect(bolt.hitChange).toBe('up');
    expect(bolt.secondChange).toBe('up');
    // The same gear changes nothing.
    expect(diffNumbers(now, withGear(p, gearTotals(worn), gearTotals(worn), () => numbers(p))).skills.size).toBe(0);
  });

  // HOR-7948: the swap's taking off clamped her life to the gear-less maximum, so a hero at full life read "300 / 510"
  // with a better ring hovered. As a real change of gear (Game.refreshGear), the life she has now stays, at most the new maximum.
  test.each([
    ['full life, more life hovered', 'full', 30],
    ['hurt, more life hovered', 50, 30],
    ['full life, less life hovered', 'full', 5],
    ['full life, +% maximum life hovered', 'full', 0],
  ] as const)('the Life row keeps the life she has now: %s', (_name, life, more) => {
    const p = hero();
    const worn = { ring1: ring([{ stat: 'life', value: 15 }]) };
    applyGear(p, gearTotals(worn), 1);
    p.life = life === 'full' ? p.maxLife : life;
    const was = state(p);
    const now = p.life;
    const next = { ring1: ring(more ? [{ stat: 'life', value: more }] : [{ stat: 'lifePercent', value: 20 }], 'next') };
    const then = withGear(p, gearTotals(worn), gearTotals(next), () => numbers(p));
    expect(state(p)).toBe(was);
    const [current, max] = then.stats.find((s) => s.label === 'Life')!.value.split(' / ').map(Number);
    expect(max).not.toBe(Math.floor(p.maxLife));
    expect(current).toBe(Math.min(Math.ceil(now), max));
  });

  test('change() reads up, down and the same', () => {
    expect(change(10, 12)).toBe('up');
    expect(change(10, 8)).toBe('down');
    expect(change(10, 10)).toBeNull();
    expect(change(null, 10)).toBeNull();
  });
});

describe("the Paladin's auras strike on their own (a passive's damage)", () => {
  test.each(['holyFire', 'holyShock', 'sanctuary'] as const)('%s: each hit the monster takes is the shown hit', (id) => {
    const p = newPlayer('paladin', {} as HeroView);
    PASSIVES[id].apply(p, 2, 0);
    const target = dummy(40, 0);
    // Sanctuary strikes the undead alone (HOR-2287).
    if (id === 'sanctuary') target.type = { ...target.type, undead: true };
    const world = castWorld('paladin', [target], p);
    const shown = heroNumbers(p, build({}), { attributes: CLASS_ATTRIBUTES.paladin, start: CLASS_ATTRIBUTES.paladin, gear: [], gold: 0 }).skills.find((s) => s.id === id)!;
    expect(shown.level).toBe(2);
    // His update sets his upkeep going, which pulses the auras, from a run's first frame (HOR-420).
    // D2's pulse every 2 s (HOR-8039), Holy Shock's a third of it after Holy Fire's: two of each by 4.5 s.
    castOnce(world, build({ smite: 1 }), 'smite', 4.5);
    const aura = target.hits.filter((hit) => Math.abs(hit - shown.min) < 1e-6);
    // Sanctuary throws the monster out of it after its first hit.
    expect(aura.length).toBeGreaterThanOrEqual(id === 'sanctuary' ? 1 : 2);
    expect(shown.perSecond).toBeCloseTo(shown.min * shown.rate, 9);
  });

  test("Sanctuary hits and throws out the undead alone, as D2's (HOR-2287)", () => {
    const p = newPlayer('paladin', {} as HeroView);
    PASSIVES.sanctuary.apply(p, 5, 0);
    const living = dummy(30, 0);
    const undead = dummy(-30, 0);
    undead.type = { ...undead.type, undead: true };
    const world = castWorld('paladin', [living, undead], p);
    castOnce(world, build({ smite: 1 }), 'smite', 2.5);
    expect(undead.hits.length).toBeGreaterThan(0);
    expect(Math.hypot(undead.x, undead.y)).toBeGreaterThan(30);
    expect(living.hits.length).toBe(0);
    expect(living.x).toBe(30);
  });
});
