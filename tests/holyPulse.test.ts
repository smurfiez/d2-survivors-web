// HOR-8039: the holy auras' pulse as D2 1.14d's. skills.txt Holy Fire, Holy Freeze and Holy Shock strike every
// perdelay 50 frames (2 s) for their own EMin-EMax at the D2 level, times their synergies (EDmgSymPerCalc) and gear's
// +% to the element's skill damage, LIFE_PER_HP times D2's points; never Energy, Might or the weapon.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { holyPulse } from '../src/game/classes/paladin.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { HeroView } from '../src/game/heroView.ts';

const paladin = (passives: Record<string, number> = {}) => {
  const p = newPlayer('paladin', {} as HeroView);
  syncPassives(p, passives);
  return p;
};

describe("a holy aura's pulse is D2's (skills.txt)", () => {
  // D2 level 20 (card level 5). Holy Fire: EMin 2 → 37, EMax 6 → 41 (+1 to 8, +2 to 16, +3 to 22), HitShift 7: 18.5-20.5.
  // Holy Freeze: 2 → 37, 3 → 38. Holy Shock: EMin 1, EMax 10 + 7×6 + 8×8 + 4×10 = 156.
  test.each([
    ['holyFire', (18.5 + 20.5) / 2],
    ['holyFreeze', (37 + 38) / 2],
    ['holyShock', (1 + 156) / 2],
  ] as const)("%s at D2 level 20: D2's average, LIFE_PER_HP times", (id, average) => {
    expect(holyPulse(paladin(), id, 20)).toBeCloseTo(average * LIFE_PER_HP);
  });

  test("past 28 each level adds the fifth bracket's: Holy Shock's EMaxLev5 15 at D2 level 40", () => {
    // 156 + 2×10 (21-22) + 6×12 (23-28) + 12×15 (29-40) = 428.
    expect(holyPulse(paladin(), 'holyShock', 40)).toBeCloseTo(((1 + 428) / 2) * LIFE_PER_HP);
  });

  test("its synergies raise it as D2's: Resist Lightning's 12% and Salvation's 4% a hard point", () => {
    const p = paladin({ holyShock: 5, resistLightning: 5, salvation: 5 });
    expect(holyPulse(p, 'holyShock', 20)).toBeCloseTo(((1 + 156) / 2) * 4.2 * LIFE_PER_HP);
  });

  test("gear's +% to the element's skill damage raises it; Energy, Might and his weapon don't", () => {
    const p = paladin();
    const bare = holyPulse(p, 'holyShock', 20);
    p.mastery.lightning += 6;
    p.energyDamage = 6;
    p.might = 3;
    p.weaponDamage = 10;
    expect(holyPulse(p, 'holyShock', 20)).toBeCloseTo(bare);
    p.elementOwn = { lightning: 0.5 };
    expect(holyPulse(p, 'holyShock', 20)).toBeCloseTo(bare * 1.5);
  });
});

describe('in play, every 2 s for that hit', () => {
  test.each(['holyFire', 'holyFreeze', 'holyShock'] as const)('%s at 5 strikes a monster beside him every 2 s for its pulse', (id) => {
    const target = Object.assign(dummy(40, 0), { maxLife: 1e9, life: 1e9 });
    const world = castWorld('paladin', [target]);
    const passives = { [id]: 5 };
    castFor(world, build({}, passives), 5.9, (w) => {
      syncPassives(w.player, passives);
    });
    const pulse = holyPulse(world.player, id, 20);
    const hits = target.hits.filter((h) => Math.abs(h - pulse) < 1e-6);
    // Holy Fire at 0, 2 and 4 s; Holy Freeze and Holy Shock a third and two thirds of a pulse later.
    expect(hits.length).toBe(3);
  });
});
