import { describe, expect, test } from 'vitest';
import { skillMana } from '../src/game/manaCosts.ts';
import { appliedCastSpeed, gainMana, newOverdrive, OVERDRIVE, overdriveCast, stepOverdrive } from '../src/game/overdrive.ts';
import type { World } from '../src/game/types.ts';

/** The pool and her cast speed: all overdrive.ts reads of the world. */
const world = (castSpeed: number, max = 100, haste = 1) => ({ player: { castSpeed: castSpeed * haste, fcrSpeed: castSpeed }, mana: newOverdrive(max) }) as unknown as World;
const fuel = (max: number) => ({ max, base: max, percent: 0, regen: 0, leech: 0, afterKill: 0 });

describe('skillMana', () => {
  test("D2's skills.txt cost: Frozen Orb at 1 and at 20, Fire Bolt's minimum", () => {
    expect(skillMana('frozenOrb', 1)).toBe(25);
    expect(skillMana('frozenOrb', 20)).toBe(34.5);
    expect(skillMana('fireBolt', 1)).toBe(2.5);
  });

  test("Inferno pays a second of channelling; an evolution its base skill's cost; a skill with no row nothing", () => {
    expect(skillMana('inferno', 1)).toBe(36 * 4 / 256 * 25);
    expect(skillMana('hammerOfZakarum', 5)).toBe(skillMana('blessedHammer', 5));
    expect(skillMana('noSuchSkill', 5)).toBe(0);
  });
});

describe('overdrive', () => {
  test('base speed is free: no Faster Cast Rate, the recharge as it is and nothing paid', () => {
    const w = world(1);
    expect(overdriveCast(w, 'frozenOrb', 10, 20, 2)).toBe(2);
    expect(w.mana!.mana).toBe(100);
  });

  test('a full pool pays for all her speed: the recharge as the flag off, and the share of the cost the speed bought', () => {
    // 0.6: inside D2's cast cap (fcr.ts castShare, HOR-746); the speed bought is the other 0.4 of the recharge.
    const w = world(0.6);
    expect(overdriveCast(w, 'frozenOrb', 20, 20, 2)).toBeCloseTo(2 * 0.6, 12);
    expect(w.mana!.mana).toBeCloseTo(100 - 34.5 * 0.4 * OVERDRIVE.costScale);
  });

  test('a dry pool eases her back to base, never below it', () => {
    const w = world(0.5);
    w.mana!.mana = 0;
    expect(appliedCastSpeed(w)).toBe(1);
    expect(overdriveCast(w, 'frozenOrb', 20, 20, 2)).toBe(2);
    w.mana!.mana = 100 * OVERDRIVE.throttle * 0.5;
    expect(appliedCastSpeed(w)).toBeCloseTo(0.75);
  });

  test("a class's own haste is free: Warmth's recharge stays when the pool is dry, and costs nothing", () => {
    const w = world(1, 100, 0.7);
    expect(overdriveCast(w, 'frozenOrb', 20, 20, 2)).toBe(2 * 0.7);
    expect(w.mana!.mana).toBe(100);
    const both = world(0.5, 100, 0.7);
    both.mana!.mana = 0;
    expect(appliedCastSpeed(both)).toBeCloseTo(0.7);
  });

  test('leech and kills fill it to its maximum, and the tally says from where', () => {
    const w = world(0.5);
    w.mana!.mana = 90;
    gainMana(w, 4, 'leech');
    gainMana(w, 20, 'kills');
    expect(w.mana!.mana).toBe(100);
    expect(w.mana!.tally).toMatchObject({ leech: 4, kills: 6 });
  });

  test('a run starts with the pool full to the maximum its first frame sets', () => {
    const w = world(0.5, 20);
    stepOverdrive(w, 0, fuel(200), 0, false);
    expect(w.mana!.mana).toBe(200);
    stepOverdrive(w, 0, fuel(300), 0, false);
    expect(w.mana!.mana).toBe(200);
  });

  test("D2's regeneration fills the pool in 120 seconds; Warmth's first level (D2's 4th, gearHooks.ts d2Level) adds 66%", () => {
    const w = world(0.5);
    stepOverdrive(w, 0, fuel(120), 0, false);
    w.mana!.mana = 0;
    stepOverdrive(w, 1, fuel(120), 0, false);
    expect(w.mana!.mana).toBeCloseTo(OVERDRIVE.regenScale);
    w.mana!.mana = 0;
    stepOverdrive(w, 1, fuel(120), 1, false);
    expect(w.mana!.mana).toBeCloseTo(1.66 * OVERDRIVE.regenScale);
  });

  test("a fight's tally: seconds at the full Faster Cast Rate, dry, and the rate she has against the one applied", () => {
    const w = world(0.5);
    stepOverdrive(w, 1, fuel(100), 0, true);
    w.mana!.mana = 0;
    stepOverdrive(w, 1, fuel(100), 0, true);
    const t = w.mana!.tally;
    expect(t.fight).toBe(2);
    expect(t.full).toBe(1);
    expect(t.nominal).toBeCloseTo(200);
    expect(t.effective).toBeLessThan(t.nominal);
  });

  test('the fcr kit has none of the gear\'s mana behind it; the stacked kit has more on top', () => {
    const fcr = { player: { castSpeed: 0.5, fcrSpeed: 0.5 }, mana: newOverdrive(100, 'fcr') } as unknown as World;
    stepOverdrive(fcr, 0, { max: 300, base: 80, percent: 0, regen: 40, leech: 5, afterKill: 3 }, 0, false);
    expect(fcr.mana).toMatchObject({ max: 80, regen: 0, leech: 0, afterKill: 0 });
    const stacked = { player: { castSpeed: 0.5, fcrSpeed: 0.5 }, mana: newOverdrive(100, 'stacked') } as unknown as World;
    stepOverdrive(stacked, 0, { max: 100, base: 80, percent: 0, regen: 0, leech: 0, afterKill: 0 }, 0, false);
    expect(stacked.mana!.max).toBeGreaterThan(100);
    expect(stacked.mana!.leech).toBeGreaterThan(0);
  });
});
