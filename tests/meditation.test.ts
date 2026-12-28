// Meditation does D2's own job, mana recovery (HOR-1151): its speed is Faster Cast Rate in her one total, as gear's
// Regenerate Mana is, where it was a haste of its own that a stack at the cap left with nothing to do.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { REGENERATE_MANA_FCR } from '../src/game/classes/paladin.ts';
import { castShare, fcrSpeed } from '../src/game/fcr.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals } from '../src/game/items.ts';
import { MANA_CAST_RATE } from '../src/game/itemStats.ts';
import { MEDITATION_REGEN, newOverdrive, stepOverdrive } from '../src/game/overdrive.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Player, World } from '../src/game/types.ts';
import { PASSIVES } from '../src/game/upgrades.ts';

const paladin = (fcr = 0) => {
  const p = newPlayer('paladin', {} as HeroView);
  if (fcr) applyGear(p, gearTotals({ ring1: { id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test', level: 1, mods: [{ stat: 'fcr', value: fcr }] } }), 1);
  return p;
};
const learn = (p: Player, id: 'meditation' | 'fanaticism', level: number) => {
  PASSIVES[id].apply(p, level, 0);
  (p.passiveLevels ??= {})[id] = level;
  return p;
};

describe('Meditation is mana recovery (HOR-1151)', () => {
  test("D2's numbers: skills.txt Meditation manarecoverybonus ln34, 300 + 25 a level, 375% at its first and 775% at its fifth", () => {
    expect(MEDITATION_REGEN(0)).toBe(0);
    expect(MEDITATION_REGEN(1)).toBe(375);
    expect(MEDITATION_REGEN(5)).toBe(775);
    // Its Faster Cast Rate is gear's Regenerate Mana's rate (written apart, as itemStats.ts reads the classes).
    expect(REGENERATE_MANA_FCR).toBe(MANA_CAST_RATE.manarecoverybonus);
  });

  test('its speed is Faster Cast Rate in her one total: a quarter of the rate gear has, 23% to 48%, through the curve', () => {
    const p = learn(paladin(), 'meditation', 5);
    expect(p.fcr).toBeCloseTo(775 * 0.25 * 0.25, 10);
    expect(p.castSpeed).toBeCloseTo(fcrSpeed(775 / 16), 10);
    // Alone about what it gave as a haste of its own (1.43 times as often at its fifth, 1.22 at its first).
    expect(1 / p.castSpeed).toBeCloseTo(1.46, 2);
    expect(1 / learn(paladin(), 'meditation', 1).castSpeed).toBeCloseTo(1.26, 2);
    // Unlearned, back to her base.
    PASSIVES.meditation.apply(p, 0, 5);
    expect(p.castSpeed).toBeCloseTo(1, 10);
    expect(p.fcr).toBeCloseTo(0, 10);
  });

  test("beside gear it adds as gear's does, with D2's diminishing returns, and never past his cap (hard for a Paladin, HOR-4166)", () => {
    const geared = learn(paladin(40), 'meditation', 5);
    expect(geared.castSpeed).toBeCloseTo(fcrSpeed(40 + 775 / 16), 10);
    const capped = learn(learn(paladin(200), 'meditation', 5), 'fanaticism', 5);
    expect(100 / capped.castSpeed).toBeGreaterThan(200);
    expect(castShare(capped)).toBeCloseTo(0.5, 10);
  });

  test('with ?mana its recovery refills the pool, as Warmth does', () => {
    const refill = (level: number) => {
      const w = { player: learn(paladin(), 'meditation', level), mana: newOverdrive(100) } as unknown as World;
      w.mana!.fresh = false;
      w.mana!.mana = 0;
      stepOverdrive(w, 1, { max: 100, base: 100, percent: 0, regen: 0, leech: 0, afterKill: 0 }, 0, false);
      return w.mana!.mana;
    };
    // D2's regeneration fills the pool in 120 s; Meditation's 775% makes it 8.75 times as fast.
    expect(refill(0)).toBeCloseTo(100 / 120, 6);
    expect(refill(5)).toBeCloseTo((100 / 120) * 8.75, 6);
  });

  test('its card says both: the mana regeneration and what it makes skills recharge', () => {
    expect(PASSIVES.meditation.describe).toBe('Adds +375% mana regeneration as Faster Cast Rate, so skills recharge 21% faster.');
    expect(PASSIVES.meditation.at!(5)).toBe('Adds +775% mana regeneration as Faster Cast Rate, so skills recharge 32% faster.');
  });
});
