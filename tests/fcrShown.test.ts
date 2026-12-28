// HOR-3412: what Faster Cast Rate does for her, said where she sees it. The Faster Cast Rate card and Meditation say
// what they add for her as she is, nothing at her cap; the character screen gives her total, her cap, the total that
// reaches it, what's past it, and that gear's Increased Attack Speed goes in at half. HOR-4166: the cap is soft, every
// haste at half past 200 up to 250 (240 and 300 with Charsi's five ranks), and the screen says where each begins; for the
// casters alone (the owner, 28 Oct), the Paladin, the Barbarian and the Amazon keeping the hard cap at 200 (SOFT_CAP).
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { addCastBase, addFcr, castRateCap, castRateCeiling, castShare, FCR_RATE_CAP, FCR_RATE_CEILING, fcrAtCap, fcrAtCeiling, fcrGain, fcrSpeed, SOFT_CAP, softRate } from '../src/game/fcr.ts';
import { heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { attackShare } from '../src/game/weaponRecipe.ts';
import type { PassiveId, Player } from '../src/game/types.ts';
import { CLASS_ATTRIBUTES, describeChoice, newBuild, PASSIVES } from '../src/game/upgrades.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const korean = new Translator([ko as Record<string, string>]);
const inKorean = (text: string) => /[가-힣]/.test(korean.translate(text)) && !/[A-Za-z]{3}/.test(korean.translate(text).replace(/×/g, ''));

const hero = (cls: ClassName, fcr = 0) => {
  const p = newPlayer(cls, {} as HeroView);
  addFcr(p, fcr);
  return p;
};
const learn = (p: Player, id: PassiveId, level: number) => {
  PASSIVES[id].apply(p, level, 0);
  (p.passiveLevels ??= {})[id] = level;
  return p;
};
const card = (p: Player, id: PassiveId, level = 1) => describeChoice({ type: 'passive', id, level }, newBuild(kitFor(p.cls)!), p).text;
const fcrRow = (p: Player, gear: { label: string; value: string }[] = []) => {
  const start = CLASS_ATTRIBUTES[p.cls];
  const stats = heroStats(p, { attributes: start, start, gear, gold: 0 });
  return { row: stats.find((s) => s.label === 'Faster Cast Rate')!, stats };
};

describe('the soft cap (fcr.ts softRate, castShare, HOR-4166)', () => {
  test('in full up to 200, at half past it, never past 250', () => {
    expect(softRate(150, FCR_RATE_CAP)).toBe(150);
    expect(softRate(200, FCR_RATE_CAP)).toBe(200);
    expect(softRate(240, FCR_RATE_CAP)).toBe(220);
    expect(softRate(300, FCR_RATE_CAP)).toBe(FCR_RATE_CEILING);
    expect(softRate(1_000, FCR_RATE_CAP)).toBe(FCR_RATE_CEILING);
  });

  test("Charsi's five ranks scale both: half past 240, never past 300", () => {
    const p = hero('necromancer');
    addCastBase(p, 20);
    expect(castRateCap(p)).toBeCloseTo(240, 9);
    expect(castRateCeiling(p)).toBeCloseTo(300, 9);
    expect(softRate(300, castRateCap(p))).toBeCloseTo(270, 9);
    expect(softRate(400, castRateCap(p))).toBeCloseTo(300, 9);
    // The ranks add in full however fast she casts: every share is the one without them over 1.2.
    for (const castSpeed of [0.8, 0.5, 0.42, 0.3, 0.1]) expect(castShare({ castSpeed: castSpeed / 1.2, castBase: 20, cls: 'necromancer' })).toBeCloseTo(castShare({ castSpeed, castBase: 0, cls: 'necromancer' }) / 1.2, 9);
  });

  test('the pool alone goes on past 200% and counts at half: 286% is 3% more often than the old cap', () => {
    expect(fcrSpeed(200)).toBeCloseTo(0.5, 9);
    expect(fcrSpeed(286)).toBeLessThan(0.5);
    const p = hero('necromancer', 286);
    expect(100 / castShare(p)).toBeCloseTo(200 + (100 / fcrSpeed(286) - 200) / 2, 9);
    expect(100 / castShare(p) / 200).toBeCloseTo(1.032, 3);
    // Under 200 nothing changed.
    for (const fcr of [0, 10, 50, 100, 150, 199]) expect(castShare(hero('necromancer', fcr))).toBeCloseTo(fcrSpeed(fcr), 12);
  });

  test("Warmth at its fifth on the ladder's Meteor gear (195%): about a fifth more often than the old cap", () => {
    const p = learn(hero('sorceress', 195), 'warmth', 5);
    const rate = 100 / p.castSpeed;
    expect(rate).toBeGreaterThan(FCR_RATE_CAP);
    expect(100 / castShare(p)).toBeCloseTo(Math.min(FCR_RATE_CEILING, 200 + (rate - 200) / 2), 9);
    expect(100 / castShare(p) / 200).toBeGreaterThan(1.15);
    expect(100 / castShare(p) / 200).toBeLessThan(1.25);
  });
});

describe('the Paladin, the Barbarian and the Amazon keep the hard cap (fcr.ts SOFT_CAP, the owner, 28 Oct)', () => {
  test('the casters have the soft cap, the others not', () => {
    expect([...SOFT_CAP].sort()).toEqual(['assassin', 'druid', 'necromancer', 'sorceress']);
    expect(softRate(240, FCR_RATE_CAP, false)).toBe(FCR_RATE_CAP);
    expect(softRate(150, FCR_RATE_CAP, false)).toBe(150);
  });

  test("nothing past 200, from gear or a haste: 286% (the ladder's Hammerdin) and Fanaticism at its fifth are the old cap", () => {
    for (const cls of ['paladin', 'barbarian', 'amazon'] as const) {
      const p = hero(cls, 286);
      expect(castShare(p)).toBeCloseTo(0.5, 12);
      expect(castRateCeiling(p)).toBe(FCR_RATE_CAP);
      expect(fcrAtCeiling(p)).toBeCloseTo(fcrAtCap(p), 9);
      expect(fcrGain(p, 10)).toBe(0);
      expect(card(p, 'fcr')).toBe('+10% Faster Cast Rate: nothing for you now, at your cast rate cap');
    }
    const zealot = learn(hero('paladin', 100), 'fanaticism', 5);
    expect(100 / zealot.castSpeed).toBeGreaterThan(FCR_RATE_CAP);
    expect(castShare(zealot)).toBeCloseTo(0.5, 12);
    // Under the cap nothing changed for them either.
    for (const fcr of [0, 50, 150, 199]) expect(castShare(hero('paladin', fcr))).toBeCloseTo(fcrSpeed(fcr), 12);
  });

  test("Charsi's five ranks lift his cap to 240 as before, and no ceiling past it", () => {
    const p = learn(hero('paladin', 286), 'fanaticism', 5);
    addCastBase(p, 20);
    expect(castRateCap(p)).toBeCloseTo(240, 9);
    expect(castRateCeiling(p)).toBeCloseTo(240, 9);
    expect(castShare(p)).toBeCloseTo(100 / 240, 9);
  });
});

describe('the cap a total reaches (fcr.ts fcrAtCap)', () => {
  test('with no haste of her own, 200%, where the pool stops; with Charsi\'s ranks too, as they lift the cap as much', () => {
    expect(fcrAtCap(hero('necromancer'))).toBeCloseTo(FCR_RATE_CAP, 6);
    const charsi = hero('necromancer');
    addCastBase(charsi, 20);
    expect(fcrAtCap(charsi)).toBeCloseTo(FCR_RATE_CAP, 6);
  });

  test('Warmth at its fifth level leaves room for little of the pool: the rest of it is past the cap', () => {
    const p = learn(hero('sorceress', 100), 'warmth', 5);
    const need = fcrAtCap(p);
    expect(need).toBeGreaterThan(30);
    expect(need).toBeLessThan(60);
    // At that total her hastes just reach the cap.
    expect((p.castSpeed * fcrSpeed(need)) / fcrSpeed(100)).toBeCloseTo(100 / FCR_RATE_CAP, 6);
  });
});

describe('the ceiling a total reaches (fcr.ts fcrAtCeiling, HOR-4166)', () => {
  test("with no haste of her own, never: the pool's rate nears 260, short of the 300 the ceiling takes", () => {
    expect(fcrAtCeiling(hero('necromancer'))).toBe(Infinity);
    expect(castShare(hero('necromancer', 10_000))).toBeGreaterThan(100 / FCR_RATE_CEILING);
  });

  test('with Warmth at its fifth, a total past the cap\'s that brings her to 250; with Charsi\'s ranks, to 300', () => {
    const p = learn(hero('sorceress', 100), 'warmth', 5);
    const need = fcrAtCeiling(p);
    expect(need).toBeGreaterThan(fcrAtCap(p));
    expect(need).toBeLessThan(400);
    const at = { castSpeed: (p.castSpeed * fcrSpeed(need)) / fcrSpeed(100), castBase: 0, cls: 'sorceress' as const };
    expect(castShare(at)).toBeCloseTo(100 / FCR_RATE_CEILING, 6);
    expect(fcrGain({ ...at, fcr: need }, 10)).toBeCloseTo(0, 9);
    addCastBase(p, 20);
    const charsi = { castSpeed: (p.castSpeed * fcrSpeed(fcrAtCeiling(p))) / fcrSpeed(100), castBase: 20, cls: 'sorceress' as const };
    expect(castShare(charsi)).toBeCloseTo(1 / 3, 6);
  });
});

describe("the Faster Cast Rate card says what it adds for her (fcrGain)", () => {
  test('a fresh hero: the curve at 10%, 11% faster', () => {
    const p = hero('necromancer');
    expect(fcrGain(p, 10)).toBeCloseTo(1 - fcrSpeed(10), 9);
    expect(card(p, 'fcr')).toBe('+10% Faster Cast Rate: skills recharge 11% faster for you now');
  });

  test('a hero past her cap: half of what it gave under it (HOR-4166)', () => {
    const p = hero('necromancer', 250);
    expect(castShare(p)).toBeLessThan(0.5);
    const full = 1 - fcrSpeed(260) / fcrSpeed(250);
    expect(fcrGain(p, 10)).toBeCloseTo(1 - (200 + (100 / fcrSpeed(250) - 200) / 2) / (200 + (100 / fcrSpeed(260) - 200) / 2), 9);
    expect(fcrGain(p, 10)).toBeLessThan(full);
    // Under half a percent, it still says it adds: it isn't at her cap (HOR-4166).
    expect(card(p, 'fcr')).toBe('+10% Faster Cast Rate: skills recharge less than 1% faster for you now');
  });

  test('a hero at her ceiling: nothing, and the card says so', () => {
    // A haste of 2 (the Druid's sun at its stacks) on 250%: a rate of 416 before the cap, past the 300 the ceiling takes.
    const p = hero('druid', 250);
    p.castSpeed /= 2;
    expect(castShare(p)).toBeCloseTo(100 / FCR_RATE_CEILING, 9);
    expect(fcrGain(p, 10)).toBe(0);
    expect(card(p, 'fcr')).toBe('+10% Faster Cast Rate: nothing for you now, at your cast rate cap');
  });

  test('a Sorceress with Warmth at its fifth and gear near the cap gets less than the card alone gives', () => {
    const p = learn(hero('sorceress', 30), 'warmth', 5);
    expect(fcrGain(p, 10)).toBeGreaterThan(0);
    expect(fcrGain(p, 10)).toBeLessThan(1 - fcrSpeed(10));
  });

  test("Meditation beside Fanaticism at their fifth and a little gear: its Faster Cast Rate is past his cap, which is hard", () => {
    const alone = hero('paladin');
    expect(card(alone, 'meditation')).toMatch(/^Adds \+375% mana regeneration as Faster Cast Rate: skills recharge \d+% faster for you now$/);
    const p = learn(learn(hero('paladin', 20), 'fanaticism', 5), 'meditation', 4);
    expect(100 / p.castSpeed).toBeGreaterThan(FCR_RATE_CAP);
    expect(card(p, 'meditation', 5)).toBe('Adds +775% mana regeneration as Faster Cast Rate: nothing for you now, at your cast rate cap');
  });
});

describe("the character screen's Faster Cast Rate", () => {
  test('her total first, then what it does; the box shows the total', () => {
    const { row } = fcrRow(hero('necromancer', 50));
    expect(row.value).toBe(`+50% · ${Math.round((1 - fcrSpeed(50)) * 100)}% shorter cooldowns`);
    expect(row.value.split(' ')[0]).toBe('+50%');
    expect(row.num).toBeCloseTo(1 - fcrSpeed(50), 9);
    expect(row.hint).toContain('Hastes count at half past 50% shorter, reached at +200% Faster Cast Rate');
    expect(row.hint).toContain('Your cap: 60% shorter, more than Faster Cast Rate reaches alone');
    expect(row.hint!.some((line) => line.includes('past your cap') || line.includes('counts at half'))).toBe(false);
  });

  test('past the cap: how much counts at half, the hastes on top and Charsi\'s ranks', () => {
    const p = learn(hero('sorceress', 100), 'warmth', 5);
    addCastBase(p, 20);
    const { row } = fcrRow(p);
    const need = Math.round(fcrAtCap(p));
    expect(row.hint).toContain(`Hastes count at half past 58% shorter, reached at +${need}% Faster Cast Rate`);
    expect(row.hint).toContain(`Your cap: 67% shorter, reached at +${Math.round(fcrAtCeiling(p))}% Faster Cast Rate`);
    expect(row.hint).toContain(`+${100 - need}% of it counts at half`);
    expect(row.hint!.some((line) => line.includes('past your cap'))).toBe(false);
    expect(row.hint!.some((line) => /^Your skills' hastes: ×1\.\d\d on top, under the same cap$/.test(line))).toBe(true);
    expect(row.hint).toContain("Charsi's ranks: +20% on top, and on the cap");
  });

  test('past the ceiling: what counts at half and what does nothing', () => {
    const p = learn(hero('sorceress', 400), 'warmth', 5);
    const { row } = fcrRow(p);
    const [cap, ceiling] = [fcrAtCap(p), fcrAtCeiling(p)];
    expect(ceiling).toBeLessThan(400);
    expect(row.value).toMatch(/^\+400% · 60% shorter cooldowns$/);
    expect(row.hint).toContain(`Your cap: 60% shorter, reached at +${Math.round(ceiling)}% Faster Cast Rate`);
    expect(row.hint).toContain(`+${Math.round(ceiling - cap)}% of it counts at half`);
    expect(row.hint).toContain(`+${Math.round(400 - ceiling)}% of it is past your cap and does nothing now`);
  });

  test('hastes that reach the cap alone say so', () => {
    const p = hero('druid', 0);
    p.castSpeed /= 2.4;
    const { row } = fcrRow(p);
    expect(row.hint).toContain("Hastes count at half past 50% shorter, reached by your skills' hastes alone");
    expect(row.hint).toContain(`Your cap: 60% shorter, reached at +${Math.round(fcrAtCeiling(p))}% Faster Cast Rate`);
    p.castSpeed /= 1.3;
    expect(fcrRow(p).row.hint).toContain("Your cap: 60% shorter, reached by your skills' hastes alone");
  });

  test('a Paladin past his cap: his cap alone, and what is past it speeds up only his weapon skills (SOFT_CAP, HOR-9163)', () => {
    const { row } = fcrRow(hero('paladin', 250));
    expect(row.value).toBe('+250% · 50% shorter cooldowns');
    expect(row.hint).toContain('Your cap: 50% shorter, reached at +200% Faster Cast Rate');
    expect(row.hint).toContain('+50% of it is past your cap: no faster for skills but weapon skills, whose own speed goes on');
    expect(row.hint!.some((line) => line.includes('at half'))).toBe(false);
    const zealot = fcrRow(learn(hero('paladin', 0), 'fanaticism', 5)).row;
    expect(zealot.hint!.some((line) => line.includes('at half'))).toBe(false);
    expect(zealot.hint!.some((line) => line.startsWith('Your cap: 50% shorter, reached at +'))).toBe(true);
  });

  test("gear's Increased Attack Speed says it is half as much Faster Cast Rate, in the same total; a weapon build's weapon skills take it whole (HOR-9163)", () => {
    const speed = [{ label: 'Increased Attack Speed', value: '+30%' }];
    expect(fcrRow(hero('barbarian'), speed).stats.find((s) => s.label === 'Increased Attack Speed')!.hint).toEqual([
      'Adds +15% Faster Cast Rate: half as much, in the same total',
      'Weapon skills take it whole, at a speed and cap of their own',
    ]);
    expect(fcrRow(hero('sorceress'), speed).stats.find((s) => s.label === 'Increased Attack Speed')!.hint).toEqual([
      'Adds +15% Faster Cast Rate: half as much, in the same total',
      'Skills and attacks share that one speed and one cap',
    ]);
  });

  // HOR-9163: a Barbarian 88% past his cap read "does nothing now" while his sheet's damage kept rising with his speed.
  test("a weapon build's hover says its weapon skills go by their own speed, and they do: more attack speed past the cap still speeds them", () => {
    const p = hero('barbarian', 300);
    const { row } = fcrRow(p);
    expect(row.hint).toContain(`Every skill but a weapon skill recharges in ${Math.round(castShare(p) * 100)}% of its time`);
    expect(row.hint).toContain("Weapon skills swing at a speed and cap of their own: gear's Increased Attack Speed counts whole there, its Faster Cast Rate not");
    expect(row.hint!.some((line) => line.includes('does nothing now'))).toBe(false);
    const before = attackShare(p);
    p.ias = (p.ias ?? 0) + 40;
    expect(attackShare(p)).toBeLessThan(before);
    // A caster's attacks share the one cap: hers still says so.
    const sorc = fcrRow(learn(hero('sorceress', 400), 'warmth', 5)).row.hint!;
    expect(sorc.some((line) => line.startsWith('Every skill and attack recharges in'))).toBe(true);
    expect(sorc.some((line) => line.startsWith('Weapon skills'))).toBe(false);
  });
});

test('every line of it reads in Korean', () => {
  const capped = learn(hero('sorceress', 100), 'warmth', 5);
  addCastBase(capped, 20);
  const ceiling = hero('druid', 250);
  ceiling.castSpeed /= 2;
  const alone = hero('druid');
  alone.castSpeed /= 2.4;
  const lines = [
    card(hero('necromancer'), 'fcr'),
    card(hero('necromancer', 250), 'fcr'),
    card(ceiling, 'fcr'),
    ...fcrRow(learn(hero('sorceress', 400), 'warmth', 5)).row.hint!,
    ...fcrRow(alone).row.hint!,
    card(hero('paladin'), 'meditation'),
    card(learn(learn(hero('paladin', 20), 'fanaticism', 5), 'meditation', 4), 'meditation', 5),
    fcrRow(capped).row.value,
    ...fcrRow(capped).row.hint!,
    ...fcrRow(hero('paladin', 50)).row.hint!,
    ...fcrRow(hero('paladin', 250)).row.hint!,
    ...fcrRow(hero('barbarian', 300)).row.hint!,
    ...fcrRow(hero('sorceress'), [{ label: 'Increased Attack Speed', value: '+30%' }]).stats.find((s) => s.label === 'Increased Attack Speed')!.hint!,
    ...fcrRow(hero('barbarian'), [{ label: 'Increased Attack Speed', value: '+30%' }]).stats.find((s) => s.label === 'Increased Attack Speed')!.hint!,
  ];
  for (const line of lines) expect(inKorean(line), `${line} → ${korean.translate(line)}`).toBe(true);
});
